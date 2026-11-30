"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";

export async function createKey(_prev: { key?: string; error?: string }, form: FormData): Promise<{ key?: string; error?: string }> {
  const sb = await supabaseServer();
  const ws = String(form.get("workspace") ?? "");
  const { data, error } = await sb.rpc("create_api_key", { p_workspace: ws, p_name: String(form.get("name") ?? "Default") });
  if (error) return { error: "Could not create a key. Try again." };
  revalidatePath("/app");
  return { key: data as string };
}

export async function revokeKey(form: FormData) {
  const sb = await supabaseServer();
  await sb.rpc("revoke_api_key", { p_id: String(form.get("id") ?? "") });
  revalidatePath("/app");
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/");
}
