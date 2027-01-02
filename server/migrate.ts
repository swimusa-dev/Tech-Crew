import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "./db.ts";

/**
 * Applies plain SQL migrations from the repository, in file name order.
 * Each file runs once, inside its own transaction. An advisory lock stops two
 * copies of the app from migrating at the same time.
 */
export async function migrate(pool: Db, dir = path.resolve(process.cwd(), "migrations")): Promise<string[]> {
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query("SELECT pg_advisory_lock(727001)");
    await client.query("CREATE SCHEMA IF NOT EXISTS tech_crew");
    await client.query(
      "CREATE TABLE IF NOT EXISTS tech_crew.schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("SELECT name FROM tech_crew.schema_migrations")).rows.map((r) => r.name),
    );
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await readFile(path.join(dir, file), "utf8");
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO tech_crew.schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        applied.push(file);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(727001)").catch(() => undefined);
    client.release();
  }
  return applied;
}
