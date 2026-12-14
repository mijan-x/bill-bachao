import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_KEY, LOGIN_DOMAIN } from "./config.js";
import { DIVISIONS } from "./districts.js";
import { T, lang, isBn, setLang, missing, n0, n1, nf, kwhS, digits, fmtDate, weekday, appl, applStore, dist, place, actionLabel, tipText, applyStatic } from "./i18n.js";

const E = window.Energy; // shared/energy.js (copied to web/app/energy.js)
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const $ = (id) => document.getElementById(id);
const USERNAME = /^[a-z0-9_]{3,24}$/;
const loginEmail = (u) => `${u}@${LOGIN_DOMAIN}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Local calendar date (the database's current_date is UTC, which is a day behind in Dhaka after midnight).
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const isoLocal = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const CAT_LABEL = { home: "Home", business: "Business", industry: "Industry", agriculture: "Agriculture" };
const catL = (c) => (isBn() ? T(c) : CAT_LABEL[c]);
// Scope: households first; shops are in beta; industry and agriculture come later, after their rates are checked.
const SCOPE_PILL = { business: "Beta", industry: "Rough estimate · coming soon", agriculture: "Rough estimate · coming soon" };
// One line under every bill figure: it is an estimate, and which official order the rates come from and from when.
// Demand kW and meter rent as printed on the bill; either may be unknown (then left out of the estimate).
const billOpts = (m) => ({ kw: +m.sanctioned_kw || 0, meterRent: m.meter_rent_tk == null ? 0 : +m.meter_rent_tk });
function rateNote(cat, kw, rent) {
  const t = S.tariffs[cat];
  const row = (S.tariffRows || []).filter((r) => r.category === cat).sort((x, y) => (x.effective_from < y.effective_from ? 1 : -1))[0];
  if (!t || !t.verified || !row) return T("ⓘ Rough estimate, not your official bill. Rates not yet verified.");
  // A home bill also has a demand charge (Tk 42 per kW of sanctioned load); without the load the estimate leaves it out.
  const noKw = !(+kw > 0), noRent = rent == null;
  const extra = cat === "home" && (noKw || noRent) ? " " + T(noKw && noRent ? "Excludes demand charge and meter rent." : noKw ? "Excludes demand charge." : "Excludes meter rent.") : "";
  return `<span title="${esc(row.source || "")}">${T("ⓘ Estimate, not your official bill. BERC rates from {d}.", { d: fmtDate(row.effective_from) })}${esc(extra)}</span>`;
}
// The app's default meter names follow the language; names the user typed stay as typed.
const ml = (label) => (label === "Home meter" || label === "Shop meter" ? T(label) : label);
const COLORS = ["#F59E0B", "#2563EB", "#0E9F6E", "#93B4F5", "var(--chart-rest)"];
window.__i18nMissing = missing; // for checking translations from the console

// ---------------------------------------------------------------- state
const S = { user: null, profile: null, meters: [], tariffs: E.TARIFFS, tariffRows: [], catalog: [], editing: null, solar: null, weather: null, weatherErr: "", challenge: null, entries: [] };

// ---------------------------------------------------------------- views
const AUTH_VIEWS = ["v-signup", "v-login", "v-recover", "v-code"], APP_VIEWS = ["v-dash", "v-meter", "v-read", "v-solar", "v-agent", "v-account"];
function showAuth(v) { $("app").hidden = true; $("auth").hidden = false; AUTH_VIEWS.forEach((x) => ($(x).hidden = x !== v)); }
function showApp(v) {
  if (v !== "v-agent") { stopSpeaking(); stopListening(); }
  $("auth").hidden = true; $("app").hidden = false;
  APP_VIEWS.forEach((x) => ($(x).hidden = x !== v));
  const tab = { "v-dash": "dash", "v-account": "account", "v-read": "read", "v-meter": "meter-new", "v-solar": "solar", "v-agent": "agent" }[v];
  document.querySelectorAll("[data-go]").forEach((b) => b.classList.toggle("on", b.dataset.go === tab && !b.classList.contains("add-meter")));
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- data
async function loadAll() {
  const [{ data: { user } }, prof, meters, tariffs, catalog, ch, entries, solar, solarPrices] = await Promise.all([
    sb.auth.getUser(),
    sb.from("profiles").select("display_name, username, district, upazila").maybeSingle(),
    sb.from("meters").select("id,label,category,billing,sanctioned_kw,meter_rent_tk,created_at, meter_appliances(id,catalog_id,name,watts,qty,hours,duty,period), recharges(id,amount_tk,balance_after_tk,recharged_on,created_at), readings(id,kwh,balance_tk,source,read_at)").order("created_at"),
    sb.from("tariffs").select("category,kind,data,source,verified,effective_from"),
    sb.from("appliance_catalog").select("*").order("name"),
    sb.from("challenges").select("id, day, start_hour, end_hour, target_kwh").eq("day", today()).maybeSingle(),
    sb.from("challenge_entries").select("challenge_id, kwh_moved, actions, by_meter, challenges(day)").order("created_at", { ascending: false }).limit(90),
    sb.from("solar_assumptions").select("*").order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    sb.from("solar_prices").select("key,kind,chemistry,voltage,kwh,kw,watts,price_tk,status,verified_on"),
  ]);
  S.solar = solar.data ?? null;
  S.solarPrices = solarPrices.data ?? [];
  S.challenge = ch.data ?? null;
  S.entries = entries.data ?? [];
  S.user = user; S.profile = prof.data;
  S.meters = meters.data ?? [];
  S.tariffRows = tariffs.data ?? [];
  if (S.tariffRows.length) S.tariffs = Object.assign({}, E.TARIFFS, E.tariffsFromRows(S.tariffRows));
  S.catalog = catalog.data ?? [];
}

// Converts DB rows to the engine's appliance shape.
const toEngine = (a) => ({ name: a.name, watts: +a.watts, qty: +a.qty, hours: +a.hours, duty: +a.duty, period: a.period });

// ---------------------------------------------------------------- auth screens
// District list (values stay English, the names shown follow the language).
function buildDistricts() {
  const sel = $("s-district"), cur = sel.value;
  sel.innerHTML = `<option value="">${esc(T("Choose district"))}</option>`;
  for (const [div, ds] of Object.entries(DIVISIONS)) {
    const g = document.createElement("optgroup"); g.label = T("{d} division", { d: dist(div) });
    for (const d of ds) { const o = document.createElement("option"); o.value = d; o.textContent = dist(d); g.append(o); }
    sel.append(g);
  }
  sel.value = cur;
}
for (const id of ["s-username", "l-username"])
  $(id).addEventListener("input", (e) => { e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); });
const updateEyes = () => document.querySelectorAll(".eye").forEach((b) => (b.textContent = T($(b.dataset.for).type === "password" ? "Show" : "Hide")));
document.querySelectorAll(".eye").forEach((b) => b.addEventListener("click", () => {
  const i = $(b.dataset.for); i.type = i.type === "password" ? "text" : "password"; updateEyes();
}));

// Same rules as supabase/functions/account (the server checks again).
function passwordProblem(pw, username = "") {
  if (pw.length < 8) return T("Password: at least 8 characters.");
  if (pw.length > 72) return T("Password: at most 72 characters.");
  if (username && pw.toLowerCase().includes(username)) return T("Password must not contain your username.");
  if (/^(.)\1+$/.test(pw) || /^(0123456789|12345678|123456789|password|qwertyui)/i.test(pw)) return T("Choose a less common password.");
  return null;
}

async function callAccount(body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/account`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(T(j.error || "Something went wrong. Try again."));
  return j;
}

$("f-signup").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("s-name").value.trim(), district = $("s-district").value, upazila = $("s-upazila").value.trim();
  const username = $("s-username").value, password = $("s-password").value;
  const err = $("s-err"); err.textContent = "";
  if (!name) return (err.textContent = T("Enter your name."));
  if (!district || !upazila) return (err.textContent = T("Choose your district and type your upazila or area."));
  if (!USERNAME.test(username)) return (err.textContent = T("Username: 3 to 24 small letters, numbers or _."));
  const pwErr = passwordProblem(password, username); if (pwErr) return (err.textContent = pwErr);
  $("s-btn").disabled = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw new Error(T("Could not start a session. Check your connection."));
    }
    const reg = await callAccount({ action: "register", display_name: name, username, district, upazila, password });
    // (No sign-out first: setting the password already ended the anonymous session on the server.)
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(username), password });
    if (error) throw new Error(T("Account created. Please log in."));
    $("s-password").value = "";
    if (reg.recovery_code) showCode(reg.recovery_code, username); else await route();
  } catch (x) { err.textContent = x.message; }
  finally { $("s-btn").disabled = false; }
});

$("go-login").addEventListener("click", () => showAuth("v-login"));
// Demo household (for judges and visitors): an anonymous session with sample appliances and readings; no password.
$("go-demo").addEventListener("click", async () => {
  const b = $("go-demo"), err = $("s-err"); err.textContent = ""; b.disabled = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session?.user?.is_anonymous) {
      await sb.auth.signOut({ scope: "local" });
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw new Error(T("Could not start a session. Check your connection."));
    }
    await callAccount({ action: "demo" });
    await route();
  } catch (x) { err.textContent = x.message; }
  finally { b.disabled = false; }
});
$("go-signup").addEventListener("click", () => showAuth("v-signup"));
$("f-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = $("l-username").value, password = $("l-password").value, err = $("l-err");
  err.textContent = "";
  if (!USERNAME.test(username) || !password) return (err.textContent = T("Enter your username and password."));
  $("l-btn").disabled = true;
  try {
    await sb.auth.signOut({ scope: "local" }); // drop any unfinished anonymous session on this device
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(username), password });
    if (error) throw new Error(T(error.status === 429 ? "Too many tries. Wait a few minutes." : "Username or password is wrong."));
    $("l-password").value = "";
    await route();
  } catch (x) { err.textContent = x.message; }
  finally { $("l-btn").disabled = false; }
});

// ---------------------------------------------------------------- recovery code
// Shown once after sign-up and after a reset (each code works once). The user must tick "saved" to continue.
let CODE = null;
function showCode(code, username) {
  CODE = { code, username };
  $("code-val").textContent = code; $("code-ok").checked = false; $("code-go").disabled = true;
  showAuth("v-code");
}
async function copyText(t, btn) {
  try { await navigator.clipboard.writeText(t); } catch {
    const ta = Object.assign(document.createElement("textarea"), { value: t }); document.body.append(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* */ } ta.remove();
  }
  const old = btn.textContent; btn.textContent = T("Copied"); setTimeout(() => (btn.textContent = old), 1500);
}
function saveCodeFile(code, username) {
  const txt = `Bill Bachao recovery code\nUsername: ${username}\nCode: ${code}\n\nUse it on the log-in screen: "Forgot your password?". Each code works once.\n`;
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([txt], { type: "text/plain" })), download: `bill-bachao-recovery-${username}.txt` });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
$("code-copy").addEventListener("click", (e) => copyText(CODE.code, e.currentTarget));
$("code-dl").addEventListener("click", () => saveCodeFile(CODE.code, CODE.username));
$("code-ok").addEventListener("change", (e) => ($("code-go").disabled = !e.target.checked));
$("code-go").addEventListener("click", async () => { CODE = null; $("code-val").textContent = ""; await route(); });

