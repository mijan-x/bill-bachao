import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_KEY, LOGIN_DOMAIN } from "./config.js";
import { DIVISIONS } from "./districts.js";

const E = window.Energy; // shared/energy.js (copied to web/app/energy.js)
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
const $ = (id) => document.getElementById(id);
const USERNAME = /^[a-z0-9_]{3,24}$/;
const loginEmail = (u) => `${u}@${LOGIN_DOMAIN}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n0 = (x) => Math.round(x).toLocaleString("en-US");
const n1 = (x) => (Math.round(x * 10) / 10).toLocaleString("en-US");
// Local calendar date (the database's current_date is UTC, which is a day behind in Dhaka after midnight).
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fmtDate = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return y ? new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""; };
const CAT_LABEL = { home: "Home", business: "Business", industry: "Industry", agriculture: "Agriculture" };
const COLORS = ["#F59E0B", "#2563EB", "#0E9F6E", "#93B4F5", "#E0E5EF"];

// ---------------------------------------------------------------- state
const S = { user: null, profile: null, meters: [], tariffs: E.TARIFFS, tariffRows: [], catalog: [], editing: null };

// ---------------------------------------------------------------- views
const AUTH_VIEWS = ["v-signup", "v-login"], APP_VIEWS = ["v-dash", "v-meter", "v-account"];
function showAuth(v) { $("app").hidden = true; $("auth").hidden = false; AUTH_VIEWS.forEach((x) => ($(x).hidden = x !== v)); }
function showApp(v) {
  $("auth").hidden = true; $("app").hidden = false;
  APP_VIEWS.forEach((x) => ($(x).hidden = x !== v));
  const tab = v === "v-dash" ? "dash" : v === "v-account" ? "account" : "meter-new";
  document.querySelectorAll("[data-go]").forEach((b) => b.classList.toggle("on", b.dataset.go === tab && !b.classList.contains("add-meter")));
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- data
async function loadAll() {
  const [{ data: { user } }, prof, meters, tariffs, catalog] = await Promise.all([
    sb.auth.getUser(),
    sb.from("profiles").select("display_name, username, district, upazila").maybeSingle(),
    sb.from("meters").select("id,label,category,billing,sanctioned_kw,created_at, meter_appliances(id,catalog_id,name,watts,qty,hours,duty,period), recharges(id,amount_tk,balance_after_tk,recharged_on,created_at)").order("created_at"),
    sb.from("tariffs").select("category,kind,data,source,verified,effective_from"),
    sb.from("appliance_catalog").select("*").order("name"),
  ]);
  S.user = user; S.profile = prof.data;
  S.meters = meters.data ?? [];
  S.tariffRows = tariffs.data ?? [];
  if (S.tariffRows.length) S.tariffs = Object.assign({}, E.TARIFFS, E.tariffsFromRows(S.tariffRows));
  S.catalog = catalog.data ?? [];
}

// Converts DB rows to the engine's appliance shape.
const toEngine = (a) => ({ name: a.name, watts: +a.watts, qty: +a.qty, hours: +a.hours, duty: +a.duty, period: a.period });

// ---------------------------------------------------------------- auth screens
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

// Same rules as supabase/functions/account (the server checks again).
function passwordProblem(pw, username = "") {
  if (pw.length < 8) return "Password: at least 8 characters.";
  if (pw.length > 72) return "Password: at most 72 characters.";
  if (username && pw.toLowerCase().includes(username)) return "Password must not contain your username.";
  if (/^(.)\1+$/.test(pw) || /^(0123456789|12345678|123456789|password|qwertyui)/i.test(pw)) return "Choose a less common password.";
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
  if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
  return j;
}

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
    // (No sign-out first: setting the password already ended the anonymous session on the server.)
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(username), password });
    if (error) throw new Error("Account created. Please log in.");
    $("s-password").value = "";
    await route();
  } catch (x) { err.textContent = x.message; }
  finally { $("s-btn").disabled = false; }
});

$("go-login").addEventListener("click", () => showAuth("v-login"));
$("go-signup").addEventListener("click", () => showAuth("v-signup"));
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

// ---------------------------------------------------------------- account screen
$("f-pw").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("p-new").value, err = $("p-err"), ok = $("p-ok");
  err.textContent = ok.textContent = "";
  const pwErr = passwordProblem(pw, S.profile?.username ?? ""); if (pwErr) return (err.textContent = pwErr);
  $("p-btn").disabled = true;
  const { error } = await sb.auth.updateUser({ password: pw });
  $("p-btn").disabled = false;
  if (error) return (err.textContent = error.message.includes("different") ? "Use a different password from the current one." : "Could not change the password.");
  $("p-new").value = ""; ok.textContent = "Password changed.";
});
$("h-out").addEventListener("click", async () => {
  await sb.auth.signOut({ scope: "local" });
  S.meters = []; S.profile = null;
  showAuth("v-login");
});

// ---------------------------------------------------------------- navigation
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]"); if (!b) return;
  const go = b.dataset.go;
  if (go === "dash") { renderDash(); showApp("v-dash"); }
  else if (go === "meter-new") openEditor(null);
  else if (go === "account") showApp("v-account");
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
  if (top) {
    const w = E.whatIf(list, { index: top.i, hours: list[top.i].hours - 1 }, m.category, month, S.tariffs);
    if (w.monthlyTkSaved > 0) idea = { name: list[top.i].name, ...w };
  }
  const out = { list, day, month, bill, t, evening: day ? Math.round((evening / day) * 100) : 0, shares, idea };
  if (m.billing === "prepaid") {
    const rs = [...(m.recharges ?? [])].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const last = rs[0];
    if (last) {
      const perDay = day * E.costPerKwh(m.category, S.tariffs);
      const days = Math.max(0, (Date.now() - new Date(last.created_at).getTime()) / 864e5);
      const start = +(last.balance_after_tk ?? last.amount_tk);
      out.balance = Math.max(0, start - perDay * days);
      out.daysLeft = E.prepaidDaysLeft(out.balance, day, m.category, S.tariffs);
      out.lastRecharge = last; out.recent = rs.slice(0, 3);
    }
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
  const arcs = parts.map((p) => { const len = (p.kwh / sum) * C; const g = Math.max(0, len - 3); const el = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${p.c}" stroke-width="18" stroke-dasharray="${g} ${C - g}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; return el; }).join("");
  const legend = parts.map((p) => `<div><i style="background:${p.c}"></i><span>${esc(p.name)}</span><b>${Math.round((p.kwh / sum) * 100)}%</b></div>`).join("");
  return `<div class="donut-row"><svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Share of electricity by appliance">${arcs}<text x="70" y="68" text-anchor="middle" font-size="22" font-weight="700" fill="#0F172A">${n0(total)}</text><text x="70" y="86" text-anchor="middle" font-size="10" fill="#8590A6">kWh / month</text></svg><div class="legend">${legend}</div></div>`;
}

