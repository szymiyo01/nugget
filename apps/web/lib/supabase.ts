import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Supabase client bound to the signed-in user's session (server components, actions, route handlers). */
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(url, anon, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* called from a server component; proxy refreshes the session */ }
      },
    },
  });
}

/** Anonymous client for public RPCs (ingest authenticates with the Nugget API key). */
export function supabaseAnon() {
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
}
