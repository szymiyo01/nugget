/**
 * @nuggetai/sdk — wrap your LLM client so Nugget can learn from copies of your calls.
 *
 * Guarantees:
 *  - Your call goes to your provider exactly as before. The SDK never sits in the request path.
 *  - Copies are sent after the response is back, in batches, in the background.
 *  - Fail-open: any Nugget error is swallowed. No API key means the client is returned untouched.
 */

export interface NuggetOptions {
  /** Defaults to process.env.NUGGET_API_KEY. Without a key, nugget() is a no-op. */
  apiKey?: string;
  /** Defaults to process.env.NUGGET_ENDPOINT or https://nugget-five.vercel.app/api/v1/ingest */
  endpoint?: string;
  /** Fraction of calls to copy, 0..1. Default 1. */
  sampleRate?: number;
  /** Edit or drop (return null) a capture before it leaves your server, e.g. to strip PII. */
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

class Shipper {
  private q: Capture[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private inflight = false;
  constructor(private o: Required<Pick<NuggetOptions, "apiKey" | "endpoint" | "maxQueue" | "flushIntervalMs">> & NuggetOptions) {}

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
    if (this.inflight || !this.q.length) return;
    this.inflight = true;
    const batch = this.q.splice(0, 200);
    try {
      const f = this.o.fetch ?? globalThis.fetch;
      const res = await f(this.o.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.o.apiKey}` },
        body: JSON.stringify({ calls: batch }),
        keepalive: true,
      });
      if (!res.ok) this.o.onError?.(new Error(`nugget ingest ${res.status}`));
    } catch (e) {
      this.o.onError?.(e);
    } finally {
      this.inflight = false;
    }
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
 *   const ai = nugget(new OpenAI());
 */
export function nugget<T extends object>(client: T, options: NuggetOptions = {}): T {
  const apiKey = options.apiKey ?? env("NUGGET_API_KEY");
  if (!apiKey) return client;
  const endpoint = options.endpoint ?? env("NUGGET_ENDPOINT") ?? "https://nugget-five.vercel.app/api/v1/ingest";
  const key = `${endpoint}|${apiKey}`;
  let shipper = shippers.get(key);
  if (!shipper) shippers.set(key, (shipper = new Shipper({ ...options, apiKey, endpoint, maxQueue: options.maxQueue ?? 1000, flushIntervalMs: options.flushIntervalMs ?? 2000 })));
  const s = shipper;
  const capture = (c: Capture) => {
    try {
      const out = options.redact ? options.redact(c) : c;
      if (out) s.push(out);
    } catch (e) { options.onError?.(e); }
  };
  return wrapObject(client, "", capture, options.sampleRate ?? 1);
}

/** Send queued captures now, e.g. at the end of a serverless function. Never throws. */
export async function flush(): Promise<void> {
  await Promise.all([...shippers.values()].map((s) => s.flush().catch(() => {})));
}

export default nugget;