function meterCard(m) {
  const x = meterMath(m);
  const head = `<div class="row"><span class="eyebrow">${esc(m.label)} · ${m.billing} · ${CAT_LABEL[m.category]}</span>${x.t && !x.t.verified ? '<span class="pill gray" title="This category\'s rates are placeholders until checked against a real bill">Rates not verified</span>' : ""}</div>`;
  let main = "";
  if (!x.list.length) {
    main = `<div class="note amber">⚠️ No appliances yet. Add them so we can estimate your use.</div>`;
  } else if (m.billing === "postpaid") {
    const edge = x.bill.toNext != null ? x.month + x.bill.toNext : null;
    const nextRate = edge != null ? E.marginalRate(m.category, edge, S.tariffs) : null;
    main = `<div class="big"><span class="cur">Tk</span><b>${n0(x.bill.total)}</b><span class="unit">estimated this month</span></div>`;
    if (edge != null) {
      main += `<div><div class="bar"><i style="width:${Math.min(100, (x.month / edge) * 100)}%"></i></div><div class="barlbl"><span>${n0(x.month)} kWh a month</span><span>Next slab at ${n0(edge)} kWh</span></div></div>`;
      const close = x.bill.toNext <= Math.max(15, edge * 0.1);
      main += `<div class="note ${close ? "red" : "amber"}">⚡ <span>${close ? `<b>Close to the next slab.</b> ` : ""}You are about ${n0(x.bill.toNext)} kWh under the ${n0(edge)}-unit slab. Units above it cost Tk ${nextRate.toFixed(2)} each.</span></div>`;
    } else {
      main += `<div class="barlbl"><span>${n0(x.month)} kWh a month at Tk ${x.bill.rate.toFixed(2)} per kWh</span></div>`;
    }
  } else {
    if (x.balance == null) {
      main = `<div class="note amber">💳 Add your current balance to see how many days it lasts.</div>`;
    } else {
      const low = E.lowBalance(x.daysLeft);
      main = `<div class="big"><span class="cur">Tk</span><b>${n0(x.balance)}</b><span class="unit">balance (estimated)</span></div>
        <div><div class="bar green"><i style="width:${Math.min(100, ((x.daysLeft ?? 0) / 30) * 100)}%"></i></div></div>
        <div class="row"><span class="pill ${low ? "red" : "green"}">${x.daysLeft == null ? "—" : `About ${x.daysLeft} day${x.daysLeft === 1 ? "" : "s"} left`}</span><span class="muted">Tk ${n0(x.day * E.costPerKwh(m.category, S.tariffs))} a day</span></div>
        ${low ? `<div class="note red">🔔 <span><b>Recharge soon.</b> Your balance may run out in under 5 days.</span></div>` : ""}`;
    }
    main += `<form class="inline recharge" data-meter="${m.id}" novalidate><input type="number" inputmode="decimal" min="1" max="100000" step="1" placeholder="Recharge amount, Tk" aria-label="Recharge amount in taka"><button class="btn" type="submit">+ Recharge</button></form>
      ${x.recent?.length ? `<div class="mini">${x.recent.map((r) => `<div><span>Recharged ${esc(fmtDate(r.recharged_on))}</span><b>Tk ${n0(r.amount_tk)}</b></div>`).join("")}</div>` : ""}`;
  }
  const stats = x.list.length ? `<div class="stats"><div class="stat"><b>${n1(x.day)}</b><span>kWh a day</span></div><div class="stat"><b>${n0(x.month)}</b><span>kWh a month</span></div><div class="stat"><b>${x.evening}%</b><span>evening use</span></div></div>` : "";
  const idea = x.idea ? `<div class="note blue">💡 <span><b>Easiest saving:</b> run the ${esc(x.idea.name.toLowerCase())} one hour less a day. That saves about ${x.idea.dailyKwhSaved < 1 ? x.idea.dailyKwhSaved.toFixed(2) : n1(x.idea.dailyKwhSaved)} kWh a day, or Tk ${n0(x.idea.monthlyTkSaved)} a month.</span></div>` : "";
  const where = x.list.length ? `<div class="card"><h2>Where ${esc(m.label)}'s electricity goes</h2>${donut(x.shares, x.month)}</div>` : "";
  return `<div class="card meter-card">${head}${main}${stats}${idea}<div class="cardrow"><button class="btn ghost" type="button" data-edit="${m.id}">Edit meter and appliances</button></div></div>${where}`;
}

