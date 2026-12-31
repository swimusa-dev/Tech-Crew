import pg from "pg";
import { migrate } from "../server/migrate.ts";

export const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://techcrew:techcrew@localhost:5432/techcrew_test";

/** A clean test database with all migrations applied. */
export async function freshPool(): Promise<pg.Pool> {
  const pool = new pg.Pool({ connectionString: TEST_DB });
  await pool.query("DROP SCHEMA IF EXISTS tech_crew CASCADE");
  await migrate(pool);
  return pool;
}
