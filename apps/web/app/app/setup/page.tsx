import { Shell } from "@/components/Shell";
import { KeyCreator } from "@/components/KeyCreator";
import { requireWorkspace } from "@/lib/workspace";
import { origin } from "@/lib/origin";
import { snippet, cli } from "@/lib/snippets";
import { revokeKey } from "../actions";

export const dynamic = "force-dynamic";

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export default async function Setup() {
  const { sb, user, ws } = await requireWorkspace();
  const { data: keys } = await sb.from("api_keys").select("id,name,prefix,created_at,last_used_at,revoked_at").eq("workspace_id", ws.id).order("created_at", { ascending: false });
  const endpoint = `${await origin()}/api/v1/ingest`;
  return (
    <Shell email={user.email ?? ""} wsName={ws.name} active="setup">
      <div className="ph"><h1>Setup</h1></div>
      <div className="sec" style={{ marginTop: 0 }}>
        <h2>API keys</h2>
        <div className="card" style={{ overflowX: "auto" }}>
          <table>
            <thead><tr><th>Key</th><th>Name</th><th className="h">Created</th><th>Last used</th><th></th></tr></thead>
            <tbody>
              {(keys ?? []).map((k) => (
                <tr key={k.id} style={k.revoked_at ? { opacity: 0.45 } : undefined}>
                  <td className="mono" style={{ fontSize: 13 }}>{k.prefix}…</td>
                  <td>{k.name}</td>
                  <td className="h small muted">{new Date(k.created_at).toLocaleDateString("en-GB")}</td>
                  <td className="small muted">{k.revoked_at ? "revoked" : ago(k.last_used_at)}</td>
                  <td className="r">{!k.revoked_at && <form action={revokeKey}><input type="hidden" name="id" value={k.id} /><button className="btn sm">Revoke</button></form>}</td>
                </tr>
              ))}
              {!keys?.length && <tr><td colSpan={5} className="muted small">No keys yet</td></tr>}
            </tbody>
          </table>
        </div>
        <div style={{ marginTop: 12 }}><KeyCreator workspace={ws.id} label="Create a new key" /></div>
      </div>
      <div className="sec">
        <h2>Connect your app</h2>
        <pre className="code">{snippet(endpoint)}</pre>
        <p className="note">Works with openai, @anthropic-ai/sdk and @google/genai. Streaming calls pass through untouched and aren't copied yet. Use the redact option to strip fields before they leave your server.</p>
      </div>
      <div className="sec">
        <h2>Try it on old logs</h2>
        <pre className="code">{cli}</pre>
        <p className="note">Reads .jsonl request/response logs on your machine and writes an HTML report. Nothing is uploaded.</p>
      </div>
    </Shell>
  );
}