$("go-recover").addEventListener("click", () => { $("rc-username").value = $("l-username").value; showAuth("v-recover"); });
$("rc-back").addEventListener("click", () => showAuth("v-login"));
$("f-recover").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = $("rc-username").value.trim().toLowerCase(), code = $("rc-code").value, password = $("rc-password").value, err = $("rc-err");
  err.textContent = "";
  if (!USERNAME.test(username) || code.replace(/[^a-z0-9]/gi, "").length !== 12) return (err.textContent = T("Enter your username and the 12-character code."));
  const pwErr = passwordProblem(password, username); if (pwErr) return (err.textContent = pwErr);
  $("rc-btn").disabled = true;
  try {
    // Signed out: the request carries only the public key; the server checks the code.
    const r = await fetch(`${SUPABASE_URL}/functions/v1/account`, { method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({ action: "recover", username, code, password }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(T(j.error || "Something went wrong. Try again."));
    await sb.auth.signOut({ scope: "local" });
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(username), password });
    if (error) throw new Error(T("Password changed. Please log in."));
    $("rc-code").value = $("rc-password").value = "";
    if (j.recovery_code) showCode(j.recovery_code, username); else await route();
  } catch (x) { err.textContent = x.message; }
  finally { $("rc-btn").disabled = false; }
});

// ---------------------------------------------------------------- account screen
$("a-code-btn").addEventListener("click", async () => {
  $("a-code-ok").textContent = $("a-code-err").textContent = ""; $("a-code-btn").disabled = true;
  try {
    const j = await callAccount({ action: "new_code" });
    $("a-code").textContent = j.recovery_code; $("a-code").hidden = false;
    $("a-code-ok").textContent = T("Save this code now. It is shown only once, and your old code no longer works.");
    saveCodeFile(j.recovery_code, S.profile?.username ?? "account");
  } catch (x) { $("a-code-err").textContent = x.message; }
  finally { $("a-code-btn").disabled = false; }
});
$("d-confirm").addEventListener("input", (e) => ($("d-btn").disabled = e.target.value.trim().toLowerCase() !== (S.profile?.username ?? "\u0000")));
$("d-btn").addEventListener("click", async () => {
  $("d-err").textContent = ""; $("d-btn").disabled = true;
  try {
    await callAccount({ action: "delete", confirm: $("d-confirm").value });
    await sb.auth.signOut({ scope: "local" });
    S.meters = []; S.profile = null; AG.msgs = []; stopSpeaking(); $("dlg-del").close();
    $("d-confirm").value = ""; $("a-code").hidden = true; $("a-code").textContent = "";
    showAuth("v-signup"); $("s-err").textContent = T("Your account and all its data were deleted.");
  } catch (x) { $("d-err").textContent = x.message; $("d-btn").disabled = false; }
});
$("f-pw").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("p-new").value, err = $("p-err"), ok = $("p-ok");
  err.textContent = ok.textContent = "";
  const pwErr = passwordProblem(pw, S.profile?.username ?? ""); if (pwErr) return (err.textContent = pwErr);
  $("p-btn").disabled = true;
  const { error } = await sb.auth.updateUser({ password: pw });
  $("p-btn").disabled = false;
  if (error) return (err.textContent = T(error.message.includes("different") ? "Use a different password from the current one." : "Could not change the password."));
  $("p-new").value = ""; ok.textContent = T("Password changed.");
});
$("h-out").addEventListener("click", async () => {
  await sb.auth.signOut({ scope: "local" });
  S.meters = []; S.profile = null; AG.msgs = []; stopSpeaking();
  $("a-code").hidden = true; $("a-code").textContent = ""; $("a-code-ok").textContent = ""; $("d-confirm").value = ""; $("d-btn").disabled = true;
  showAuth("v-login");
});

// ---------------------------------------------------------------- navigation
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]"); if (!b) return;
  const go = b.dataset.go;
  if (go === "dash") { renderDash(); showApp("v-dash"); }
  else if (go === "meter-new") openEditor(null);
  else if (go === "account") showApp("v-account");
  else if (go === "read") openRead(null);
  else if (go === "solar") openSolar();
  else if (go === "agent") openAgent();
});

// ---------------------------------------------------------------- calculations per meter
// ---------------------------------------------------------------- tonight's challenge: what it does to each meter
// Each action either uses less (lights off, TV, AC warmer or off, standby) or moves use after 11 PM (pump, rice cooker...).
// Actions are matched to meters by their label (the dashboard merges the same action across meters by label and adds the kWh).
const isMove = (id) => String(id).startsWith("shift:");
function challengeByMeter(ids, w) {
  const pick = new Set(ids), out = {};
  const picked = E.challengeActions(allAppliances(), w?.heat_index_c, w?.tmax_c).actions.filter((a) => pick.has(a.id));
  for (const m of S.meters) {
    let sv = 0, mv = 0;
    const mine = E.challengeActions((m.meter_appliances ?? []).map(toEngine), w?.heat_index_c, w?.tmax_c).actions;
    for (const a of picked) for (const b of mine) if (b.id !== "standby" && b.label === a.label) { if (isMove(b.id)) mv += b.kwh; else sv += b.kwh; }
    out[m.id] = { s: Math.round(sv * 100) / 100, m: Math.round(mv * 100) / 100 };
  }
  if (pick.has("standby") && S.meters[0]) out[S.meters[0].id].s = Math.round((out[S.meters[0].id].s + 0.05) * 100) / 100; // once per home
  return out;
}
// This calendar month's entries for one meter. Entries saved before by_meter existed are worked out from their actions.
function challengeMonth(m) {
  const ym = today().slice(0, 7);
  let saved = 0, moved = 0, nights = 0;
  for (const e of S.entries ?? []) {
    if (!e.challenges?.day?.startsWith(ym)) continue;
    const b = (e.by_meter ?? challengeByMeter(e.actions ?? [], e.challenges.day === today() ? S.weather?.days?.[0] : null))[m.id];
    if (!b || !(+b.s > 0 || +b.m > 0)) continue;
    saved += +b.s || 0; moved += +b.m || 0; nights++;
  }
  return { saved: Math.round(saved * 100) / 100, moved: Math.round(moved * 100) / 100, nights };
}
const tkSmall = (v) => (v > 0 && v < 1 ? T("less than Tk 1") : T("about Tk {n}", { n: n0(v) }));

function meterMath(m) {
  const list = (m.meter_appliances ?? []).map(toEngine);
  const day = E.totalDailyKwh(list), month = E.monthlyKwh(list);
  const t = S.tariffs[m.category];
  const bill = E.bill(m.category, month, billOpts(m), S.tariffs);
  const evening = list.reduce((s, a) => s + (a.period === "evening" ? E.dailyKwh(a) : 0), 0);
  const shares = E.shares(list).sort((a, b) => b.kwh - a.kwh);
  // Biggest saving idea: one hour less of the largest appliance (if it runs at least 1 hour).
  let idea = null;
  const order = list.map((a, i) => ({ i, k: E.dailyKwh(a) })).sort((a, b) => b.k - a.k);
  const top = order.find((o) => list[o.i].hours >= 1 && list[o.i].period !== "always");
  const out = { list, day, month, bill, t, evening: day ? Math.round((evening / day) * 100) : 0, shares, idea };
  const readings = [...(m.readings ?? [])].map((r) => ({ id: r.id, kwh: r.kwh == null ? null : +r.kwh, balance: r.balance_tk == null ? null : +r.balance_tk, at: new Date(r.read_at).getTime(), source: r.source }));
  out.readings = readings.sort((a, b) => b.at - a.at);
  out.lastKwh = out.readings.find((r) => r.kwh != null) ?? null;
  // Postpaid and prepaid: real use from kWh readings, when there are two or more.
  out.actual = E.monthFromReadings(readings.filter((r) => r.kwh != null));
  out.usage = E.usageFromReadings(readings.filter((r) => r.kwh != null));
  if (out.actual) {
    out.actualBill = E.bill(m.category, out.actual.projected, billOpts(m), S.tariffs);
    // pace = units so far / days elapsed, so the warning matches the daily use shown on the card
    out.guard = E.slabGuard(m.category, out.actual.unitsSoFar, Math.max(0.5, out.actual.elapsed), out.actual.daysInMonth, S.tariffs);
  }
  // Saving idea priced at the month's real units when readings exist (slab rates depend on the total).
  if (top) {
    const w = E.whatIf(list, { index: top.i, hours: list[top.i].hours - 1 }, m.category, out.actual ? out.actual.projected : month, S.tariffs);
    if (w.monthlyTkSaved > 0) out.idea = { name: list[top.i].name, ...w };
  }
  // Tonight's challenge this month: kWh used less comes off the appliance estimate (meter readings already include it);
  // kWh moved after 11 PM changes nothing on a home bill, so it is only reported.
  const ch = challengeMonth(m), base = out.actual ? out.actual.projected : month;
  out.ch = { ...ch, tk: ch.saved > 0 ? Math.max(0, E.bill(m.category, base, billOpts(m), S.tariffs).total - E.bill(m.category, Math.max(0, base - ch.saved), billOpts(m), S.tariffs).total) : 0 };
  if (ch.saved > 0 && !out.actual) {
    out.monthBase = month; out.month = Math.round(Math.max(0, month - ch.saved) * 100) / 100;
    out.bill = E.bill(m.category, out.month, billOpts(m), S.tariffs);
  }
  if (m.billing === "prepaid") {
    const rs = [...(m.recharges ?? [])].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const perDayKwh = out.actual ? out.actual.perDay : day;
    const est = perDayKwh * E.costPerKwh(m.category, S.tariffs);
    const st = E.prepaidStatus(rs.map((r) => ({ at: new Date(r.created_at).getTime(), balanceAfter: +(r.balance_after_tk ?? r.amount_tk) })),
      readings.filter((r) => r.balance != null).map((r) => ({ at: r.at, balance: r.balance })), est);
    if (st) { out.balance = st.balance; out.daysLeft = st.daysLeft; out.perDayTk = st.perDayTk; out.balSource = st.source; }
    out.recent = rs.slice(0, 3);
  }
  return out;
}

