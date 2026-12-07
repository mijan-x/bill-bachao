// Bill Bachao accounts: username + password, no real email, phone or meter number.
// The browser first signs in anonymously (supabase.auth.signInAnonymously), then calls this function:
//   { action: "register", display_name, username, district, upazila, password } -> creates the profile
// The password is set on a placeholder login "<username>@users.billbachao.invalid"
// (.invalid is a reserved domain that can never receive mail). Supabase Auth stores only its bcrypt hash.
// Log in on any device: supabase.auth.signInWithPassword({ email: <placeholder>, password }).
// Change password later from the app: supabase.auth.updateUser({ password }).
// This function never stores or logs the password itself.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

const loginEmail = (username: string) => `${username}@users.billbachao.invalid`;
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

export function passwordProblem(pw: string, username: string): string | null {
  if (pw.length < 8) return "Password: at least 8 characters";
  if (pw.length > 72) return "Password: at most 72 characters";
  if (pw.toLowerCase().includes(username)) return "Password must not contain your username";
  if (/^(.)\1+$/.test(pw) || /^(0123456789|12345678|123456789|password|qwertyui)/i.test(pw)) return "Choose a less common password";
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return json({ error: "Sign in first" }, 401);
  const user = who.user;

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: "Send JSON" }, 400); }

  if (body.action === "register") {
    const display_name = clean(body.display_name, 60);
    const username = clean(body.username, 24).toLowerCase();
    const district = clean(body.district, 40);
    const upazila = clean(body.upazila, 60);
    const password = typeof body.password === "string" ? body.password : "";
    if (!display_name) return json({ error: "Enter your name" }, 400);
    if (!/^[a-z0-9_]{3,24}$/.test(username)) return json({ error: "Username: 3 to 24 letters, numbers or _" }, 400);
    if (!district || !upazila) return json({ error: "Choose your district and upazila" }, 400);
    const pwErr = passwordProblem(password, username);
    if (pwErr) return json({ error: pwErr }, 400);

    const { data: existing } = await admin.from("profiles").select("id").eq("id", user.id).maybeSingle();
    if (existing) return json({ error: "This device already has an account" }, 409);

    const { error: insErr } = await admin.from("profiles").insert({ id: user.id, display_name, username, district, upazila });
    if (insErr) {
      if (insErr.code === "23505") return json({ error: "That username is taken" }, 409);
      return json({ error: "Could not create the profile" }, 500);
    }
    const { error: updErr } = await admin.auth.admin.updateUserById(user.id, {
      email: loginEmail(username), password, email_confirm: true,
    });
    if (updErr) {
      await admin.from("profiles").delete().eq("id", user.id); // no profile without a working login
      return json({ error: "Could not set the password" }, 500);
    }
    return json({ username });
  }

  return json({ error: "Unknown action" }, 400);
});
