import { createHash, randomBytes } from "node:crypto";
import { assertAllowedRecipients } from "../../core/email-guard.ts";
import type { Config } from "../config.ts";
import { postForm, sleep, tokenFrom } from "./http.ts";

const GRAPH = "https://graph.microsoft.com/v1.0";

export class Graph {
  private token: { value: string; expires: number } | null = null;
  constructor(private readonly config: Config) {}

  private async bearer(): Promise<string> {
    if (this.token && this.token.expires > Date.now()) return this.token.value;
    const g = this.config.graph;
    const res = await postForm(`https://login.microsoftonline.com/${g.tenantId}/oauth2/v2.0/token`, {
      grant_type: "client_credentials",
      client_id: g.clientId,
      client_secret: g.clientSecret,
      scope: "https://graph.microsoft.com/.default",
    });
    const value = await tokenFrom(res, "Microsoft Graph");
    this.token = { value, expires: Date.now() + 45 * 60_000 };
    return value;
  }

  async call(method: string, path: string, body?: unknown, timeoutMs = 60_000): Promise<Response> {
    return fetch(path.startsWith("http") ? path : `${GRAPH}${path}`, {
      method,
      headers: { authorization: `Bearer ${await this.bearer()}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  private message(to: string, subject: string) {
    assertAllowedRecipients([to], this.config.emailAllowList);
    return {
      subject,
      body: { contentType: "Text", content: "Swim USA Tech Crew Phase 0 test message. No action is needed." },
      toRecipients: [{ emailAddress: { address: to } }],
    };
  }

  async canReadInbox(mailbox: string): Promise<number> {
    return (await this.call("GET", `/users/${encodeURIComponent(mailbox)}/mailFolders/inbox/messages?$top=1&$select=id`)).status;
  }

  async send(from: string, to: string, subject: string): Promise<number> {
    const res = await this.call("POST", `/users/${encodeURIComponent(from)}/sendMail`, {
      message: this.message(to, subject),
      saveToSentItems: true,
    });
    return res.status;
  }

  /** Waits for a message with this exact subject to reach the mailbox. Returns its id. */
  async waitForSubject(mailbox: string, subject: string, timeoutMs = 120_000): Promise<string | null> {
    const filter = encodeURIComponent(`subject eq '${subject.replace(/'/g, "''")}'`);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const res = await this.call("GET", `/users/${encodeURIComponent(mailbox)}/mailFolders/inbox/messages?$filter=${filter}&$select=id&$top=1`);
      if (res.ok) {
        const id = ((await res.json()) as { value: { id: string }[] }).value[0]?.id;
        if (id) return id;
      }
      await sleep(5000);
    }
    return null;
  }

  /** Tries to read and to create a draft in a mailbox the app must not reach. */
  async probeDenied(mailbox: string): Promise<{ read: number; write: number }> {
    const read = await this.canReadInbox(mailbox);
    const draft = await this.call("POST", `/users/${encodeURIComponent(mailbox)}/messages`, { subject: "Tech Crew access probe" });
    if (draft.ok) {
      const id = ((await draft.json()) as { id: string }).id;
      await this.call("DELETE", `/users/${encodeURIComponent(mailbox)}/messages/${id}`);
    }
    return { read, write: draft.status };
  }

  /**
   * Sends a large file from one mailbox to another with an upload session,
   * then downloads it at the other end and compares SHA-256 hashes.
   */
  async largeAttachmentRoundTrip(from: string, to: string, sizeBytes: number, subject: string) {
    const file = randomBytes(sizeBytes);
    const sentHash = createHash("sha256").update(file).digest("hex");
    const user = `/users/${encodeURIComponent(from)}`;

    const draft = await this.call("POST", `${user}/messages`, this.message(to, subject));
    if (!draft.ok) return { step: "create draft", status: draft.status, sentHash };
    const draftId = ((await draft.json()) as { id: string }).id;

    const session = await this.call("POST", `${user}/messages/${draftId}/attachments/createUploadSession`, {
      AttachmentItem: { attachmentType: "file", name: "phase0-20mb.bin", size: sizeBytes, contentType: "application/octet-stream" },
    });
    if (!session.ok) return { step: "create upload session", status: session.status, sentHash };
    const uploadUrl = ((await session.json()) as { uploadUrl: string }).uploadUrl;

    const chunk = 10 * 327_680; // a multiple of 320 KiB, under the 4 MB limit
    for (let start = 0; start < sizeBytes; start += chunk) {
      const end = Math.min(start + chunk, sizeBytes);
      // The upload URL is pre-authorized. It must not get the bearer token.
      const put = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "content-type": "application/octet-stream",
          "content-length": String(end - start),
          "content-range": `bytes ${start}-${end - 1}/${sizeBytes}`,
        },
        body: new Uint8Array(file.subarray(start, end)),
        signal: AbortSignal.timeout(120_000),
      });
      if (!put.ok) return { step: `upload bytes ${start}-${end - 1}`, status: put.status, sentHash };
    }

    const send = await this.call("POST", `${user}/messages/${draftId}/send`);
    if (!send.ok) return { step: "send", status: send.status, sentHash };

    const receivedId = await this.waitForSubject(to, subject, 300_000);
    if (!receivedId) return { step: "wait for delivery", status: 0, sentHash };
    const inbox = `/users/${encodeURIComponent(to)}/messages/${receivedId}/attachments`;
    const list = await this.call("GET", `${inbox}?$select=id,name,size`);
    if (!list.ok) return { step: "list attachments", status: list.status, sentHash };
    const attachment = ((await list.json()) as { value: { id: string; size: number }[] }).value[0];
    if (!attachment) return { step: "find attachment", status: 0, sentHash };
    const download = await this.call("GET", `${inbox}/${attachment.id}/$value`, undefined, 300_000);
    if (!download.ok) return { step: "download attachment", status: download.status, sentHash };
    const received = Buffer.from(await download.arrayBuffer());
    const receivedHash = createHash("sha256").update(received).digest("hex");
    return { step: "done", status: 200, sentHash, receivedHash, receivedBytes: received.length };
  }
}
