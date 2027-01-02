import { replyShape } from "../../core/model-reply.ts";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "../db.ts";
import { parseTriageOutput, triageSystemPrompt } from "../../core/triage-output.ts";
import { missing, type Config } from "../config.ts";
import { Graph } from "../integrations/graph.ts";
import { chat } from "../integrations/model.ts";
import { ninjaDownload } from "../integrations/ninjaone.ts";
import { sendToConversation } from "../integrations/teams.ts";
import { enqueue } from "../worker/worker.ts";

export type Status = "pass" | "fail" | "blocked";
export interface Outcome {
  status: Status;
  summary: string;
  detail?: Record<string, unknown>;
}
export interface CheckContext {
  pool: Db;
  config: Config;
  user: string;
}
export interface Check {
  id: string;
  title: string;
  needs: (config: Config) => string[];
  run: (ctx: CheckContext) => Promise<Outcome>;
}

const blocked = (names: string[]): Outcome => ({ status: "blocked", summary: `Waiting on settings: ${names.join(", ")}` });
const graphNeeds = (c: Config) =>
  missing({
    GRAPH_TENANT_ID: c.graph.tenantId,
    GRAPH_CLIENT_ID: c.graph.clientId,
    GRAPH_CLIENT_SECRET: c.graph.clientSecret,
    TEST_MAILBOX_A: c.graph.mailboxA,
    TEST_MAILBOX_B: c.graph.mailboxB,
    EMAIL_ALLOW_LIST: c.emailAllowList.join(","),
  });
const teamsNeeds = (c: Config) =>
  missing({ GRAPH_TENANT_ID: c.teams.tenantId, TEAMS_BOT_APP_ID: c.teams.botAppId, TEAMS_BOT_SECRET: c.teams.botSecret, RELAY_HMAC_SECRET: c.teams.relaySecret });

