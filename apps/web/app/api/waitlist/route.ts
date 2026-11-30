import { NextResponse } from "next/server";
import { supabaseAnon } from "@/lib/supabase";

export async function POST(req: Request) {
  let email = "";
  try { email = String((await req.json())?.email ?? "").trim().toLowerCase(); } catch { /* empty */ }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return NextResponse.json({ error: "Enter a valid email" }, { status: 400 });
  const { error } = await supabaseAnon().from("waitlist").insert({ email, source: "landing" });
  if (error && error.code !== "23505") return NextResponse.json({ error: "Try again in a minute" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
