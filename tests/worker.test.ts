import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runJobsProof } from "../scripts/phase0-jobs-lib.ts";
import { migrate } from "../server/migrate.ts";
import { enqueue, Worker } from "../server/worker/worker.ts";
import { freshPool, TEST_DB } from "./helpers.ts";

let pool: pg.Pool;
beforeAll(async () => {
  pool = await freshPool();
});
afterAll(async () => {
  await pool.end();
});

describe("migrations", () => {
  it("are applied once and are safe to run again", async () => {
    expect(await migrate(pool)).toEqual([]);
  });
});

describe("Phase 0 check: two copies, 100 jobs, each exactly once", () => {
  it("holds when the lease holder stops cleanly part way through", async () => {
    const r = await runJobsProof(pool, TEST_DB, { stop: "clean" });
    expect(r.effects).toBe(100);
    expect(r.done).toBe(100);
    expect(r.maxAttempts).toBe(1);
    expect(Object.keys(r.byWorker)).toHaveLength(2);
  });
  it("holds when the lease holder is killed part way through", async () => {
    const r = await runJobsProof(pool, TEST_DB, { stop: "kill" });
    expect(r.effects).toBe(100);
    expect(r.done).toBe(100);
    expect(Object.keys(r.byWorker)).toHaveLength(2);
  });
});

describe("worker rules", () => {
  it("ignores a second enqueue with the same key", async () => {
    expect(await enqueue(pool, "dup-1", "noop")).toBe(true);
    expect(await enqueue(pool, "dup-1", "noop")).toBe(false);
    await pool.query("DELETE FROM tech_crew.jobs WHERE job_key = 'dup-1'");
  });

  it("only one of two workers holds the lease at a time", async () => {
    const seen: string[] = [];
    const make = (id: string) =>
      new Worker({ pool, workerId: id, pollMs: 20, handlers: { tick: async () => void seen.push(id) } });
    const a = make("lease-a");
    const b = make("lease-b");
    for (let i = 0; i < 20; i++) await enqueue(pool, `lease-${i}`, "tick");
    a.start();
    b.start();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await a.stop();
    await b.stop();
    expect(seen).toHaveLength(20);
    expect(new Set(seen).size).toBe(1);
  });

  it("retries a failing job, rolls its work back, and moves it to the failed list after five tries", async () => {
    await enqueue(pool, "bad-1", "bad");
    const worker = new Worker({
      pool,
      workerId: "retry-w",
      pollMs: 10,
      handlers: {
        bad: async (tx, job) => {
          await tx.query("INSERT INTO tech_crew.phase0_job_effects (job_key, batch, worker) VALUES ($1, 'bad', 'retry-w')", [job.job_key]);
          throw new Error("boom");
        },
      },
    });
    worker.start();
    for (let i = 0; i < 100; i++) {
      await pool.query("UPDATE tech_crew.jobs SET run_at = now() WHERE job_key = 'bad-1' AND status = 'queued'");
      const row = (await pool.query("SELECT status FROM tech_crew.jobs WHERE job_key = 'bad-1'")).rows[0];
      if (row.status === "failed") break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await worker.stop();
    const job = (await pool.query("SELECT status, attempts, last_error FROM tech_crew.jobs WHERE job_key = 'bad-1'")).rows[0];
    expect(job).toEqual({ status: "failed", attempts: 5, last_error: "boom" });
    const effects = await pool.query("SELECT 1 FROM tech_crew.phase0_job_effects WHERE job_key = 'bad-1'");
    expect(effects.rowCount).toBe(0);
  });
});