function renderDash() {
  const p = S.profile, h = new Date().getHours();
  $("d-daypart").textContent = h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : "evening";
  $("d-name").textContent = p.display_name.split(" ")[0];
  $("d-sub").textContent = `${p.upazila}, ${p.district} · ${S.meters.length} meter${S.meters.length === 1 ? "" : "s"} · estimates from your appliances`;
  $("d-meters").innerHTML = S.meters.map(meterCard).join("");
  $("me-initial").textContent = p.display_name[0]?.toUpperCase() ?? "?";
  $("me-user").textContent = p.username; $("me-place").textContent = `${p.upazila}, ${p.district}`;
  $("a-sub").textContent = `@${p.username} · ${p.upazila}, ${p.district}`;
}

$("d-meters").addEventListener("click", (e) => {
  const b = e.target.closest("[data-edit]"); if (b) openEditor(S.meters.find((m) => m.id === b.dataset.edit));
});
$("d-meters").addEventListener("submit", async (e) => {
  const f = e.target.closest("form.recharge"); if (!f) return;
  e.preventDefault();
  const amt = +f.querySelector("input").value, m = S.meters.find((x) => x.id === f.dataset.meter);
  if (!(amt > 0 && amt <= 100000)) { f.querySelector("input").focus(); return; }
  const now = meterMath(m).balance ?? 0;
  f.querySelector("button").disabled = true;
  const { error } = await sb.from("recharges").insert({ meter_id: m.id, amount_tk: amt, balance_after_tk: Math.round((now + amt) * 100) / 100, recharged_on: today() });
  if (error) { $("status").textContent = "Could not save the recharge."; f.querySelector("button").disabled = false; return; }
  await loadAll(); renderDash();
});

