import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import type { Db } from "../server/db.ts";
import { enqueue } from "../server/worker/worker.ts";

export interface JobsProofResult {
  batch: string;
  jobs: number;
  effects: number;
  done: number;
  byWorker: Record<string, number>;
  maxAttempts: number;
  extraAttempts: number;
  seconds: number;
}

function startChild(databaseUrl: string, workerId: string, leaseSeconds: number): ChildProcess {
  return spawn(process.execPath, ["--import", "tsx", path.resolve("scripts/phase0-worker-child.ts")], {
    env: { ...process.env, DATABASE_URL: databaseUrl, WORKER_ID: workerId, LEASE_SECONDS: String(leaseSeconds) },
    stdio: "inherit",
  });
}

/**
 * Runs two copies of the worker against 100 queued jobs. Part way through,
 * the copy that holds the lease is stopped (cleanly or by a hard kill) so the
 * second copy takes over. Every job must leave exactly one effect.
 */
export async function runJobsProof(
  pool: Db,
  databaseUrl: string,
  options: { jobs?: number; stop: "clean" | "kill"; leaseSeconds?: number },
): Promise<JobsProofResult> {
  const jobs = options.jobs ?? 100;
  const leaseSeconds = options.leaseSeconds ?? 3;
  const batch = `proof-${Date.now()}-${options.stop}`;
  const started = Date.now();
  for (let i = 0; i < jobs; i++) {
    await enqueue(pool, `${batch}-${i}`, "phase0.effect", { batch, delayMs: 20 });
    // A second enqueue with the same key must be ignored.
    await enqueue(pool, `${batch}-${i}`, "phase0.effect", { batch, delayMs: 20 });
  }
  const a = startChild(databaseUrl, `${batch}-A`, leaseSeconds);
  const b = startChild(databaseUrl, `${batch}-B`, leaseSeconds);
  const count = async (): Promise<number> =>
    Number((await pool.query("SELECT count(*) FROM tech_crew.phase0_job_effects WHERE batch = $1", [batch])).rows[0].count);
  try {
    let stopped = false;
    const deadline = Date.now() + 120_000;
    for (;;) {
      const n = await count();
      if (!stopped && n >= jobs * 0.4) {
        const holder = (await pool.query("SELECT holder FROM tech_crew.worker_lease WHERE name = 'worker'")).rows[0]?.holder;
        (holder === `${batch}-A` ? a : b).kill(options.stop === "kill" ? "SIGKILL" : "SIGTERM");
        stopped = true;
      }
      if (n >= jobs) break;
      if (Date.now() > deadline) throw new Error(`timed out with ${n} of ${jobs} jobs done`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // Leave time for any late duplicate to show itself.
    await new Promise((resolve) => setTimeout(resolve, 1500));
  } finally {
    a.kill("SIGTERM");
    b.kill("SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const byWorker: Record<string, number> = {};
  for (const row of (await pool.query("SELECT worker, count(*) AS n FROM tech_crew.phase0_job_effects WHERE batch = $1 GROUP BY worker", [batch])).rows) {
    byWorker[String(row.worker).replace(`${batch}-`, "copy ")] = Number(row.n);
  }
  const stats = (await pool.query(
    `SELECT count(*) FILTER (WHERE status = 'done') AS done, max(attempts) AS max_attempts,
            sum(attempts - 1) AS extra FROM tech_crew.jobs WHERE job_key LIKE $1`,
    [`${batch}-%`],
  )).rows[0];
  return {
    batch,
    jobs,
    effects: await count(),
    done: Number(stats.done),
    byWorker,
    maxAttempts: Number(stats.max_attempts),
    extraAttempts: Number(stats.extra),
    seconds: Math.round((Date.now() - started) / 100) / 10,
  };
}
