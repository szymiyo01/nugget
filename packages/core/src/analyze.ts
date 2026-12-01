import type { Call, Job, Report, Verdict } from "./types";
import { hash, jaccard, shingles, signature, template } from "./fingerprint";
import { DEFAULT_PRICES, FALLBACK_PRICE, priceFor, type PriceTable } from "./pricing";

export interface AnalyzeOptions {
  prices?: PriceTable;
  /** Signatures this similar are treated as one job (0..1). */
  mergeThreshold?: number;
  /** Jobs with fewer calls are folded into "other". */
  minCalls?: number;
}

const VERBS = ["classify", "categorize", "extract", "summarize", "translate", "tag", "label", "detect", "moderate", "route", "rewrite", "generate", "answer", "write", "convert", "parse", "score", "rank", "pick", "choose", "select", "match", "normalize", "triage", "draft", "review", "check", "validate", "identify", "predict", "map", "split", "clean", "format", "describe", "explain", "reply", "respond", "create", "evaluate", "grade", "compare", "recommend", "decide"];
const STOP = new Set(["the", "a", "an", "this", "that", "these", "following", "given", "user", "user's", "each", "every", "incoming", "provided", "input", "into", "from", "of", "for", "to", "and", "or", "in", "on", "as", "with", "your", "our", "its", "it", "them", "any", "all", "one", "short", "brief", "concise", "following:", "warm", "personal", "friendly", "polite", "detailed", "clear", "professional", "helpful", "new", "good", "simple", "single", "best", "correct", "accurate", "appropriate", "relevant"]);

