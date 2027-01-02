import type { Config } from "../config.ts";
import { replyText } from "../../core/model-reply.ts";
import { postForm, tokenFrom } from "./http.ts";

const MAX_TOKENS = 2000;

/** Calls a Databricks model endpoint with the app's own identity. No separate key. */
export async function chat(config: Config, system: string, user: string, timeoutMs = 30_000): Promise<string> {
  const m = config.model;
  const token = await tokenFrom(
    await postForm(`${m.host}/oidc/v1/token`, { grant_type: "client_credentials", scope: "all-apis" }, [m.clientId, m.clientSecret]),
    "Databricks",
  );
  const res = await fetch(`${m.host}/serving-endpoints/${encodeURIComponent(m.endpoint)}/invocations`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      // No temperature: the hosted Claude Haiku 5.5 endpoint rejects that setting (found in Phase 0).
      // The limit covers the model's own reasoning as well as the answer, so it is set well above
      // the answer's size. At 300, one Phase 0 reply that reasoned first came back as broken JSON.
      max_tokens: MAX_TOKENS,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`model endpoint returned HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: { finish_reason?: unknown; message?: { content?: unknown } }[] };
  const choice = body.choices?.[0];
  if (choice?.finish_reason === "length") throw new Error(`model reply was cut off at the ${MAX_TOKENS} token limit`);
  const text = replyText(choice?.message?.content);
  if (text !== null) return text;
  throw new Error("model endpoint returned no text");
}
