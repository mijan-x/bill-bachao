import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_KEY, LOGIN_DOMAIN } from "./config.js";
import { DIVISIONS } from "./districts.js";

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const $ = (id) => document.getElementById(id);
const views = ["v-signup", "v-login", "v-home"];
const show = (v) => views.forEach((x) => ($(x).hidden = x !== v));
const USERNAME = /^[a-z0-9_]{3,24}$/;
const loginEmail = (u) => `${u}@${LOGIN_DOMAIN}`;

// Same rules as supabase/functions/account (the server checks again).
function passwordProblem(pw, username = "") {
  if (pw.length < 8) return "Password: at least 8 characters.";
  if (pw.length > 72) return "Password: at most 72 characters.";
  if (username && pw.toLowerCase().includes(username)) return "Password must not contain your username.";
  if (/^(.)\1+$/.test(pw) || /^(0123456789|12345678|123456789|password|qwertyui)/i.test(pw)) return "Choose a less common password.";
  return null;
}

// District list
for (const [div, ds] of Object.entries(DIVISIONS)) {
  const g = document.createElement("optgroup"); g.label = div + " division";
  for (const d of ds) { const o = document.createElement("option"); o.value = o.textContent = d; g.append(o); }
  $("s-district").append(g);
}
for (const id of ["s-username", "l-username"])
  $(id).addEventListener("input", (e) => { e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); });
document.querySelectorAll(".eye").forEach((b) => b.addEventListener("click", () => {
  const i = $(b.dataset.for); const hidden = i.type === "password";
  i.type = hidden ? "text" : "password"; b.textContent = hidden ? "Hide" : "Show";
}));

async function callAccount(body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/account`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
  return j;
}

async function route() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return show("v-signup");
  const { data: p } = await sb.from("profiles").select("display_name, username, district, upazila").maybeSingle();
  if (!p) return show("v-signup"); // anonymous session from an unfinished signup: reuse it
  $("h-name").textContent = p.display_name;
  $("h-user").textContent = "@" + p.username;
  $("h-place").textContent = `${p.upazila}, ${p.district}`;
  show("v-home");
}

// Create account
$("f-signup").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("s-name").value.trim(), district = $("s-district").value, upazila = $("s-upazila").value.trim();
  const username = $("s-username").value, password = $("s-password").value;
  const err = $("s-err"); err.textContent = "";
  if (!name) return (err.textContent = "Enter your name.");
  if (!district || !upazila) return (err.textContent = "Choose your district and type your upazila or area.");
  if (!USERNAME.test(username)) return (err.textContent = "Username: 3 to 24 small letters, numbers or _.");
  const pwErr = passwordProblem(password, username); if (pwErr) return (err.textContent = pwErr);
  $("s-btn").disabled = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw new Error("Could not start a session. Check your connection.");
    }
    await callAccount({ action: "register", display_name: name, username, district, upazila, password });
    // Log in with the new password so this device holds a normal (non-anonymous) session.
    // (No sign-out first: setting the password already ended the anonymous session on the server.)
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(username), password });
    if (error) throw new Error("Account created. Please log in.");
    $("s-password").value = "";
    await route();
  } catch (x) { err.textContent = x.message; }
  finally { $("s-btn").disabled = false; }
});

// Log in
$("go-recover").addEventListener("click", () => show("v-login"));
$("go-signup").addEventListener("click", () => show("v-signup"));
$("f-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = $("l-username").value, password = $("l-password").value, err = $("l-err");
  err.textContent = "";
  if (!USERNAME.test(username) || !password) return (err.textContent = "Enter your username and password.");
  $("l-btn").disabled = true;
  try {
    await sb.auth.signOut({ scope: "local" }); // drop any unfinished anonymous session on this device
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(username), password });
    if (error) throw new Error(error.status === 429 ? "Too many tries. Wait a few minutes." : "Username or password is wrong.");
    $("l-password").value = "";
    await route();
  } catch (x) { err.textContent = x.message; }
  finally { $("l-btn").disabled = false; }
});

// Signed in: change password, log out
$("f-pw").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("p-new").value, err = $("p-err"), ok = $("p-ok");
  err.textContent = ok.textContent = "";
  const username = $("h-user").textContent.slice(1);
  const pwErr = passwordProblem(pw, username); if (pwErr) return (err.textContent = pwErr);
  $("p-btn").disabled = true;
  const { error } = await sb.auth.updateUser({ password: pw });
  $("p-btn").disabled = false;
  if (error) return (err.textContent = error.message.includes("different") ? "Use a different password from the current one." : "Could not change the password.");
  $("p-new").value = ""; ok.textContent = "Password changed.";
});
$("h-out").addEventListener("click", async () => {
  await sb.auth.signOut({ scope: "local" });
  show("v-login");
});

route().catch(() => show("v-signup"));