export function jobName(c: Call): string {
  if (c.job) return c.job;
  if (c.schema && !["json_object", "json_schema"].includes(c.schema)) return snake(c.schema);
  if (c.tools.length === 1) return `call_${snake(c.tools[0]!)}`;
  const src = (c.system || c.input).toLowerCase().replace(/[^a-z' \n]/g, " ");
  const words = src.split(/\s+/).filter(Boolean);
  for (let i = 0; i < Math.min(words.length, 60); i++) {
    const w = words[i]!.replace(/(es|s|ing|ed)$/, "");
    const verb = VERBS.find((v) => v === w || v === words[i] || (w.length > 3 && v.startsWith(w)));
    if (!verb) continue;
    const nouns: string[] = [];
    for (let j = i + 1; j < words.length && nouns.length < 2; j++) {
      const n = words[j]!;
      if (STOP.has(n)) { if (nouns.length) break; continue; }
      if (VERBS.includes(n) && nouns.length) break;
      nouns.push(n.replace(/'s$/, "").replace(/ies$/, "y").replace(/([^s])s$/, "$1"));
    }
    if (nouns.length) return `${verb}_${nouns.join("_")}`;
  }
  return "";
}

const snake = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1_$2").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "").toLowerCase().slice(0, 40);

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

const isJson = (s: string) => {
  const t = s.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  if (!/^[[{]/.test(t)) return false;
  try { JSON.parse(t); return true; } catch { return false; }
};

/**
 * Decide whether a small model can likely take a job.
 * Signals: structured or short outputs, a small set of distinct answers, and enough volume to learn from.
 */
export function verdict(j: Pick<Job, "count" | "medianOutputTokens" | "jsonRate" | "distinctOutputRate">, totalCalls: number): { verdict: Verdict; reason: string } {
  const enough = j.count >= Math.max(30, Math.min(500, totalCalls * 0.01));
  const structured = j.jsonRate >= 0.9;
  const short = j.medianOutputTokens <= 48;
  const fewAnswers = j.distinctOutputRate <= 0.3;
  const long = j.medianOutputTokens > 350;

  if (!enough) return { verdict: "maybe", reason: `Only ${j.count} calls so far. Nugget needs more examples to be sure.` };
  if (fewAnswers && short) return { verdict: "good_fit", reason: "Short answers from a small set of options. Small models match big ones here." };
  if (structured && !long) return { verdict: "good_fit", reason: "Structured JSON output with a stable shape." };
  if (short) return { verdict: "good_fit", reason: "Short, repeated answers." };
  if (long && !structured && j.distinctOutputRate > 0.9) return { verdict: "keep", reason: "Long, open-ended writing. Better left on your big model." };
  return { verdict: "maybe", reason: "Repeated, but outputs vary. Nugget will grade a candidate side by side before suggesting it." };
}

export function analyze(calls: Call[], opts: AnalyzeOptions = {}): Report {
  const prices = opts.prices ?? DEFAULT_PRICES;
  const threshold = opts.mergeThreshold ?? 0.72;
  const minCalls = opts.minCalls ?? 3;
  const unknown = new Set<string>();

  const cost = (c: Call) => {
    let p = priceFor(c.model, prices);
    if (!p) { unknown.add(c.model); p = FALLBACK_PRICE; }
    return (c.inputTokens * p[0] + c.outputTokens * p[1]) / 1e6;
  };

  // 1. exact groups by signature (explicit job names win)
  const groups = new Map<string, { sig: string; sh: Set<string>; calls: Call[] }>();
  for (const c of calls) {
    const sig = c.job ? `job:${c.job}` : signature(c);
    let g = groups.get(sig);
    if (!g) groups.set(sig, (g = { sig, sh: c.job ? new Set() : shingles(sig), calls: [] }));
    g.calls.push(c);
  }

  // 2. merge near-identical signatures (prompts with injected dates, names, few-shot variations)
  const sorted = [...groups.values()].sort((a, b) => b.calls.length - a.calls.length);
  const merged: typeof sorted = [];
  for (const g of sorted) {
    const host = g.sig.startsWith("job:") ? undefined : merged.find((m) => !m.sig.startsWith("job:") && m.sig[0] === g.sig[0] && jaccard(m.sh, g.sh) >= threshold);
    if (host) host.calls.push(...g.calls);
    else merged.push(g);
  }

  // 3. fold tiny groups
  const big = merged.filter((g) => g.calls.length >= minCalls);
  const small = merged.filter((g) => g.calls.length < minCalls).flatMap((g) => g.calls);

  const total = calls.length;
  const used = new Map<string, number>();
  const toJob = (sig: string, cs: Call[], forcedName?: string): Job => {
    const outs = cs.map((c) => c.output.trim());
    const outTok = cs.map((c) => c.outputTokens);
    const count = cs.length;
    const medianOutputTokens = median(outTok);
    const jsonRate = outs.filter(isJson).length / Math.max(1, count);
    const distinctOutputRate = new Set(outs.map((o) => template(o))).size / Math.max(1, count);
    const v = forcedName === "other" ? { verdict: "maybe" as Verdict, reason: "Calls that don't repeat often enough to group." } : verdict({ count, medianOutputTokens, jsonRate, distinctOutputRate }, total);
    let name = forcedName ?? (cs.map(jobName).find(Boolean) || "job");
    const n = (used.get(name) ?? 0) + 1;
    used.set(name, n);
    if (n > 1) name = `${name}_${n}`;
    const first = cs[0]!;
    return {
      id: hash(sig),
      name,
      fingerprint: hash(sig),
      calls: cs,
      count,
      share: count / Math.max(1, total),
      models: [...new Set(cs.map((c) => c.model))],
      inputTokens: cs.reduce((a, c) => a + c.inputTokens, 0),
      outputTokens: cs.reduce((a, c) => a + c.outputTokens, 0),
      costUsd: cs.reduce((a, c) => a + cost(c), 0),
      medianOutputTokens,
      jsonRate,
      distinctOutputRate,
      verdict: v.verdict,
      reason: v.reason,
      sample: { input: first.input.slice(0, 600), output: first.output.slice(0, 600) },
    };
  };

  const jobs = big.map((g) => toJob(g.sig, g.calls));
  if (small.length) jobs.push(toJob("other", small, "other"));
  jobs.sort((a, b) => b.costUsd - a.costUsd || b.count - a.count);

  const times = calls.map((c) => (c.ts ? Date.parse(c.ts) : NaN)).filter((t) => !Number.isNaN(t));
  const days = times.length > 1 ? Math.max(1, (Math.max(...times) - Math.min(...times)) / 864e5) : 1;
  const totalCostUsd = jobs.reduce((a, j) => a + j.costUsd, 0);
  const movable = jobs.filter((j) => j.verdict === "good_fit").reduce((a, j) => a + j.costUsd, 0);

  return {
    totalCalls: total,
    totalCostUsd,
    days,
    jobs,
    monthlyMovableUsd: (movable / days) * 30,
    unknownPriceModels: [...unknown],
  };
}
