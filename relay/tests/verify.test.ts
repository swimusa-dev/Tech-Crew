import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { verifyTeamsRequest, type TeamsActivity } from "../src/verify.ts";

const BOT = "bot-app-id";
const TENANT = "swim-usa-tenant";
const SERVICE = "https://smba.trafficmanager.net/amer/";
const activity: TeamsActivity = { type: "message", channelId: "msteams", serviceUrl: SERVICE, conversation: { id: "c1", tenantId: TENANT } };

let sign: (claims?: Record<string, unknown>, opts?: { iss?: string; aud?: string; exp?: string; otherKey?: boolean }) => Promise<string>;
let keys: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const real = await generateKeyPair("RS256");
  const other = await generateKeyPair("RS256");
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(real.publicKey)), kid: "k1", alg: "RS256" }] });
  sign = (claims = { serviceurl: SERVICE }, opts = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(opts.iss ?? "https://api.botframework.com")
      .setAudience(opts.aud ?? BOT)
      .setIssuedAt()
      .setExpirationTime(opts.exp ?? "10m")
      .sign(opts.otherKey ? other.privateKey : real.privateKey);
});

const check = (auth: string | undefined, a: TeamsActivity = activity) => verifyTeamsRequest(auth, a, { botAppId: BOT, tenantId: TENANT, keys });

describe("relay token check", () => {
  it("accepts a message Microsoft signed for this app from Swim USA's tenant", async () => {
    expect(await check(`Bearer ${await sign()}`)).toEqual({ ok: true });
  });
  it("rejects a missing token", async () => {
    expect(await check(undefined)).toEqual({ ok: false, reason: "missing token" });
  });
  it("rejects a false token: wrong key, wrong app, wrong issuer, expired, or not a token", async () => {
    for (const token of [
      await sign(undefined, { otherKey: true }),
      await sign(undefined, { aud: "another-app" }),
      await sign(undefined, { iss: "https://evil.example" }),
      await sign(undefined, { exp: "-1h" }),
      "not.a.token",
    ]) {
      expect(await check(`Bearer ${token}`)).toEqual({ ok: false, reason: "invalid token" });
    }
  });
  it("rejects a token issued for a different service address", async () => {
    expect(await check(`Bearer ${await sign({ serviceurl: "https://evil.example/" })}`)).toEqual({ ok: false, reason: "token does not match the message" });
  });
  it("rejects another tenant and non-Teams channels", async () => {
    const token = `Bearer ${await sign()}`;
    expect(await check(token, { ...activity, conversation: { id: "c1", tenantId: "other" } })).toEqual({ ok: false, reason: "wrong tenant" });
    expect(await check(token, { ...activity, channelId: "webchat" })).toEqual({ ok: false, reason: "not a Teams message" });
  });
  it("rejects everything when the relay is not configured", async () => {
    expect(await verifyTeamsRequest(`Bearer ${await sign()}`, activity, { botAppId: "", tenantId: "", keys })).toEqual({ ok: false, reason: "relay is not configured" });
  });
});
