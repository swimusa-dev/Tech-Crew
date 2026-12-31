import { createHash } from "node:crypto";
import type { Config } from "../config.ts";
import { postForm, tokenFrom } from "./http.ts";

export interface Download {
  path: string;
  status: number;
  contentType: string;
  bytes: number;
  sha256: string;
}

/** Read-only NinjaOne client. The desk never changes a device or a ticket there. */
export async function ninjaDownload(config: Config, paths: string[]): Promise<Download[]> {
  const n = config.ninjaone;
  const token = await tokenFrom(
    await postForm(`${n.baseUrl}/ws/oauth/token`, {
      grant_type: "client_credentials",
      client_id: n.clientId,
      client_secret: n.clientSecret,
      scope: "monitoring",
    }),
    "NinjaOne",
  );
  const results: Download[] = [];
  for (const path of paths) {
    if (!path.startsWith("/")) throw new Error("NinjaOne paths must start with /");
    const res = await fetch(`${n.baseUrl}${path}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(60_000),
    });
    const data = Buffer.from(await res.arrayBuffer());
    results.push({
      path,
      status: res.status,
      contentType: res.headers.get("content-type") ?? "",
      bytes: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
    });
  }
  return results;
}
