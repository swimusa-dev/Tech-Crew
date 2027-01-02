import { describe, expect, it } from "vitest";
import { isExhausted, retryDelaySeconds } from "../core/backoff.ts";
import { assertAllowedRecipients, blockedRecipients } from "../core/email-guard.ts";
import { replyShape, replyText } from "../core/model-reply.ts";
import { signRelayBody, verifyRelaySignature } from "../core/relay-signature.ts";
import { parseTriageOutput } from "../core/triage-output.ts";
import { isTeamsServiceUrl } from "../server/integrations/teams.ts";

const good = { area: "EDI", priority: "High", sensitive: false, reason: "EDI documents are missing.", confidence: 0.9 };

describe("AI triage output", () => {
  it("accepts the fixed format", () => {
    expect(parseTriageOutput(JSON.stringify(good))).toEqual({ ok: true, value: good });
  });
  it.each([
    ["text around the JSON", `Here you go: ${JSON.stringify(good)}`],
    ["an area off the list", JSON.stringify({ ...good, area: "Executive" })],
    ["a removed area", JSON.stringify({ ...good, area: "PowerBI" })],
    ["Normal, which is stored as Medium", JSON.stringify({ ...good, priority: "Normal" })],
    ["confidence above 1", JSON.stringify({ ...good, confidence: 1.2 })],
    ["confidence as text", JSON.stringify({ ...good, confidence: "0.9" })],
    ["a missing sensitive flag", JSON.stringify({ ...good, sensitive: undefined })],
    ["an extra field such as an owner", JSON.stringify({ ...good, owner: "Dave Christy" })],
    ["an array", JSON.stringify([good])],
    ["an empty reason", JSON.stringify({ ...good, reason: " " })],
  ])("rejects %s", (_name, text) => {
    expect(parseTriageOutput(text).ok).toBe(false);
  });
});

describe("test environment email allow list", () => {
  const allow = ["tc-test-a@swimusa.com", "tc-test-b@swimusa.com"];
  it("allows listed addresses in any letter case", () => {
    expect(blockedRecipients(["TC-Test-A@swimusa.com"], allow)).toEqual([]);
  });
  it("refuses any other address, including other Swim USA staff and Netrio", () => {
    expect(() => assertAllowedRecipients(["tc-test-a@swimusa.com", "someone@swimusa.com"], allow)).toThrow(/Refused/);
    expect(() => assertAllowedRecipients(["Support@netrionow.com"], allow)).toThrow(/Refused/);
  });
  it("refuses everything when the list is empty", () => {
    expect(blockedRecipients(["tc-test-a@swimusa.com"], [])).toHaveLength(1);
  });
  it("does not treat a look-alike domain as allowed", () => {
    expect(blockedRecipients(["x@evilswimusa.com"], ["@swimusa.com"])).toHaveLength(1);
    expect(blockedRecipients(["x@swimusa.com"], ["@swimusa.com"])).toEqual([]);
  });
});

describe("relay signature", () => {
  const now = 1_800_000_000_000;
  const body = '{"type":"message"}';
  const sig = signRelayBody("secret", String(now), body);
  it("accepts a fresh, correctly signed body", () => {
    expect(verifyRelaySignature("secret", String(now), body, sig, now)).toBe(true);
  });
  it("rejects a changed body, a wrong secret, an old message, and missing parts", () => {
    expect(verifyRelaySignature("secret", String(now), body + " ", sig, now)).toBe(false);
    expect(verifyRelaySignature("other", String(now), body, sig, now)).toBe(false);
    // No secret configured (Teams setup not done yet): nothing is accepted, even a signature made with an empty secret.
    expect(verifyRelaySignature("", String(now), body, signRelayBody("", String(now), body), now)).toBe(false);
    expect(verifyRelaySignature("secret", String(now), body, sig, now + 6 * 60_000)).toBe(false);
    expect(verifyRelaySignature("secret", undefined, body, sig, now)).toBe(false);
    expect(verifyRelaySignature("secret", String(now), body, undefined, now)).toBe(false);
    expect(verifyRelaySignature("", String(now), body, signRelayBody("", String(now), body), now)).toBe(false);
  });
});

describe("Teams service address", () => {
  it("accepts only Microsoft's Teams service over HTTPS", () => {
    expect(isTeamsServiceUrl("https://smba.trafficmanager.net/amer/abc/")).toBe(true);
    expect(isTeamsServiceUrl("http://smba.trafficmanager.net/amer/")).toBe(false);
    expect(isTeamsServiceUrl("https://smba.trafficmanager.net.evil.example/")).toBe(false);
    expect(isTeamsServiceUrl("not a url")).toBe(false);
  });
});

describe("worker retries", () => {
  it("grows the delay and stops after five tries", () => {
    expect([1, 2, 3, 4].map(retryDelaySeconds)).toEqual([30, 120, 600, 1800]);
    expect(isExhausted(4)).toBe(false);
    expect(isExhausted(5)).toBe(true);
  });
});

describe("model reply text", () => {
  const answer = '{"area":"Shopify","priority":"High","sensitive":false,"reason":"Orders are not syncing.","confidence":0.85}';
  const parts = [{ type: "reasoning", summary: [{ type: "summary_text", text: "", signature: "abc" }] }, { type: "text", text: answer }];

  it("returns a plain string reply as it is", () => {
    expect(replyText(answer)).toBe(answer);
  });
  it("keeps only the text parts when the model reasoned first", () => {
    expect(replyText(parts)).toBe(answer);
  });
  it("reads a list of parts that arrived as one string of JSON (seen from Claude Haiku 5.5 in Phase 0)", () => {
    expect(replyText(JSON.stringify(parts))).toBe(answer);
  });
  it("never returns reasoning as the answer", () => {
    expect(replyText([{ type: "reasoning", text: "thinking out loud" }])).toBeNull();
  });
  it("returns null when there is nothing to read", () => {
    expect(replyText("")).toBeNull();
    expect(replyText(undefined)).toBeNull();
    expect(replyText({ text: answer })).toBeNull();
  });
  it("describes a bad reply without its words", () => {
    expect(replyShape('```json\n{"area":"Shop')).toEqual({ chars: 21, startsWithBrace: false, endsWithBrace: false, codeFence: true });
  });
});
