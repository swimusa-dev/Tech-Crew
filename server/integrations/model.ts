import type { Config } from "../config.ts";
import { postForm, tokenFrom } from "./http.ts";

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
      max_tokens: 300,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`model endpoint returned HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
  const content = body.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part?.text === "string" ? part.text : "")).join("");
  }
  throw new Error("model endpoint returned no text");
}