// ---------------------------------------------------------------- meter editor
function draftFrom(m) {
  if (!m) return { id: null, label: S.meters.length ? "" : "Home meter", billing: "postpaid", category: "home", kw: "", balance: "", items: [] };
  return { id: m.id, label: m.label, billing: m.billing, category: m.category, kw: +m.sanctioned_kw || "", balance: "",
    items: (m.meter_appliances ?? []).map((a) => ({ catalog_id: a.catalog_id, name: a.name, watts: +a.watts, qty: +a.qty, hours: +a.hours, duty: +a.duty, period: a.period })) };
}

function openEditor(m) {
  S.editing = draftFrom(m);
  $("m-title").textContent = m ? `Edit ${m.label}` : S.meters.length ? "Add a meter" : "Set up your meter";
  $("m-label").value = S.editing.label; $("m-kw").value = S.editing.kw; $("m-balance").value = "";
  $("m-delete").hidden = !m; $("m-delete").dataset.sure = ""; $("m-delete").textContent = "Delete this meter";
  $("m-cancel").hidden = !S.meters.length; $("m-err").textContent = "";
  renderEditor(); showApp("v-meter");
}

function renderEditor() {
  const d = S.editing;
  document.querySelectorAll("[data-billing]").forEach((b) => b.classList.toggle("on", b.dataset.billing === d.billing));
  document.querySelectorAll("[data-cat]").forEach((b) => b.classList.toggle("on", b.dataset.cat === d.category));
  $("m-bal-wrap").hidden = !(d.billing === "prepaid" && !d.id);
  // catalog for this category first, then the rest
  const sel = $("m-add"); sel.innerHTML = '<option value="">+ Add an appliance</option>';
  const mine = S.catalog.filter((c) => c.categories.includes(d.category)), other = S.catalog.filter((c) => !c.categories.includes(d.category));
  const grp = (label, list) => { if (!list.length) return; const g = document.createElement("optgroup"); g.label = label; list.forEach((c) => { const o = document.createElement("option"); o.value = c.id; o.textContent = `${c.name} (${c.watts_min}–${c.watts_max} W)`; g.append(o); }); sel.append(g); };
  grp(`Common for ${CAT_LABEL[d.category]}`, mine); grp("Others", other);
  const o = document.createElement("option"); o.value = "__custom"; o.textContent = "Something else (type its watts)"; sel.append(o);

  $("m-count").textContent = d.items.length ? `${d.items.length} item${d.items.length === 1 ? "" : "s"}` : "";
  $("m-list").innerHTML = d.items.length ? d.items.map((a, i) => `
    <div class="app" data-i="${i}">
      <div class="top"><input class="name" data-f="name" value="${esc(a.name)}" maxlength="40" aria-label="Appliance name"><div class="kwh">${n1(E.dailyKwh(a))}<small>kWh/day</small></div><button type="button" class="x" data-rm="${i}" aria-label="Remove ${esc(a.name)}">×</button></div>
      <div class="ctrls">
        <label>Qty<input type="number" data-f="qty" min="1" max="500" step="1" value="${a.qty}"></label>
        <label>Watts<input type="number" data-f="watts" min="1" max="100000" step="1" value="${a.watts}"></label>
        <label>Hours/day<input type="number" data-f="hours" min="0" max="24" step="0.5" value="${a.hours}"></label>
      </div>
    </div>`).join("") : `<div class="empty">Add the appliances on this meter: fans, lights, fridge, AC, pump…</div>`;
  renderEstimate();
}

function renderEstimate() {
  const d = S.editing, list = d.items.map((a) => ({ ...a }));
  const day = E.totalDailyKwh(list), month = E.monthlyKwh(list);
  const t = S.tariffs[d.category];
  const b = E.bill(d.category, month, { kw: +d.kw || 0 }, S.tariffs);
  $("m-est").innerHTML = `<span class="eyebrow">Estimated usage</span><div class="big"><b style="font-size:34px">${n1(day)} kWh/day</b><span class="unit">about ${n0(month)} kWh a month</span></div>
    <div class="row"><span>Estimated monthly bill</span><b>Tk ${n0(b.total)}</b></div>
    ${t && !t.verified ? `<div class="hint">ⓘ ${CAT_LABEL[d.category]} rates are placeholders until checked against a real bill.</div>` : `<div class="hint">ⓘ BERC residential rates, June 2026, including 5% VAT.</div>`}`;
}