// ---------------------------------------------------------------- dashboard
function donut(shares, total) {
  const top = shares.slice(0, 4), rest = shares.slice(4).reduce((s, x) => s + x.kwh, 0);
  const parts = top.map((s, i) => ({ name: s.name, kwh: s.kwh, c: COLORS[i] }));
  if (rest > 0) parts.push({ name: "Other", kwh: rest, c: COLORS[4] });
  const sum = parts.reduce((s, p) => s + p.kwh, 0) || 1, R = 54, C = 2 * Math.PI * R;
  let off = 0;
  const arcs = parts.map((p) => { const len = (p.kwh / sum) * C; const g = Math.max(0, len - 3); const el = `<circle r="${R}" cx="70" cy="70" fill="none" style="stroke:${p.c}" stroke-width="18" stroke-dasharray="${g} ${C - g}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; return el; }).join("");
  const legend = parts.map((p) => `<div><i style="background:${p.c}"></i><span>${esc(appl(p.name))}</span><b>${digits(Math.round((p.kwh / sum) * 100))}%</b></div>`).join("");
  return `<div class="donut-row"><svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="${esc(T("Share of electricity by appliance"))}">${arcs}<text x="70" y="68" text-anchor="middle" font-size="22" font-weight="700" class="dn-big">${n0(total)}</text><text x="70" y="86" text-anchor="middle" font-size="10" class="dn-small">${esc(T("kWh / month"))}</text></svg><div class="legend">${legend}</div></div>`;
}

function meterCard(m) {
  const x = meterMath(m);
  const head = `<div class="row"><span class="eyebrow">${esc(ml(m.label))} · ${esc(T(m.billing))} · ${esc(catL(m.category))}</span>${SCOPE_PILL[m.category] ? `<span class="pill gray">${esc(T(SCOPE_PILL[m.category]))}</span>` : ""}</div>`;
  let main = "";
  if (!x.list.length) {
    main = `<div class="note amber">${esc(T("⚠️ No appliances yet. Add them so we can estimate your use."))}</div>`;
  } else if (m.billing === "postpaid" && x.actual) {
    const a = x.actual, b = x.actualBill, edge = b.toNext != null && x.t.kind === "slab" ? E.bill(m.category, a.unitsSoFar, {}, S.tariffs) : null;
    const nextEdge = edge && edge.toNext != null ? a.unitsSoFar + edge.toNext : null;
    main = `<div class="big"><span class="cur">${T("Tk")}</span><b>${n0(b.total)}</b><span class="unit">${T("projected this month")}</span></div>`;
    if (nextEdge != null) main += `<div><div class="bar"><i style="width:${Math.min(100, (a.unitsSoFar / nextEdge) * 100)}%"></i></div><div class="barlbl"><span>${T("{n} kWh used so far", { n: n0(a.unitsSoFar) })}</span><span>${T("Next slab at {n} kWh", { n: n0(nextEdge) })}</span></div></div>`;
    if (!x.guard.crossing && x.t.kind === "slab") {
      main += `<div class="note amber">✅ <span>${T("At {p} kWh a day you stay under the next slab this month. Projected: {n} kWh.", { p: n1(a.perDay), n: n0(a.projected) })}</span></div>`;
    }
  } else if (m.billing === "postpaid") {
    const edge = x.bill.toNext != null ? x.month + x.bill.toNext : null;
    const nextRate = edge != null ? E.marginalRate(m.category, edge, S.tariffs) : null;
    main = `<div class="big"><span class="cur">${T("Tk")}</span><b>${n0(x.bill.total)}</b><span class="unit">${T("estimated this month")}</span></div>`;
    if (edge != null) {
      main += `<div><div class="bar"><i style="width:${Math.min(100, (x.month / edge) * 100)}%"></i></div><div class="barlbl"><span>${T("{n} kWh a month", { n: n0(x.month) })}</span><span>${T("Next slab at {n} kWh", { n: n0(edge) })}</span></div></div>`;
      const close = x.bill.toNext <= Math.max(15, edge * 0.1);
      main += `<div class="note ${close ? "red" : "amber"}">⚡ <span>${close ? `<b>${T("Close to the next slab.")}</b> ` : ""}${T("You are about {n} kWh under the {e}-unit slab. Units above it cost Tk {r} each.", { n: n0(x.bill.toNext), e: n0(edge), r: nf(nextRate, 2) })}</span></div>`;
    } else {
      main += `<div class="barlbl"><span>${T("{n} kWh a month at Tk {r} per kWh", { n: n0(x.month), r: nf(x.bill.rate, 2) })}</span></div>`;
    }
    main += x.lastKwh ? `<p class="hint">${T("📏 Last reading {k} kWh on {d}. Read the meter again tomorrow to see your real daily use.", { k: n1(x.lastKwh.kwh), d: fmtDate(isoLocal(x.lastKwh.at)) })}</p>` : `<p class="hint">${T("📏 Estimated from your appliances. Read your meter to see your real use.")}</p>`;
  } else {
    if (x.balance == null) {
      main = `<div class="note amber">${T("💳 Add your current balance to see how many days it lasts.")}</div>`;
    } else {
      const low = E.lowBalance(x.daysLeft);
      main = `<div class="big"><span class="cur">${T("Tk")}</span><b>${n0(x.balance)}</b><span class="unit">${T("balance (estimated)")}</span></div>
        <div><div class="bar green"><i style="width:${Math.min(100, ((x.daysLeft ?? 0) / 30) * 100)}%"></i></div></div>
        <div class="row"><span class="pill ${low ? "red" : "green"}">${x.daysLeft == null ? "—" : T(x.daysLeft === 1 ? "About {n} day left" : "About {n} days left", { n: digits(x.daysLeft) })}</span><span class="muted">${T("Tk {n} a day", { n: n0(x.perDayTk) })}${x.balSource === "readings" ? T(" (from readings)") : ""}</span></div>
        ${low ? `<div class="note red">🔔 <span><b>${T("Recharge soon.")}</b> ${T("Your balance may run out in under 5 days.")}</span></div>` : ""}`;
    }
    main += `<form class="inline recharge" data-meter="${m.id}" novalidate><input type="number" inputmode="decimal" min="1" max="100000" step="1" placeholder="${esc(T("Amount, Tk"))}" aria-label="${esc(T("Recharge amount in taka"))}"><button class="btn" type="submit">${T("+ Recharge")}</button></form>
      ${x.recent?.length ? `<div class="mini">${x.recent.map((r) => `<div><span>${T("Recharged {d}", { d: esc(fmtDate(r.recharged_on)) })}</span><b>${T("Tk {n}", { n: n0(r.amount_tk) })}</b></div>`).join("")}</div>` : ""}`;
  }
  const stats = !x.list.length ? "" : x.actual
    ? `<div class="stats"><div class="stat"><b>${n1(x.actual.perDay)}</b><span>${T("kWh a day (meter)")}</span></div><div class="stat"><b>${n0(x.actual.projected)}</b><span>${T("kWh this month (projected)")}</span></div><div class="stat"><b>${digits(x.evening)}%</b><span>${T("evening use (appliances)")}</span></div></div>`
    : `<div class="stats"><div class="stat"><b>${n1(x.day)}</b><span>${T("kWh a day (estimate)")}</span></div><div class="stat"><b>${x.monthBase != null ? n1(x.month) : n0(x.month)}</b><span>${T("kWh a month")}</span></div><div class="stat"><b>${digits(x.evening)}%</b><span>${T("evening use")}</span></div></div>`;
  const chNote = x.ch && (x.ch.saved > 0 || x.ch.moved > 0) ? `<div class="note green">🌙 <span><b>${T("Tonight's challenge this month:")}</b> ${x.ch.saved > 0
    ? T(x.actual ? "{k} kWh used less ({t} off). Your meter readings already count it." : "{k} kWh used less ({t} off), taken off the estimate above.", { k: nf(x.ch.saved, 2), t: tkSmall(x.ch.tk) })
    : T("no units cut yet.")}${x.ch.moved > 0 ? " " + T(m.category === "home" ? "{k} kWh moved after 11 PM: that eases the evening peak but does not lower a home bill, because home rates are the same at every hour." : "{k} kWh moved after 11 PM, out of the evening peak.", { k: nf(x.ch.moved, 2) }) : ""}</span></div>` : "";
  const idea = x.idea ? `<div class="note blue">💡 <span><b>${T("Easiest saving:")}</b> ${T("use the {x} 1 hour less a day to save about Tk {t} a month.", { x: esc(appl(x.idea.name)), t: n0(x.idea.monthlyTkSaved) })}</span></div>` : "";
  return `<div class="card meter-card">${head}${main}${stats}${x.list.length ? `<p class="hint">${rateNote(m.category, m.sanctioned_kw, m.meter_rent_tk)}</p>` : ""}${chNote}${idea}</div>`;
}
function whereCard(m) {
  const x = meterMath(m);
  return x.list.length ? `<div class="card"><h2>${T("Where {m}'s electricity goes", { m: esc(ml(m.label)) })}</h2>${donut(x.shares, x.month)}</div>` : "";
}

// ---------------------------------------------------------------- weather and evening challenge
const allAppliances = () => S.meters.flatMap((m) => (m.meter_appliances ?? []).map(toEngine));
async function loadWeather() {
  try {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/weather`, { method: "POST", headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${session.access_token}` } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Weather is not available right now.");
    S.weather = j; S.weatherErr = "";
  } catch (x) { S.weather = null; S.weatherErr = x.message; }
  if (!$("v-dash").hidden) renderToday();
}
const wIcon = (d) => (d.heat_index_c >= 41 ? "🥵" : (d.rain_mm ?? 0) >= 5 || (d.rain_prob_pct ?? 0) >= 60 ? "🌧️" : (d.radiation_mj ?? 0) >= 15 ? "☀️" : "⛅");
const dayName = (iso, i) => (i === 0 ? T("Today") : i === 1 ? T("Tomorrow") : weekday(iso));

function renderToday() {
  const list = allAppliances(), w = S.weather?.days?.[0] ?? null;
  // weather card
  if (!S.weather) {
    $("d-weather").innerHTML = `<h2>${T("Weather tips")}</h2><p class="hint">${esc(T(S.weatherErr || "Loading the forecast for your area…"))}</p>`;
  } else {
    const tips = E.weatherTips(w, list);
    $("d-weather").innerHTML = `<div class="wx"><div class="ic">${wIcon(w)}</div><div><b>${T("{t}°C today", { t: n0(w.tmax_c) })}</b><div class="hint">${T("Feels like {f}°C · rain {r}% · {p}", { f: n0(w.heat_index_c), r: digits(w.rain_prob_pct ?? 0), p: esc(place(S.weather.place)) })}</div></div></div>
      ${tips.length ? tips.map((t) => `<div class="tip"><b>${esc(T(t.title))}</b><span>${esc(tipText(t.text))}${t.kwh > 0 ? " " + T(t.moved ? "Moves about {k} kWh out of the peak." : "Saves about {k} kWh.", { k: kwhS(t.kwh) }) : ""}</span></div>`).join("") : `<div class="tip"><b>${T("No special tip today")}</b><span>${T("Normal weather for your appliances.")}</span></div>`}
      <div class="wdays">${S.weather.days.map((d, i) => `<div><span>${dayName(d.day, i)}</span><b>${wIcon(d)} ${n0(d.tmax_c)}° / ${n0(d.tmin_c)}°</b></div>`).join("")}</div>
      <p class="hint">${T("Forecast: Open-Meteo")}</p>`;
  }
  // challenge card
  const c = S.challenge;
  if (!c || !list.length) { $("d-challenge").innerHTML = `<h2>${T("Tonight's challenge")}</h2><p class="hint">${T(c ? "Add appliances to your meter to join." : "No challenge today.")}</p>`; return; }
  const { safe, actions } = E.challengeActions(list, w?.heat_index_c, w?.tmax_c);
  S.chActions = actions;
  const target = E.challengeTarget(actions, +c.target_kwh);
  const mine = S.entries.find((e) => e.challenge_id === c.id);
  const done = new Set(mine?.actions ?? []);
  const moved = actions.filter((a) => done.has(a.id)).reduce((s, a) => s + a.kwh, 0);
  const days = S.entries.filter((e) => +e.kwh_moved > 0 && e.challenges?.day).map((e) => e.challenges.day);
  const points = S.entries.reduce((s, e) => s + Math.round(+e.kwh_moved * 100), 0);
  const h = new Date().getHours(), when = h < c.start_hour ? T("Tonight · {a} to {b} PM", { a: digits(c.start_hour - 12), b: digits(c.end_hour - 12) }) : h < c.end_hour ? T("Happening now") : T("Log what you did tonight");
  $("d-challenge").innerHTML = `<div class="row"><div><h2>${T("Tonight's challenge")}</h2><p class="hint">${when} · ${T("ease the evening peak")}</p></div><span class="pill ${safe ? "green" : "red"}">${T(safe ? "✓ Safe to join" : "🥵 Too hot")}</span></div>
    ${safe ? "" : `<div class="note red">🥵 <span>${T("It feels like {f}°C. Keep cooling on tonight; only the other actions count.", { f: n0(w.heat_index_c) })}</span></div>`}
    <div><div class="bar"><i style="width:${Math.min(100, (moved / target) * 100)}%"></i></div><div class="barlbl"><span>${T("{m} of {t} kWh moved", { m: `<b id="ch-moved">${nf(moved, 1)}</b>`, t: nf(target, 1) })}</span><span>${moved >= target ? T("🎉 Goal reached") : ""}</span></div></div>
    <form id="f-challenge" class="acts">${actions.map((a) => `<label><input type="checkbox" value="${esc(a.id)}" data-kwh="${a.kwh}" ${done.has(a.id) ? "checked" : ""}><span>${esc(actionLabel(a.label))}</span><em>−${T("{n} kWh", { n: kwhS(a.kwh) })}</em></label>`).join("")}
      <p class="hint ch-split" id="ch-split">${splitText(actions.filter((a) => done.has(a.id)))}</p>
      <button class="btn" type="submit" id="ch-save">${T(mine ? "Update tonight's actions" : "Join tonight")} ✓</button></form>
    <div class="chstats"><div class="stat"><b>${n0(points)}</b><span>${T("points")}</span></div><div class="stat"><b>${digits(E.streak(days, today()))}</b><span>${T("night streak")}</span></div><div class="stat"><b>${n1(S.entries.reduce((s, e) => s + +e.kwh_moved, 0))}</b><span>${T("kWh moved in total")}</span></div></div>
    <p class="hint">${T("kWh figures are estimates from your appliances.")}</p>`;
}

// "Tonight: x kWh used less (about Tk y off this month's bill) · z kWh moved after 11 PM (no change to a home bill)".
function splitText(picked) {
  if (!picked.length) return T("Tick what you did. Using less lowers your bill; moving use after 11 PM eases the peak.");
  const by = challengeByMeter(picked.map((a) => a.id), S.weather?.days?.[0]);
  let sv = 0, mv = 0, tk = 0, homeMove = false;
  for (const m of S.meters) {
    const b = by[m.id]; if (!b) continue;
    sv += b.s; mv += b.m; if (b.m > 0 && m.category === "home") homeMove = true;
    if (b.s > 0) { const x = meterMath(m), base = x.actual ? x.actual.projected : (x.monthBase ?? x.month); tk += E.bill(m.category, base, billOpts(m), S.tariffs).total - E.bill(m.category, Math.max(0, base - b.s), billOpts(m), S.tariffs).total; }
  }
  const parts = [];
  if (sv > 0) parts.push(T("{k} kWh used less ({t} off this month's bill)", { k: nf(sv, 2), t: tkSmall(tk) }));
  if (mv > 0) parts.push(T(homeMove ? "{k} kWh moved after 11 PM (no change to a home bill)" : "{k} kWh moved after 11 PM", { k: nf(mv, 2) }));
  return T("Tonight: {x}.", { x: parts.join(" · ") });
}
document.addEventListener("change", (e) => {
  const f = e.target.closest("#f-challenge"); if (!f) return;
  const checked = [...f.querySelectorAll("input:checked")];
  $("ch-moved").textContent = nf(checked.reduce((s, i) => s + +i.dataset.kwh, 0), 1);
  const ids = new Set(checked.map((i) => i.value));
  $("ch-split").textContent = splitText((S.chActions ?? []).filter((a) => ids.has(a.id)));
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("#f-challenge"); if (!f) return;
  e.preventDefault();
  const checked = [...f.querySelectorAll("input:checked")], ids = checked.map((i) => i.value);
  const kwh = Math.round(checked.reduce((s, i) => s + +i.dataset.kwh, 0) * 10) / 10;
  $("ch-save").disabled = true;
  const { error } = await sb.from("challenge_entries").upsert(
    { challenge_id: S.challenge.id, owner_id: S.user.id, meter_id: S.meters[0]?.id ?? null, kwh_moved: kwh, actions: ids, by_meter: challengeByMeter(ids, S.weather?.days?.[0]) },
    { onConflict: "challenge_id,owner_id" });
  if (error) { $("ch-save").disabled = false; $("status").textContent = T("Could not save tonight's actions."); return; }
  await loadAll(); renderDash(); // the meter cards change too: units used less come off this month's estimate
  if ($("ch-split")) $("ch-split").textContent = T("✓ Saved. Your meter card shows this month's effect.") + " " + $("ch-split").textContent;
});

function renderDash() {
  const p = S.profile, h = new Date().getHours();
  $("d-daypart").textContent = T(h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : "evening");
  $("d-name").textContent = p.display_name.split(" ")[0];
  const fromReadings = S.meters.some((m) => meterMath(m).actual);
  $("d-sub").hidden = true;
  $("d-meters").innerHTML = S.meters.map(meterCard).join("");
  $("d-wheres").innerHTML = S.meters.map(whereCard).join("");
  renderToday();
  $("me-initial").textContent = p.display_name[0]?.toUpperCase() ?? "?";
  $("me-user").textContent = p.username; $("me-place").textContent = `${p.upazila}, ${dist(p.district)}`;
  $("a-sub").textContent = `@${p.username} · ${p.upazila}, ${dist(p.district)}`;
  $("a-name").textContent = p.display_name; $("a-initial").textContent = p.display_name[0]?.toUpperCase() ?? "?";
  const demo = p.username.startsWith("demo_"); $("row-pw").hidden = demo; $("a-demo").hidden = !demo;
  $("a-meters").innerHTML = S.meters.length ? S.meters.map((m) => `<div class="acct-meter">
      <span class="ic" aria-hidden="true">${m.category === "business" ? "🏪" : "🏠"}</span>
      <span class="tx"><b>${esc(ml(m.label))}</b><small>${esc(T(m.billing))} · ${esc(catL(m.category))}</small></span>
      <span class="acts"><button class="btn sm" type="button" data-read="${m.id}">${T("📷 Read meter")}</button><button class="btn ghost sm" type="button" data-edit="${m.id}">${T("Edit meter")}</button></span>
    </div>`).join("") : `<p class="hint">${T("No meters yet.")}</p>`;
}

$("a-meters").addEventListener("click", (e) => {
  const b = e.target.closest("[data-edit]"); if (b) openEditor(S.meters.find((m) => m.id === b.dataset.edit));
  const r = e.target.closest("[data-read]"); if (r) openRead(r.dataset.read);
});
// Account settings open in dialogs; closing one clears what was typed in it.
document.querySelectorAll("[data-dlg]").forEach((b) => b.addEventListener("click", () => $(b.dataset.dlg).showModal()));
document.querySelectorAll("dialog.dlg").forEach((d) => {
  d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) d.close(); });
  d.addEventListener("close", () => {
    d.querySelectorAll("input").forEach((i) => (i.value = "")); d.querySelectorAll(".err,.ok").forEach((x) => (x.textContent = ""));
    if (d.id === "dlg-code") { $("a-code").hidden = true; $("a-code").textContent = ""; }
    if (d.id === "dlg-del") $("d-btn").disabled = true;
  });
});
$("d-meters").addEventListener("submit", async (e) => {
  const f = e.target.closest("form.recharge"); if (!f) return;
  e.preventDefault();
  const amt = +f.querySelector("input").value, m = S.meters.find((x) => x.id === f.dataset.meter);
  if (!(amt > 0 && amt <= 100000)) { f.querySelector("input").focus(); return; }
  const now = meterMath(m).balance ?? 0;
  f.querySelector("button").disabled = true;
  const { error } = await sb.from("recharges").insert({ meter_id: m.id, amount_tk: amt, balance_after_tk: Math.round((now + amt) * 100) / 100, recharged_on: today() });
  if (error) { $("status").textContent = T("Could not save the recharge."); f.querySelector("button").disabled = false; return; }
  await loadAll(); renderDash();
});

// ---------------------------------------------------------------- meter editor
function draftFrom(m) {
  if (!m) return { id: null, label: S.meters.length ? "" : T("Home meter"), billing: "postpaid", category: "home", kw: "", rent: "", balance: "", items: [] };
  return { id: m.id, label: m.label, billing: m.billing, category: m.category, kw: +m.sanctioned_kw || "", rent: m.meter_rent_tk == null ? "" : +m.meter_rent_tk, balance: "",
    items: (m.meter_appliances ?? []).map((a) => ({ catalog_id: a.catalog_id, name: a.name, watts: +a.watts, qty: +a.qty, hours: +a.hours, duty: +a.duty, period: a.period })) };
}

function openEditor(m) {
  S.editing = draftFrom(m);
  S.editingName = m ? ml(m.label) : null;
  editorTitle();
  $("m-label").value = S.editing.label; $("m-kw").value = S.editing.kw; $("m-rent").value = S.editing.rent; $("m-balance").value = "";
  $("m-delete").hidden = !m; $("m-delete").dataset.sure = ""; $("m-delete").textContent = T("Delete this meter");
  $("m-cancel").hidden = !S.meters.length; $("m-err").textContent = "";
  renderEditor(); showApp("v-meter");
}

function editorTitle() {
  $("m-title").textContent = S.editingName ? T("Edit {m}", { m: S.editingName }) : T(S.meters.length ? "Add a meter" : "Set up your meter");
}
function renderEditor() {
  const d = S.editing;
  document.querySelectorAll("[data-billing]").forEach((b) => b.classList.toggle("on", b.dataset.billing === d.billing));
  document.querySelectorAll("[data-cat]").forEach((b) => b.classList.toggle("on", b.dataset.cat === d.category));
  $("m-bal-wrap").hidden = !(d.billing === "prepaid" && !d.id);
  // catalog for this category first, then the rest
  const sel = $("m-add"); sel.innerHTML = `<option value="">${esc(T("+ Add an appliance"))}</option>`;
  const mine = S.catalog.filter((c) => c.categories.includes(d.category)), other = S.catalog.filter((c) => !c.categories.includes(d.category));
  const grp = (label, list) => { if (!list.length) return; const g = document.createElement("optgroup"); g.label = label; list.forEach((c) => { const o = document.createElement("option"); o.value = c.id; o.textContent = `${appl(c.name)} (${digits(c.watts_min)}–${digits(c.watts_max)} W)`; g.append(o); }); sel.append(g); };
  grp(T("Common for {c}", { c: catL(d.category) }), mine); grp(T("Others"), other);
  const o = document.createElement("option"); o.value = "__custom"; o.textContent = T("Something else (type its watts)"); sel.append(o);

  $("m-count").textContent = d.items.length ? T(d.items.length === 1 ? "{n} item" : "{n} items", { n: digits(d.items.length) }) : "";
  $("m-list").innerHTML = d.items.length ? d.items.map((a, i) => `
    <div class="app" data-i="${i}">
      <div class="top"><input class="name" data-f="name" value="${esc(appl(a.name))}" maxlength="40" aria-label="${esc(T("Appliance name"))}"><div class="kwh">${n1(E.dailyKwh(a))}<small>${T("kWh/day")}</small></div><button type="button" class="x" data-rm="${i}" aria-label="${esc(T("Remove {x}", { x: appl(a.name) }))}">×</button></div>
      <div class="ctrls">
        <label>${T("Qty")}<input type="number" data-f="qty" min="1" max="500" step="1" value="${a.qty}"></label>
        <label>${T("Watts")}<input type="number" data-f="watts" min="1" max="100000" step="1" value="${a.watts}"></label>
        <label>${T("Hours/day")}<input type="number" data-f="hours" min="0" max="24" step="0.5" value="${a.hours}"></label>
      </div>
    </div>`).join("") : `<div class="empty">${T("Add the appliances on this meter: fans, lights, fridge, AC, pump…")}</div>`;
  renderEstimate();
}

function renderEstimate() {
  const d = S.editing, list = d.items.map((a) => ({ ...a }));
  const day = E.totalDailyKwh(list), month = E.monthlyKwh(list);
  const t = S.tariffs[d.category];
  const b = E.bill(d.category, month, { kw: +d.kw || 0, meterRent: d.rent === "" ? 0 : +d.rent }, S.tariffs);
  $("m-est").innerHTML = `<span class="eyebrow">${T("Estimated usage")}</span><div class="big"><b style="font-size:34px">${T("{n} kWh/day", { n: n1(day) })}</b><span class="unit">${T("about {n} kWh a month", { n: n0(month) })}</span></div>
    <div class="row"><span>${T("Estimated monthly bill")}</span><b>${T("Tk {n}", { n: n0(b.total) })}</b></div>
    <div class="hint">${rateNote(d.category, d.kw, d.rent === "" ? null : d.rent)}</div>`;
}

document.querySelectorAll("[data-billing]").forEach((b) => b.addEventListener("click", () => { S.editing.billing = b.dataset.billing; renderEditor(); }));
document.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => { S.editing.category = b.dataset.cat; renderEditor(); }));
$("m-label").addEventListener("input", (e) => (S.editing.label = e.target.value));
$("m-kw").addEventListener("input", (e) => { S.editing.kw = e.target.value; renderEstimate(); });
$("m-rent").addEventListener("input", (e) => { S.editing.rent = e.target.value; renderEstimate(); });
$("m-add").addEventListener("change", (e) => {
  const v = e.target.value; if (!v) return;
  if (v === "__custom") S.editing.items.push({ catalog_id: null, name: isBn() ? appl("My appliance") : "My appliance", watts: 100, qty: 1, hours: 2, duty: 1, period: "any" });
  else { const c = S.catalog.find((x) => x.id === v); S.editing.items.push({ catalog_id: c.id, name: c.name, watts: c.default_watts, qty: 1, hours: +c.default_hours, duty: +c.duty, period: c.period }); }
  renderEditor();
});
$("m-list").addEventListener("input", (e) => {
  const row = e.target.closest("[data-i]"), f = e.target.dataset.f; if (!row || !f) return;
  const a = S.editing.items[+row.dataset.i];
  a[f] = f === "name" ? applStore(e.target.value) : +e.target.value;
  if (f !== "name") { row.querySelector(".kwh").firstChild.textContent = n1(E.dailyKwh(a)); renderEstimate(); }
});
$("m-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-rm]"); if (!b) return;
  S.editing.items.splice(+b.dataset.rm, 1); renderEditor();
});
$("m-cancel").addEventListener("click", () => { renderDash(); showApp("v-dash"); });

function draftProblem(d) {
  if (!d.label.trim()) return T("Give this meter a name, for example Home meter or Shop meter.");
  if (!d.items.length) return T("Add at least one appliance.");
  for (const a of d.items) {
    if (!a.name.trim()) return T("Every appliance needs a name.");
    if (!(a.watts >= 1 && a.watts <= 100000)) return T("{x}: watts must be between 1 and 100,000.", { x: appl(a.name) });
    if (!(Number.isInteger(a.qty) && a.qty >= 1 && a.qty <= 500)) return T("{x}: quantity must be a whole number from 1 to 500.", { x: appl(a.name) });
    if (!(a.hours >= 0 && a.hours <= 24)) return T("{x}: hours a day must be between 0 and 24.", { x: appl(a.name) });
  }
  const kw = d.kw === "" ? 0 : +d.kw;
  if (!(kw >= 0 && kw < 10000)) return T("Max demand must be 0 or more.");
  if (d.rent !== "" && !(+d.rent >= 0 && +d.rent <= 10000)) return T("Meter rent must be 0 or more.");
  if (d.billing === "prepaid" && !d.id && $("m-balance").value !== "" && !(+$("m-balance").value >= 0)) return T("Balance must be 0 or more.");
  return null;
}

$("f-meter").addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = S.editing, err = $("m-err"); err.textContent = "";
  const p = draftProblem(d); if (p) return (err.textContent = p);
  $("m-save").disabled = true;
  try {
    const row = { label: d.label.trim(), billing: d.billing, category: d.category, sanctioned_kw: d.kw === "" ? 0 : +d.kw, meter_rent_tk: d.rent === "" ? null : +d.rent };
    let id = d.id;
    if (id) {
      const { error } = await sb.from("meters").update(row).eq("id", id); if (error) throw error;
      const { error: delErr } = await sb.from("meter_appliances").delete().eq("meter_id", id); if (delErr) throw delErr;
    } else {
      const { data, error } = await sb.from("meters").insert({ ...row, owner_id: S.user.id }).select("id").single(); if (error) throw error;
      id = data.id;
      const bal = +$("m-balance").value;
      if (d.billing === "prepaid" && bal > 0) {
        const { error: rErr } = await sb.from("recharges").insert({ meter_id: id, amount_tk: bal, balance_after_tk: bal, recharged_on: today() }); if (rErr) throw rErr;
      }
    }
    const items = d.items.map((a) => ({ meter_id: id, catalog_id: a.catalog_id, name: a.name.trim().slice(0, 40), watts: Math.round(a.watts), qty: a.qty, hours: a.hours, duty: a.duty, period: a.period }));
    const { error: aErr } = await sb.from("meter_appliances").insert(items); if (aErr) throw aErr;
    await loadAll(); renderDash(); showApp("v-dash");
    if (!S.weather) loadWeather();
  } catch (x) { err.textContent = T("Could not save. Check your connection and try again."); console.error(x); }
  finally { $("m-save").disabled = false; }
});

$("m-delete").addEventListener("click", async () => {
  const d = S.editing; if (!d.id) return;
  if ($("m-delete").dataset.sure !== "1") { $("m-delete").dataset.sure = "1"; $("m-delete").textContent = T("Tap again to delete this meter and its history"); return; }
  $("m-delete").dataset.sure = ""; $("m-delete").textContent = T("Delete this meter");
  const { error } = await sb.from("meters").delete().eq("id", d.id);
  if (error) return ($("m-err").textContent = T("Could not delete the meter."));
  await loadAll();
  if (S.meters.length) { renderDash(); showApp("v-dash"); } else openEditor(null);
});


// ---------------------------------------------------------------- read my meter
const OCR_URL = `${SUPABASE_URL}/functions/v1/ocr-meter`;
const R = { blob: null, ocr: null, warned: "" };

function openRead(meterId) {
  if (!S.meters.length) return openEditor(null);
  const sel = $("r-meter");
  readOptions();
  if (meterId) sel.value = meterId;
  resetRead(); showApp("v-read");
}
function readOptions() {
  const sel = $("r-meter"), cur = sel.value;
  sel.innerHTML = S.meters.map((m) => `<option value="${m.id}">${esc(ml(m.label))} · ${esc(T(m.billing))}</option>`).join("");
  if (cur && S.meters.some((m) => m.id === cur)) sel.value = cur;
}
function resetRead() {
  R.blob = null; R.ocr = null; R.warned = "";
  $("r-prev").hidden = true; $("r-ph").hidden = false; $("r-read").disabled = true;
  $("r-err").textContent = ""; $("f-reading").hidden = true; $("r-cam").value = ""; $("r-gal").value = "";
  renderReadMeter();
}
const curMeter = () => S.meters.find((m) => m.id === $("r-meter").value);
// Under the kWh field: the last reading, and once a number is in, how many kWh the meter counted since then.
function sinceLast() {
  const m = curMeter(); if (!m) return;
  const last = meterMath(m).lastKwh, v = $("r-kwh").value === "" ? null : +$("r-kwh").value;
  if (!last) { $("r-last").textContent = T("This is the first reading for this meter. Read it again in a few days to see how many kWh you used."); return; }
  const base = T("Last reading: {k} kWh on {d}.", { k: n1(last.kwh), d: fmtDate(isoLocal(last.at)) });
  if (v == null || !(v >= last.kwh)) { $("r-last").textContent = base; return; }
  const days = Math.max(0.1, (Date.now() - last.at) / 864e5), used = v - last.kwh;
  $("r-last").innerHTML = `${esc(base)} <b>${esc(T("Used since then: {k} kWh in {d} days (about {a} kWh a day).", { k: n1(used), d: n1(days), a: n1(used / days) }))}</b>`;
}
$("r-kwh").addEventListener("input", sinceLast);
function renderReadMeter() {
  const m = curMeter(); if (!m) return;
  $("r-bal-wrap").hidden = m.billing !== "prepaid";
  const x = meterMath(m);
  sinceLast();
  // Each reading with the kWh counted since the reading before it (readings are newest first).
  const older = (i) => x.readings.slice(i + 1).find((o) => o.kwh != null);
  const used = (r, i) => { const o = r.kwh != null && older(i); if (!o || r.kwh < o.kwh) return ""; const d = Math.max(0.1, (r.at - o.at) / 864e5);
    return `<small class="since">${T("+{k} kWh in {d} days", { k: n1(r.kwh - o.kwh), d: n1(d) })}</small>`; };
  const rows = x.readings.slice(0, 6).map((r, i) => `<div><span>${fmtDate(isoLocal(r.at))} · ${T(r.source === "photo" ? "📷 photo" : "✍️ typed")}${used(r, i)}</span><b>${[r.kwh != null ? T("{n} kWh", { n: n1(r.kwh) }) : "", r.balance != null ? T("Tk {n}", { n: n0(r.balance) }) : ""].filter(Boolean).join(" · ")}<button type="button" class="x" data-del-reading="${r.id}" aria-label="${esc(T("Remove this reading"))}">×</button></b></div>`).join("");
  $("r-history").innerHTML = `<h2>${T("Recent readings")}</h2>${rows ? `<div class="hist">${rows}</div>` : `<div class="empty">${T("No readings yet for {m}.", { m: esc(ml(m.label)) })}</div>`}
    ${x.usage.perDay != null ? `<p class="hint">${T("Real use from readings: {k} over {d} days.", { k: `<b>${T("{n} kWh a day", { n: n1(x.usage.perDay) })}</b>`, d: n1(x.usage.spanDays) })}</p>` : ""}
    ${x.usage.dropped ? `<div class="note red">⚠️ <span>${T("A reading is lower than an earlier one, so daily use can't be worked out. Remove the wrong reading with ×. If the meter was replaced, remove the old readings.")}</span></div>` : ""}`;
}
$("r-history").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-del-reading]"); if (!b) return;
  if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = T("Remove?"); return; }
  const { error } = await sb.from("readings").delete().eq("id", b.dataset.delReading);
  if (error) { $("r-ferr").textContent = T("Could not remove the reading."); return; }
  await loadAll(); renderReadMeter();
});
$("r-meter").addEventListener("change", () => { R.warned = ""; $("r-ferr").textContent = ""; renderReadMeter(); });

// Shrink big phone photos to <= 1600 px JPEG before upload (faster, fewer tokens, works for most formats).
async function prepare(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    $("r-prev").src = c.toDataURL("image/jpeg", 0.7);
    return await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
  } finally { URL.revokeObjectURL(url); }
}
async function onPick(input) {
  const f = input.files[0]; if (!f) return;
  $("r-err").textContent = ""; $("f-reading").hidden = true;
  try { R.blob = await prepare(f); $("r-prev").hidden = false; $("r-ph").hidden = true; $("r-read").disabled = false; }
  catch { R.blob = null; $("r-err").textContent = T("This phone could not open that image. Use a JPG or PNG (on iPhone: Settings → Camera → Formats → Most Compatible)."); }
}
$("r-cam").addEventListener("change", (e) => onPick(e.target));
$("r-gal").addEventListener("change", (e) => onPick(e.target));

$("r-read").addEventListener("click", async () => {
  if (!R.blob) return;
  const btn = $("r-read"); btn.disabled = true; R.busy = true; btn.textContent = T("Reading…"); $("r-err").textContent = "";
  try {
    const fd = new FormData(); fd.append("photo", R.blob, "meter.jpg");
    const r = await fetch(OCR_URL, { method: "POST", headers: { apikey: SUPABASE_KEY }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ? T(j.error) : T("Could not read the photo (HTTP {s}).", { s: r.status }));
    R.ocr = j; showReading(j);
  } catch (x) { $("r-err").textContent = x.message; }
  finally { btn.disabled = false; R.busy = false; btn.textContent = T("Read the meter →"); }
});
$("r-manual").addEventListener("click", () => { R.ocr = null; showReading(null); });

function showReading(j) {
  R.warned = ""; $("r-ferr").textContent = "";
  $("r-kwh").value = j?.kwh_cumulative ?? ""; $("r-bal").value = j?.balance_tk ?? "";
  if (j) {
    const pct = Math.round(j.confidence * 100);
    $("r-conf").innerHTML = `<span class="pill ${pct >= 85 ? "green" : pct >= 60 ? "amber" : "red"}">${T("{p}% confident", { p: digits(pct) })}</span>`;
    $("r-notes").textContent = (j.needs_confirmation ? T("Please check the digits against your meter. ") : "") + (j.notes ?? "");
  } else { $("r-conf").innerHTML = `<span class="pill gray">${T("Typed")}</span>`; $("r-notes").textContent = T("Type the numbers shown on your meter's display."); }
  $("f-reading").hidden = false; renderReadMeter();
  $("f-reading").scrollIntoView({ behavior: "smooth", block: "start" });
}

$("f-reading").addEventListener("submit", async (e) => {
  e.preventDefault();
  const m = curMeter(), err = $("r-ferr"); err.textContent = "";
  const kwh = $("r-kwh").value === "" ? null : +$("r-kwh").value;
  const bal = m.billing === "prepaid" && $("r-bal").value !== "" ? +$("r-bal").value : null;
  if (kwh == null && bal == null) return (err.textContent = T(m.billing === "prepaid" ? "Enter the kWh register or the balance." : "Enter the kWh register."));
  if (kwh != null && !(kwh >= 0 && kwh < 1e7)) return (err.textContent = T("The kWh reading looks wrong."));
  if (bal != null && !(bal >= 0 && bal < 1e6)) return (err.textContent = T("The balance looks wrong."));
  const x = meterMath(m), last = x.lastKwh;
  if (kwh != null && last) {
    const days = Math.max(0.05, (Date.now() - last.at) / 864e5), rate = (kwh - last.kwh) / days;
    const warn = kwh < last.kwh ? T("This is lower than your last reading ({k} kWh). Check the digits.", { k: n1(last.kwh) }) : rate > 300 ? T("That would be {n} kWh a day since the last reading. Check the digits.", { n: n0(rate) }) : "";
    if (warn && R.warned !== warn) { R.warned = warn; return (err.textContent = warn + T(" Tap Save again if it is right.")); }
  }
  const same = R.ocr && (kwh ?? null) === (R.ocr.kwh_cumulative ?? null) && (bal ?? null) === (m.billing === "prepaid" ? (R.ocr.balance_tk ?? null) : null);
  $("r-save").disabled = true;
  const { error } = await sb.from("readings").insert({ meter_id: m.id, kwh, balance_tk: bal, source: same ? "photo" : "manual" });
  $("r-save").disabled = false;
  if (error) return (err.textContent = T("Could not save the reading. Try again."));
  await loadAll(); renderDash(); showApp("v-dash");
});

// ---------------------------------------------------------------- go solar
// Three choices, each a complete battery-backed system priced from the solar_prices book (best verified offers from
// Bangladesh sellers). The engine picks the parts (solarRecommend); this view only explains the result in plain words.
const SOL = { opt: "cover", panels: 4, bat: "5.12:lfp" };
const SOL_OPTS = [
  { id: "cover", icon: "🏠", title: "Cover all my units" },
  { id: "day", icon: "☀️", title: "Cover my daytime use" },
  { id: "small", icon: "🌱", title: "Start small" },
  { id: "custom", icon: "🛠️", title: "Custom size" },
];
const kwL = (k) => (Math.round(k * 100) / 100).toLocaleString(isBn() ? "bn-BD" : "en-US", { maximumFractionDigits: 2 });

function openSolar() {
  if (!S.meters.length) return openEditor(null);
  const sel = $("sol-meter"), prev = sel.value;
  sel.innerHTML = S.meters.map((m) => `<option value="${m.id}">${esc(ml(m.label))}</option>`).join("");
  if (prev && S.meters.some((m) => m.id === prev)) sel.value = prev;
  renderSolar(); if ($("v-solar").hidden) showApp("v-solar");
}
$("sol-meter").addEventListener("change", () => renderSolar());

function renderSolar() {
  const m = S.meters.find((x) => x.id === $("sol-meter").value), x = meterMath(m), A = S.solar;
  const cards = `<div class="sol-opts" role="radiogroup" aria-label="${esc(T("Solar options"))}">${SOL_OPTS.map((o) => `
    <button type="button" class="sol-opt${SOL.opt === o.id ? " on" : ""}" role="radio" aria-checked="${SOL.opt === o.id}" data-opt="${o.id}">
      <span class="sol-ic" aria-hidden="true">${o.icon}</span><b>${T(o.title)}</b></button>`).join("")}</div>`;
  let body = "";
  if (!A) body = `<div class="card"><p class="hint">${T("Solar assumptions are not loaded.")}</p></div>`;
  else if (!x.list.length) body = `<div class="card"><p class="hint">${T("Add appliances to this meter first.")}</p></div>`;
  else body = (SOL.opt === "custom" ? customControls() : "") + `<div id="sol-out">${solarResult(m, x)}</div>`;
  $("sol-body").innerHTML = cards + body;
  $("sol-body").querySelectorAll("[data-opt]").forEach((b) => b.addEventListener("click", () => { SOL.opt = b.dataset.opt; renderSolar(); }));
  const redraw = () => { $("sol-out").innerHTML = solarResult(m, x); };
  $("sc-panels")?.addEventListener("change", (e) => { SOL.panels = +e.target.value; redraw(); });
  $("sc-bat")?.addEventListener("change", (e) => { SOL.bat = e.target.value; renderSolar(); });
}

// Custom size: which battery (4 lead-acid and 4 lithium from the price book) and how many panels. The inverter is picked
// to match the battery's voltage, so only the panel counts that inverter can run are offered.
function customControls() {
  const p = E.priceBook(S.solarPrices).panels[0], bats = E.customBatteries(S.solarPrices);
  if (!p || !bats.length) return "";
  if (!bats.some((b) => `${b.kwh}:${b.chemistry}` === SOL.bat)) SOL.bat = `${bats[0].kwh}:${bats[0].chemistry}`;
  const maxN = bats.find((b) => `${b.kwh}:${b.chemistry}` === SOL.bat).maxPanels;
  SOL.panels = Math.min(Math.max(1, SOL.panels), maxN);
  const opt = (b) => { const v = `${b.kwh}:${b.chemistry}`; return `<option value="${v}"${v === SOL.bat ? " selected" : ""}>${T(b.chemistry === "lead" ? "Stores {k} units (lead-acid)" : "Stores {k} units (lithium)", { k: kwL(b.kwh) })}</option>`; };
  return `<div class="card sol-custom">
      <label>${T("Battery")}
        <select id="sc-bat"><optgroup label="${esc(T("Lead-acid: lower cost, shorter life"))}">${bats.filter((b) => b.chemistry === "lead").map(opt).join("")}</optgroup><optgroup label="${esc(T("Lithium: costs more, lasts longer"))}">${bats.filter((b) => b.chemistry !== "lead").map(opt).join("")}</optgroup></select></label>
      <label>${T("Solar panels")}
        <select id="sc-panels">${[...Array(maxN)].map((_, i) => { const n = i + 1; return `<option value="${n}"${n === SOL.panels ? " selected" : ""}>${T(n === 1 ? "{n} panel ({k} kW)" : "{n} panels ({k} kW)", { n: digits(n), k: kwL((n * p.watts) / 1000) })}</option>`; }).join("")}</select></label>
    </div>`;
}

function solarResult(m, x) {
  const A = S.solar, a = E.solarAssumptionsFromRow(A), cfg = { installPct: A.install_pct, bosFixed: A.bos_fixed, bosPerKw: A.bos_per_kw };
  const inp = { monthKwh: x.actual ? x.actual.projected : x.month, category: m.category, daytimeShare: E.daytimeShare(x.list) ?? +A.daytime_share };
  let r;
  if (SOL.opt === "custom") {
    const [kwh, chem] = SOL.bat.split(":");
    r = E.solarCustom({ panels: SOL.panels, batteryKwh: +kwh, chemistry: chem }, S.solarPrices, a, cfg);
    if (r?.error === "inverter" || r?.error === "panels") return `<div class="note amber">⚠️ <span>${T("No inverter we have prices for can run that many panels with this battery. Pick up to {n} panels, or a bigger battery.", { n: digits(r.maxPanels) })}</span></div>`;
  } else r = E.solarRecommend(SOL.opt, inp, S.solarPrices, a, cfg);
  if (!r || r.error) return `<div class="card"><p class="hint">${T("Solar prices are not available right now. Try again later.")}</p></div>`;
  const d = E.solarRecommendDesign(r, inp, a, S.tariffs), mo = d.monthly;
  const tk = (v) => (Math.round(v) < 0 ? "−" : "") + T("Tk {n}", { n: n0(Math.abs(v)) });
  const lead = r.battery.chemistry === "lead";
  const notes = [];
  if (SOL.opt === "cover" && !r.meetsNeed) notes.push(T("A careful, lower-cost size. Covering everything needs a bigger setup; ask an installer."));
  if (SOL.opt !== "custom") {
    // Small and very large homes can get the same system from two options: say so instead of repeating it silently.
    const sig = (y) => y && `${y.battery.kwh}:${y.battery.chemistry}:${y.inverter.kw}:${y.panels}`;
    const same = SOL_OPTS.filter((o) => o.id !== SOL.opt && o.id !== "custom" && sig(E.solarRecommend(o.id, inp, S.solarPrices, a, cfg)) === sig(r)).map((o) => T(o.title));
    if (same.length) notes.unshift(T("For your home this is the same system as {o}.", { o: same.map((t) => `“${t}”`).join(T(" and ")) }));
  }
  if (lead) notes.push(T("Lead-acid batteries cost less but need replacing about every {y} years.", { y: digits(a.batteryTypes?.lead?.lifeYears ?? 4) }));
  return `
    <div class="card sol-hero">
      <div class="big"><b>${tk(r.total)}</b></div>
      <p class="sub" style="margin:0">${T("total cost, installed (estimate)")}</p>
      <div class="metrics">
        <div class="stat"><b>${tk(mo.netTk)}</b><span>${T("could save a month")}</span></div>
        <div class="stat"><b>${digits(d.coveragePct)}%</b><span>${T("of your units from solar")}</span></div>
      </div>
    </div>
    <div class="note green">☀️ <span>${T("Your solar system can provide about {k} kWh of energy per day.", { k: n1(r.dailyKwh) })}</span></div>
    ${notes.length ? `<p class="hint">${notes.map(esc).join(" ")}</p>` : ""}
    <div class="card">
      <h2>${T("What it costs")}</h2>
      <div class="mini">
        <div><span>${T(r.panels === 1 ? "{n} solar panel" : "{n} solar panels", { n: digits(r.panels) })}</span><b>${tk(r.parts.panels)}</b></div>
        <div><span>${T(lead ? "Lead-acid battery, {k} units" : "Lithium battery, {k} units", { k: kwL(r.battery.kwh) })}</span><b>${tk(r.parts.battery)}${r.battery.needsCheck ? " ⚠️" : ""}</b></div>
        <div><span>${T("Inverter, {k} kW", { k: kwL(r.inverter.kw) })}</span><b>${tk(r.parts.inverter)}${r.inverter.needsCheck ? " ⚠️" : ""}</b></div>
        <div><span>${T("Frames, cables and safety switches")}</span><b>${tk(r.parts.other)}</b></div>
        <div><span>${T("Installation ({p}%)", { p: digits(Math.round(r.installPct * 100)) })}</span><b>${tk(r.installation)}</b></div>
        <div class="tot"><span>${T("Total")}</span><b>${tk(r.total)}</b></div>
      </div>
      ${r.needsCheck ? `<p class="hint">⚠️ ${T("Price to be confirmed: the seller could not be checked recently.")}</p>` : ""}
      <p class="hint">${T("Seller prices from {d}. Not a quote.", { d: r.checkedOn ? fmtDate(r.checkedOn) : "—" })}</p>
    </div>`;
}

// ---------------------------------------------------------------- energy agent
const AG = { msgs: [], busy: false };
const TOOL_LABEL = { get_overview: "your meters", saving_ideas: "saving ideas", estimate_bill: "bill", what_if: "what-if", solar_plan: "solar plan", weather: "weather", tonight_challenge: "tonight's challenge", search_knowledge: "knowledge base" };
const SUGGEST = {
  en: ["Will my bill cross the next slab?", "What if I run the AC 1 hour less?", "Is solar worth it for my home?", "What should I do tonight?", "আমার বিল কীভাবে কমাবো?"],
  bn: ["আমার বিল কি পরের স্ল্যাব পার হবে?", "এসি দিনে ১ ঘণ্টা কম চালালে কত বাঁচবে?", "আমার বাসায় সোলার কি লাভজনক?", "আজ রাতে কী করব?", "How can I cut my bill?"],
};
// Small, safe formatter: escape first, then **bold**, "- " lists, tables and line breaks.
function fmt(t) {
  const lines = esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").split(/\n/);
  let html = "", inList = false, table = null;
  const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const closeTable = () => { if (table) { html += `<table class="mt">${table.map((r, i) => `<tr>${r.map((c) => i ? `<td>${c}</td>` : `<th>${c}</th>`).join("")}</tr>`).join("")}</table>`; table = null; } };
  for (const l of lines) {
    if (/^\s*\|.*\|\s*$/.test(l)) {               // markdown table row
      if (inList) { html += "</ul>"; inList = false; }
      if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue;   // separator row
      (table ??= []).push(cells(l)); continue;
    }
    closeTable();
    const m = l.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (m) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${m[1]}</li>`; }
    else { if (inList) { html += "</ul>"; inList = false; } if (l.trim()) html += `<div>${l}</div>`; }
  }
  closeTable();
  return html + (inList ? "</ul>" : "");
}
const greeting = () => T("Hi {n}! I can check your bill, slab, prepaid balance, solar and tonight's challenge, using your own meters. What would you like to know?", { n: esc(S.profile?.display_name?.split(" ")[0] ?? "") });
function speakBtn(i) {
  if (!TTS) return "";
  return `<button type="button" class="speak" data-speak="${i}">${T(V.speaking === i ? "⏹ Stop" : "🔊 Listen")}</button>`;
}
function renderAgent() {
  const log = $("ag-log");
  log.innerHTML = AG.msgs.length ? AG.msgs.map((m, i) => m.role === "user" ? `<div class="msg u">${esc(m.content)}</div>`
    : `<div class="msg a">${m.tools?.length ? `<div class="chips2">${[...new Set(m.tools.map((t) => TOOL_LABEL[t.name] ?? t.name))].map((l) => `<span>⚡ ${esc(T(l))}</span>`).join("")}</div>` : ""}${fmt(m.content)}${m.sources?.length ? `<div class="src hint">${T("Sources:")} ${m.sources.map((s) => esc(s.title)).join("; ")}</div>` : ""}${speakBtn(i)}</div>`).join("")
    : `<div class="msg a">${greeting()}${speakBtn(-1)}</div>`;
  if (AG.busy) log.innerHTML += `<div class="msg a think">${T("Thinking…")}</div>`;
  log.scrollTop = log.scrollHeight;
  $("ag-sugg").innerHTML = AG.msgs.length > 2 ? "" : SUGGEST[lang].map((q) => `<button type="button" data-q="${esc(q)}">${esc(q)}</button>`).join("");
}
function openAgent() { renderAgent(); voiceUI(); showApp("v-agent"); $("ag-q").focus(); }
async function ask(q, opts = {}) {
  q = q.trim(); if (!q || AG.busy) return;
  stopSpeaking();
  AG.msgs.push({ role: "user", content: q }); AG.busy = true; $("ag-send").disabled = true; renderAgent();
  try {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/agent`, { method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ messages: AG.msgs.map((m) => ({ role: m.role, content: m.content })).slice(-12) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(T(j.error || "The agent could not answer. Try again."));
    AG.msgs.push({ role: "assistant", content: j.answer, tools: j.tools, sources: j.sources, model: j.model });
    if (!(opts.voice || V.autoread)) prefetchVoice(j.answer);
  } catch (x) { AG.msgs.push({ role: "assistant", content: `⚠️ ${x.message}` }); }
  finally {
    AG.busy = false; $("ag-send").disabled = false; renderAgent();
    // Speak the answer when the question was spoken, or when "Read answers aloud" is on.
    const last = AG.msgs.length - 1;
    if ((opts.voice || V.autoread) && AG.msgs[last]?.role === "assistant" && !$("v-agent").hidden) speak(last);
  }
}
$("f-agent").addEventListener("submit", (e) => { e.preventDefault(); const q = $("ag-q").value; $("ag-q").value = ""; ask(q); });
$("ag-sugg").addEventListener("click", (e) => { const b = e.target.closest("[data-q]"); if (b) ask(b.dataset.q); });
$("ag-log").addEventListener("click", (e) => {
  const b = e.target.closest("[data-speak]"); if (!b) return;
  const i = +b.dataset.speak;
  if (V.speaking === i) stopSpeaking(); else speak(i);
});

// ---------------------------------------------------------------- voice
// Input: the mic records one question; the `transcribe` function turns it into text and detects the language itself
// (Bangla, English, or both mixed: Banglish), so there is no language to pick. Recording stops after a short silence.
// Fallback when recording or the server is not available: the browser's own SpeechRecognition in the app's language.
// Output: speechSynthesis (all modern browsers; Bangla needs a Bangla voice on the device).
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const TTS = "speechSynthesis" in window ? window.speechSynthesis : null;
const CAN_REC = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const V = { rec: null, listening: false, busy: false, err: null, speaking: null, autoread: false, serverOff: false };
try { V.autoread = localStorage.getItem("bb-autoread") === "1"; localStorage.removeItem("bb-vlang"); } catch { /* storage blocked */ }
const VERR = {
  "not-allowed": "Microphone access is blocked. Allow it from the lock icon in the address bar.",
  "service-not-allowed": "Microphone access is blocked. Allow it from the lock icon in the address bar.",
  "no-speech": "Didn't hear anything. Tap the mic and speak.",
  "audio-capture": "Didn't hear anything. Tap the mic and speak.",
  network: "Voice input needs the internet.",
  "language-not-supported": "This browser can't listen in this language. Try Chrome.",
};
const vStatus = (t) => ($("ag-vstatus").textContent = t || "");
const canListen = () => CAN_REC || !!SR;

function voiceUI() {
  const mic = $("ag-mic");
  mic.classList.toggle("on", V.listening);
  mic.disabled = !canListen() || V.busy;
  const micLabel = T(!canListen() ? "Voice input works in Chrome, Edge and Safari. Type your question here." : V.listening ? "Stop listening" : "Speak your question");
  mic.title = micLabel; mic.setAttribute("aria-label", micLabel);
  mic.textContent = V.busy ? "…" : V.listening ? "⏹" : "🎤";
  $("ag-auto").checked = V.autoread;
  $("ag-auto").disabled = false;
  // A note when Bangla answers can't be spoken on this device.
  let note = "";

  $("ag-vnote").textContent = note;
}
function stopListening() {
  if (!V.listening) return;
  if (V.rec instanceof MediaRecorder) { V.cancel = true; try { V.rec.stop(); } catch { /* already stopped */ } }
  else { try { V.rec?.abort(); } catch { /* already stopped */ } }
}
function listen() {
  if (V.busy) return;
  if (V.listening) { if (V.rec instanceof MediaRecorder) V.rec.stop(); else V.rec?.stop(); return; }
  stopSpeaking();
  if (CAN_REC && !V.serverOff) record(); else listenBrowser();
}

// Records until 1.5 s of silence after speech (or 30 s, or a tap), then sends the clip for transcription.
async function record() {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); }
  catch (e) { return vStatus(T(VERR[e?.name === "NotAllowedError" || e?.name === "SecurityError" ? "not-allowed" : "audio-capture"])); }
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
  let rec;
  try { rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined); }
  catch { stream.getTracks().forEach((t) => t.stop()); return listenBrowser(); }
  const chunks = []; let heard = false, ctx = null, raf = 0;
  V.rec = rec; V.cancel = false; V.err = null;
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  rec.onstop = async () => {
    cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); try { ctx?.close(); } catch { /* */ }
    V.listening = false; voiceUI();
    if (V.cancel) return vStatus("");
    const blob = new Blob(chunks, { type: (rec.mimeType || type || "audio/webm").split(";")[0] });
    if (!heard || blob.size < 1200) return vStatus(T(VERR["no-speech"]));
    await transcribe(blob);
  };
  rec.start(250);
  V.listening = true; voiceUI(); vStatus(T("Listening… speak in Bangla, English or both"));
  // Silence detection on the mic level.
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize), t0 = performance.now(); let quiet = t0;
    const tick = () => {
      if (rec.state !== "recording") return;
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length), now = performance.now();
      if (rms > 0.02) { heard = true; quiet = now; }
      if ((heard && now - quiet > 1500) || (!heard && now - t0 > 8000) || now - t0 > 30000) { rec.stop(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  } catch { heard = true; setTimeout(() => rec.state === "recording" && rec.stop(), 15000); }
}
async function transcribe(blob) {
  V.busy = true; voiceUI(); vStatus(T("Understanding your voice…"));
  try {
    const fd = new FormData(); fd.append("audio", blob, "question." + (blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm"));
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { vStatus(T("Sign in first")); return; }
    const r = await fetch(`${SUPABASE_URL}/functions/v1/transcribe`, { method: "POST", headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${session.access_token}` }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (r.status === 503 && SR) { V.serverOff = true; vStatus(T("Tap the mic again to speak.")); return; }
    if (!r.ok || !j.text) { vStatus(T(j.error || "Voice input stopped. Try again.")); return; }
    vStatus(""); $("ag-q").value = "";
    ask(j.text, { voice: true });
  } catch { vStatus(T(VERR.network)); }
  finally { V.busy = false; voiceUI(); }
}
// Fallback: the browser's own recognizer (one language: the app's).
function listenBrowser() {
  if (!SR) return vStatus(T("Voice input works in Chrome, Edge and Safari. Type your question here."));
  const rec = new SR(); V.rec = rec; V.err = null;
  rec.lang = isBn() ? "bn-BD" : "en-US"; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  let finalText = "";
  rec.onstart = () => { V.listening = true; voiceUI(); vStatus(T("Listening… speak now")); };
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; }
    $("ag-q").value = (finalText + " " + interim).trim();
  };
  rec.onerror = (e) => { if (e.error !== "aborted") { V.err = e.error; vStatus(T(VERR[e.error] ?? "Voice input stopped. Try again.")); } };
  rec.onend = () => {
    V.listening = false; voiceUI();
    if (!V.err) vStatus("");
    const q = finalText.trim();
    if (q && !V.err) { $("ag-q").value = ""; ask(q, { voice: true }); }
  };
  try { rec.start(); } catch { vStatus(T("Voice input stopped. Try again.")); }
}
function pickVoice(prefix) {
  const vs = TTS?.getVoices() ?? [];
  const mine = vs.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith(prefix));
  return mine.find((v) => /BD/i.test(v.lang)) ?? mine.find((v) => /google/i.test(v.name)) ?? mine[0] ?? null;
}
// Turns an answer into speakable sentences: tables become rows, symbols become words.
function speakable(text, bn) {
  let t = text.split("\n").filter((l) => !/^\s*\|[\s:|-]+\|\s*$/.test(l))
    .map((l) => (/^\s*\|.*\|\s*$/.test(l) ? l.replace(/^\s*\||\|\s*$/g, "").split("|").map((c) => c.trim()).join(", ") + "." : l)).join("\n");
  t = t.replace(/\*\*|__|`|#+\s/g, "").replace(/^\s*(?:[-•*]|\d+[.)])\s+/gm, "")
    .replace(/(?:Tk|৳)\s?([0-9০-৯][0-9০-৯,.]*)/g, bn ? "$1 টাকা" : "$1 taka")
    .replace(/kWh/g, bn ? "ইউনিট" : "units").replace(/°\s?C|°সে/g, bn ? " ডিগ্রি সেলসিয়াস" : " degrees")
    .replace(/→/g, bn ? " থেকে " : " to ").replace(/\s\/\s?|\/(?=\S)/g, bn ? " প্রতি " : " per ").replace(/[~≈]/g, "")
    .replace(/\p{Extended_Pictographic}|️/gu, "");
  const parts = [];
  for (const s of t.split(/(?<=[।.!?])\s+|\n+/)) {
    const x = s.trim(); if (!x) continue;
    if (parts.length && (parts[parts.length - 1] + " " + x).length < 180) parts[parts.length - 1] += " " + x; else parts.push(x);
  }
  return parts;
}
// Answers are read by the `speak` function (Gemini text-to-speech: a natural Bangla or English voice). If it is not
// available, the device's own voice (speechSynthesis) reads them instead.
const AUD = { el: null, urls: [], token: 0 };
// The `speak` function (Gemini voice) is tried first. Its free quota is small, so after one failure the device voice is used
// for the next 10 minutes without asking the server again.
const SERVER_VOICE = true;
function speakDevice(i, parts, bn) {
  if (!TTS) return endSpeak(i);
  const voice = pickVoice(bn ? "bn" : "en");
  parts.forEach((p, k) => {
    const u = new SpeechSynthesisUtterance(p);
    u.lang = bn ? "bn-BD" : "en-US"; if (voice) u.voice = voice; u.rate = bn ? 0.95 : 1;
    if (k === parts.length - 1) u.onend = u.onerror = () => endSpeak(i);
    TTS.speak(u);
  });
}
function endSpeak(i) { if (V.speaking === i) { V.speaking = null; if (!$("v-agent").hidden) renderAgent(); } }
// Answers become chunks that grow (160, 350, then 650 characters): the first is one short sentence, so sound starts
// as soon as possible, and each next chunk is ready before the one playing ends.
function voiceChunks(parts) {
  const LIM = [160, 350, 650], chunks = [], lim = (j) => LIM[Math.min(j, LIM.length - 1)];
  const cut = (t, n) => { if (t.length <= n) return [t]; const k = Math.max(t.lastIndexOf(", ", n), t.lastIndexOf(" ", n)); const at = k > n / 3 ? k + 1 : n; return [t.slice(0, at).trim(), ...cut(t.slice(at).trim(), 650)]; };
  for (const p of parts) {
    const n = chunks.length; // the first chunk stays one sentence; later ones fill up to their limit
    if (n > 1 && (chunks[n - 1] + " " + p).length <= lim(n - 1)) chunks[n - 1] += " " + p;
    else chunks.push(...cut(p, lim(n)));
  }
  return chunks;
}
// Gemini audio by chunk text. The first two chunks of each new answer are made in the background as soon as it arrives,
// so tapping 🔊 plays at once (Gemini needs about 5 seconds even for one sentence).
const VOICE_CACHE = new Map();
function voiceBlob(t) {
  if (VOICE_CACHE.has(t)) return VOICE_CACHE.get(t);
  const p = (async () => {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/speak`, { method: "POST", headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ text: t }) });
    if (!r.ok) throw new Error("tts " + r.status);
    return await r.blob();
  })();
  p.catch(() => VOICE_CACHE.delete(t)); // a failed chunk is asked for again next time
  VOICE_CACHE.set(t, p);
  if (VOICE_CACHE.size > 40) VOICE_CACHE.delete(VOICE_CACHE.keys().next().value);
  return p;
}
function prefetchVoice(text) {
  if (!SERVER_VOICE || Date.now() < (V.serverOffUntil || 0) || !text) return;
  const bn = /[ঀ-৿]/.test(text), chunks = voiceChunks(speakable(text, bn));
  chunks.slice(0, 2).forEach((c) => voiceBlob(c).catch(() => {}));
}
async function speakServer(i, parts, token) {
  const chunks = voiceChunks(parts), want = (k) => { if (k < chunks.length) voiceBlob(chunks[k]).catch(() => {}); };
  want(0); want(1);
  for (let k = 0; k < chunks.length; k++) {
    const blob = await voiceBlob(chunks[k]);
    if (AUD.token !== token) return true;
    const url = URL.createObjectURL(blob); AUD.urls.push(url); want(k + 1); want(k + 2);
    await new Promise((res, rej) => { const a = new Audio(url); AUD.el = a; a.onended = res; a.onerror = () => rej(new Error("play")); a.play().catch(rej); });
    if (AUD.token !== token) return true;
  }
  return true;
}
function speak(i) {
  stopSpeaking();
  const text = i === -1 ? $("ag-log").querySelector(".msg.a")?.innerText.replace(/🔊.*$/s, "") ?? "" : AG.msgs[i]?.content ?? "";
  const bn = /[ঀ-৿]/.test(text), parts = speakable(text, bn); if (!parts.length) return;
  V.speaking = i; renderAgent();
  const token = ++AUD.token;
  if (!SERVER_VOICE || Date.now() < (V.serverOffUntil || 0)) return speakDevice(i, parts, bn);
  speakServer(i, parts, token).then(() => { if (AUD.token === token) endSpeak(i); })
    .catch((e) => { if (AUD.token !== token) return; console.warn("speak:", e); V.serverOffUntil = Date.now() + 10 * 60 * 1000; vStatus(T("The natural voice is not available right now, so the device voice is reading this.") + " (" + String(e?.message || e).slice(0, 60) + ")"); if (TTS) speakDevice(i, parts, bn); else { endSpeak(i); vStatus(T("This browser can't read answers aloud.")); } });
}
function stopSpeaking() {
  AUD.token++; try { AUD.el?.pause(); } catch { /* */ } AUD.el = null; AUD.urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  const was = V.speaking; V.speaking = null; TTS?.cancel();
  if (was != null && !$("v-agent").hidden) renderAgent();
}
$("ag-mic").addEventListener("click", listen);
$("ag-auto").addEventListener("change", (e) => { V.autoread = e.target.checked; try { localStorage.setItem("bb-autoread", V.autoread ? "1" : "0"); } catch { /* */ } if (!V.autoread) stopSpeaking(); });
TTS?.addEventListener?.("voiceschanged", () => { if (!$("v-agent").hidden) voiceUI(); });

