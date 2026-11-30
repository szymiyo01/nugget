import Link from "next/link";
import { notFound } from "next/navigation";
import { verdict } from "@nuggetai/core";
import { Shell } from "@/components/Shell";
import { requireWorkspace, pct, usd } from "@/lib/workspace";

export const dynamic = "force-dynamic";

const LABEL = { good_fit: "Small model can take it", maybe: "Worth testing", keep: "Keep on big model" } as const;

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { sb, user, ws } = await requireWorkspace();
  const { data: j } = await sb.from("jobs").select("*").eq("id", id).eq("workspace_id", ws.id).maybeSingle();
  if (!j) notFound();
  const [{ data: calls }, { data: all }] = await Promise.all([
    sb.from("calls").select("id,model,input,output,input_tokens,output_tokens,latency_ms,created_at").eq("job_id", id).order("created_at", { ascending: false }).limit(20),
    sb.from("jobs").select("calls_count").eq("workspace_id", ws.id),
  ]);
  const total = (all ?? []).reduce((a, r) => a + Number(r.calls_count), 0);
  const count = Number(j.calls_count);
  const v = verdict({ count, medianOutputTokens: j.median_output_tokens, jsonRate: j.json_rate, distinctOutputRate: j.distinct_output_rate }, total);
  const lat = (calls ?? []).map((c) => c.latency_ms).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
  const p50 = lat.length ? lat[Math.floor(lat.length / 2)] : null;

  return (
    <Shell email={user.email ?? ""} wsName={ws.name} active="jobs">
      <p className="small"><Link href="/app" className="muted">Jobs</Link></p>
      <div className="ph" style={{ marginTop: 8 }}>
        <div><h1 className="mono" style={{ fontSize: 24 }}>{j.name}</h1><p style={{ marginTop: 8 }}><span className={`v ${v.verdict}`}><i />{LABEL[v.verdict]}</span></p></div>
      </div>
      <div className="card" style={{ padding: 20 }}>
        <p>{v.reason}</p>
        <div className="facts" style={{ marginTop: 12 }}>
          <span>Calls <b className="num">{count.toLocaleString("en-US")}</b></span>
          <span>Share <b>{pct(count / Math.max(1, total))}</b></span>
          <span>Spend <b>{usd(Number(j.cost_usd))}</b></span>
          <span>Median output <b>{j.median_output_tokens} tokens</b></span>
          <span>JSON outputs <b>{pct(j.json_rate)}</b></span>
          <span>Distinct answers <b>{pct(j.distinct_output_rate)}</b></span>
          {p50 !== null && <span>Median latency <b>{p50 >= 1000 ? `${(p50 / 1000).toFixed(1)} s` : `${p50} ms`}</b></span>}
          <span>Models <b>{(j.models ?? []).join(", ")}</b></span>
        </div>
      </div>
      <div className="sec">
        <h2>Recent calls</h2>
        <div className="card">
          {(calls ?? []).map((c) => (
            <div key={c.id} className="callrow">
              <div className="meta"><span>{new Date(c.created_at).toLocaleString("en-GB")}</span><span>{c.model}</span><span>{c.input_tokens} → {c.output_tokens} tokens</span>{c.latency_ms != null && <span>{c.latency_ms} ms</span>}</div>
              <div className="pair"><div><small className="muted">Input</small><pre className="box">{c.input}</pre></div><div><small className="muted">Output</small><pre className="box">{c.output}</pre></div></div>
            </div>
          ))}
          {!calls?.length && <p className="callrow muted">No calls stored for this job.</p>}
        </div>
      </div>
    </Shell>
  );
}