document.querySelectorAll("[data-billing]").forEach((b) => b.addEventListener("click", () => { S.editing.billing = b.dataset.billing; renderEditor(); }));
document.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => { S.editing.category = b.dataset.cat; renderEditor(); }));
$("m-label").addEventListener("input", (e) => (S.editing.label = e.target.value));
$("m-kw").addEventListener("input", (e) => { S.editing.kw = e.target.value; renderEstimate(); });
$("m-add").addEventListener("change", (e) => {
  const v = e.target.value; if (!v) return;
  if (v === "__custom") S.editing.items.push({ catalog_id: null, name: "My appliance", watts: 100, qty: 1, hours: 2, duty: 1, period: "any" });
  else { const c = S.catalog.find((x) => x.id === v); S.editing.items.push({ catalog_id: c.id, name: c.name, watts: c.default_watts, qty: 1, hours: +c.default_hours, duty: +c.duty, period: c.period }); }
  renderEditor();
});
$("m-list").addEventListener("input", (e) => {
  const row = e.target.closest("[data-i]"), f = e.target.dataset.f; if (!row || !f) return;
  const a = S.editing.items[+row.dataset.i];
  a[f] = f === "name" ? e.target.value : +e.target.value;
  if (f !== "name") { row.querySelector(".kwh").firstChild.textContent = n1(E.dailyKwh(a)); renderEstimate(); }
});
$("m-list").addEventListener("click", (e) => {
  const b = e.target.closest("[data-rm]"); if (!b) return;
  S.editing.items.splice(+b.dataset.rm, 1); renderEditor();
});
$("m-cancel").addEventListener("click", () => { renderDash(); showApp("v-dash"); });

function draftProblem(d) {
  if (!d.label.trim()) return "Give this meter a name, for example Home meter or Shop meter.";
  if (!d.items.length) return "Add at least one appliance.";
  for (const a of d.items) {
    if (!a.name.trim()) return "Every appliance needs a name.";
    if (!(a.watts >= 1 && a.watts <= 100000)) return `${a.name}: watts must be between 1 and 100,000.`;
    if (!(Number.isInteger(a.qty) && a.qty >= 1 && a.qty <= 500)) return `${a.name}: quantity must be a whole number from 1 to 500.`;
    if (!(a.hours >= 0 && a.hours <= 24)) return `${a.name}: hours a day must be between 0 and 24.`;
  }
  const kw = d.kw === "" ? 0 : +d.kw;
  if (!(kw >= 0 && kw < 10000)) return "Sanctioned load must be 0 or more.";
  if (d.billing === "prepaid" && !d.id && $("m-balance").value !== "" && !(+$("m-balance").value >= 0)) return "Balance must be 0 or more.";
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
  } catch (x) { err.textContent = "Could not save. Check your connection and try again."; console.error(x); }
  finally { $("m-save").disabled = false; }
});

$("m-delete").addEventListener("click", async () => {
  const d = S.editing; if (!d.id) return;
  if ($("m-delete").dataset.sure !== "1") { $("m-delete").dataset.sure = "1"; $("m-delete").textContent = "Tap again to delete this meter and its history"; return; }
  $("m-delete").dataset.sure = ""; $("m-delete").textContent = "Delete this meter";
  const { error } = await sb.from("meters").delete().eq("id", d.id);
  if (error) return ($("m-err").textContent = "Could not delete the meter.");
  await loadAll();
  if (S.meters.length) { renderDash(); showApp("v-dash"); } else openEditor(null);
});

// ---------------------------------------------------------------- router
async function route() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showAuth("v-signup");
  await loadAll();
  if (!S.profile) return showAuth("v-signup"); // anonymous session from an unfinished signup: reuse it
  renderDash();
  if (!S.meters.length) openEditor(null); else showApp("v-dash");
}

route().catch((x) => { console.error(x); showAuth("v-signup"); });
