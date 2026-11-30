import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase";

export async function requireWorkspace() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  let { data: ws } = await sb.from("workspaces").select("id,name,plan").order("created_at").limit(1).maybeSingle();
  if (!ws) {
    const name = (user.email ?? "").split("@")[1]?.split(".")[0] ?? "My workspace";
    const { error } = await sb.rpc("create_workspace", { p_name: name });
    if (error) throw new Error("Could not create your workspace");
    ({ data: ws } = await sb.from("workspaces").select("id,name,plan").order("created_at").limit(1).maybeSingle());
  }
  return { sb, user, ws: ws! };
}

export const usd = (n: number) => (n >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : n >= 10 ? `$${n.toFixed(0)}` : `$${n.toFixed(2)}`);
export const pct = (n: number) => `${Math.round(n * 100)}%`;
