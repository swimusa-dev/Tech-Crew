import { createHmac, timingSafeEqual } from "node:crypto";

/** Signature the chat relay adds to each message it passes to the app. */
export function signRelayBody(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function verifyRelaySignature(
  secret: string,
  timestamp: string | undefined,
  body: string,
  signature: string | undefined,
  nowMs: number = Date.now(),
  maxAgeMs = 5 * 60_000,
): boolean {
  if (!secret || !timestamp || !signature) return false;
  const sent = Number(timestamp);
  if (!Number.isFinite(sent) || Math.abs(nowMs - sent) > maxAgeMs) return false;
  const expected = Buffer.from(signRelayBody(secret, timestamp, body), "hex");
  const given = Buffer.from(signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}
