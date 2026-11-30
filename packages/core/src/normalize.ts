import type { Call, Provider } from "./types";

type J = any;

const text = (c: J): string => {
  if (c == null) return "";
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map(text).filter(Boolean).join("\n");
  if (typeof c === "object") {
    if (typeof c.text === "string") return c.text;
    if (c.type === "input_text" || c.type === "output_text") return c.text ?? "";
    if (c.content !== undefined) return text(c.content);
    if (c.parts) return text(c.parts);
  }
  return "";
};

const estTokens = (s: string) => Math.ceil(s.length / 4);

const providerOf = (model: string, hint?: string): Provider => {
  const h = (hint ?? "").toLowerCase();
  if (h === "openai" || h === "anthropic" || h === "google") return h;
  const m = model.toLowerCase();
  if (m.startsWith("claude")) return "anthropic";
  if (m.startsWith("gemini")) return "google";
  if (/^(gpt|o\d|chatgpt|ft:gpt)/.test(m)) return "openai";
  return "unknown";
};

function fromOpenAIChat(req: J, res: J): Partial<Call> {
  const msgs: J[] = req.messages ?? [];
  const system = msgs.filter((m) => m.role === "system" || m.role === "developer").map((m) => text(m.content)).join("\n");
  const users = msgs.filter((m) => m.role === "user");
  const choice = res?.choices?.[0]?.message ?? {};
  const toolCalls = choice.tool_calls?.map((t: J) => ({ name: t.function?.name, arguments: t.function?.arguments }));
  return {
    system,
    input: text(users[users.length - 1]?.content),
    output: toolCalls?.length ? JSON.stringify(toolCalls) : text(choice.content),
    schema: req.response_format?.json_schema?.name ?? (req.response_format?.type === "json_object" ? "json_object" : undefined),
    tools: (req.tools ?? []).map((t: J) => t.function?.name ?? t.name).filter(Boolean),
    inputTokens: res?.usage?.prompt_tokens,
    outputTokens: res?.usage?.completion_tokens,
  };
}

function fromOpenAIResponses(req: J, res: J): Partial<Call> {
  const inp = req.input;
  const items: J[] = typeof inp === "string" ? [{ role: "user", content: inp }] : inp ?? [];
  const users = items.filter((m) => (m.role ?? "user") === "user");
  const system = [req.instructions, ...items.filter((m) => m.role === "system" || m.role === "developer").map((m) => text(m.content))].filter(Boolean).join("\n");
  const out = res?.output_text ?? text((res?.output ?? []).filter((o: J) => o.type === "message"));
  const fcalls = (res?.output ?? []).filter((o: J) => o.type === "function_call").map((o: J) => ({ name: o.name, arguments: o.arguments }));
  return {
    system,
    input: text(users[users.length - 1]?.content ?? users[users.length - 1]),
    output: fcalls.length ? JSON.stringify(fcalls) : out,
    schema: req.text?.format?.name ?? (req.text?.format?.type === "json_object" ? "json_object" : undefined),
    tools: (req.tools ?? []).map((t: J) => t.name ?? t.function?.name).filter(Boolean),
    inputTokens: res?.usage?.input_tokens,
    outputTokens: res?.usage?.output_tokens,
  };
}

function fromAnthropic(req: J, res: J): Partial<Call> {
  const users = (req.messages ?? []).filter((m: J) => m.role === "user");
  const blocks: J[] = res?.content ?? [];
  const tu = blocks.filter((b) => b.type === "tool_use").map((b) => ({ name: b.name, arguments: b.input }));
  return {
    system: text(req.system),
    input: text(users[users.length - 1]?.content),
    output: tu.length ? JSON.stringify(tu) : text(blocks.filter((b) => b.type === "text")),
    schema: req.output_format?.schema ? "json_schema" : undefined,
    tools: (req.tools ?? []).map((t: J) => t.name).filter(Boolean),
    inputTokens: res?.usage?.input_tokens,
    outputTokens: res?.usage?.output_tokens,
  };
}

function fromGemini(req: J, res: J): Partial<Call> {
  const contents: J[] = Array.isArray(req.contents) ? req.contents : [{ role: "user", parts: [{ text: text(req.contents) }] }];
  const users = contents.filter((c) => (c.role ?? "user") === "user");
  const cfg = req.config ?? req.generationConfig ?? {};
  return {
    system: text(cfg.systemInstruction ?? req.systemInstruction),
    input: text(users[users.length - 1]),
    output: res?.text ?? text(res?.candidates?.[0]?.content),
    schema: cfg.responseSchema || cfg.responseJsonSchema ? "json_schema" : cfg.responseMimeType === "application/json" ? "json_object" : undefined,
    tools: (req.tools ?? cfg.tools ?? []).flatMap((t: J) => (t.functionDeclarations ?? []).map((f: J) => f.name)),
    inputTokens: res?.usageMetadata?.promptTokenCount,
    outputTokens: res?.usageMetadata?.candidatesTokenCount,
  };
}

/**
 * Normalize one log record. Accepts:
 *  - Nugget SDK captures: { provider, method, request, response, latency_ms, ts }
 *  - { request, response } pairs from OpenAI, Anthropic or Gemini
 *  - OpenAI Batch API output lines: { custom_id, response: { body } } (request must be joined by caller, so input may be empty)
 *  - Simple records: { input, output, model?, system?, job? }
 */
export function normalize(rec: J): Call | null {
  if (!rec || typeof rec !== "object") return null;
  const req = rec.request ?? rec.req ?? rec.body ?? null;
  const res = rec.response?.body ?? rec.response ?? rec.res ?? null;
  let part: Partial<Call>;
  let model: string;

  if (req) {
    model = String(req.model ?? res?.model ?? rec.model ?? "unknown");
    const anthropic = rec.provider === "anthropic" || res?.type === "message" || (req.system !== undefined && !res?.choices) || model.startsWith("claude");
    if (req.messages && anthropic) part = fromAnthropic(req, res);
    else if (req.messages) part = fromOpenAIChat(req, res);
    else if (req.input !== undefined || req.instructions) part = fromOpenAIResponses(req, res);
    else if (req.contents !== undefined) part = fromGemini(req, res);
    else return null;
  } else if (rec.input !== undefined || rec.prompt !== undefined) {
    model = String(rec.model ?? "unknown");
    part = { system: text(rec.system), input: text(rec.input ?? rec.prompt), output: text(rec.output ?? rec.completion), tools: [] };
  } else return null;

  const input = part.input ?? "";
  const output = part.output ?? "";
  const system = part.system ?? "";
  if (!input && !system) return null;
  return {
    provider: providerOf(model, rec.provider),
    model,
    system,
    input,
    output,
    schema: part.schema,
    tools: part.tools ?? [],
    inputTokens: Math.round(Number(part.inputTokens)) || estTokens(system + input),
    outputTokens: Math.round(Number(part.outputTokens)) || estTokens(output),
    latencyMs: rec.latency_ms ?? rec.latencyMs,
    ts: rec.ts ?? rec.timestamp ?? rec.created_at,
    job: rec.job ?? rec.metadata?.nugget_job ?? req?.metadata?.nugget_job,
  };
}
