<p align="center">
  <img src="docs/banner.png" alt="nugget: turn repeated AI calls into small models you own" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-1f1b16"></a>
  <a href="https://github.com/szymiyo01/nugget/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/szymiyo01/nugget/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-1f1b16">
  <img alt="Runs locally" src="https://img.shields.io/badge/data-stays%20on%20your%20machine-e8a20c">
</p>

Most apps call a frontier model for the same few jobs over and over: sort this ticket, pull fields from this invoice, pick a tool for this request. Those jobs don't need a frontier model. A small model trained on your own traffic can do them in milliseconds, for a fraction of the price, on hardware you control.

**Nugget finds those jobs.** Wrap your LLM client with one line, let it collect copies of your calls, then run one command. You get every job your app repeats, what it costs you, and which ones a small model can take over.

Everything runs on your machine. Nothing is uploaded.

## Quickstart

**1. Wrap your client**

```bash
npm i @nuggetai/sdk
```

```ts
import OpenAI from "openai";
import { nugget } from "@nuggetai/sdk";

const ai = nugget(new OpenAI()); // every call below stays exactly the same
```

Works with `openai`, `@anthropic-ai/sdk` and `@google/genai`. Copies are written to `./.nugget` as JSONL, after each response, in the background.

**2. Find the repeated jobs**

```bash
npx nuggetai learn
```

<p align="center"><img src="docs/terminal.png" alt="nugget learn output: three jobs found, two fit a small model" width="760"></p>

It also writes `nugget-report.html` with every job, its verdict, and real examples from your traffic:

<p align="center"><img src="docs/report.png" alt="Nugget HTML report" width="760"></p>

Already have logs? Point it at them. Nugget reads request/response pairs from OpenAI (chat and Responses API), Anthropic, Gemini, OpenAI Batch output, and plain `{ input, output, model }` records:

```bash
npx nuggetai learn ./logs --json report.json
```

## How it works

```mermaid
flowchart LR
  A[Your app] -->|request| P[OpenAI · Anthropic · Gemini]
  P -->|response| A
  A -. copy, after the response .-> L[(.nugget/*.jsonl)]
  L --> N[nuggetai learn]
  N --> J[Jobs + cost + verdict]
```

1. **Normalize.** Every record becomes the same shape: system prompt, user input, output, schema, tools, tokens, latency.
2. **Group.** Calls are grouped by what the developer wrote, not what the user typed. Dates, IDs, numbers, emails and quoted strings are templated out, and near-identical prompts are merged, so one job stays one job even when you inject today's date.
3. **Name.** Jobs are named from the prompt (`classify_support_ticket`, `extract_invoice_number`), from a structured-output schema, or from `metadata: { nugget_job: "..." }` if you set one.
4. **Judge.** Each job is scored on volume, output length, how often the output is valid JSON, and how many distinct answers it has. Short, structured, repetitive jobs are a fit for a small model. Long, open-ended writing stays on your big model.
5. **Price.** Spend is estimated from list prices per model (override with `--prices prices.json`) and extrapolated to a month.

## What a small model can usually take

| Job | Example | Typical verdict |
|---|---|---|
| Classification and routing | ticket intent, lead scoring, moderation | Fit |
| Extraction | invoice fields, entities, addresses to JSON | Fit |
| Tool choice | which function to call, with which arguments | Fit |
| Text to query | natural language to SQL or filters | Worth testing |
| Summaries with a fixed shape | call notes to `{ topic, next_step, owner }` | Worth testing |
| Open-ended writing | personal replies, marketing copy | Keep on big model |

## Safe to try in production

- **Never in your request path.** The wrapper returns your provider's response untouched; the copy is queued after it arrives.
- **Fail-open.** If writing a copy fails, it is dropped. Your app never sees an error from Nugget.
- **You decide what is kept.** `redact` edits or drops a capture before it is stored; `sampleRate` keeps a fraction.
- **Your data stays yours.** Captures are local files. They go elsewhere only if you set `endpoint` to your own collector.

```ts
const ai = nugget(new OpenAI(), {
  dir: "./.nugget",                 // or NUGGET_DIR
  sampleRate: 0.25,                 // keep a quarter of calls
  redact: (c) => (JSON.stringify(c.request).includes("password") ? null : c),
});
```

Add `.nugget/` to your `.gitignore`. Streaming calls pass through unchanged and are not copied yet.

## Roadmap

Finding the jobs is step one. The rest of the loop:

- [x] Job discovery, naming, verdicts and cost from real traffic
- [x] Fail-open SDK for OpenAI, Anthropic and Gemini
- [ ] **Train** a small model per job (LoRA on an Apache-2.0 Qwen base) from an open-weight teacher and your own inputs
- [ ] **Prove it** on calls it has never seen, side by side with your current model
- [ ] **Serve it** with automatic fallback: confident calls go to the nugget, the rest to your current model
- [ ] Export as GGUF for Ollama and llama.cpp
- [ ] Python SDK

Why an open-weight teacher instead of your provider's answers? Most providers' terms forbid using their outputs to build competing models. Nugget only uses them to measure agreement.

## Repository

| Path | What |
|---|---|
| [`packages/core`](packages/core) | Normalizes logs from every provider, groups calls into jobs, scores fit and cost |
| [`packages/sdk`](packages/sdk) | `@nuggetai/sdk`, the fail-open client wrapper |
| [`packages/cli`](packages/cli) | `nuggetai`, the `learn` command and HTML report |
| [`examples`](examples) | A week of synthetic traffic to try it on |
| [`brand`](brand) | Logo files |
| [`art`](art) | The scripts that paint the pixel art in this README |

```bash
pnpm install
pnpm build
pnpm test
node packages/cli/dist/cli.js learn examples/logs
```

Issues and pull requests are welcome. Good first contributions: more log formats, a better price table, and job-naming heuristics.

## License

Apache-2.0. Use it, fork it, ship it.

<p align="center"><img src="docs/night.png" alt="" width="100%"></p>
