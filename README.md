# Nugget

Turn repeated AI calls into small models you own.

Nugget watches copies of your LLM calls, finds the jobs your app keeps repeating (classifying tickets, extracting invoices, picking tools), and tells you which ones a small model can take over. Next up: it trains that model on an open-weight teacher and your own inputs, grades it against your current model, and serves it with automatic fallback.

## Try it on your logs (local, nothing uploaded)

```bash
npx nuggetai learn ./logs
```

Reads `.jsonl` / `.json` request/response pairs from OpenAI (chat or responses), Anthropic, Gemini, or simple `{input, output, model}` records, and writes `nugget-report.html`.

```
  Job                               Calls   Share      Spend   Verdict
  classify_support_ticket             620     66%      $0.22   ● small model can take it
  extract_invoice_number              230     24%      $0.18   ● small model can take it
  write_warm_personal                  90     10%      $0.39   ○ keep on big model
```

## Connect your app

```bash
npm i @nuggetai/sdk
```

```ts
import OpenAI from "openai";
import { nugget } from "@nuggetai/sdk";

const ai = nugget(new OpenAI()); // every call below stays the same
```

Set `NUGGET_API_KEY` from the dashboard at https://nugget-five.vercel.app on your server.

- **Not in your request path.** Calls go straight to your provider; a copy is queued after the response and sent in batches.
- **Fail-open.** Without a key the client is returned untouched. If Nugget is down, nothing in your app changes.
- **You control what leaves.** `nugget(client, { redact: (c) => ... })` edits or drops a capture; `sampleRate` copies a fraction.
- Works with `openai`, `@anthropic-ai/sdk` and `@google/genai`. Tag a call with `metadata: { nugget_job: "classify" }` to name its job.

## Repo

| Path | What |
|---|---|
| `packages/core` | Normalizes logs from every provider, groups calls into jobs, scores fit and cost |
| `packages/sdk` | `@nuggetai/sdk`, the async fail-open client wrapper |
| `packages/cli` | `nuggetai`, the local `learn` command and HTML report |
| `apps/web` | Next.js app: landing, dashboard, ingest API |
| `supabase/migrations` | Postgres schema with row-level security |

```bash
pnpm i
pnpm test
pnpm build
cd apps/web && cp .env.example .env.local && pnpm dev
```

## License

The SDK, CLI and core are Apache-2.0.
