import Link from "next/link";
import { verdict } from "@nuggetai/core";
import { Shell } from "@/components/Shell";
import { KeyCreator } from "@/components/KeyCreator";
import { requireWorkspace, pct, usd } from "@/lib/workspace";
import { origin } from "@/lib/origin";
import { snippet, cli } from "@/lib/snippets";

export const dynamic = "force-dynamic";

const LABEL = { good_fit: "Small model can take it", maybe: "Worth testing", keep: "Keep on big model" } as const;

export default async function Jobs() {
  const { sb, user, ws } = await requireWorkspace();
  const { data: rows } = await sb.from("jobs").select("id,name,models,calls_count,cost_usd,median_output_tokens,json_rate,distinct_output_rate,first_seen,last_seen").eq("workspace_id", ws.id).order("cost_usd", { ascending: false }).limit(200);
  const jobs = rows ?? [];
  const total = jobs.reduce((a, j) => a + Number(j.calls_count), 0);

  if (!jobs.length) {
    const { count } = await sb.from("api_keys").select("id", { count: "exact", head: true }).eq("workspace_id", ws.id).is("revoked_at", null);
    const endpoint = `${await origin()}/api/v1/ingest`;
    return (
      <Shell email={user.email ?? ""} wsName={ws.name} active="jobs">
        <div className="ph"><div><h1>Find what your AI keeps repeating</h1><p style={{ marginTop: 8 }}>Connect your app and your jobs show up here within minutes.</p></div></div>
        <div className="card empty">
          <div className="steps">
            <div className="step"><span>1</span><div><h3>Create an API key</h3><p className="small">Lets the SDK send copies of your calls to this workspace.</p>{count ? <p className="note">You already have a key. Create another on the Setup page if you lost it.</p> : <KeyCreator workspace={ws.id} />}</div></div>
            <div className="step"><span>2</span><div><h3>Wrap your client</h3><p className="small">Calls still go straight to your provider. Copies are sent after each response, in the background.</p></div></div>
            <div className="step"><span>3</span><div><h3>Send some traffic</h3><p className="small">Jobs appear as calls arrive. A day of traffic gives a solid first report.</p></div></div>
          </div>
          <div>
            <pre className="code">{snippet(endpoint)}</pre>
            <p className="note">Rather try it on old logs first? <code>{cli}</code> runs on your machine and uploads nothing.</p>
          </div>
        </div>
      </Shell>
    );
  }

  const enriched = jobs.map((j) => {
    const v = verdict({ count: Number(j.calls_count), medianOutputTokens: j.median_output_tokens, jsonRate: j.json_rate, distinctOutputRate: j.distinct_output_rate }, total);
    return { ...j, count: Number(j.calls_count), cost: Number(j.cost_usd), ...v };
  });
  const [{ data: first }, { data: last }] = await Promise.all([
    sb.from("calls").select("created_at").eq("workspace_id", ws.id).order("created_at", { ascending: true }).limit(1).maybeSingle(),
    sb.from("calls").select("created_at").eq("workspace_id", ws.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const since = first ? Date.parse(first.created_at) : Math.min(...jobs.map((j) => Date.parse(j.first_seen)));
  const until = last ? Date.parse(last.created_at) : Date.now();
  const days = Math.max(1, (until - since) / 864e5);
  const spend = enriched.reduce((a, j) => a + j.cost, 0);
  const good = enriched.filter((j) => j.verdict === "good_fit");
  const goodShare = good.reduce((a, j) => a + j.count, 0) / Math.max(1, total);
  const movable = (good.reduce((a, j) => a + j.cost, 0) / days) * 30;

  return (
    <Shell email={user.email ?? ""} wsName={ws.name} active="jobs">
      <div className="ph"><div><h1>Your repeated jobs</h1><p style={{ marginTop: 8 }}>{total.toLocaleString("en-US")} calls over {days < 2 ? `${Math.round(days * 24)} hours` : `${Math.round(days)} days`}</p></div></div>
      <div className="stats">
        <div className="card stat"><small>Jobs found</small><b className="num">{enriched.length}</b><em>{good.length} fit a small model</em></div>
        <div className="card stat"><small>Calls a small model could take</small><b className="num">{pct(goodShare)}</b><em>of all calls</em></div>
        <div className="card stat"><small>Provider spend so far</small><b className="num">{usd(spend)}</b><em>at list prices</em></div>
        <div className="card stat"><small>Movable spend</small><b className="num">{usd(movable)}</b><em>per month, estimated</em></div>
      </div>
      <div className="card" style={{ overflowX: "auto" }}>
        <table>
          <thead><tr><th>Job</th><th>Verdict</th><th className="r">Calls</th><th className="h">Share</th><th className="r h">Spend</th><th className="h">Models</th></tr></thead>
          <tbody>
            {enriched.map((j) => (
              <tr key={j.id} className="link">
                <td className="mono" style={{ fontSize: 13 }}><Link href={`/app/jobs/${j.id}`}>{j.name}</Link></td>
                <td><span className={`v ${j.verdict}`}><i />{LABEL[j.verdict]}</span></td>
                <td className="r num">{j.count.toLocaleString("en-US")}</td>
                <td className="h"><span className="bar"><i style={{ width: pct(j.count / Math.max(1, total)) }} /></span><span className="num small muted">{pct(j.count / Math.max(1, total))}</span></td>
                <td className="r num h">{usd(j.cost)}</td>
                <td className="h small muted">{(j.models ?? []).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">Verdicts are a first pass from output shape and volume. Training and side-by-side grading come next.</p>
    </Shell>
  );
}
