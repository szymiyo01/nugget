import { NextResponse } from "next/server";
import { analyze, hash, jaccard, jobName, normalize, shingles, signature, type Call } from "@nuggetai/core";
import { supabaseAnon } from "@/lib/supabase";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_CALLS = 500;
const MAX_RAW = 100_000;
const MERGE = 0.72;

const err = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const key = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!key?.startsWith("nk_")) return err(401, "Missing or malformed API key. Send Authorization: Bearer nk_...");

  let body: { calls?: unknown[] };
  try { body = await req.json(); } catch { return err(400, "Body must be JSON: { calls: [...] }"); }
  const raw = Array.isArray(body?.calls) ? body.calls.slice(0, MAX_CALLS) : null;
  if (!raw) return err(400, "Body must be JSON: { calls: [...] }");

  const items: { call: Call; raw: unknown }[] = [];
  for (const r of raw) {
    const call = normalize(r);
    if (call) items.push({ call, raw: r });
  }
  if (!items.length) return NextResponse.json({ accepted: 0 }, { status: 202 });

  const db = supabaseAnon();
  const { data: existing, error: sigErr } = await db.rpc("job_signatures", { p_key: key });
  if (sigErr) return sigErr.code === "28000" ? err(401, "Invalid API key") : err(500, "Could not read jobs");
  type Known = { fingerprint: string; signature: string; name: string; sh: Set<string> };
  const known: Known[] = ((existing ?? []) as Omit<Known, "sh">[]).map((j) => ({ ...j, sh: shingles(j.signature) }));

  // group the batch by signature, then attach each group to a known job when it is close enough
  const groups = new Map<string, typeof items>();
  for (const it of items) {
    const sig = it.call.job ? `job:${it.call.job}` : signature(it.call);
    (groups.get(sig) ?? groups.set(sig, []).get(sig)!).push(it);
  }

  // resolve each signature to a job fingerprint; several signatures can land on the same job
  const byJob = new Map<string, { sig: string; name: string; items: typeof items }>();
  for (const [sig, group] of groups) {
    const sh = shingles(sig);
    const match = known.find((k) => k.signature === sig) ?? (sig.startsWith("job:") ? undefined : known.find((k) => !k.signature.startsWith("job:") && k.signature[0] === sig[0] && jaccard(k.sh, sh) >= MERGE));
    const fingerprint = match?.fingerprint ?? hash(sig);
    const name = match?.name ?? (group.map((g) => jobName(g.call)).find(Boolean) || `job_${fingerprint.slice(0, 4)}`);
    if (!match) known.push({ fingerprint, signature: sig, name, sh });
    const slot = byJob.get(fingerprint) ?? byJob.set(fingerprint, { sig: match?.signature ?? sig, name, items: [] }).get(fingerprint)!;
    slot.items.push(...group);
  }

  const jobs = [];
  const calls = [];
  for (const [fingerprint, { sig, name, items: group }] of byJob) {
    const stats = analyze(group.map((g) => g.call), { minCalls: 1, mergeThreshold: 2 }).jobs[0]!;
    jobs.push({
      fingerprint, signature: sig, name,
      provider: group[0]!.call.provider,
      models: stats.models,
      calls_count: stats.count,
      input_tokens: stats.inputTokens,
      output_tokens: stats.outputTokens,
      cost_usd: Number(stats.costUsd.toFixed(6)),
      median_output_tokens: stats.medianOutputTokens,
      json_rate: stats.jsonRate,
      distinct_output_rate: stats.distinctOutputRate,
      sample_input: stats.sample.input,
      sample_output: stats.sample.output,
    });
    for (const { call, raw } of group) {
      const rawJson = JSON.stringify(raw);
      calls.push({
        fingerprint,
        provider: call.provider,
        model: call.model,
        system: call.system,
        input: call.input,
        output: call.output,
        input_tokens: call.inputTokens,
        output_tokens: call.outputTokens,
        latency_ms: typeof call.latencyMs === "number" ? Math.round(call.latencyMs) : null,
        raw: rawJson.length <= MAX_RAW ? raw : null,
        created_at: call.ts && !Number.isNaN(Date.parse(call.ts)) ? call.ts : null,
      });
    }
  }

  const { data, error } = await db.rpc("ingest", { p_key: key, p_jobs: jobs, p_calls: calls });
  if (error) {
    console.error("ingest", error.code, error.message);
    return error.code === "28000" ? err(401, "Invalid API key") : err(500, "Ingest failed");
  }
  return NextResponse.json({ accepted: data ?? calls.length, dropped: raw.length - items.length }, { status: 202 });
}
