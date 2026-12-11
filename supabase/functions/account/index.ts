// Bill Bachao accounts: username + password, no real email, phone or meter number.
// The browser first signs in anonymously (supabase.auth.signInAnonymously), then calls this function:
//   { action: "register", display_name, username, district, upazila, password } -> creates the profile
//   { action: "demo" } -> gives an anonymous session a filled demo household (no password; gone when it logs out)
// The password is set on a placeholder login "<username>@users.billbachao.invalid"
// (.invalid is a reserved domain that can never receive mail). Supabase Auth stores only its bcrypt hash.
// Log in on any device: supabase.auth.signInWithPassword({ email: <placeholder>, password }).
// Change password later from the app: supabase.auth.updateUser({ password }).
// This function never stores or logs the password itself.
// Other actions:
//   { action: "new_code" } (signed in) -> { recovery_code }  a fresh one-time code; the old one stops working
//   { action: "recover", username, code, password } (no sign-in; anon key) -> { recovery_code }  sets a new password
//       if the code matches, and returns a new code because each code works once. 10 tries per network a day.
//   { action: "delete", confirm: <username> } (signed in) -> { deleted: true }  deletes the login; the profile, meters,
//       appliances, readings, recharges, challenge entries and recovery code go with it (ON DELETE CASCADE).
// Recovery codes: 12 characters from 31 unambiguous letters and digits (about 59 bits), shown as XXXX-XXXX-XXXX.
// Only SHA-256(user id + code) is stored, in account_recovery, which browsers cannot read.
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

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  let c = ""; for (const x of b) c += CODE_ALPHABET[x % CODE_ALPHABET.length]; // 256 % 31 bias is negligible here
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
}
// Codes never contain I, L, O, 0 or 1, so a code typed in any case, with or without dashes or spaces, still matches.
const normCode = (c: unknown) => (typeof c === "string" ? c.toUpperCase().replace(/[^A-Z0-9]/g, "") : "");
async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const codeHash = (userId: string, code: string) => sha256(`bill-bachao-recovery:${userId}:${normCode(code)}`);
function sameHex(a: string, b: string) { // constant-time compare
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// deno-lint-ignore no-explicit-any
async function saveNewCode(admin: any, userId: string) {
  const code = newCode();
  const { error } = await admin.from("account_recovery").upsert({ user_id: userId, code_hash: await codeHash(userId, code), created_at: new Date().toISOString() });
  return error ? null : code;
}

// Demo household for judges and visitors: one home meter near the 400-unit step, its appliances and 8 weeks of readings.
const DEMO_APPLIANCES = [
  { catalog_id: "ceiling_fan", name: "Ceiling fan", watts: 70, qty: 3, hours: 8, duty: 1, period: "any" },
  { catalog_id: "split_ac_15t", name: "Split AC, 1.5 ton", watts: 1400, qty: 1, hours: 3, duty: 0.8, period: "evening" },
  { catalog_id: "fridge", name: "Refrigerator", watts: 150, qty: 1, hours: 24, duty: 0.4, period: "always" },
  { catalog_id: "led_bulb", name: "LED light", watts: 12, qty: 8, hours: 6, duty: 1, period: "evening" },
  { catalog_id: "tv_led", name: "LED TV", watts: 80, qty: 1, hours: 4, duty: 1, period: "evening" },
  { catalog_id: "water_pump_home", name: "Water pump (home)", watts: 550, qty: 1, hours: 1, duty: 1, period: "day" },
  { catalog_id: "washing_machine", name: "Washing machine", watts: 500, qty: 1, hours: 1, duty: 1, period: "any" },
  { catalog_id: "rice_cooker", name: "Rice cooker", watts: 700, qty: 1, hours: 1, duty: 1, period: "day" },
  { catalog_id: "iron", name: "Iron", watts: 1000, qty: 1, hours: 0.5, duty: 1, period: "any" },
  { catalog_id: "computer", name: "Computer", watts: 120, qty: 1, hours: 6, duty: 1, period: "day" },
];
export function demoReadings(meter_id: string, now = Date.now()) {
  const DAY = 86_400_000, out = [];
  let kwh = 18_420;
  // A reading every 4 days for 8 weeks, then one an hour ago: about 13.6 units a day, so the month heads past 400.
  for (let d = 56; d >= 0; d -= 4) {
    const at = d === 0 ? now - 3_600_000 : now - d * DAY;
    if (d < 56) kwh += 4 * (13.1 + ((d * 7) % 10) / 10);
    out.push({ meter_id, kwh: Math.round(kwh * 10) / 10, source: "manual", read_at: new Date(at).toISOString() });
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: "Send JSON" }, 400); }

  // Forgotten password: username + recovery code -> new password. Works without signing in.
  if (body.action === "recover") {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const { data: quota } = await admin.rpc("take_api_quota", { p_feature: "recover", p_ip_hash: await sha256("bill-bachao:" + ip), p_ip_cap: 10, p_global_cap: 1000 });
    if (quota !== "ok") return json({ error: "Too many tries. Try again tomorrow." }, 429);
    const username = clean(body.username, 24).toLowerCase(), password = typeof body.password === "string" ? body.password : "";
    const wrong = () => json({ error: "Username or recovery code is wrong." }, 400);
    if (!/^[a-z0-9_]{3,24}$/.test(username) || normCode(body.code).length !== 12) return wrong();
    const pwErr = passwordProblem(password, username);
    if (pwErr) return json({ error: pwErr }, 400);
    const { data: prof } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
    const { data: rec } = prof ? await admin.from("account_recovery").select("code_hash").eq("user_id", prof.id).maybeSingle() : { data: null };
    if (!prof || !rec || !sameHex(rec.code_hash, await codeHash(prof.id, body.code as string))) return wrong();
    const { error: updErr } = await admin.auth.admin.updateUserById(prof.id, { password });
    if (updErr) return json({ error: "Could not set the new password" }, 500);
    const code = await saveNewCode(admin, prof.id); // each code works once
    return json({ username, recovery_code: code });
  }

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return json({ error: "Sign in first" }, 401);
  const user = who.user;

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
    return json({ username, recovery_code: await saveNewCode(admin, user.id) });
  }

  if (body.action === "new_code") {
    const { data: prof } = await admin.from("profiles").select("id").eq("id", user.id).maybeSingle();
    if (!prof) return json({ error: "No account" }, 404);
    const code = await saveNewCode(admin, user.id);
    return code ? json({ recovery_code: code }) : json({ error: "Could not make a code" }, 500);
  }

  // Delete my data: the user types their username to confirm. Deleting the login cascades to everything they own.
  if (body.action === "delete") {
    const { data: prof } = await admin.from("profiles").select("username").eq("id", user.id).maybeSingle();
    if (!prof) return json({ error: "No account" }, 404);
    if (clean(body.confirm, 24).toLowerCase() !== prof.username) return json({ error: "Type your username exactly to confirm." }, 400);
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) return json({ error: "Could not delete the account. Try again." }, 500);
    return json({ deleted: true });
  }


  if (body.action === "demo") {
    if (!user.is_anonymous) return json({ error: "Log out first to try the demo" }, 409);
    const { data: had } = await admin.from("profiles").select("username").eq("id", user.id).maybeSingle();
    if (had) return json({ username: had.username, demo: true });
    const username = "demo_" + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
    const { error: pErr } = await admin.from("profiles").insert({ id: user.id, display_name: "Demo household", username, district: "Dhaka", upazila: "Mirpur" });
    if (pErr) return json({ error: "Could not start the demo" }, 500);
    const undo = async () => {
      await admin.from("meters").delete().eq("owner_id", user.id);
      await admin.from("profiles").delete().eq("id", user.id);
    };
    const { data: meter, error: mErr } = await admin.from("meters")
      .insert({ owner_id: user.id, label: "Home", category: "home", billing: "postpaid", sanctioned_kw: 3 }).select("id").single();
    if (mErr || !meter) { await undo(); return json({ error: "Could not start the demo" }, 500); }
    const { error: aErr } = await admin.from("meter_appliances").insert(DEMO_APPLIANCES.map((a) => ({ ...a, meter_id: meter.id })));
    const { error: rErr } = await admin.from("readings").insert(demoReadings(meter.id));
    if (aErr || rErr) { await undo(); return json({ error: "Could not start the demo" }, 500); }
    return json({ username, demo: true });
  }

  return json({ error: "Unknown action" }, 400);
});
