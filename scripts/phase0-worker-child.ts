// One copy of the worker, started by the Phase 0 jobs proof and its test.
import pg from "pg";
import { phase0EffectHandler, Worker } from "../server/worker/worker.ts";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
const worker = new Worker({
  pool,
  workerId: process.env.WORKER_ID ?? `worker-${process.pid}`,
  handlers: { "phase0.effect": phase0EffectHandler },
  leaseSeconds: Number(process.env.LEASE_SECONDS ?? 60),
  pollMs: 100,
});
worker.start();
process.on("SIGTERM", () => {
  void worker.stop().then(() => pool.end()).then(() => process.exit(0));
});
