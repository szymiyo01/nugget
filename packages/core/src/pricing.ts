/**
 * Default list prices in USD per 1M tokens [input, output].
 * These are estimates for reports only and go stale; pass your own table to override.
 * Matched by longest prefix of the model name.
 */
export const DEFAULT_PRICES: Record<string, [number, number]> = {
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-4o": [2.5, 10],
  "gpt-4.1-nano": [0.1, 0.4],
  "gpt-4.1-mini": [0.4, 1.6],
  "gpt-4.1": [2, 8],
  "gpt-5-nano": [0.05, 0.4],
  "gpt-5-mini": [0.25, 2],
  "gpt-5": [1.25, 10],
  "o4-mini": [1.1, 4.4],
  "o3": [2, 8],
  "claude-3-5-haiku": [0.8, 4],
  "claude-haiku-4": [1, 5],
  "claude-3-7-sonnet": [3, 15],
  "claude-sonnet-4": [3, 15],
  "claude-opus-4": [15, 75],
  "gemini-2.0-flash": [0.1, 0.4],
  "gemini-2.5-flash-lite": [0.1, 0.4],
  "gemini-2.5-flash": [0.3, 2.5],
  "gemini-2.5-pro": [1.25, 10],
};

export type PriceTable = Record<string, [number, number]>;

export function priceFor(model: string, table: PriceTable = DEFAULT_PRICES): [number, number] | null {
  const m = model.toLowerCase().replace(/^ft:/, "");
  let best: string | null = null;
  for (const k of Object.keys(table)) if (m.startsWith(k) && (!best || k.length > best.length)) best = k;
  return best ? table[best]! : null;
}

/** Used when a model is not in the table. Flagged in reports. */
export const FALLBACK_PRICE: [number, number] = [1, 4];
