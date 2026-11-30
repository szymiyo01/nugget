import type { Report } from "@nuggetai/core";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const usd = (n: number) => (n >= 100 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(2)}`);
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function renderHtml(r: Report): string {
  const good = r.jobs.filter((j) => j.verdict === "good_fit");
  const share = good.reduce((a, j) => a + j.share, 0);
  const label = { good_fit: ["fit", "Small model can take it"], maybe: ["maybe", "Worth testing"], keep: ["keep", "Keep on big model"] } as const;
  const rows = r.jobs.map((j) => `
    <details class="job">
      <summary><span class="mono">${esc(j.name)}</span><span class="num">${j.count.toLocaleString("en-US")}</span><span class="num">${pct(j.share)}</span><span class="num">${usd(j.costUsd)}</span><span class="v ${label[j.verdict][0]}"><i></i>${label[j.verdict][1]}</span></summary>
      <div class="body">
        <p>${esc(j.reason)}</p>
        <div class="facts"><span>Models <b>${esc(j.models.join(", "))}</b></span><span>Median output <b>${j.medianOutputTokens} tokens</b></span><span>JSON outputs <b>${pct(j.jsonRate)}</b></span><span>Distinct answers <b>${pct(j.distinctOutputRate)}</b></span></div>
        <div class="ex"><div><small>Example input</small><pre>${esc(j.sample.input)}</pre></div><div><small>Your model's output</small><pre>${esc(j.sample.output)}</pre></div></div>
      </div>
    </details>`).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nugget report</title><link rel="icon" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJubFQiIHgxPSIwIiB5MT0iMCIgeDI9IjAiIHkyPSIxIj48c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiMyYjI1MWUiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMxNTEyMGUiLz48L2xpbmVhckdyYWRpZW50PjxyYWRpYWxHcmFkaWVudCBpZD0ibmxHIiBjeD0iLjUiIGN5PSIuNTUiIHI9Ii41Ij48c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiNmNmIyMWMiIHN0b3Atb3BhY2l0eT0iLjMyIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZjZiMjFjIiBzdG9wLW9wYWNpdHk9IjAiLz48L3JhZGlhbEdyYWRpZW50PjwvZGVmcz48cmVjdCB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHJ4PSI4LjUiIGZpbGw9InVybCgjbmxUKSIvPjxyZWN0IHg9Ii41IiB5PSIuNSIgd2lkdGg9IjMxIiBoZWlnaHQ9IjMxIiByeD0iOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utb3BhY2l0eT0iLjA5Ii8+PGNpcmNsZSBjeD0iMTYiIGN5PSIxNyIgcj0iMTQiIGZpbGw9InVybCgjbmxHKSIvPjxnIHN0cm9rZT0iIzFhMTUwZiIgc3Ryb2tlLXdpZHRoPSIuMyIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMTYgMTYuNCkgc2NhbGUoMS4xNCkgdHJhbnNsYXRlKC0xNiAtMTYpIj48cGF0aCBkPSJNMTIgNy4yIDIwLjQgNi4yIDE1IDEyLjJaIiBmaWxsPSIjZmZmMWJkIi8+PHBhdGggZD0iTTIwLjQgNi4yIDI1LjQgMTEuNCAxOC40IDE2LjQgMTUgMTIuMloiIGZpbGw9IiNmZmQwNGEiLz48cGF0aCBkPSJNMjUuNCAxMS40IDI0LjQgMjAuNiAxOC40IDE2LjRaIiBmaWxsPSIjZThhMzEyIi8+PHBhdGggZD0iTTI0LjQgMjAuNiAxNy4yIDI1LjYgMTguNCAxNi40WiIgZmlsbD0iI2E5NmEwNSIvPjxwYXRoIGQ9Ik0xNy4yIDI1LjYgOC44IDIyLjQgMTUgMTIuMiAxOC40IDE2LjRaIiBmaWxsPSIjZDA4YTBhIi8+PHBhdGggZD0iTTguOCAyMi40IDYuNiAxMy42IDE1IDEyLjJaIiBmaWxsPSIjZjBiMDI2Ii8+PHBhdGggZD0iTTYuNiAxMy42IDEyIDcuMiAxNSAxMi4yWiIgZmlsbD0iI2ZmZGQ3MCIvPjwvZz48cGF0aCBkPSJNMjYuMiA0LjJsLjU1IDEuNDUgMS40NS41NS0xLjQ1LjU1LS41NSAxLjQ1LS41NS0xLjQ1LTEuNDUtLjU1IDEuNDUtLjU1WiIgZmlsbD0iI2ZmZjdkYyIvPjwvc3ZnPgo=">
<style>
:root{--bg:#f7f4ee;--card:#fdfbf7;--raised:#efe9df;--tx:#1f1b16;--tx2:#5e554a;--mu:#7b7266;--hl:rgba(31,27,22,.09);--gd:#e8a20c;--gdk:#8a5a00;--ok:#16a34a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:400 15px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
.w{max-width:960px;margin:0 auto;padding:56px 24px}
.mono,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}.num{font-variant-numeric:tabular-nums;text-align:right}
.logo{display:flex;align-items:center;gap:8px;font-weight:600}.nug{width:14px;height:14px;background:var(--gd);clip-path:polygon(50% 0,88% 18%,100% 58%,74% 100%,24% 96%,0 60%,14% 16%)}
h1{font-weight:500;font-size:40px;line-height:1.1;letter-spacing:-.03em;margin:40px 0 12px}h1 b{font-weight:500;color:var(--gdk)}
.sub{color:var(--tx2);margin:0}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:32px 0}
.stat{background:var(--card);border:1px solid var(--hl);border-radius:12px;padding:16px 20px}.stat small{color:var(--mu);font-size:13px}.stat b{display:block;font-weight:500;font-size:28px;margin-top:6px}
.table{background:var(--card);border:1px solid var(--hl);border-radius:12px;overflow:hidden}
.head,summary{display:grid;grid-template-columns:minmax(0,1.6fr) 80px 70px 90px minmax(0,1.3fr);gap:12px;align-items:center;padding:0 20px}
.head{height:40px;font-size:13px;color:var(--mu);border-bottom:1px solid var(--hl)}.head span:nth-child(n+2):nth-child(-n+4){text-align:right}
summary{min-height:48px;cursor:pointer;list-style:none;font-size:14px}summary::-webkit-details-marker{display:none}
.job{border-bottom:1px solid var(--hl)}.job:last-child{border-bottom:0}.job[open] summary{background:var(--bg)}
.v{display:flex;align-items:center;gap:8px;color:var(--tx2);font-size:13px}.v i{width:8px;height:8px;border-radius:50%;background:#d8d0c2}.v.fit i{background:var(--gd)}.v.fit{color:var(--tx)}.v.maybe i{background:#f0c35a;opacity:.6}
.body{padding:4px 20px 20px;background:var(--bg)}.body p{color:var(--tx2);margin:8px 0 12px}
.facts{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:13px;color:var(--mu)}.facts b{color:var(--tx);font-weight:500}
.ex{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px}.ex small{color:var(--mu);font-size:12px}
pre{margin:6px 0 0;background:var(--card);border:1px solid var(--hl);border-radius:8px;padding:12px;font-size:12.5px;white-space:pre-wrap;word-break:break-word;max-height:220px;overflow:auto}
.cta{margin-top:32px;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;background:var(--card);border:1px solid var(--hl);border-radius:12px;padding:20px 24px}
.cta a{display:inline-flex;align-items:center;height:40px;padding:0 16px;border-radius:10px;background:var(--tx);color:var(--card);text-decoration:none;font-weight:500;font-size:14px}
.foot{margin-top:24px;font-size:13px;color:var(--mu)}
@media(max-width:700px){.stats{grid-template-columns:1fr}.head{display:none}summary{grid-template-columns:1fr auto;padding:12px 16px}summary .num{display:none}.ex{grid-template-columns:1fr}}
</style></head><body><div class="w">
<div class="logo"><img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJubFQiIHgxPSIwIiB5MT0iMCIgeDI9IjAiIHkyPSIxIj48c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiMyYjI1MWUiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMxNTEyMGUiLz48L2xpbmVhckdyYWRpZW50PjxyYWRpYWxHcmFkaWVudCBpZD0ibmxHIiBjeD0iLjUiIGN5PSIuNTUiIHI9Ii41Ij48c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiNmNmIyMWMiIHN0b3Atb3BhY2l0eT0iLjMyIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjZjZiMjFjIiBzdG9wLW9wYWNpdHk9IjAiLz48L3JhZGlhbEdyYWRpZW50PjwvZGVmcz48cmVjdCB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHJ4PSI4LjUiIGZpbGw9InVybCgjbmxUKSIvPjxyZWN0IHg9Ii41IiB5PSIuNSIgd2lkdGg9IjMxIiBoZWlnaHQ9IjMxIiByeD0iOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utb3BhY2l0eT0iLjA5Ii8+PGNpcmNsZSBjeD0iMTYiIGN5PSIxNyIgcj0iMTQiIGZpbGw9InVybCgjbmxHKSIvPjxnIHN0cm9rZT0iIzFhMTUwZiIgc3Ryb2tlLXdpZHRoPSIuMyIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMTYgMTYuNCkgc2NhbGUoMS4xNCkgdHJhbnNsYXRlKC0xNiAtMTYpIj48cGF0aCBkPSJNMTIgNy4yIDIwLjQgNi4yIDE1IDEyLjJaIiBmaWxsPSIjZmZmMWJkIi8+PHBhdGggZD0iTTIwLjQgNi4yIDI1LjQgMTEuNCAxOC40IDE2LjQgMTUgMTIuMloiIGZpbGw9IiNmZmQwNGEiLz48cGF0aCBkPSJNMjUuNCAxMS40IDI0LjQgMjAuNiAxOC40IDE2LjRaIiBmaWxsPSIjZThhMzEyIi8+PHBhdGggZD0iTTI0LjQgMjAuNiAxNy4yIDI1LjYgMTguNCAxNi40WiIgZmlsbD0iI2E5NmEwNSIvPjxwYXRoIGQ9Ik0xNy4yIDI1LjYgOC44IDIyLjQgMTUgMTIuMiAxOC40IDE2LjRaIiBmaWxsPSIjZDA4YTBhIi8+PHBhdGggZD0iTTguOCAyMi40IDYuNiAxMy42IDE1IDEyLjJaIiBmaWxsPSIjZjBiMDI2Ii8+PHBhdGggZD0iTTYuNiAxMy42IDEyIDcuMiAxNSAxMi4yWiIgZmlsbD0iI2ZmZGQ3MCIvPjwvZz48cGF0aCBkPSJNMjYuMiA0LjJsLjU1IDEuNDUgMS40NS41NS0xLjQ1LjU1LS41NSAxLjQ1LS41NS0xLjQ1LTEuNDUtLjU1IDEuNDUtLjU1WiIgZmlsbD0iI2ZmZjdkYyIvPjwvc3ZnPgo=" width="24" height="24" alt="" style="border-radius:6.5px">nugget</div>
<h1>${good.length ? `${good.length} of your jobs could run on <b>a model you own</b>` : "No clear fit for a small model yet"}</h1>
<p class="sub">From ${r.totalCalls.toLocaleString("en-US")} calls over ${r.days.toFixed(1)} days. Computed on your machine.</p>
<div class="stats">
<div class="stat"><small>Calls a small model could take</small><b>${pct(share)}</b></div>
<div class="stat"><small>Provider spend in these logs</small><b>${usd(r.totalCostUsd)}</b></div>
<div class="stat"><small>Movable spend, per month</small><b>${usd(r.monthlyMovableUsd)}</b></div>
</div>
<div class="table"><div class="head"><span>Job</span><span>Calls</span><span>Share</span><span>Spend</span><span>Verdict</span></div>${rows}</div>
<div class="cta"><div><b>Next: train and prove them</b><div style="color:var(--tx2);font-size:14px">Nugget Cloud trains a small model per job and grades it against yours before you switch.</div></div><a href="https://nugget-five.vercel.app">Open Nugget Cloud</a></div>
<p class="foot">Prices are list-price estimates${r.unknownPriceModels.length ? `; unknown prices for ${esc(r.unknownPriceModels.join(", "))} used $1/$4 per 1M tokens` : ""}. Verdicts are a first pass; every nugget is graded on your traffic before it serves a call.</p>
</div></body></html>`;
}
