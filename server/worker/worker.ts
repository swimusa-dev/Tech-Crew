import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { Db, Queryable } from "../db.ts";
import { isExhausted, retryDelaySeconds } from "../../core/backoff.ts";

export interface Job {
  id: string;
  job_key: string;
  kind: string;
  payload: Record<string, unknown>;
  attempts: number;
}

/**
 * A handler does its database work on `tx`. That work commits in the same
 * transaction that marks the job done, so it happens once or not at all.
 */
export type JobHandler = (tx: PoolClient, job: Job, workerId: string) => Promise<void>;

export interface WorkerOptions {
  pool: Db;
  workerId: string;
  handlers: Record<string, JobHandler>;
  leaseSeconds?: number;
  pollMs?: number;
  log?: (message: string) => void;
}

const LEASE_NAME = "worker";

/** Adds a job. The unique key makes a repeated enqueue a no-op. */
export async function enqueue(
  db: Queryable,
  jobKey: string,
  kind: string,
  payload: Record<string, unknown> = {},
): Promise<boolean> {
  const res = await db.query(
    "INSERT INTO tech_crew.jobs (job_key, kind, payload) VALUES ($1, $2, $3) ON CONFLICT (job_key) DO NOTHING",
    [jobKey, kind, JSON.stringify(payload)],
  );
  return res.rowCount === 1;
}

export class Worker {
  private readonly pool: Db;
  private readonly workerId: string;
  private readonly handlers: Record<string, JobHandler>;
  private readonly leaseSeconds: number;
  private readonly pollMs: number;
  private readonly log: (message: string) => void;
  private stopping = false;
  private loop: Promise<void> | null = null;
  private leaseHeldUntil = 0;

  constructor(options: WorkerOptions) {
    this.pool = options.pool;
    this.workerId = options.workerId;
    this.handlers = options.handlers;
    this.leaseSeconds = options.leaseSeconds ?? 60;
    this.pollMs = options.pollMs ?? 500;
    this.log = options.log ?? (() => undefined);
  }

  start(): void {
    if (this.loop) return;
    this.loop = this.run();
  }

  /** Clean stop: finish or release the current job, then give up the lease. */
  async stop(timeoutMs = 15_000): Promise<void> {
    this.stopping = true;
    if (this.loop) {
      await Promise.race([this.loop, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
    }
    await this.pool
      .query("DELETE FROM tech_crew.worker_lease WHERE name = $1 AND holder = $2", [LEASE_NAME, this.workerId])
      .catch(() => undefined);
  }

  private async run(): Promise<void> {
    while (!this.stopping) {
      try {
        await this.heartbeat();
        if (await this.holdLease()) {
          const worked = await this.runOne();
          if (worked) continue;
        }
      } catch (err) {
        this.log(`worker loop error: ${(err as Error).message}`);
      }
      await new Promise((resolve) => setTimeout(resolve, this.pollMs));
    }
  }

  private lastHeartbeat = 0;
  private async heartbeat(): Promise<void> {
    if (Date.now() - this.lastHeartbeat < 10_000) return;
    this.lastHeartbeat = Date.now();
    await this.pool.query(
      `INSERT INTO tech_crew.app_instances (instance_id) VALUES ($1)
       ON CONFLICT (instance_id) DO UPDATE SET last_seen = now()`,
      [this.workerId],
    );
  }

  /** Takes the lease when it is free or expired, and renews it when it is ours. */
  private async holdLease(): Promise<boolean> {
    const renewEveryMs = (this.leaseSeconds * 1000) / 4;
    if (Date.now() < this.leaseHeldUntil - (this.leaseSeconds * 1000 - renewEveryMs)) return true;
    const res = await this.pool.query(
      `INSERT INTO tech_crew.worker_lease AS l (name, holder, expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3))
       ON CONFLICT (name) DO UPDATE
         SET holder = EXCLUDED.holder, expires_at = EXCLUDED.expires_at
         WHERE l.holder = EXCLUDED.holder OR l.expires_at < now()
       RETURNING l.holder`,
      [LEASE_NAME, this.workerId, this.leaseSeconds],
    );
    if (res.rowCount !== 1) {
      this.leaseHeldUntil = 0;
      return false;
    }
    const wasLeader = this.leaseHeldUntil > 0;
    this.leaseHeldUntil = Date.now() + this.leaseSeconds * 1000;
    if (!wasLeader) {
      // Jobs left running by a copy that no longer holds the lease go back to the queue.
      const orphans = await this.pool.query(
        `UPDATE tech_crew.jobs SET status = 'queued', locked_by = NULL, lock_token = NULL
         WHERE status = 'running' AND locked_by <> $1`,
        [this.workerId],
      );
      this.log(`took the worker lease, requeued ${orphans.rowCount ?? 0} orphaned jobs`);
    }
    return true;
  }

  /** Claims one job and runs it. Returns false when the queue is empty. */
  private async runOne(): Promise<boolean> {
    const token = randomUUID();
    const claim = await this.pool.query<Job>(
      `UPDATE tech_crew.jobs SET status = 'running', locked_by = $1, lock_token = $2,
              locked_at = now(), attempts = attempts + 1
       WHERE id = (
         SELECT id FROM tech_crew.jobs
         WHERE status = 'queued' AND run_at <= now()
         ORDER BY run_at, id
         FOR UPDATE SKIP LOCKED
         LIMIT 1
       )
       RETURNING id, job_key, kind, payload, attempts`,
      [this.workerId, token],
    );
    const job = claim.rows[0];
    if (!job) return false;

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const handler = this.handlers[job.kind];
      if (!handler) throw new Error(`no handler for job kind ${job.kind}`);
      await handler(client, job, this.workerId);
      // Fencing: the work commits only if this claim and this lease are still current.
      const done = await client.query(
        `UPDATE tech_crew.jobs SET status = 'done', finished_at = now(), last_error = NULL
         WHERE id = $1 AND status = 'running' AND lock_token = $2
           AND EXISTS (SELECT 1 FROM tech_crew.worker_lease
                       WHERE name = $3 AND holder = $4 AND expires_at > now())`,
        [job.id, token, LEASE_NAME, this.workerId],
      );
      if (done.rowCount !== 1) {
        await client.query("ROLLBACK");
        this.leaseHeldUntil = 0;
        this.log(`job ${job.job_key} was taken over, its work was rolled back`);
        return true;
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      const exhausted = isExhausted(job.attempts);
      // Error text only. Payloads can hold email content and must not reach logs.
      await this.pool.query(
        `UPDATE tech_crew.jobs
         SET status = $1, run_at = now() + make_interval(secs => $2), last_error = $3,
             locked_by = NULL, lock_token = NULL
         WHERE id = $4 AND lock_token = $5`,
        [exhausted ? "failed" : "queued", exhausted ? 0 : retryDelaySeconds(job.attempts),
         (err as Error).message.slice(0, 500), job.id, token],
      );
      this.log(`job ${job.job_key} failed on attempt ${job.attempts}${exhausted ? ", moved to the failed list" : ""}`);
    } finally {
      client.release();
    }
    return true;
  }
}

/** Phase 0 proof handler: one row per job. The primary key rejects a second effect. */
export const phase0EffectHandler: JobHandler = async (tx, job, workerId) => {
  const delay = Number(job.payload.delayMs ?? 0);
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  await tx.query("INSERT INTO tech_crew.phase0_job_effects (job_key, batch, worker) VALUES ($1, $2, $3)", [
    job.job_key,
    String(job.payload.batch ?? ""),
    workerId,
  ]);
};
