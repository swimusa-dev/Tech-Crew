import { app, output, type HttpRequest, type HttpResponseInit, type InvocationContext } from "@azure/functions";
import { createRemoteJWKSet } from "jose";
import { verifyTeamsRequest, type TeamsActivity } from "../verify.ts";

// Microsoft's published signing keys for messages sent to Teams apps.
const keys = createRemoteJWKSet(new URL("https://login.botframework.com/v1/.well-known/keys"));
const queue = output.storageQueue({ queueName: "teams-inbound", connection: "AzureWebJobsStorage" });

/** Teams calls this address. A valid message goes on the queue and gets HTTP 202. */
app.http("messages", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "messages",
  extraOutputs: [queue],
  handler: async (request: HttpRequest, context: InvocationContext): Promise<HttpResponseInit> => {
    const raw = await request.text();
    let activity: TeamsActivity;
    try {
      activity = JSON.parse(raw) as TeamsActivity;
    } catch {
      return { status: 400 };
    }
    const verdict = await verifyTeamsRequest(request.headers.get("authorization") ?? undefined, activity, {
      botAppId: process.env.TEAMS_BOT_APP_ID ?? "",
      tenantId: process.env.TEAMS_TENANT_ID ?? "",
      keys,
    });
    if (!verdict.ok) {
      context.warn(`rejected a request: ${verdict.reason}`); // reason only, never the message
      return { status: verdict.reason === "wrong tenant" ? 403 : 401 };
    }
    context.extraOutputs.set(queue, raw);
    return { status: 202 };
  },
});