// ---------------------------------------------------------------- language and theme (top-right on every page)
function renderPrefs() {
  const dark = document.documentElement.dataset.theme === "dark";
  document.querySelectorAll(".prefs").forEach((el) => {
    el.innerHTML = `<div class="langsw" role="group" aria-label="${esc(T("Language"))}"><button type="button" data-lang="en" class="${isBn() ? "" : "on"}" aria-pressed="${!isBn()}">EN</button><button type="button" data-lang="bn" lang="bn" class="${isBn() ? "on" : ""}" aria-pressed="${isBn()}">বাংলা</button></div>`
      + `<button type="button" class="themesw" data-theme-toggle aria-label="${esc(T(dark ? "Switch to light theme" : "Switch to dark theme"))}" title="${esc(T(dark ? "Switch to light theme" : "Switch to dark theme"))}">${dark ? "☀️" : "🌙"}</button>`;
  });
}
function switchLang(l) {
  if (l === lang) return;
  setLang(l); stopSpeaking(); stopListening();
  applyStatic(); buildDistricts(); updateEyes(); renderPrefs();
  document.querySelectorAll(".err,.ok").forEach((e) => (e.textContent = "")); $("status").textContent = "";
  if (!R.busy) $("r-read").textContent = T("Read the meter →");
  $("m-delete").dataset.sure = ""; $("m-delete").textContent = T("Delete this meter");
  if ($("app").hidden || !S.profile) return;
  const v = APP_VIEWS.find((x) => !$(x).hidden);
  renderDash();
  if (v === "v-meter") { editorTitle(); renderEditor(); }
  else if (v === "v-read") { readOptions(); renderReadMeter(); }
  else if (v === "v-solar") openSolar();
  else if (v === "v-agent") { renderAgent(); voiceUI(); }
}
function switchTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("bb-theme", next); } catch { /* the choice lasts for this visit */ }
  renderPrefs();
}
document.addEventListener("click", (e) => {
  const l = e.target.closest("[data-lang]"); if (l) return switchLang(l.dataset.lang);
  if (e.target.closest("[data-theme-toggle]")) switchTheme();
});

// ---------------------------------------------------------------- router
async function route() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showAuth("v-signup");
  await loadAll();
  if (!S.profile) return showAuth("v-signup"); // anonymous session from an unfinished signup: reuse it
  renderDash();
  if (!S.meters.length) openEditor(null); else showApp("v-dash");
  loadWeather();
}

buildDistricts(); updateEyes(); renderPrefs(); applyStatic(); $("r-read").textContent = T("Read the meter →");
route().catch((x) => { console.error(x); showAuth("v-signup"); });
