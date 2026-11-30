// Generates examples/logs/sample.jsonl: a week of realistic traffic with three jobs.
import { mkdirSync, writeFileSync } from "node:fs";
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const day = (i) => new Date(Date.UTC(2026, 10, 16 + (i % 7), 9 + (i % 9), i % 60)).toISOString();
const lines = [];
const tickets = [["I was charged twice for my March plan", "billing"], ["Order #{n} still not here after a week", "shipping"], ["App crashes when I upload a photo", "bug"], ["How do I export my data to CSV?", "how_to"], ["Please cancel my subscription", "billing"], ["Package arrived damaged, order {n}", "shipping"], ["Login button does nothing on Safari", "bug"]];
for (let i = 0; i < 620; i++) {
  const [t, label] = rnd(tickets);
  const msg = t.replace("{n}", String(4000 + i));
  lines.push({ provider: "openai", ts: day(i), latency_ms: 900 + (i % 700),
    request: { model: "gpt-4o", messages: [{ role: "system", content: `You classify incoming support tickets for Acme (today is 2026-11-${16 + (i % 7)}). Reply with JSON: {"intent": one of billing, shipping, bug, how_to, "urgency": low|normal|high}.` }, { role: "user", content: msg }], response_format: { type: "json_object" } },
    response: { model: "gpt-4o", choices: [{ message: { role: "assistant", content: JSON.stringify({ intent: label, urgency: rnd(["low", "normal", "normal", "high"]) }) } }], usage: { prompt_tokens: 80 + msg.length / 4, completion_tokens: 14 } } });
}
const vendors = ["Northwind Supply", "Contoso Ltd", "Fabrikam", "Initech", "Globex"];
for (let i = 0; i < 230; i++) {
  const v = rnd(vendors), total = (100 + Math.random() * 4000).toFixed(2);
  const doc = `INVOICE #2026-${100 + i}\n${v}\nDue: 2026-12-${10 + (i % 18)}\nTotal: $${total}`;
  lines.push({ provider: "anthropic", ts: day(i * 3), latency_ms: 1400 + (i % 900),
    request: { model: "claude-sonnet-4-5", system: "Extract the invoice number, vendor, due date and total from the invoice text. Return JSON only.", messages: [{ role: "user", content: doc }] },
    response: { type: "message", content: [{ type: "text", text: JSON.stringify({ number: `2026-${100 + i}`, vendor: v, due: `2026-12-${10 + (i % 18)}`, total: Number(total) }) }], usage: { input_tokens: 70, output_tokens: 38 } } });
}
for (let i = 0; i < 90; i++) {
  const reply = "Hi there,\n\n" + Array.from({ length: 12 }, () => rnd(["Thanks so much for reaching out about this.", "I completely understand how frustrating that must be.", "I've looked into your account and here is what happened.", "We've issued a credit that will appear within five business days.", "If anything else comes up, just reply to this email.", "Our team is rolling out a fix this week."])).join(" ") + ` (ref ${i})`;
  lines.push({ provider: "openai", ts: day(i * 7), latency_ms: 4200,
    request: { model: "gpt-4o", messages: [{ role: "system", content: "You are Acme's support agent. Write a warm, personal reply to the customer." }, { role: "user", content: `Customer message ${i}: ${rnd(tickets)[0]}` }] },
    response: { choices: [{ message: { content: reply } }], usage: { prompt_tokens: 60, completion_tokens: 420 } } });
}
mkdirSync(new URL("./logs/", import.meta.url), { recursive: true });
writeFileSync(new URL("./logs/sample.jsonl", import.meta.url), lines.sort(() => Math.random() - 0.5).map((l) => JSON.stringify(l)).join("\n") + "\n");
console.log(lines.length, "calls");
