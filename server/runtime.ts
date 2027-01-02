import { randomUUID } from "node:crypto";
import os from "node:os";
import type { Db } from "./db.ts";
import { migrate } from "./migrate.ts";
import { phase0EffectHandler, Worker } from "./worker/worker.ts";

/** Runs migrations, then starts the background worker inside the app process. */
export async function startRuntime(pool: Db): Promise<Worker> {
  const applied = await migrate(pool);
  if (applied.length > 0) console.log(`applied migrations: ${applied.join(", ")}`);
  const worker = new Worker({
    pool,
    workerId: `${os.hostname()}-${randomUUID().slice(0, 8)}`,
    handlers: { "phase0.effect": phase0EffectHandler },
    log: (message) => console.log(message),
  });
  worker.start();
  const stop = (): void => {
    void worker.stop(15_000).finally(() => process.exit(0));
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  return worker;
}
