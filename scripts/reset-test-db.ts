// Empties the test database before the browser tests, so they never see rows left by other tests.
import pg from "pg";

const url = process.env.DATABASE_URL ?? "";
if (!/techcrew_test/.test(url)) throw new Error("refused: this script only resets the techcrew_test database");
const pool = new pg.Pool({ connectionString: url });
await pool.query("DROP SCHEMA IF EXISTS tech_crew CASCADE");
await pool.end();
