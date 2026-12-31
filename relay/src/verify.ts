import { jwtVerify, type JWTVerifyGetKey } from "jose";

export interface TeamsActivity {
  type?: string;
  serviceUrl?: string;
  channelId?: string;
  conversation?: { id?: string; tenantId?: string };
  channelData?: { tenant?: { id?: string } };
}

export type Verdict = { ok: true } | { ok: false; reason: string };

/**
 * Accepts only messages Microsoft signed for this app, from Swim USA's
 * Microsoft tenant. Anything else is rejected before it reaches the queue.
 */
export async function verifyTeamsRequest(
  authorization: string | undefined,
  activity: TeamsActivity,
  options: { botAppId: string; tenantId: string; keys: JWTVerifyGetKey },
): Promise<Verdict> {
  if (!options.botAppId || !options.tenantId) return { ok: false, reason: "relay is not configured" };
  const match = /^Bearer (.+)$/i.exec(authorization ?? "");
  if (!match?.[1]) return { ok: false, reason: "missing token" };
  let serviceUrlClaim: unknown;
  try {
    const { payload } = await jwtVerify(match[1], options.keys, {
      issuer: "https://api.botframework.com",
      audience: options.botAppId,
      clockTolerance: 300,
      algorithms: ["RS256", "RS384", "RS512"],
    });
    serviceUrlClaim = payload.serviceurl ?? payload.serviceUrl;
  } catch {
    return { ok: false, reason: "invalid token" };
  }
  if (typeof serviceUrlClaim !== "string" || serviceUrlClaim !== activity.serviceUrl) {
    return { ok: false, reason: "token does not match the message" };
  }
  if (activity.channelId !== "msteams") return { ok: false, reason: "not a Teams message" };
  const tenant = activity.conversation?.tenantId ?? activity.channelData?.tenant?.id;
  if (tenant !== options.tenantId) return { ok: false, reason: "wrong tenant" };
  return { ok: true };
}
