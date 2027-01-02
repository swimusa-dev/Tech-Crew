// Local entry point: plain Express and local Postgres, no Databricks.
import path from "node:path";
import express from "express";
import pg from "pg";
import { createApi } from "./app.ts";
import { loadConfig } from "./config.ts";
import { startRuntime } from "./runtime.ts";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://techcrew:techcrew@localhost:5432/techcrew_dev" });
await startRuntime(pool);
const app = express();
app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api", createApi(pool, loadConfig()));
const dist = path.resolve("client/dist");
app.use(express.static(dist));
app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
const port = Number(process.env.PORT ?? 8000);
app.listen(port, () => console.log(`Swim USA Tech Crew (local) on http://localhost:${port}`));
