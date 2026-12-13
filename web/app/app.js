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
function rateNote(cat, kw) {
  const t = S.tariffs[cat];
  const row = (S.tariffRows || []).filter((r) => r.category === cat).sort((x, y) => (x.effective_from < y.effective_from ? 1 : -1))[0];
  if (!t || !t.verified || !row) return T("ⓘ A rough estimate, not your official bill. These rates are not yet checked against an official order.");
  // A home bill also has a demand charge (Tk 42 per kW of sanctioned load); without the load the estimate leaves it out.
  const extra = cat === "home" ? " " + (+kw > 0 ? T("Meter rent is not included.") : T("Demand charge (Tk 42 per kW of sanctioned load, printed on your bill) is not included until you add your sanctioned load. Meter rent is not included.")) : "";
  return `<span title="${esc(row.source || "")}">${T("ⓘ An estimate, not your official bill. Rates follow the BERC order effective {d}. Check your real bill for the exact amount.", { d: fmtDate(row.effective_from) })}${esc(extra)}</span>`;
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
  const [{ data: { user } }, prof, meters, tariffs, catalog, ch, entries, solar] = await Promise.all([
    sb.auth.getUser(),
    sb.from("profiles").select("display_name, username, district, upazila").maybeSingle(),
    sb.from("meters").select("id,label,category,billing,sanctioned_kw,created_at, meter_appliances(id,catalog_id,name,watts,qty,hours,duty,period), recharges(id,amount_tk,balance_after_tk,recharged_on,created_at), readings(id,kwh,balance_tk,source,read_at)").order("created_at"),
    sb.from("tariffs").select("category,kind,data,source,verified,effective_from"),
    sb.from("appliance_catalog").select("*").order("name"),
    sb.from("challenges").select("id, day, start_hour, end_hour, target_kwh").eq("day", today()).maybeSingle(),
    sb.from("challenge_entries").select("challenge_id, kwh_moved, actions, challenges(day)").order("created_at", { ascending: false }).limit(90),
    sb.from("solar_assumptions").select("*").order("effective_from", { ascending: false }).limit(1).maybeSingle(),
  ]);
  S.solar = solar.data ?? null;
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
    S.meters = []; S.profile = null; AG.msgs = []; stopSpeaking();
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
function meterMath(m) {
  const list = (m.meter_appliances ?? []).map(toEngine);
  const day = E.totalDailyKwh(list), month = E.monthlyKwh(list);
  const t = S.tariffs[m.category];
  const bill = E.bill(m.category, month, { kw: +m.sanctioned_kw || 0 }, S.tariffs);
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
    out.actualBill = E.bill(m.category, out.actual.projected, { kw: +m.sanctioned_kw || 0 }, S.tariffs);
    // pace = units so far / days elapsed, so the warning matches the daily use shown on the card
    out.guard = E.slabGuard(m.category, out.actual.unitsSoFar, Math.max(0.5, out.actual.elapsed), out.actual.daysInMonth, S.tariffs);
  }
  // Saving idea priced at the month's real units when readings exist (slab rates depend on the total).
  if (top) {
    const w = E.whatIf(list, { index: top.i, hours: list[top.i].hours - 1 }, m.category, out.actual ? out.actual.projected : month, S.tariffs);
    if (w.monthlyTkSaved > 0) out.idea = { name: list[top.i].name, ...w };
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
    if (x.guard.crossing) {
      const c = x.guard.crossing, rate = E.marginalRate(m.category, c.threshold, S.tariffs);
      main += `<div class="note red">⚡ <span><b>${T(c.daysToCross === 1 ? "At this pace you'll cross the {t}-unit slab in {d} day." : "At this pace you'll cross the {t}-unit slab in {d} days.", { t: n0(c.threshold), d: digits(c.daysToCross) })}</b> ${T("Units above it cost Tk {r}. Use {c} kWh less a day to stay under.", { r: nf(rate, 2), c: n1(c.cutPerDay) })}</span></div>`;
    } else if (x.t.kind === "slab") {
      main += `<div class="note amber">✅ <span>${T("At {p} kWh a day you stay under the next slab this month. Projected: {n} kWh.", { p: n1(a.perDay), n: n0(a.projected) })}</span></div>`;
    }
    main += `<p class="hint">${T("📏 From your meter readings: {a} kWh a day. Your appliance list explains {b} kWh a day.", { a: n1(a.perDay), b: n1(x.day) })}</p>`;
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
    : `<div class="stats"><div class="stat"><b>${n1(x.day)}</b><span>${T("kWh a day (estimate)")}</span></div><div class="stat"><b>${n0(x.month)}</b><span>${T("kWh a month")}</span></div><div class="stat"><b>${digits(x.evening)}%</b><span>${T("evening use")}</span></div></div>`;
  const idea = x.idea ? `<div class="note blue">💡 <span><b>${T("Easiest saving:")}</b> ${T("run your {x} one hour less a day. That could save about {k} kWh a day, or Tk {t} a month.", { x: esc(appl(x.idea.name)), k: kwhS(x.idea.dailyKwhSaved), t: n0(x.idea.monthlyTkSaved) })}</span></div>` : "";
  const where = x.list.length ? `<div class="card"><h2>${T("Where {m}'s electricity goes", { m: esc(ml(m.label)) })}</h2>${donut(x.shares, x.month)}</div>` : "";
  return `<div class="card meter-card">${head}${main}${stats}${x.list.length ? `<p class="hint">${rateNote(m.category, m.sanctioned_kw)}</p>` : ""}${idea}<div class="cardrow"><button class="btn" type="button" data-read="${m.id}">${T("📷 Read meter")}</button><button class="btn ghost" type="button" data-edit="${m.id}">${T("Edit meter")}</button></div></div>${where}`;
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
      <button class="btn" type="submit" id="ch-save">${T(mine ? "Update tonight's actions" : "Join tonight")} ✓</button></form>
    <div class="chstats"><div class="stat"><b>${n0(points)}</b><span>${T("points")}</span></div><div class="stat"><b>${digits(E.streak(days, today()))}</b><span>${T("night streak")}</span></div><div class="stat"><b>${n1(S.entries.reduce((s, e) => s + +e.kwh_moved, 0))}</b><span>${T("kWh moved in total")}</span></div></div>
    <p class="hint">${T("kWh figures are estimates from your appliances.")}</p>`;
}

document.addEventListener("change", (e) => {
  const f = e.target.closest("#f-challenge"); if (!f) return;
  const moved = [...f.querySelectorAll("input:checked")].reduce((s, i) => s + +i.dataset.kwh, 0);
  $("ch-moved").textContent = nf(moved, 1);
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("#f-challenge"); if (!f) return;
  e.preventDefault();
  const checked = [...f.querySelectorAll("input:checked")], ids = checked.map((i) => i.value);
  const kwh = Math.round(checked.reduce((s, i) => s + +i.dataset.kwh, 0) * 10) / 10;
  $("ch-save").disabled = true;
  const { error } = await sb.from("challenge_entries").upsert(
    { challenge_id: S.challenge.id, owner_id: S.user.id, meter_id: S.meters[0]?.id ?? null, kwh_moved: kwh, actions: ids },
    { onConflict: "challenge_id,owner_id" });
  if (error) { $("ch-save").disabled = false; $("status").textContent = T("Could not save tonight's actions."); return; }
  await loadAll(); renderToday();
});

function renderDash() {
  const p = S.profile, h = new Date().getHours();
  $("d-daypart").textContent = T(h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : "evening");
  $("d-name").textContent = p.display_name.split(" ")[0];
  const fromReadings = S.meters.some((m) => meterMath(m).actual);
  $("d-sub").textContent = `${p.upazila}, ${dist(p.district)} · ${T(S.meters.length === 1 ? "{n} meter" : "{n} meters", { n: digits(S.meters.length) })} · ${T(fromReadings ? "from your meter readings and appliances" : "estimates from your appliances")}`;
  $("d-meters").innerHTML = S.meters.map(meterCard).join("");
  renderToday();
  $("me-initial").textContent = p.display_name[0]?.toUpperCase() ?? "?";
  $("me-user").textContent = p.username; $("me-place").textContent = `${p.upazila}, ${dist(p.district)}`;
  $("a-sub").textContent = `@${p.username} · ${p.upazila}, ${dist(p.district)}`;
  const demo = p.username.startsWith("demo_"); $("f-pw").hidden = demo; $("a-demo").hidden = !demo;
}

$("d-meters").addEventListener("click", (e) => {
  const b = e.target.closest("[data-edit]"); if (b) openEditor(S.meters.find((m) => m.id === b.dataset.edit));
  const r = e.target.closest("[data-read]"); if (r) openRead(r.dataset.read);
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
  if (!m) return { id: null, label: S.meters.length ? "" : T("Home meter"), billing: "postpaid", category: "home", kw: "", balance: "", items: [] };
  return { id: m.id, label: m.label, billing: m.billing, category: m.category, kw: +m.sanctioned_kw || "", balance: "",
    items: (m.meter_appliances ?? []).map((a) => ({ catalog_id: a.catalog_id, name: a.name, watts: +a.watts, qty: +a.qty, hours: +a.hours, duty: +a.duty, period: a.period })) };
}

function openEditor(m) {
  S.editing = draftFrom(m);
  S.editingName = m ? ml(m.label) : null;
  editorTitle();
  $("m-label").value = S.editing.label; $("m-kw").value = S.editing.kw; $("m-balance").value = "";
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
  const b = E.bill(d.category, month, { kw: +d.kw || 0 }, S.tariffs);
  $("m-est").innerHTML = `<span class="eyebrow">${T("Estimated usage")}</span><div class="big"><b style="font-size:34px">${T("{n} kWh/day", { n: n1(day) })}</b><span class="unit">${T("about {n} kWh a month", { n: n0(month) })}</span></div>
    <div class="row"><span>${T("Estimated monthly bill")}</span><b>${T("Tk {n}", { n: n0(b.total) })}</b></div>
    <div class="hint">${rateNote(d.category, d.kw)}</div>`;
}

document.querySelectorAll("[data-billing]").forEach((b) => b.addEventListener("click", () => { S.editing.billing = b.dataset.billing; renderEditor(); }));
document.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => { S.editing.category = b.dataset.cat; renderEditor(); }));
$("m-label").addEventListener("input", (e) => (S.editing.label = e.target.value));
$("m-kw").addEventListener("input", (e) => { S.editing.kw = e.target.value; renderEstimate(); });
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
  if (!(kw >= 0 && kw < 10000)) return T("Sanctioned load must be 0 or more.");
  if (d.billing === "prepaid" && !d.id && $("m-balance").value !== "" && !(+$("m-balance").value >= 0)) return T("Balance must be 0 or more.");
  return null;
}

$("f-meter").addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = S.editing, err = $("m-err"); err.textContent = "";
  const p = draftProblem(d); if (p) return (err.textContent = p);
  $("m-save").disabled = true;
  try {
    const row = { label: d.label.trim(), billing: d.billing, category: d.category, sanctioned_kw: d.kw === "" ? 0 : +d.kw };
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
function renderReadMeter() {
  const m = curMeter(); if (!m) return;
  $("r-bal-wrap").hidden = m.billing !== "prepaid";
  const x = meterMath(m);
  $("r-last").textContent = x.lastKwh ? T("Last reading: {k} kWh on {d}.", { k: n1(x.lastKwh.kwh), d: fmtDate(isoLocal(x.lastKwh.at)) }) : T("This is the first reading for this meter.");
  const rows = x.readings.slice(0, 6).map((r) => `<div><span>${fmtDate(isoLocal(r.at))} · ${T(r.source === "photo" ? "📷 photo" : "✍️ typed")}</span><b>${[r.kwh != null ? T("{n} kWh", { n: n1(r.kwh) }) : "", r.balance != null ? T("Tk {n}", { n: n0(r.balance) }) : ""].filter(Boolean).join(" · ")}<button type="button" class="x" data-del-reading="${r.id}" aria-label="${esc(T("Remove this reading"))}">×</button></b></div>`).join("");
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
// The controls are drawn once per meter; only #sol-out is redrawn while a slider moves, so a slider never loses focus.
const SOL = { meterId: null, kw: 3, pct: 60, battery: 0, batType: "lfp", derate: 1, roofM2: "", nem: true, eligible: true, noBatOk: false, growth: 0, loan: 0 };
const solarAssumptions = () => E.solarAssumptionsFromRow(S.solar);
const solarBase = (m, x) => ({
  monthKwh: x.actual ? x.actual.projected : x.month, category: m.category, daytimeShare: E.daytimeShare(x.list) ?? +S.solar.daytime_share,
  derate: SOL.derate, netMetering: SOL.nem, exportEligible: SOL.eligible && new Date() <= new Date(S.solar.install_deadline), incentiveWithoutBattery: SOL.noBatOk,
  batteryKwh: SOL.battery, batteryType: SOL.batType, tariffGrowth: SOL.growth, loanShare: SOL.loan,
});
const solarMax = (m) => E.solarLimits(solarAssumptions(), { roofM2: +SOL.roofM2 || 0, sanctionedKw: +m.sanctioned_kw || 0, capKw: m.category === "home" ? 10 : 30 });

// Battery choices = the pack sizes sold in Bangladesh (solar_assumptions.battery_types), each with its price.
const BAT_NAME = { lfp: "LiFePO4 lithium", lead: "Tubular lead-acid (IPS)" };
const batteryOptions = () => Object.entries(S.solar.battery_types ?? {}).flatMap(([type, t]) =>
  (t.sizes ?? []).map((z) => ({ id: `${type}:${z.kwh}`, type, kwh: +z.kwh, pack: z.pack, price: Math.round(+z.kwh * +t.cost_per_kwh), usable: +z.kwh * +t.usable, life: +t.life_years })));
// System sizes in 0.05 kW steps: up to two decimals (1.25 kW), no trailing zeros.
const kwL = (k) => (Math.round(k * 100) / 100).toLocaleString(isBn() ? "bn-BD" : "en-US", { maximumFractionDigits: 2 });
const kwhL = (k) => (Math.round(k * 100) / 100).toLocaleString(isBn() ? "bn-BD" : "en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const lakh = (v) => (v >= 100000 ? T("Tk {n} lakh", { n: nf(v / 100000, 2) }) : T("Tk {n}", { n: n0(v) }));

function openSolar() {
  if (!S.meters.length) return openEditor(null);
  const sel = $("sol-meter"), prev = sel.value;
  sel.innerHTML = S.meters.map((m) => `<option value="${m.id}">${esc(ml(m.label))}</option>`).join("");
  if (prev && S.meters.some((m) => m.id === prev)) sel.value = prev;
  renderSolar(true); if ($("v-solar").hidden) showApp("v-solar");
}
$("sol-meter").addEventListener("change", () => renderSolar(true));

function renderSolar(fresh) {
  const m = S.meters.find((x) => x.id === $("sol-meter").value), x = meterMath(m), A = S.solar;
  if (!A || !x.list.length) { $("sol-body").innerHTML = `<div class="card"><p class="hint">${T(A ? "Add appliances to this meter first." : "Solar assumptions are not loaded.")}</p></div>`; SOL.meterId = null; return; }
  if (fresh || SOL.meterId !== m.id || !$("sol-ctl")) {
    SOL.meterId = m.id; SOL.battery = 0; SOL.batType = "lfp"; SOL.derate = 1; SOL.roofM2 = ""; SOL.nem = true; SOL.eligible = true; SOL.noBatOk = false; SOL.growth = 0; SOL.loan = 0;
    const r = E.kwForShare(100, solarBase(m, x), solarAssumptions()); SOL.kw = Math.max(E.KW_MIN, Math.min(r.kw, solarMax(m).maxKw));
    drawSolarControls(m, x);
  }
  drawSolarOut(m, x);
}

function drawSolarControls(m, x) {
  const A = S.solar, lim = solarMax(m), deadline = new Date(A.install_deadline), before = new Date() <= deadline;
  const opt = (v, t, cur) => `<option value="${v}"${String(cur) === String(v) ? " selected" : ""}>${t}</option>`;
  $("sol-body").innerHTML = `
    <div class="col" id="sol-ctl">
      <div class="card">
        <h2>${T("Design your system")}</h2>
        <div class="presets">
          <button class="chip" type="button" data-pre="cover">${T("Cover all my units")}</button>
          <button class="chip" type="button" data-pre="day">${T("Cover my daytime use")}</button>
          <button class="chip" type="button" data-pre="small">${T("Start small (1 kW)")}</button>
          <button class="chip" type="button" data-pre="backup">${T("With a battery")}</button>
        </div>
        <label class="sl">${T("System size")} <b id="sl-kw-v"></b>
          <input type="range" id="sl-kw" min="${E.KW_MIN}" max="${lim.maxKw}" step="${E.KW_STEP}" value="${Math.min(SOL.kw, lim.maxKw)}"></label>
        <label class="sl">${T("Share of my units covered")} <b id="sl-pct-v"></b>
          <input type="range" id="sl-pct" min="5" max="100" step="1" value="${SOL.pct}"></label>
        <label>${T("Battery")}
          <select id="sl-bat"><option value="">${T("No battery")}</option>${Object.keys(BAT_NAME).map((ty) => {
            const os = batteryOptions().filter((o) => o.type === ty); if (!os.length) return "";
            return `<optgroup label="${esc(T(BAT_NAME[ty]))}">${os.map((o) => `<option value="${o.id}"${SOL.battery && SOL.batType === o.type && SOL.battery === o.kwh ? " selected" : ""}>${esc(T("{k} kWh, {c}", { k: kwhL(o.kwh), c: lakh(o.price) }))}</option>`).join("")}</optgroup>`;
          }).join("")}</select></label>
        <p class="hint" id="sl-bat-v"></p>
        <p class="hint" id="sl-note"></p>
      </div>
      <div class="card">
        <h2>${T("Your setup")}</h2>
        <label>${T("How you use the panels")}
          <select id="so-nem">${opt("1", T("Net metering (sell extra units)"), SOL.nem ? 1 : 0)}${opt("0", T("Self-use only (no export)"), SOL.nem ? 1 : 0)}</select></label>
        <label>${T("Roof")}
          <select id="so-derate">${opt(1, T("Clear sun all day"), SOL.derate)}${opt(0.9, T("Some shade (-10%)"), SOL.derate)}${opt(0.8, T("Heavy shade or tilt (-20%)"), SOL.derate)}</select></label>
        <label>${T("Free roof area (m², optional)")}
          <input type="number" id="so-roof" min="0" step="1" inputmode="numeric" value="${esc(SOL.roofM2)}" placeholder="${T("e.g. 30")}"></label>
        <label>${T("Electricity price rise a year")}
          <select id="so-growth">${opt(0, T("None (today's tariff)"), SOL.growth)}${opt(0.03, "3%", SOL.growth)}${opt(0.05, "5%", SOL.growth)}</select></label>
        <label>${T("How you pay")}
          <select id="so-loan">${opt(0, T("Cash"), SOL.loan)}${opt(0.5, T("Solar loan for half the cost"), SOL.loan)}${opt(0.8, T("Solar loan for 80% of the cost"), SOL.loan)}${opt(1, T("Solar loan for the full cost"), SOL.loan)}</select></label>
        <p class="hint" id="so-loan-v"></p>
        <label class="chk"><input type="checkbox" id="so-elig"${SOL.eligible && before ? " checked" : ""}${before ? "" : " disabled"}>
          <span>${before ? T("I can install before {d} (Tk 10.50 per exported unit for up to 3 years)", { d: fmtDate(A.install_deadline) }) : T("The Tk 10.50 scheme needed installation before {d}", { d: fmtDate(A.install_deadline) })}</span></label>
        ${before ? `<label class="chk"><input type="checkbox" id="so-nobat"${SOL.noBatOk ? " checked" : ""}>
          <span>${T("My power company confirmed I get Tk 10.50 without a battery")}</span></label>` : ""}
      </div>
    </div>
    <div class="col" id="sol-out"></div>`;
  const kw = $("sl-kw"), pct = $("sl-pct"), bat = $("sl-bat");
  const sync = (src) => {
    const m2 = S.meters.find((q) => q.id === SOL.meterId), x2 = meterMath(m2), a = solarAssumptions(), base = solarBase(m2, x2), mx = solarMax(m2);
    kw.max = mx.maxKw;
    if (src === "pct") { const r = E.kwForShare(+pct.value, base, a); SOL.kw = Math.min(r.kw, mx.maxKw); kw.value = SOL.kw; SOL.reach = r; }
    else { SOL.kw = Math.min(+kw.value, mx.maxKw); SOL.reach = null; }
    const bo = batteryOptions().find((o) => o.id === bat.value); SOL.battery = bo ? bo.kwh : 0; SOL.batType = bo ? bo.type : "lfp";
    const d = E.solarDesign({ ...solarBase(m2, x2), kw: SOL.kw }, a);
    SOL.pct = Math.max(5, Math.min(100, d.coveragePct)); if (src !== "pct") pct.value = SOL.pct;
    $("sl-kw-v").textContent = T("{k} kW", { k: kwL(SOL.kw) });
    $("sl-pct-v").textContent = `${digits(d.coveragePct)}%`;
    $("sl-bat-v").textContent = bo ? T("{p}: {u} kWh usable, lasts about {y} years.", { p: bo.pack, u: n1(bo.usable), y: digits(bo.life) }) + " " + T(bo.type === "lead" ? "Cheap to buy, but only half is usable and it wears out fast." : "Lasts longest and most of it is usable.") : T("Without a battery, on-grid panels switch off in a power cut.");
    const notes = [];
    if (src === "pct" && SOL.reach && !SOL.reach.reachable) notes.push(T("Without a battery this setup tops out at about {p}% of your units; more panels only waste daytime power.", { p: digits(SOL.reach.maxShare) }));
    if (mx.limitedBy === "roof") notes.push(T("Your roof area limits the size to {k} kW.", { k: kwL(mx.maxKw) }));
    if (mx.limitedBy === "sanctioned") notes.push(T("Net Metering Guideline 2025 allows up to your sanctioned load ({k} kW).", { k: kwL(mx.maxKw) }));
    $("sl-note").textContent = notes.join(" ");
    const L = a.loan;
    $("so-loan-v").textContent = SOL.loan > 0 ? T("Government solar loan fund: up to {r}% a year with all fees, {y} years, the first {g} year interest only.", { r: digits(n1(L.rate * 100)), y: digits(L.years), g: digits(L.graceYears) }) : "";
    drawSolarOut(m2, x2);
  };
  kw.addEventListener("input", () => sync("kw")); pct.addEventListener("input", () => sync("pct")); bat.addEventListener("change", () => sync("bat"));
  $("so-nem").addEventListener("change", (e) => { SOL.nem = e.target.value === "1"; sync("kw"); });
  $("so-derate").addEventListener("change", (e) => { SOL.derate = +e.target.value; sync("kw"); });
  $("so-growth").addEventListener("change", (e) => { SOL.growth = +e.target.value; sync("kw"); });
  $("so-roof").addEventListener("input", (e) => { SOL.roofM2 = e.target.value; sync("kw"); });
  $("so-elig").addEventListener("change", (e) => { SOL.eligible = e.target.checked; sync("kw"); });
  $("so-nobat")?.addEventListener("change", (e) => { SOL.noBatOk = e.target.checked; sync("kw"); });
  $("so-loan").addEventListener("change", (e) => { SOL.loan = +e.target.value; sync("kw"); });
  document.querySelectorAll("[data-pre]").forEach((b) => b.addEventListener("click", () => {
    const m2 = S.meters.find((q) => q.id === SOL.meterId), x2 = meterMath(m2), a = solarAssumptions(), base = solarBase(m2, x2), mx = solarMax(m2).maxKw, p = b.dataset.pre;
    if (p === "small") { kw.value = 1; bat.value = ""; }
    else if (p === "day") { const r = E.kwForShare(Math.round(base.daytimeShare * 100), { ...base, netMetering: false, batteryKwh: 0 }, a); kw.value = Math.min(r.kw, mx); bat.value = ""; $("so-nem").value = "0"; SOL.nem = false; }
    else if (p === "cover") { const r = E.kwForShare(100, { ...base, batteryKwh: 0, netMetering: true }, a); kw.value = Math.min(r.kw, mx); bat.value = ""; $("so-nem").value = "1"; SOL.nem = true; }
    // Backup: keep the size and the panel mode, add the most common home battery (one 5.12 kWh LiFePO4 pack).
    else { const o = batteryOptions().find((q) => q.type === "lfp" && Math.abs(q.kwh - 5.12) < 0.01) ?? batteryOptions()[0]; if (o) bat.value = o.id; }
    sync("kw");
  }));
  $("so-nem").value = SOL.nem ? "1" : "0";
  sync("kw");
}

const svgCash = (cf, capex) => {
  const W = 320, H = 130, P = 6, mn = Math.min(-capex, ...cf.map((c) => c.cum)), mx = Math.max(0, ...cf.map((c) => c.cum)), span = mx - mn || 1;
  const X = (i) => P + (i / (cf.length)) * (W - 2 * P), Y = (v) => H - P - ((v - mn) / span) * (H - 2 * P);
  const pts = [[0, -capex], ...cf.map((c) => [c.y, c.cum])].map(([i, v]) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const marks = cf.filter((c) => c.repl > 0).map((c) => `<circle cx="${X(c.y).toFixed(1)}" cy="${Y(c.cum).toFixed(1)}" r="3.5" fill="var(--amber)"/>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="cash" role="img" aria-label="${esc(T("Cumulative cash flow over 25 years"))}"><line x1="${P}" x2="${W - P}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" stroke="var(--border)" stroke-dasharray="3 3"/><polyline points="${pts}" fill="none" stroke="var(--green)" stroke-width="2.5" stroke-linejoin="round"/>${marks}</svg>`;
};

function drawSolarOut(m, x) {
  const out = $("sol-out"); if (!out) return;
  const A = S.solar, a = solarAssumptions(), base = solarBase(m, x), d = E.solarDesign({ ...base, kw: SOL.kw }, a), y1 = d.year1, mo = d.monthly;
  const basis = T(x.actual ? "your meter readings" : "your appliance list"), tk = (v) => (Math.round(v) < 0 ? "−" : "") + T("Tk {n}", { n: n0(Math.abs(v)) });
  const repl = d.cashflow.reduce((s, c) => s + c.repl, 0), omTotal = Math.round(y1.omTk * d.years);
  const mNames = [...Array(12)].map((_, i) => new Date(2026, i, 1).toLocaleString(isBn() ? "bn-BD" : "en-US", { month: "short" }));
  const maxG = Math.max(...mo.genKwh, base.monthKwh) || 1, useLine = (base.monthKwh / maxG) * 100;
  const roofOk = !(+SOL.roofM2 > 0) || d.roofM2 <= +SOL.roofM2;
  const warn = [];
  if (!SOL.nem && SOL.battery === 0 && y1.wastedKwh > y1.usedKwh * 0.25) warn.push(T("About {p}% of what these panels make is lost because you are not home to use it. A smaller system or a battery pays back sooner.", { p: digits(Math.round((y1.wastedKwh / y1.genKwh) * 100)) }));
  if (SOL.nem && SOL.battery > 0) warn.push(T(a.incentiveNeedsBattery && d.incentive.applies && !SOL.noBatOk
    ? "With net metering the grid stores your extra units, so the battery saves nothing on the bill. Here it gives backup in power cuts and makes the system count as battery-backed for the Tk 10.50 export price."
    : "With net metering the grid stores your extra units for free, so a battery here is only backup during outages. It lengthens the payback."));
  if (d.loan.amount > 0 && mo.netTk < d.loan.monthly) warn.push(T("During the loan the instalment ({i}) is more than the monthly benefit ({b}), so you add money each month until it is repaid.", { i: tk(d.loan.monthly), b: tk(mo.netTk) }));
  if (d.paybackYears == null) warn.push(T("This setup does not pay back within {y} years.", { y: digits(d.years) }));
  if (d.genVsUsePct > 150 && SOL.nem) warn.push(T("These panels make {p}% of what you use. Leftover credit is paid at a low rate, so the extra size mainly depends on the export price staying high.", { p: digits(d.genVsUsePct) }));
  if (!roofOk) warn.push(T("This size needs about {a} m² of roof, more than the {b} m² you entered.", { a: n0(d.roofM2), b: n0(+SOL.roofM2) }));
  const load = E.essentialLoadKw(x.list), hrs = E.backupHours(d.batteryUsableKwh, load);
  const pack = batteryOptions().find((o) => o.type === "lfp" && Math.abs(o.kwh - 5.12) < 0.01);
  const cmp = pack ? E.solarCompare({ ...base, kw: SOL.kw }, a, undefined, { kwh: pack.kwh, type: "lfp" }) : null;
  out.innerHTML = `
      <div class="card sol-hero">
        <span class="eyebrow" style="text-transform:none;letter-spacing:.02em">${T("A {k} kW system{b} could cover", { k: kwL(d.kw), b: d.batteryKwh ? T(" with a {k} kWh battery", { k: kwhL(d.batteryKwh) }) : "" })}</span>
        <div class="big"><b>${digits(d.coveragePct)}%</b><span class="unit">${T("of {m}'s electricity use", { m: esc(ml(m.label)) })}<br>${T("({a} of {b} kWh a month)", { a: n0((base.monthKwh * 12 - y1.importKwh) / 12), b: n0(base.monthKwh) })}</span></div>
        <div class="metrics">
          <div class="stat"><b>${tk(d.capex.total)}</b><span>${T("total cost (est.)")}</span></div>
          <div class="stat"><b>${tk(mo.netTk)}</b><span>${T("benefit a month")}</span></div>
          <div class="stat"><b>${d.paybackYears == null ? "—" : d.paybackYears === 0 ? T("Day one") : T("{y} yrs", { y: n1(d.paybackYears) })}</b><span>${T(d.loan.amount > 0 ? "your money back" : "payback")}</span></div>
          <div class="stat"><b>${tk(d.netGain)}</b><span>${T("net gain in {y} years", { y: digits(d.years) })}</span></div>
          <div class="stat"><b>${d.irr == null ? "—" : `${digits(n1(d.irr * 100))}%`}</b><span>${T("yearly return (IRR)")}</span></div>
          <div class="stat"><b>${d.lcoe == null ? "—" : T("Tk {n}/unit", { n: nf(d.lcoe, 2) })}</b><span>${T("solar cost per unit")}</span></div>
        </div>
        <div class="cmp">
          <div><b>${T("Grid only")}</b><span>${T("Monthly bill")}</span><b>${tk(mo.billBefore)}</b></div>
          <div class="on"><b style="color:var(--green)">${T("☀️ Grid + solar")}</b><span>${T("Monthly bill")}</span><b>${tk(mo.billAfter)}</b></div>
        </div>
        ${d.loan.amount > 0 ? `<div class="cmp">
          <div><b>${T("Up front")}</b><span>${T("your own money")}</span><b>${tk(d.loan.own)}</b></div>
          <div><b>${T("Loan instalment")}</b><span>${T("{y} years from year {s}", { y: digits(d.loan.years - d.loan.graceYears), s: digits(d.loan.graceYears + 1) })}</span><b>${tk(d.loan.monthly)} ${T("a month")}</b></div>
        </div>
        <p class="hint">${T("In your pocket each month while repaying: {n}. Loan interest over the whole loan: {t}.", { n: tk(mo.netTk - d.loan.monthly), t: tk(d.loan.totalInterest) })}</p>` : ""}
        ${d.incentive.applies && d.paybackNoExport !== d.paybackYears ? `<p class="hint">${T("Without the Tk 10.50 export income the payback is {y}.", { y: d.paybackNoExport == null ? T("over {n} years", { n: digits(d.years) }) : T("{y} yrs", { y: n1(d.paybackNoExport) }) })}</p>` : ""}
        ${SOL.nem && d.incentive.reason === "battery" ? `<p class="hint">${T("The Tk 10.50 export price is not counted: news reports tie it to battery-backed systems. Add a battery, or tick the box if your power company says you qualify without one. Leftover units are paid at Tk {r}.", { r: nf(a.exportAfter, 2) })}</p>` : ""}
        ${SOL.nem && d.exportPaidShare < 1 ? `<p class="hint">${T("Export payouts are counted at {p}%: the distribution company keeps the rest as a maintenance charge.", { p: digits(Math.round(d.exportPaidShare * 100)) })}</p>` : ""}
        <p class="hint">${T("Based on {b}: {u} units a month, {s}% used in daylight.", { b: basis, u: n0(base.monthKwh), s: digits(Math.round(base.daytimeShare * 100)) })}</p>
      </div>
      ${warn.length ? `<div class="note amber">⚠️ <span>${warn.map(esc).join(" ")}</span></div>` : ""}
      ${cmpCard(cmp, d)}
      <div class="card">
        <div class="row"><h2>${T("Cash flow over {y} years", { y: digits(d.years) })}</h2><span class="pill green">${d.paybackYears == null ? "—" : T("Paid back in year {y}", { y: digits(Math.ceil(d.paybackYears)) })}</span></div>
        ${svgCash(d.cashflow, d.loan.own)}
        <p class="hint">${T(d.loan.amount > 0 ? "Green line: money in hand after what you paid up front and the loan instalments. Amber dots: a new inverter or battery is bought that year." : "Green line: money in hand after the system cost. Amber dots: a new inverter or battery is bought that year.")}</p>
      </div>
      <div class="card">
        <h2>${T("What it costs")}</h2>
        <div class="mini">
          <div><span>${T("Panels, inverter and installation")}</span><b>${tk(d.capex.panels)}</b></div>
          ${d.capex.battery ? `<div><span>${T("Battery: {t}, {k} kWh", { t: T(BAT_NAME[d.batteryType] ?? ""), k: kwhL(d.batteryKwh) })}</span><b>${tk(d.capex.battery)}</b></div>` : ""}
          ${d.capex.hybrid ? `<div><span>${T("Hybrid inverter instead of on-grid (needed for a battery with net metering)")}</span><b>${tk(d.capex.hybrid)}</b></div>` : ""}
          <div><span>${T("Panel count and roof space")}</span><b>${T("{n} x {w} W, {a} m²", { n: digits(d.panelCount), w: digits(d.panelWatts), a: n0(d.roofM2) })}</b></div>
          <div><span>${T("Later costs: {y} years of upkeep and replacements", { y: digits(d.years) })}</span><b>${tk(omTotal + repl)}</b></div>
        </div>
      </div>
      <div class="card">
        <h2>${T("Where the benefit comes from")}</h2>
        <div class="mini">
          <div><span>${T("Electricity you stop buying")}</span><b>${tk(mo.avoidedTk)} ${T("a month")}</b></div>
          ${SOL.nem ? `<div><span>${T("Extra units paid every 3 months")}</span><b>${tk(mo.exportTk)} ${T("a month")}</b></div>` : ""}
          <div><span>${T("Panels make in year 1")}</span><b>${T("{n} kWh", { n: n0(y1.genKwh) })}</b></div>
          ${SOL.nem ? `<div><span>${T("Units credited against your bill")}</span><b>${T("{n} kWh", { n: n0(y1.creditKwh) })}</b></div><div><span>${T("Left over and paid for")}</span><b>${T("{n} kWh", { n: n0(y1.exportKwh) })}</b></div>`
            : `<div><span>${T("Used in daylight")}</span><b>${T("{n} kWh", { n: n0(y1.usedKwh) })}</b></div>${d.batteryKwh ? `<div><span>${T("Moved to evening by the battery")}</span><b>${T("{n} kWh", { n: n0(y1.shiftedKwh) })}</b></div>` : ""}<div><span>${T("Lost (not used)")}</span><b>${T("{n} kWh", { n: n0(y1.wastedKwh) })}</b></div>`}
          <div><span>${T("Backup in a power cut")}</span><b>${hrs > 0 ? T("about {h} hours", { h: n1(hrs) }) : load > 0 ? T("None") : "—"}</b></div>
          <div><span>${T("Less carbon from the grid")}</span><b>${T("{n} t CO₂ a year", { n: nf(d.co2TonnesYear, 1) })}</b></div>
        </div>
        <p class="hint">${d.batteryKwh ? T("Backup counts fans, lights, fridge, router and TV ({w} W on average), not the AC or pump.", { w: n0(load * 1000) }) : T("On-grid panels switch off when the grid goes down (a safety rule), so they give no backup in load-shedding. Add a battery for that.")}</p>
      </div>
      <div class="card">
        <h2>${T("Output through the year")}</h2>
        <div class="years mon">${mo.genKwh.map((v, i) => `<div style="height:${(v / maxG) * 100}%" title="${esc(`${mNames[i]}: ${n0(v)} kWh`)}"></div>`).join("")}<i style="bottom:${useLine}%"></i></div>
        <div class="yl">${mNames.map((n) => `<span>${esc(n)}</span>`).join("")}</div>
        <p class="hint">${T("Bars: what the panels make each month. Line: what you use. The monsoon months (June to September) make the least.")}</p>
      </div>
      <div class="card">
        <h2>${T("Assumptions")}</h2>
        <div class="mini">
          <div><span>${T("Full-sun hours a day")}</span><b>${n1(a.sunHours)}</b></div>
          <div><span>${T("System performance")}</span><b>${digits(Math.round(a.performanceRatio * 100))}%</b></div>
          <div><span>${T("Cost per kW")}</span><b>${tk(a.costPerKw)}${A.verified ? "" : " ⚠️"}</b></div>
          <div><span>${T("Fixed cost")}</span><b>${tk(a.fixedCost)}</b></div>
          ${Object.entries(a.batteryTypes ?? {}).map(([k, t]) => `<div><span>${esc(T(BAT_NAME[k] ?? k))}</span><b>${T("{c}/kWh, {u}% usable, {y} yrs", { c: tk(t.costPerKwh), u: digits(Math.round(t.usable * 100)), y: digits(t.lifeYears) })}</b></div>`).join("")}
          ${a.hybridPremiumPerKw ? `<div><span>${T("Hybrid inverter extra (battery + net metering)")}</span><b>${T("{c} per kW", { c: tk(a.hybridPremiumPerKw) })}</b></div>` : ""}
          <div><span>${T("Panel wear")}</span><b>${T("{a}% first year, then {b}% a year", { a: digits(n1(a.degradationFirst * 100)), b: digits(n1(a.degradationPerYear * 100)) })}</b></div>
          <div><span>${T("Export price")}</span><b>${T("Tk {a} then Tk {b}", { a: nf(a.exportIncentive, 2), b: nf(a.exportAfter, 2) })}</b></div>
          <div><span>${T("Share of each export payout you keep")}</span><b>${digits(Math.round(a.exportShare * 100))}%</b></div>
          <div><span>${T("Tk 10.50 counted")}</span><b>${T(a.incentiveNeedsBattery ? "only with a battery (unconfirmed)" : "with or without a battery")}</b></div>
          <div><span>${T("Solar loan")}</span><b>${T("{r}% a year, {y} years, {g} year interest only", { r: digits(n1(a.loan.rate * 100)), y: digits(a.loan.years), g: digits(a.loan.graceYears) })}</b></div>
        </div>
        ${A.verified ? "" : `<div class="note amber">⚠️ <span>${T("Costs are market estimates, not installer quotes. Get two quotes before deciding.")}</span></div>`}
        ${A.model_notes?.battery_required_for_incentive ? `<div class="note blue">🔌 <span>${esc(A.model_notes.battery_required_for_incentive)}</span></div>` : ""}
        <p class="src">${T("Sources:")} ${esc(A.source)}</p>
      </div>`;
  out.querySelectorAll("[data-cmp]").forEach((b) => b.addEventListener("click", () => {
    const o = cmp.options.find((q) => q.id === b.dataset.cmp); if (!o) return;
    SOL.nem = o.netMetering; $("so-nem").value = o.netMetering ? "1" : "0";
    $("sl-bat").value = o.batteryKwh ? pack.id : "";
    $("sl-bat").dispatchEvent(new Event("change"));
  }));
}

// The same panels set up four ways; the best one over the years is marked, the current one is not a button.
const CMP_NAME = { nem: "Net metering, no battery", nem_battery: "Net metering + 5.1 kWh battery", self: "Self-use, no battery", self_battery: "Self-use + 5.1 kWh battery" };
function cmpCard(cmp, d) {
  if (!cmp) return "";
  const cur = (d.netMetering ? "nem" : "self") + (d.batteryKwh ? "_battery" : "");
  const exact = !d.batteryKwh || (d.batteryType === "lfp" && Math.abs(d.batteryKwh - 5.12) < 0.01);
  const tk = (v) => (Math.round(v) < 0 ? "−" : "") + T("Tk {n}", { n: n0(Math.abs(v)) });
  return `<div class="card">
        <h2>${T("Which setup pays best at {k} kW", { k: kwL(d.kw) })}</h2>
        <div class="mini">${cmp.options.map((o) => {
          const here = exact && o.id === cur, tag = o.id === cmp.best ? ` <span class="pill green">${T("Best")}</span>` : "";
          const pb = o.paybackYears == null ? T("no payback") : o.paybackYears === 0 ? T("cash positive from day one") : T("payback {y} yrs", { y: n1(o.paybackYears) });
          const line = T("{c}, {p}, {g} in {y} years", { c: lakh(o.cost), p: pb, g: tk(o.netGain), y: digits(d.years) });
          return `<div><span>${here ? "▶ " : ""}${esc(T(CMP_NAME[o.id]))}${tag}<br><small class="hint">${esc(line)}</small></span>${here ? `<b>${T("Now")}</b>` : `<button class="chip" type="button" data-cmp="${o.id}">${T("Try")}</button>`}</div>`;
        }).join("")}</div>
        <p class="hint">${T("Same panels each time. Best means the most money left after {y} years, with your loan and export choices.", { y: digits(d.years) })}</p>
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
async function speakServer(i, parts, token) {
  // First chunk is one short sentence so sound starts quickly; the rest are grouped up to about 300 characters.
  const chunks = [];
  for (const p of parts) {
    const max = 650; // one request per answer where it fits: the speech service has a small free quota
    if (chunks.length && (chunks[chunks.length - 1] + " " + p).length <= max) chunks[chunks.length - 1] += " " + p; else chunks.push(p.slice(0, 650));
  }
  const fetchChunk = async (t) => {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/speak`, { method: "POST", headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ text: t }) });
    if (!r.ok) throw new Error("tts " + r.status);
    return URL.createObjectURL(await r.blob());
  };
  let next = fetchChunk(chunks[0]);
  for (let k = 0; k < chunks.length; k++) {
    const url = await next;
    if (AUD.token !== token) { URL.revokeObjectURL(url); return true; }
    AUD.urls.push(url);
    if (k + 1 < chunks.length) { next = fetchChunk(chunks[k + 1]); next.catch(() => {}); }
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