export const CHECKS: Check[] = [
  {
    id: "app-lakebase",
    title: "The sample app deploys, signs in a Swim USA user, and reads and writes Lakebase",
    needs: () => [],
    async run({ pool, user, config }) {
      const body = `Phase 0 write at ${new Date().toISOString()}`;
      const written = await pool.query("INSERT INTO tech_crew.phase0_notes (body, created_by) VALUES ($1, $2) RETURNING id", [body, user]);
      const read = await pool.query("SELECT body, created_by FROM tech_crew.phase0_notes WHERE id = $1", [written.rows[0].id]);
      const version = (await pool.query("SELECT version()")).rows[0].version as string;
      const signedIn = user.toLowerCase().endsWith("@swimusa.com");
      const deployed = config.environment !== "local";
      const ok = read.rows[0]?.body === body && signedIn && deployed;
      return {
        status: ok ? "pass" : "fail",
        summary: ok
          ? `Signed in as ${user}, wrote and read row ${written.rows[0].id}`
          : !deployed
            ? "Database read and write work, but this copy is running locally, not on Databricks"
            : !signedIn
              ? `Signed-in user ${user} is not a Swim USA account`
              : "The row read back did not match the row written",
        detail: { environment: config.environment, database: version.split(" on ")[0], rowId: written.rows[0].id },
      };
    },
  },
  {
    id: "mailboxes",
    title: "The app's identity reads and sends from both test mailboxes, and is refused on any other mailbox",
    needs: (c) => [...graphNeeds(c), ...missing({ DENIED_MAILBOX: c.graph.deniedMailbox })],
    async run({ config }) {
      const graph = new Graph(config);
      const { mailboxA: a, mailboxB: b, deniedMailbox } = config.graph;
      const stamp = Date.now();
      const readA = await graph.canReadInbox(a);
      const readB = await graph.canReadInbox(b);
      const sendAB = await graph.send(a, b, `Tech Crew Phase 0 A to B ${stamp}`);
      const sendBA = await graph.send(b, a, `Tech Crew Phase 0 B to A ${stamp}`);
      const arrivedB = (await graph.waitForSubject(b, `Tech Crew Phase 0 A to B ${stamp}`)) !== null;
      const arrivedA = (await graph.waitForSubject(a, `Tech Crew Phase 0 B to A ${stamp}`)) !== null;
      const denied = await graph.probeDenied(deniedMailbox);
      const allowedOk = readA === 200 && readB === 200 && sendAB === 202 && sendBA === 202 && arrivedA && arrivedB;
      const refusedOk = denied.read === 403 && denied.write === 403;
      return {
        status: allowedOk && refusedOk ? "pass" : "fail",
        summary: !allowedOk
          ? "Reading or sending failed on a test mailbox"
          : !refusedOk
            ? "The app was NOT refused on the other mailbox. Its access is too wide"
            : "Read and sent from both test mailboxes, and was refused (HTTP 403) on the other mailbox",
        detail: { readA, readB, sendAB, sendBA, arrivedA, arrivedB, deniedRead: denied.read, deniedWrite: denied.write },
      };
    },
  },
  {
    id: "large-attachment",
    title: "A 20 MB file sends from a shared mailbox and arrives intact",
    needs: graphNeeds,
    async run({ config }) {
      const graph = new Graph(config);
      const size = 20 * 1024 * 1024;
      // TEST_MAILBOX_B is the shared mailbox.
      const result = await graph.largeAttachmentRoundTrip(config.graph.mailboxB, config.graph.mailboxA, size, `Tech Crew Phase 0 20 MB ${Date.now()}`);
      const ok = result.step === "done" && result.receivedHash === result.sentHash && result.receivedBytes === size;
      return {
        status: ok ? "pass" : "fail",
        summary: ok ? "20 MB file arrived with a matching SHA-256 hash" : `Failed at step: ${result.step} (HTTP ${result.status})`,
        detail: result,
      };
    },
  },
  {
    id: "teams-relay",
    title: "A Teams message reaches the Databricks App through the relay, and the app replies in the same chat",
    needs: teamsNeeds,
    async run({ pool }) {
      // The proof is recorded when a real message arrives. This run reports the latest one.
      const last = await pool.query(
        "SELECT status, summary, run_at FROM tech_crew.phase0_results WHERE check_id = 'teams-relay' AND run_by = 'relay' ORDER BY id DESC LIMIT 1",
      );
      const row = last.rows[0];
      if (!row) return { status: "fail", summary: "No Teams message has arrived yet. Send one to the app in Teams, then run this again" };
      return { status: row.status, summary: `${row.summary} (${new Date(row.run_at).toISOString()})` };
    },
  },
  {
    id: "teams-alert",
    title: "The app posts a test alert to a group chat without a person's account",
    needs: teamsNeeds,
    async run({ pool, config }) {
      const chat = await pool.query(
        "SELECT conversation_id, service_url FROM tech_crew.teams_conversations WHERE conversation_type = 'groupChat' ORDER BY last_seen DESC LIMIT 1",
      );
      const row = chat.rows[0];
      if (!row) return { status: "fail", summary: "The app is not in a group chat yet. Add it to the test chat, then run this again" };
      const status = await sendToConversation(config, row.service_url, row.conversation_id, "Swim USA Tech Crew test alert. No action is needed.");
      const ok = status >= 200 && status < 300;
      return { status: ok ? "pass" : "fail", summary: ok ? "Test alert posted to the group chat as the app" : `Teams refused the post (HTTP ${status})`, detail: { status } };
    },
  },
  {
    id: "ninjaone",
    title: "One NinjaOne Docs article and one ticket attachment download through the API",
    needs: (c) =>
      missing({
        NINJAONE_BASE_URL: c.ninjaone.baseUrl,
        NINJAONE_CLIENT_ID: c.ninjaone.clientId,
        NINJAONE_CLIENT_SECRET: c.ninjaone.clientSecret,
        NINJAONE_ARTICLE_PATH: c.ninjaone.articlePath,
        NINJAONE_ATTACHMENT_PATH: c.ninjaone.attachmentPath,
      }),
    async run({ config }) {
      const [article, attachment] = await ninjaDownload(config, [config.ninjaone.articlePath, config.ninjaone.attachmentPath]);
      const good = (d?: { status: number; bytes: number }) => d !== undefined && d.status === 200 && d.bytes > 0;
      const ok = good(article) && good(attachment);
      return {
        status: ok ? "pass" : "fail",
        summary: ok
          ? "Article and attachment both downloaded"
          : `Article ${good(article) ? "downloaded" : `failed (HTTP ${article?.status})`}, attachment ${good(attachment) ? "downloaded" : `failed (HTTP ${attachment?.status})`}. Record the fallback for what failed`,
        detail: { article, attachment },
      };
    },
  },
  {
    id: "model-json",
    title: "A model endpoint in East US returns valid JSON for ten sample emails",
    needs: (c) => missing({ DATABRICKS_HOST: c.model.host.replace(/^https:\/\/$/, ""), DATABRICKS_CLIENT_ID: c.model.clientId, DATABRICKS_CLIENT_SECRET: c.model.clientSecret, MODEL_ENDPOINT_NAME: c.model.endpoint }),
    async run({ config }) {
      const samples = JSON.parse(await readFile(path.resolve(process.cwd(), "samples/emails/phase0-samples.json"), "utf8")) as { id: string; subject: string; body: string }[];
      const system = triageSystemPrompt();
      const rows: Record<string, unknown>[] = [];
      for (const sample of samples) {
        const started = Date.now();
        try {
          const reply = await chat(config, system, `Subject: ${sample.subject}\n\n${sample.body}`);
          const parsed = parseTriageOutput(reply);
          // A bad reply is described by its shape only. Its words are never stored.
          rows.push({ id: sample.id, ms: Date.now() - started, ...(parsed.ok ? { valid: true, ...parsed.value } : { valid: false, error: parsed.error, shape: replyShape(reply) }) });
        } catch (err) {
          rows.push({ id: sample.id, ms: Date.now() - started, valid: false, error: (err as Error).message });
        }
      }
      const valid = rows.filter((r) => r.valid === true).length;
      return {
        status: valid === samples.length ? "pass" : "fail",
        summary: `${valid} of ${samples.length} replies were valid JSON with allowed values (endpoint ${config.model.endpoint})`,
        detail: { endpoint: config.model.endpoint, rows },
      };
    },
  },
  {
    id: "jobs-exactly-once",
    title: "Two running copies of the app process 100 queued jobs, each exactly once",
    needs: () => [],
    async run({ pool }) {
      const batch = `app-${Date.now()}`;
      for (let i = 0; i < 100; i++) await enqueue(pool, `${batch}-${i}`, "phase0.effect", { batch, delayMs: 100 });
      const deadline = Date.now() + 90_000;
      let effects = 0;
      while (Date.now() < deadline) {
        effects = Number((await pool.query("SELECT count(*) FROM tech_crew.phase0_job_effects WHERE batch = $1", [batch])).rows[0].count);
        if (effects >= 100) break;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      const stats = (await pool.query(
        "SELECT count(*) FILTER (WHERE status = 'done') AS done, max(attempts) AS max_attempts FROM tech_crew.jobs WHERE job_key LIKE $1",
        [`${batch}-%`],
      )).rows[0];
      const copies = Number((await pool.query("SELECT count(*) FROM tech_crew.app_instances WHERE last_seen > now() - interval '45 seconds'")).rows[0].count);
      const workers = (await pool.query("SELECT worker, count(*) AS n FROM tech_crew.phase0_job_effects WHERE batch = $1 GROUP BY worker", [batch])).rows;
      const once = effects === 100 && Number(stats.done) === 100;
      return {
        status: once && copies >= 2 ? "pass" : "fail",
        summary: !once
          ? `Only ${effects} of 100 jobs finished`
          : copies >= 2
            ? `100 jobs, 100 effects, no duplicates, with ${copies} copies of the app running`
            : "100 jobs ran exactly once, but only one copy of the app was running. Run this again with two instances or during a deployment",
        detail: { batch, effects, done: Number(stats.done), maxAttempts: Number(stats.max_attempts), copiesRunning: copies, workers },
      };
    },
  },
];

export async function runCheck(check: Check, ctx: CheckContext): Promise<Outcome> {
  const needs = check.needs(ctx.config);
  let outcome: Outcome;
  if (needs.length > 0) outcome = blocked(needs);
  else {
    try {
      outcome = await check.run(ctx);
    } catch (err) {
      outcome = { status: "fail", summary: (err as Error).message };
    }
  }
  await ctx.pool.query("INSERT INTO tech_crew.phase0_results (check_id, status, summary, detail, run_by) VALUES ($1, $2, $3, $4, $5)", [
    check.id, outcome.status, outcome.summary, JSON.stringify(outcome.detail ?? {}), ctx.user,
  ]);
  return outcome;
}
