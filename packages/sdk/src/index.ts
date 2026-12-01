/**
 * @nuggetai/sdk — wrap your LLM client and keep a copy of every call, so Nugget can find the jobs
 * your app repeats and which of them a small model can take over.
 *
 * Guarantees:
 *  - Your call goes to your provider exactly as before. The SDK never sits in the request path.
 *  - Copies are written after the response is back, in batches, in the background.
 *  - Fail-open: any Nugget error is swallowed. Nothing here can break or slow your app.
 *
 * By default copies go to local JSONL files in ./.nugget (read them with `npx nuggetai learn .nugget`).
 * Set `endpoint` to send them to your own collector instead.
 */

export interface NuggetOptions {
  /** Folder for local JSONL captures. Defaults to process.env.NUGGET_DIR or ".nugget". */
  dir?: string;
  /** Send captures to this URL (POST { calls: [...] }) instead of local files. Defaults to process.env.NUGGET_ENDPOINT. */
  endpoint?: string;
  /** Sent as a Bearer token to `endpoint`. Defaults to process.env.NUGGET_API_KEY. */
  apiKey?: string;
  /** Set false (or NUGGET_DISABLED=1) to return the client untouched. */
  enabled?: boolean;
  /** Fraction of calls to copy, 0..1. Default 1. */
  sampleRate?: number;
  /** Edit or drop (return null) a capture before it is stored, e.g. to strip PII. */
  redact?: (capture: Capture) => Capture | null;
  /** Max captures held in memory; extra ones are dropped. Default 1000. */
  maxQueue?: number;
  /** Flush interval in ms. Default 2000. */
  flushIntervalMs?: number;
  /** Called with internal errors, for debugging. Never throws into your app. */
  onError?: (err: unknown) => void;
  /** Override fetch (tests, custom runtimes). */
  fetch?: typeof fetch;
}

export interface Capture {
  provider: "openai" | "anthropic" | "google" | "unknown";
  method: string;
  request: unknown;
  response: unknown;
  latency_ms: number;
  ts: string;
  job?: string;
}

const env = (k: string): string | undefined => {
  try { return (globalThis as any).process?.env?.[k]; } catch { return undefined; }
};

/** Methods whose calls are captured, by path inside the client. */
const CAPTURED: Record<string, Capture["provider"]> = {
  "chat.completions.create": "openai",
  "responses.create": "openai",
  "messages.create": "anthropic",
  "models.generateContent": "google",
};

type Sink = (batch: Capture[]) => Promise<void>;

const fileSink = (dir: string): Sink => {
  let ready: Promise<typeof import("node:fs/promises")> | null = null;
  return async (batch) => {
    ready ??= import("node:fs/promises").then(async (fs) => { await fs.mkdir(dir, { recursive: true }); return fs; });
    const fs = await ready;
    const day = new Date().toISOString().slice(0, 10);
    await fs.appendFile(`${dir.replace(/\/$/, "")}/calls-${day}.jsonl`, batch.map((c) => JSON.stringify(c)).join("\n") + "\n");
  };
};

const httpSink = (endpoint: string, apiKey: string | undefined, f: typeof fetch | undefined): Sink => async (batch) => {
  const res = await (f ?? globalThis.fetch)(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
    body: JSON.stringify({ calls: batch }),
    keepalive: true,
  });
  if (!res.ok) throw new Error(`nugget collector answered ${res.status}`);
};

class Shipper {
  private q: Capture[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private inflight: Promise<void> | null = null;
  constructor(private sink: Sink, private o: { maxQueue: number; flushIntervalMs: number; onError?: (e: unknown) => void }) {}

  push(c: Capture) {
    if (this.q.length >= this.o.maxQueue) return;
    this.q.push(c);
    if (!this.timer) {
      this.timer = setInterval(() => void this.flush(), this.o.flushIntervalMs);
      (this.timer as any).unref?.();
    }
    if (this.q.length >= 50) void this.flush();
  }

  async flush(): Promise<void> {
    if (this.inflight) await this.inflight;
    if (!this.q.length) return;
    const batch = this.q.splice(0, 200);
    this.inflight = this.sink(batch).catch((e) => this.o.onError?.(e)).finally(() => { this.inflight = null; });
    await this.inflight;
    if (this.q.length) await this.flush();
  }
}

const shippers = new Map<string, Shipper>();

const strip = (v: unknown): unknown => {
  // Drop SDK-internal objects (responses carry headers, raw bodies, etc.) by round-tripping through JSON.
  try { return JSON.parse(JSON.stringify(v)); } catch { return undefined; }
};

function wrapObject<T extends object>(target: T, path: string, capture: (c: Capture) => void, sampleRate: number): T {
  return new Proxy(target, {
    get(obj, prop, recv) {
      const value = Reflect.get(obj, prop, recv);
      if (typeof prop !== "string") return value;
      const p = path ? `${path}.${prop}` : prop;
      if (typeof value === "function") {
        const provider = CAPTURED[p];
        if (!provider) return value.bind(obj);
        return function (this: unknown, ...args: any[]) {
          const req = args[0];
          const t0 = Date.now();
          const out = value.apply(obj, args);
          const streaming = req && typeof req === "object" && (req as any).stream === true;
          if (streaming || Math.random() >= sampleRate || !out || typeof (out as any).then !== "function") return out;
          // Observe the promise without changing what the caller receives (OpenAI/Anthropic return APIPromise subclasses).
          Promise.resolve(out).then(
            (res: unknown) => {
              try {
                const job = (req as any)?.metadata?.nugget_job;
                capture({ provider, method: p, request: strip(req), response: strip(res), latency_ms: Date.now() - t0, ts: new Date().toISOString(), ...(job ? { job } : {}) });
              } catch { /* fail open */ }
            },
            () => { /* the caller handles their own error */ },
          );
          return out;
        };
      }
      if (value && typeof value === "object") return wrapObject(value as object, p, capture, sampleRate);
      return value;
    },
  });
}

/**
 * Wrap an OpenAI, Anthropic or Google GenAI client.
 *
 *   import OpenAI from "openai";
 *   import { nugget } from "@nuggetai/sdk";
 *   const ai = nugget(new OpenAI()); // copies land in ./.nugget
 */
export function nugget<T extends object>(client: T, options: NuggetOptions = {}): T {
  if (options.enabled === false || /^(1|true)$/i.test(env("NUGGET_DISABLED") ?? "")) return client;
  const endpoint = options.endpoint ?? env("NUGGET_ENDPOINT");
  const apiKey = options.apiKey ?? env("NUGGET_API_KEY");
  const dir = options.dir ?? env("NUGGET_DIR") ?? ".nugget";
  const key = endpoint ? `http|${endpoint}|${apiKey ?? ""}` : `file|${dir}`;
  let shipper = shippers.get(key);
  if (!shipper) {
    const sink = endpoint ? httpSink(endpoint, apiKey, options.fetch) : fileSink(dir);
    shippers.set(key, (shipper = new Shipper(sink, { maxQueue: options.maxQueue ?? 1000, flushIntervalMs: options.flushIntervalMs ?? 2000, onError: options.onError })));
  }
  const s = shipper;
  const capture = (c: Capture) => {
    try {
      const out = options.redact ? options.redact(c) : c;
      if (out) s.push(out);
    } catch (e) { options.onError?.(e); }
  };
  return wrapObject(client, "", capture, options.sampleRate ?? 1);
}

/** Write or send queued captures now, e.g. at the end of a script or serverless function. Never throws. */
export async function flush(): Promise<void> {
  await Promise.all([...shippers.values()].map((s) => s.flush().catch(() => {})));
}

export default nugget;
