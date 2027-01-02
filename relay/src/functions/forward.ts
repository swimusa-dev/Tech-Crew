import { createHmac } from "node:crypto";
import { app, type InvocationContext } from "@azure/functions";

/** Gets a Databricks token for the relay's service principal. */
async function databricksToken(): Promise<string> {
  const host = (process.env.DATABRICKS_HOST ?? "").replace(/\/$/, "");
  const basic = Buffer.from(`${process.env.RELAY_SP_CLIENT_ID}:${process.env.RELAY_SP_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`${host}/oidc/v1/token`, {
    method: "POST",
    headers: { authorization: `Basic ${basic}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "all-apis" }),
  });
  if (!res.ok) throw new Error(`Databricks sign-in failed with HTTP ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

/**
 * Passes each queued Teams message to the app. A failure throws, so the queue
 * retries it. A message the app cannot take is kept in the poison queue, not lost.
 */
app.storageQueue("forward", {
  queueName: "teams-inbound",
  connection: "AzureWebJobsStorage",
  handler: async (item: unknown, context: InvocationContext): Promise<void> => {
    const body = typeof item === "string" ? item : JSON.stringify(item);
    const timestamp = String(Date.now());
    const signature = createHmac("sha256", process.env.RELAY_HMAC_SECRET ?? "").update(`${timestamp}.${body}`).digest("hex");
    const url = `${(process.env.TECH_CREW_APP_URL ?? "").replace(/\/$/, "")}/api/teams/inbound`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await databricksToken()}`,
        "content-type": "application/json",
        "x-relay-timestamp": timestamp,
        "x-relay-signature": signature,
      },
      body,
      redirect: "manual",
    });
    if (res.status !== 200) throw new Error(`the app answered HTTP ${res.status}`);
    context.log("passed one Teams message to the app");
  },
});
