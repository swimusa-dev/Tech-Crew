import type { Server } from "node:http";
import express from "express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signRelayBody } from "../core/relay-signature.ts";
import { createApi } from "../server/app.ts";
import { loadConfig } from "../server/config.ts";
import { freshPool } from "./helpers.ts";

let pool: pg.Pool;
let server: Server;
let base = "";
const TENANT = "11111111-1111-1111-1111-111111111111";

beforeAll(async () => {
  pool = await freshPool();
  const config = loadConfig();
  config.environment = "test";
  config.operators = ["operator@swimusa.com"];
  config.teams = { tenantId: TENANT, botAppId: "", botSecret: "", relaySecret: "relay-secret" };
  const app = express();
  app.use("/api", createApi(pool, config));
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

const as = (email: string) => ({ "x-forwarded-email": email });

describe("sign-in and roles", () => {
  it("refuses a request with no signed-in user", async () => {
    expect((await fetch(`${base}/api/me`)).status).toBe(401);
    expect((await fetch(`${base}/api/phase0`)).status).toBe(401);
  });
  it("reports the signed-in user", async () => {
    const me = await (await fetch(`${base}/api/me`, { headers: as("Tech@swimusa.com") })).json();
    expect(me).toEqual({ email: "tech@swimusa.com", operator: false, environment: "test" });
  });
  it("refuses to run a check for someone who is not an operator, even by calling the API directly", async () => {
    const res = await fetch(`${base}/api/phase0/app-lakebase/run`, { method: "POST", headers: as("tech@swimusa.com") });
    expect(res.status).toBe(403);
    expect((await pool.query("SELECT 1 FROM tech_crew.phase0_results")).rowCount).toBe(0);
  });
});

describe("Phase 0 checks through the API", () => {
  it("lists all eight checks", async () => {
    const body = (await (await fetch(`${base}/api/phase0`, { headers: as("tech@swimusa.com") })).json()) as { checks: { id: string }[] };
    expect(body.checks.map((c) => c.id)).toEqual([
      "app-lakebase", "mailboxes", "large-attachment", "teams-relay", "teams-alert", "ninjaone", "model-json", "jobs-exactly-once",
    ]);
  });
  it("writes and reads the database as the signed-in Swim USA user", async () => {
    const res = await fetch(`${base}/api/phase0/app-lakebase/run`, { method: "POST", headers: as("operator@swimusa.com") });
    const body = (await res.json()) as { status: string; summary: string };
    expect(body.status).toBe("pass");
    expect(body.summary).toContain("operator@swimusa.com");
  });
  it("reports a check as waiting on setup, and names the settings, when they are missing", async () => {
    const res = await fetch(`${base}/api/phase0/mailboxes/run`, { method: "POST", headers: as("operator@swimusa.com") });
    const body = (await res.json()) as { status: string; summary: string };
    expect(body.status).toBe("blocked");
    expect(body.summary).toContain("GRAPH_CLIENT_SECRET");
  });
});

describe("messages from the chat relay", () => {
  const activity = (tenant: string, serviceUrl = "https://smba.trafficmanager.net/amer/") =>
    JSON.stringify({ type: "conversationUpdate", serviceUrl, conversation: { id: "19:abc@thread.v2", conversationType: "groupChat", tenantId: tenant } });
  const post = (body: string, secret: string, ts = String(Date.now())) =>
    fetch(`${base}/api/teams/inbound`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-relay-timestamp": ts, "x-relay-signature": signRelayBody(secret, ts, body) },
      body,
    });

  it("rejects a message with a missing or wrong signature", async () => {
    expect((await fetch(`${base}/api/teams/inbound`, { method: "POST", body: activity(TENANT) })).status).toBe(401);
    expect((await post(activity(TENANT), "wrong-secret")).status).toBe(401);
  });
  it("rejects a message from another Microsoft tenant or with a non-Teams reply address", async () => {
    expect((await post(activity("22222222-2222-2222-2222-222222222222"), "relay-secret")).status).toBe(403);
    expect((await post(activity(TENANT, "https://evil.example/"), "relay-secret")).status).toBe(403);
    expect((await pool.query("SELECT 1 FROM tech_crew.teams_conversations")).rowCount).toBe(0);
  });
  it("stores the conversation for a signed message from Swim USA's tenant", async () => {
    expect((await post(activity(TENANT), "relay-secret")).status).toBe(200);
    const rows = (await pool.query("SELECT conversation_type FROM tech_crew.teams_conversations")).rows;
    expect(rows).toEqual([{ conversation_type: "groupChat" }]);
  });
});
