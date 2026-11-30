export type Provider = "openai" | "anthropic" | "google" | "unknown";

/** One LLM call, normalized across providers and log formats. */
export interface Call {
  provider: Provider;
  model: string;
  /** System / developer instructions, joined. */
  system: string;
  /** User-visible input: the last user turn as text. */
  input: string;
  /** Model output as text (tool calls serialized as JSON). */
  output: string;
  /** Name of the structured-output schema, if any. */
  schema?: string;
  /** Names of tools offered to the model. */
  tools: string[];
  inputTokens: number;
  outputTokens: number;
  latencyMs?: number;
  ts?: string;
  /** Explicit job name set by the developer (metadata.nugget_job). */
  job?: string;
}

export type Verdict = "good_fit" | "maybe" | "keep";

export interface Job {
  id: string;
  name: string;
  fingerprint: string;
  calls: Call[];
  count: number;
  share: number;
  models: string[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  medianOutputTokens: number;
  jsonRate: number;
  distinctOutputRate: number;
  verdict: Verdict;
  reason: string;
  sample: { input: string; output: string };
}

export interface Report {
  totalCalls: number;
  totalCostUsd: number;
  days: number;
  jobs: Job[];
  /** Monthly provider spend on good-fit jobs (extrapolated). */
  monthlyMovableUsd: number;
  unknownPriceModels: string[];
}
