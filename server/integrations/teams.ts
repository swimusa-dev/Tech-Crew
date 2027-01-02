import type { Config } from "../config.ts";
import { postForm, tokenFrom } from "./http.ts";

/** Teams calls must go only to Microsoft's Teams service, never to a URL an activity invents. */
export function isTeamsServiceUrl(serviceUrl: string): boolean {
  try {
    const url = new URL(serviceUrl);
    return url.protocol === "https:" && url.hostname === "smba.trafficmanager.net";
  } catch {
    return false;
  }
}

/** Posts a message to a Teams conversation as the app, not as a person. */
export async function sendToConversation(
  config: Config,
  serviceUrl: string,
  conversationId: string,
  text: string,
  replyToId?: string,
): Promise<number> {
  if (!isTeamsServiceUrl(serviceUrl)) throw new Error("refused: not a Teams service address");
  const t = config.teams;
  const token = await tokenFrom(
    await postForm(`https://login.microsoftonline.com/${t.tenantId}/oauth2/v2.0/token`, {
      grant_type: "client_credentials",
      client_id: t.botAppId,
      client_secret: t.botSecret,
      scope: "https://api.botframework.com/.default",
    }),
    "Teams",
  );
  const base = `${serviceUrl.replace(/\/$/, "")}/v3/conversations/${encodeURIComponent(conversationId)}/activities`;
  const res = await fetch(replyToId ? `${base}/${encodeURIComponent(replyToId)}` : base, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ type: "message", text, ...(replyToId ? { replyToId } : {}) }),
    signal: AbortSignal.timeout(30_000),
  });
  return res.status;
}
