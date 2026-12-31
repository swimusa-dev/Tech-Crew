// Phase 0 check 8, run by hand: npm run phase0:jobs
import pg from "pg";
import { migrate } from "../server/migrate.ts";
import { runJobsProof } from "./phase0-jobs-lib.ts";

const databaseUrl = process.env.DATABASE_URL ?? "postgres://techcrew:techcrew@localhost:5432/techcrew_dev";
const pool = new pg.Pool({ connectionString: databaseUrl });
await migrate(pool);
let ok = true;
for (const stop of ["clean", "kill"] as const) {
  const result = await runJobsProof(pool, databaseUrl, { stop });
  const pass = result.effects === result.jobs && result.done === result.jobs && Object.keys(result.byWorker).length === 2;
  ok &&= pass;
  console.log(`${pass ? "PASS" : "FAIL"} (${stop} stop of the lease holder)`, JSON.stringify(result));
}
await pool.end();
process.exit(ok ? 0 : 1);
