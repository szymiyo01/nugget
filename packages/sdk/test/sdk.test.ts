import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import OpenAI from "openai";
import { nugget, flush } from "../src";

const fakeFetch = () => {
  const bodies: any[] = [];
  const f = vi.fn(async (_url: string, init: any) => { bodies.push(JSON.parse(init.body)); return new Response("{}", { status: 202 }); });
  return { f, bodies };
};

const openaiWith = (impl: (url: string, init: any) => Promise<Response>) =>
  new OpenAI({ apiKey: "sk-test", fetch: impl as any, maxRetries: 0 });

const completion = { id: "c1", object: "chat.completion", created: 1, model: "gpt-4o", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "billing" } }], usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 } };

describe("nugget()", () => {
  it("returns the client untouched when disabled", () => {
    const c = openaiWith(async () => new Response("{}"));
    expect(nugget(c, { enabled: false })).toBe(c);
  });

  it("writes captures to local JSONL by default", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nugget-"));
    const ai = nugget(openaiWith(async () => new Response(JSON.stringify(completion), { headers: { "content-type": "application/json" } })), { dir });
    await ai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "system", content: "Classify the ticket" }, { role: "user", content: "charged twice" }] });
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    const files = readdirSync(dir);
    expect(files[0]).toMatch(/^calls-\d{4}-\d{2}-\d{2}\.jsonl$/);
    const rec = JSON.parse(readFileSync(join(dir, files[0]!), "utf8").trim());
    expect(rec).toMatchObject({ provider: "openai", method: "chat.completions.create" });
  });

  it("passes the real OpenAI response through and ships a copy in the background", async () => {
    const { f, bodies } = fakeFetch();
    const ai = nugget(openaiWith(async () => new Response(JSON.stringify(completion), { headers: { "content-type": "application/json" } })), { apiKey: "nk_test", endpoint: "https://x/ingest", fetch: f as any });
    const res = await ai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: "charged twice" }], metadata: { nugget_job: "classify" } });
    expect(res.choices[0]!.message.content).toBe("billing");
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(f).toHaveBeenCalledOnce();
    const cap = bodies[0].calls[0];
    expect(cap).toMatchObject({ provider: "openai", method: "chat.completions.create", job: "classify" });
    expect(cap.response.choices[0].message.content).toBe("billing");
  });

  it("keeps APIPromise helpers working", async () => {
    const ai = nugget(openaiWith(async () => new Response(JSON.stringify(completion), { headers: { "content-type": "application/json" } })), { apiKey: "nk_test", endpoint: "https://x/ingest", fetch: fakeFetch().f as any });
    const { data, response } = await ai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: "hi" }] }).withResponse();
    expect(data.model).toBe("gpt-4o");
    expect(response.status).toBe(200);
  });

  it("never breaks the app when Nugget is down or redact throws", async () => {
    const onError = vi.fn();
    const ai = nugget(openaiWith(async () => new Response(JSON.stringify(completion), { headers: { "content-type": "application/json" } })), {
      apiKey: "nk_down", endpoint: "https://down/ingest", fetch: (async () => { throw new Error("ECONNREFUSED"); }) as any, onError,
      redact: () => { throw new Error("bad redact"); },
    });
    const res = await ai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: "x" }] });
    expect(res.id).toBe("c1");
    await flush();
    expect(onError).toHaveBeenCalled();
  });

  it("propagates provider errors unchanged", async () => {
    const ai = nugget(openaiWith(async () => new Response(JSON.stringify({ error: { message: "nope" } }), { status: 401, headers: { "content-type": "application/json" } })), { apiKey: "nk_err", endpoint: "https://x/ingest", fetch: fakeFetch().f as any });
    await expect(ai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: "x" }] })).rejects.toBeInstanceOf(OpenAI.AuthenticationError);
  });

  it("redact can strip fields or drop a capture", async () => {
    const { f, bodies } = fakeFetch();
    const ai = nugget(openaiWith(async () => new Response(JSON.stringify(completion), { headers: { "content-type": "application/json" } })), {
      apiKey: "nk_redact", endpoint: "https://x/ingest", fetch: f as any,
      redact: (c) => ((c.request as any).messages[0].content.includes("secret") ? null : c),
    });
    await ai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: "secret" }] });
    await ai.chat.completions.create({ model: "gpt-4o", messages: [{ role: "user", content: "fine" }] });
    await new Promise((r) => setTimeout(r, 0));
    await flush();
    expect(bodies.flatMap((b) => b.calls)).toHaveLength(1);
  });
});
