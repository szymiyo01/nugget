import type { Call } from "./types";

/** Replace the parts of a prompt that change from call to call with placeholders. */
export function template(s: string): string {
  return s
    .replace(/```[\s\S]*?```/g, "<code>")
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "<email>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<id>")
    .replace(/\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+Z?)?/g, "<date>")
    .replace(/\$?\d[\d,.]*/g, "<n>")
    .replace(/"[^"\n]{1,200}"/g, "<str>")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** FNV-1a, enough for grouping keys; not a security hash. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * The stable part of a call: what the developer wrote, not what the user typed.
 * With a system prompt, that is the system prompt. Without one, it is the opening of the user message,
 * where prompt templates keep their fixed instructions.
 */
export function signature(c: Call): string {
  const shape = `${c.schema ?? ""}|${[...c.tools].sort().join(",")}`;
  if (c.system.trim()) return `s:${template(c.system)}|${shape}`;
  const t = template(c.input);
  return `u:${t.slice(0, 160)}|${shape}`;
}

export function shingles(s: string, k = 4): Set<string> {
  const words = s.split(" ");
  const out = new Set<string>();
  if (words.length <= k) out.add(words.join(" "));
  for (let i = 0; i + k <= words.length; i++) out.add(words.slice(i, i + k).join(" "));
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 1;
  let inter = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const x of small) if (big.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}
