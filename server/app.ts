import express, { type NextFunction, type Request, type Response, type Router } from "express";
import type { Db } from "./db.ts";
import { verifyRelaySignature } from "../core/relay-signature.ts";
import type { Config } from "./config.ts";
import { isTeamsServiceUrl, sendToConversation } from "./integrations/teams.ts";
import { CHECKS, runCheck } from "./phase0/checks.ts";

/** Databricks Apps signs the user in and passes the email in this header. */
export function signedInEmail(req: Request, config: Config): string | null {
  const header = req.header("x-forwarded-email");
  if (header) return header.toLowerCase();
  // Only the local environment may name a user without Databricks in front.
  if (config.environment === "local" && process.env.LOCAL_USER) return process.env.LOCAL_USER.toLowerCase();
  return null;
}

interface TeamsActivity {
  type?: string;
  id?: string;
  text?: string;
  serviceUrl?: string;
  conversation?: { id?: string; conversationType?: string; tenantId?: string };
  channelData?: { tenant?: { id?: string } };
}

/**
 * The desk's API as a plain Express router. It takes a pg pool and a config,
 * so it runs the same under AppKit on Databricks and under local Postgres.
 */
export function createApi(pool: Db, config: Config): Router {
  const api = express.Router();

  // The relay signs the exact bytes, so this route reads the raw body.
  api.post("/teams/inbound", express.text({ type: "*/*", limit: "1mb" }), async (req, res) => {
    const raw = typeof req.body === "string" ? req.body : "";
    if (!verifyRelaySignature(config.teams.relaySecret, req.header("x-relay-timestamp"), raw, req.header("x-relay-signature"))) {
      res.status(401).json({ error: "bad relay signature" });
      return;
    }
    let activity: TeamsActivity;
    try {
      activity = JSON.parse(raw) as TeamsActivity;
    } catch {
      res.status(400).json({ error: "not JSON" });
      return;
    }
    const tenant = activity.conversation?.tenantId ?? activity.channelData?.tenant?.id ?? "";
    const conversationId = activity.conversation?.id ?? "";
    const serviceUrl = activity.serviceUrl ?? "";
    if (tenant !== config.teams.tenantId || !conversationId || !isTeamsServiceUrl(serviceUrl)) {
      res.status(403).json({ error: "not from Swim USA's Teams" });
      return;
    }
    await pool.query(
      `INSERT INTO tech_crew.teams_conversations (conversation_id, conversation_type, service_url, tenant_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (conversation_id) DO UPDATE SET service_url = EXCLUDED.service_url, last_seen = now()`,
      [conversationId, activity.conversation?.conversationType ?? "personal", serviceUrl, tenant],
    );
    if (activity.type === "message") {
      let status = 0;
      let error = "";
      try {
        status = await sendToConversation(config, serviceUrl, conversationId, "Swim USA Tech Crew received your message. This is a Phase 0 test reply.", activity.id);
      } catch (err) {
        error = (err as Error).message;
      }
      const ok = status >= 200 && status < 300;
      await pool.query("INSERT INTO tech_crew.phase0_results (check_id, status, summary, detail, run_by) VALUES ('teams-relay', $1, $2, $3, 'relay')", [
        ok ? "pass" : "fail",
        ok ? "A Teams message arrived through the relay and the app replied in the same chat" : `A Teams message arrived, but the reply failed (${error || `HTTP ${status}`})`,
        JSON.stringify({ conversationType: activity.conversation?.conversationType ?? "personal", replyStatus: status }),
      ]);
    }
    res.json({ ok: true });
  });

  api.use(express.json({ limit: "100kb" }));

  api.use((req: Request, res: Response, next: NextFunction) => {
    const email = signedInEmail(req, config);
    if (!email) {
      res.status(401).json({ error: "not signed in" });
      return;
    }
    res.locals.email = email;
    next();
  });

  api.get("/me", (_req, res) => {
    const email = res.locals.email as string;
    res.json({ email, operator: config.operators.includes(email), environment: config.environment });
  });

  api.get("/phase0", async (_req, res) => {
    const latest = await pool.query(
      `SELECT DISTINCT ON (check_id) check_id, status, summary, detail, run_by, run_at
       FROM tech_crew.phase0_results ORDER BY check_id, id DESC`,
    );
    const byId = new Map(latest.rows.map((r) => [r.check_id as string, r]));
    res.json({
      checks: CHECKS.map((c) => ({ id: c.id, title: c.title, needs: c.needs(config), latest: byId.get(c.id) ?? null })),
    });
  });

  // The server checks the operator list on every run. Hiding the button is not enough.
  api.post("/phase0/:id/run", async (req, res) => {
    const email = res.locals.email as string;
    if (!config.operators.includes(email)) {
      res.status(403).json({ error: "only Phase 0 operators can run checks" });
      return;
    }
    const check = CHECKS.find((c) => c.id === req.params.id);
    if (!check) {
      res.status(404).json({ error: "unknown check" });
      return;
    }
    res.json(await runCheck(check, { pool, config, user: email }));
  });

  api.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    // Message only. Request bodies never go to logs.
    console.error(`api error: ${err.message}`);
    res.status(500).json({ error: "server error" });
  });

  return api;
}
