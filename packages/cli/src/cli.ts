#!/usr/bin/env node
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { analyze, normalize, type Call, type PriceTable, type Report } from "@nuggetai/core";
import { renderHtml } from "./html";

const VERSION = "0.1.0";
const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: string) => (s: string | number) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const dim = c("2"), bold = c("1"), gold = c("33"), green = c("32"), red = c("31");

const HELP = `
${bold("nugget")} ${dim(`v${VERSION}`)}  find the AI calls a small model could take over

${bold("Usage")}
  npx nuggetai learn [path] [options]

  [path]   A .jsonl or .json file, or a folder of them. Defaults to .nugget, where @nuggetai/sdk
           writes its captures. Records can also be request/response pairs from OpenAI
           (chat or responses), Anthropic, Gemini, or simple {input, output, model} objects.

${bold("Options")}
  --html <file>     Write an HTML report (default: nugget-report.html)
  --json <file>     Write the report as JSON
  --prices <file>   JSON price table {"model-prefix": [inputPer1M, outputPer1M]}
  --no-html         Skip the HTML report
  -h, --help        Show this help

Everything runs on your machine. Nothing is uploaded.
`;

function args(argv: string[]) {
  const o: Record<string, string | boolean> = {};
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-h" || a === "--help") o.help = true;
    else if (a === "--no-html") o.noHtml = true;
    else if (a.startsWith("--")) o[a.slice(2)] = argv[++i] ?? "";
    else pos.push(a);
  }
  return { o, pos };
}

function files(p: string): string[] {
  const st = statSync(p);
  if (st.isFile()) return [p];
  return readdirSync(p).flatMap((f) => {
    if (f.startsWith(".") || f === "node_modules") return [];
    const full = join(p, f);
    const s = statSync(full);
    if (s.isDirectory()) return files(full);
    return [".jsonl", ".json", ".ndjson"].includes(extname(f)) ? [full] : [];
  });
}

function load(paths: string[]): { calls: Call[]; skipped: number } {
  const calls: Call[] = [];
  let skipped = 0;
  for (const f of paths) {
    const raw = readFileSync(f, "utf8").trim();
    if (!raw) continue;
    let records: unknown[];
    if (raw.startsWith("[")) {
      try { records = JSON.parse(raw); } catch { skipped++; continue; }
    } else {
      records = [];
      for (const line of raw.split("\n")) {
        if (!line.trim()) continue;
        try { records.push(JSON.parse(line)); } catch { skipped++; }
      }
    }
    for (const r of records) {
      const n = normalize(r);
      if (n) calls.push(n); else skipped++;
    }
  }
  return { calls, skipped };
}

const usd = (n: number) => (n >= 100 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const pad = (s: string, n: number, right = false) => {
  const len = s.replace(/\x1b\[[0-9;]*m/g, "").length;
  const sp = " ".repeat(Math.max(0, n - len));
  return right ? sp + s : s + sp;
};

function print(r: Report, nFiles: number, skipped: number) {
  const out: string[] = [];
  out.push("");
  out.push(`${bold("nugget")} ${dim(`read ${r.totalCalls.toLocaleString("en-US")} calls from ${nFiles} file${nFiles === 1 ? "" : "s"}${skipped ? `, skipped ${skipped}` : ""}, ${r.days.toFixed(1)} days`)}`);
  out.push("");
  const label = { good_fit: green("● small model can take it"), maybe: gold("◐ worth testing"), keep: dim("○ keep on big model") };
  out.push(dim(`  ${pad("Job", 30)}${pad("Calls", 9, true)}${pad("Share", 8, true)}${pad("Spend", 11, true)}   Verdict`));
  for (const j of r.jobs) {
    out.push(`  ${pad(j.name.slice(0, 28), 30)}${pad(j.count.toLocaleString("en-US"), 9, true)}${pad(pct(j.share), 8, true)}${pad(usd(j.costUsd), 11, true)}   ${label[j.verdict]}`);
  }
  out.push("");
  const good = r.jobs.filter((j) => j.verdict === "good_fit");
  if (good.length) {
    const share = good.reduce((a, j) => a + j.share, 0);
    out.push(`  ${bold(`${good.length} job${good.length === 1 ? "" : "s"}`)} covering ${bold(pct(share))} of your calls look like a fit for a small model.`);
    out.push(`  That is about ${gold(bold(usd(r.monthlyMovableUsd) + " a month"))} of provider spend you could move to models you own.`);
  } else {
    out.push("  No job is a clear fit yet. More traffic usually changes that.");
  }
  if (r.unknownPriceModels.length) out.push(dim(`  Unknown prices for ${r.unknownPriceModels.join(", ")}; used $1/$4 per 1M tokens. Pass --prices to fix.`));
  out.push("");
  console.log(out.join("\n"));
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { o, pos } = args(rest);
  if (!cmd || cmd === "-h" || cmd === "--help" || o.help) return console.log(HELP);
  if (cmd === "--version" || cmd === "-v") return console.log(VERSION);
  if (cmd !== "learn") { console.error(red(`Unknown command "${cmd}".`) + HELP); process.exit(1); }
  const target = pos[0] ?? ".nugget";

  let paths: string[];
  try { paths = files(resolve(target)); } catch {
    console.error(red(`Can't read ${target}.`) + (pos[0] ? "" : ` Wrap your client with @nuggetai/sdk to start collecting calls there, or pass a folder of logs.`));
    process.exit(1);
  }
  if (!paths.length) { console.error(red(`No .jsonl or .json files in ${target}`)); process.exit(1); }

  let prices: PriceTable | undefined;
  if (typeof o.prices === "string") prices = JSON.parse(readFileSync(o.prices, "utf8"));

  const { calls, skipped } = load(paths);
  if (!calls.length) { console.error(red(`Found no LLM calls I could read in ${paths.length} file(s). Run with --help for the formats.`)); process.exit(1); }

  const report = analyze(calls, { prices });
  print(report, paths.length, skipped);

  if (typeof o.json === "string") {
    writeFileSync(o.json, JSON.stringify({ ...report, jobs: report.jobs.map(({ calls: _c, ...j }) => j) }, null, 2));
    console.log(dim(`  JSON report: ${o.json}`));
  }
  if (!o.noHtml) {
    const file = typeof o.html === "string" ? o.html : "nugget-report.html";
    writeFileSync(file, renderHtml(report));
    console.log(`  Report: ${bold(file)}  ${dim("open it in your browser")}`);
  }
  console.log(dim("  Docs and roadmap: https://github.com/szymiyo01/nugget\n"));
}

main();
