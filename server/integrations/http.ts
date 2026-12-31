/** Small fetch helpers shared by the Phase 0 probes. Never log bodies or tokens. */
export async function postForm(url: string, form: Record<string, string>, basic?: [string, string]): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
  if (basic) headers.authorization = `Basic ${Buffer.from(`${basic[0]}:${basic[1]}`).toString("base64")}`;
  return fetch(url, { method: "POST", headers, body: new URLSearchParams(form), signal: AbortSignal.timeout(30_000) });
}

export async function tokenFrom(res: Response, what: string): Promise<string> {
  if (!res.ok) throw new Error(`${what} sign-in failed with HTTP ${res.status}`);
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) throw new Error(`${what} sign-in returned no token`);
  return body.access_token;
}

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
