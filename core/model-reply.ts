/**
 * Pulls the answer text out of a chat reply's content.
 *
 * A model that reasons before answering returns a list of parts: a reasoning part and a text part.
 * Some clients hand that list over as one string of JSON. Only the text parts are the answer.
 * Returns null when there is no answer text.
 */
export function replyText(content: unknown): string | null {
  let parts: unknown = content;
  if (typeof content === "string") {
    const trimmed = content.trim();
    if (!trimmed.startsWith("[")) return trimmed === "" ? null : content;
    try {
      parts = JSON.parse(trimmed);
    } catch {
      return content;
    }
  }
  if (!Array.isArray(parts)) return null;
  const text = parts
    .filter((p): p is { type: string; text: string } => isPart(p) && p.type === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  return text === "" ? null : text;
}

function isPart(p: unknown): p is { type?: unknown; text?: unknown } {
  return typeof p === "object" && p !== null;
}

/** Describes a bad reply without keeping any of its words, so a failed check can be diagnosed. */
export function replyShape(text: string): { chars: number; startsWithBrace: boolean; endsWithBrace: boolean; codeFence: boolean } {
  const t = text.trim();
  return { chars: t.length, startsWithBrace: t.startsWith("{"), endsWithBrace: t.endsWith("}"), codeFence: t.includes("```") };
}
