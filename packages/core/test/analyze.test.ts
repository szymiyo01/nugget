import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { analyze, normalize, jobName, template } from "../src";

const calls = readFileSync(new URL("../../../examples/logs/sample.jsonl", import.meta.url), "utf8")
  .trim().split("\n").map((l) => normalize(JSON.parse(l))!).filter(Boolean);

describe("normalize", () => {
  it("reads OpenAI chat and Anthropic messages", () => {
    expect(calls).toHaveLength(940);
    expect(calls.some((c) => c.provider === "anthropic" && c.system.startsWith("Extract"))).toBe(true);
  });
  it("reads the Responses API", () => {
    const c = normalize({ request: { model: "gpt-4.1-mini", instructions: "Tag the review", input: "Great shoes" }, response: { output_text: "positive", usage: { input_tokens: 9, output_tokens: 1 } } })!;
    expect(c).toMatchObject({ system: "Tag the review", input: "Great shoes", output: "positive", outputTokens: 1 });
  });
  it("reads Gemini", () => {
    const c = normalize({ request: { model: "gemini-2.5-flash", contents: "Translate to French: hello", config: { systemInstruction: "Translate" } }, response: { text: "bonjour" } })!;
    expect(c.provider).toBe("google");
    expect(c.output).toBe("bonjour");
  });
});

describe("analyze", () => {
  const r = analyze(calls);
  it("finds the three jobs despite injected dates", () => {
    expect(r.jobs.map((j) => j.count).sort((a, b) => b - a)).toEqual([620, 230, 90]);
  });
  it("names jobs from the prompt", () => {
    const names = r.jobs.map((j) => j.name);
    expect(names).toContain("classify_support_ticket");
    expect(names.some((n) => n.startsWith("extract_invoice"))).toBe(true);
  });
  it("gives sensible verdicts", () => {
    const by = Object.fromEntries(r.jobs.map((j) => [j.count, j.verdict]));
    expect(by[620]).toBe("good_fit");
    expect(by[230]).toBe("good_fit");
    expect(by[90]).toBe("keep");
  });
  it("estimates cost and movable spend", () => {
    expect(r.totalCostUsd).toBeGreaterThan(0);
    expect(r.monthlyMovableUsd).toBeGreaterThan(0);
    expect(r.unknownPriceModels).toEqual([]);
  });
});

it("templates volatile values", () => {
  expect(template('Order 4821 for "Jan Kowalski" on 2026-11-02, mail jan@x.pl')).toBe("order <n> for <str> on <date>, mail <email>");
  expect(jobName({ system: "You classify incoming support tickets", input: "", output: "", tools: [], provider: "openai", model: "x", inputTokens: 0, outputTokens: 0 })).toBe("classify_support_ticket");
});
