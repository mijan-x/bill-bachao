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
const isoLocal = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fmtDate = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return y ? new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""; };
const CAT_LABEL = { home: "Home", business: "Business", industry: "Industry", agriculture: "Agriculture" };
const COLORS = ["#F59E0B", "#2563EB", "#0E9F6E", "#93B4F5", "#E0E5EF"];

// ---------------------------------------------------------------- state
const S = { user: null, profile: null, meters: [], tariffs: E.TARIFFS, tariffRows: [], catalog: [], editing: null, solar: null, weather: null, weatherErr: "", challenge: null, entries: [] };

// ---------------------------------------------------------------- views
const AUTH_VIEWS = ["v-signup", "v-login"], APP_VIEWS = ["v-dash", "v-meter", "v-read", "v-solar", "v-agent", "v-account"];
function showAuth(v) { $("app").hidden = true; $("auth").hidden = false; AUTH_VIEWS.forEach((x) => ($(x).hidden = x !== v)); }
function showApp(v) {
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
  S.meters = []; S.profile = null; AG.msgs = [];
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
  } else if (m.billing === "postpaid" && x.actual) {
    const a = x.actual, b = x.actualBill, edge = b.toNext != null && x.t.kind === "slab" ? E.bill(m.category, a.unitsSoFar, {}, S.tariffs) : null;
    const nextEdge = edge && edge.toNext != null ? a.unitsSoFar + edge.toNext : null;
    main = `<div class="big"><span class="cur">Tk</span><b>${n0(b.total)}</b><span class="unit">projected this month</span></div>`;
    if (nextEdge != null) main += `<div><div class="bar"><i style="width:${Math.min(100, (a.unitsSoFar / nextEdge) * 100)}%"></i></div><div class="barlbl"><span>${n0(a.unitsSoFar)} kWh used so far</span><span>Next slab at ${n0(nextEdge)} kWh</span></div></div>`;
    if (x.guard.crossing) {
      const c = x.guard.crossing, rate = E.marginalRate(m.category, c.threshold, S.tariffs);
      main += `<div class="note red">⚡ <span><b>At this pace you'll cross the ${n0(c.threshold)}-unit slab in ${c.daysToCross} day${c.daysToCross === 1 ? "" : "s"}.</b> Units above it cost Tk ${rate.toFixed(2)}. Use ${n1(c.cutPerDay)} kWh less a day to stay under.</span></div>`;
    } else if (x.t.kind === "slab") {
      main += `<div class="note amber">✅ <span>At ${n1(a.perDay)} kWh a day you stay under the next slab this month. Projected: ${n0(a.projected)} kWh.</span></div>`;
    }
    main += `<p class="hint">📏 From your meter readings: ${n1(a.perDay)} kWh a day. Your appliance list explains ${n1(x.day)} kWh a day.</p>`;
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
    main += x.lastKwh ? `<p class="hint">📏 Last reading ${n1(x.lastKwh.kwh)} kWh on ${fmtDate(isoLocal(x.lastKwh.at))}. Read the meter again tomorrow to see your real daily use.</p>` : `<p class="hint">📏 Estimated from your appliances. Read your meter to see your real use.</p>`;
  } else {
    if (x.balance == null) {
      main = `<div class="note amber">💳 Add your current balance to see how many days it lasts.</div>`;
    } else {
      const low = E.lowBalance(x.daysLeft);
      main = `<div class="big"><span class="cur">Tk</span><b>${n0(x.balance)}</b><span class="unit">balance (estimated)</span></div>
        <div><div class="bar green"><i style="width:${Math.min(100, ((x.daysLeft ?? 0) / 30) * 100)}%"></i></div></div>
        <div class="row"><span class="pill ${low ? "red" : "green"}">${x.daysLeft == null ? "—" : `About ${x.daysLeft} day${x.daysLeft === 1 ? "" : "s"} left`}</span><span class="muted">Tk ${n0(x.perDayTk)} a day${x.balSource === "readings" ? " (from readings)" : ""}</span></div>
        ${low ? `<div class="note red">🔔 <span><b>Recharge soon.</b> Your balance may run out in under 5 days.</span></div>` : ""}`;
    }
    main += `<form class="inline recharge" data-meter="${m.id}" novalidate><input type="number" inputmode="decimal" min="1" max="100000" step="1" placeholder="Recharge amount, Tk" aria-label="Recharge amount in taka"><button class="btn" type="submit">+ Recharge</button></form>
      ${x.recent?.length ? `<div class="mini">${x.recent.map((r) => `<div><span>Recharged ${esc(fmtDate(r.recharged_on))}</span><b>Tk ${n0(r.amount_tk)}</b></div>`).join("")}</div>` : ""}`;
  }
  const stats = !x.list.length ? "" : x.actual
    ? `<div class="stats"><div class="stat"><b>${n1(x.actual.perDay)}</b><span>kWh a day (meter)</span></div><div class="stat"><b>${n0(x.actual.projected)}</b><span>kWh this month (projected)</span></div><div class="stat"><b>${x.evening}%</b><span>evening use (appliances)</span></div></div>`
    : `<div class="stats"><div class="stat"><b>${n1(x.day)}</b><span>kWh a day (estimate)</span></div><div class="stat"><b>${n0(x.month)}</b><span>kWh a month</span></div><div class="stat"><b>${x.evening}%</b><span>evening use</span></div></div>`;
  const idea = x.idea ? `<div class="note blue">💡 <span><b>Easiest saving:</b> run your ${esc(x.idea.name)} one hour less a day. That saves about ${x.idea.dailyKwhSaved < 1 ? x.idea.dailyKwhSaved.toFixed(2) : n1(x.idea.dailyKwhSaved)} kWh a day, or Tk ${n0(x.idea.monthlyTkSaved)} a month.</span></div>` : "";
  const where = x.list.length ? `<div class="card"><h2>Where ${esc(m.label)}'s electricity goes</h2>${donut(x.shares, x.month)}</div>` : "";
  return `<div class="card meter-card">${head}${main}${stats}${idea}<div class="cardrow"><button class="btn" type="button" data-read="${m.id}">📷 Read meter</button><button class="btn ghost" type="button" data-edit="${m.id}">Edit meter</button></div></div>${where}`;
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
const dayName = (iso, i) => (i === 0 ? "Today" : i === 1 ? "Tomorrow" : new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short" }));

function renderToday() {
  const list = allAppliances(), w = S.weather?.days?.[0] ?? null;
  // weather card
  if (!S.weather) {
    $("d-weather").innerHTML = `<h2>Weather tips</h2><p class="hint">${esc(S.weatherErr || "Loading the forecast for your area…")}</p>`;
  } else {
    const tips = E.weatherTips(w, list);
    $("d-weather").innerHTML = `<div class="wx"><div class="ic">${wIcon(w)}</div><div><b>${Math.round(w.tmax_c)}°C today</b><div class="hint">Feels like ${Math.round(w.heat_index_c)}°C · rain ${w.rain_prob_pct ?? 0}% · ${esc(S.weather.place)}</div></div></div>
      ${tips.length ? tips.map((t) => `<div class="tip"><b>${esc(t.title)}</b><span>${esc(t.text)}${t.kwh > 0 ? ` ${t.moved ? "Moves" : "Saves"} about ${t.kwh < 1 ? t.kwh.toFixed(2) : n1(t.kwh)} kWh${t.moved ? " out of the peak" : ""}.` : ""}</span></div>`).join("") : `<div class="tip"><b>No special tip today</b><span>Normal weather for your appliances.</span></div>`}
      <div class="wdays">${S.weather.days.map((d, i) => `<div><span>${dayName(d.day, i)}</span><b>${wIcon(d)} ${Math.round(d.tmax_c)}° / ${Math.round(d.tmin_c)}°</b></div>`).join("")}</div>
      <p class="hint">Forecast: Open-Meteo</p>`;
  }
  // challenge card
  const c = S.challenge;
  if (!c || !list.length) { $("d-challenge").innerHTML = `<h2>Tonight's challenge</h2><p class="hint">${c ? "Add appliances to your meter to join." : "No challenge today."}</p>`; return; }
  const { safe, actions } = E.challengeActions(list, w?.heat_index_c, w?.tmax_c);
  const target = E.challengeTarget(actions, +c.target_kwh);
  const mine = S.entries.find((e) => e.challenge_id === c.id);
  const done = new Set(mine?.actions ?? []);
  const moved = actions.filter((a) => done.has(a.id)).reduce((s, a) => s + a.kwh, 0);
  const days = S.entries.filter((e) => +e.kwh_moved > 0 && e.challenges?.day).map((e) => e.challenges.day);
  const points = S.entries.reduce((s, e) => s + Math.round(+e.kwh_moved * 100), 0);
  const h = new Date().getHours(), when = h < c.start_hour ? `Tonight · ${c.start_hour - 12} to ${c.end_hour - 12} PM` : h < c.end_hour ? "Happening now" : "Log what you did tonight";
  $("d-challenge").innerHTML = `<div class="row"><div><h2>Tonight's challenge</h2><p class="hint">${when} · ease the evening peak</p></div><span class="pill ${safe ? "green" : "red"}">${safe ? "✓ Safe to join" : "🥵 Too hot"}</span></div>
    ${safe ? "" : `<div class="note red">🥵 <span>It feels like ${Math.round(w.heat_index_c)}°C. Keep cooling on tonight; only the other actions count.</span></div>`}
    <div><div class="bar"><i style="width:${Math.min(100, (moved / target) * 100)}%"></i></div><div class="barlbl"><span><b id="ch-moved">${moved.toFixed(1)}</b> of ${target.toFixed(1)} kWh moved</span><span>${moved >= target ? "🎉 Goal reached" : ""}</span></div></div>
    <form id="f-challenge" class="acts">${actions.map((a) => `<label><input type="checkbox" value="${esc(a.id)}" data-kwh="${a.kwh}" ${done.has(a.id) ? "checked" : ""}><span>${esc(a.label)}</span><em>−${a.kwh < 1 ? a.kwh.toFixed(2) : n1(a.kwh)} kWh</em></label>`).join("")}
      <button class="btn" type="submit" id="ch-save">${mine ? "Update tonight's actions" : "Join tonight"} ✓</button></form>
    <div class="chstats"><div class="stat"><b>${points}</b><span>points</span></div><div class="stat"><b>${E.streak(days, today())}</b><span>night streak</span></div><div class="stat"><b>${n1(S.entries.reduce((s, e) => s + +e.kwh_moved, 0))}</b><span>kWh moved in total</span></div></div>
    <p class="hint">kWh figures are estimates from your appliances.</p>`;
}

document.addEventListener("change", (e) => {
  const f = e.target.closest("#f-challenge"); if (!f) return;
  const moved = [...f.querySelectorAll("input:checked")].reduce((s, i) => s + +i.dataset.kwh, 0);
  $("ch-moved").textContent = moved.toFixed(1);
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
  if (error) { $("ch-save").disabled = false; $("status").textContent = "Could not save tonight's actions."; return; }
  await loadAll(); renderToday();
});

function renderDash() {
  const p = S.profile, h = new Date().getHours();
  $("d-daypart").textContent = h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : "evening";
  $("d-name").textContent = p.display_name.split(" ")[0];
  const fromReadings = S.meters.some((m) => meterMath(m).actual);
  $("d-sub").textContent = `${p.upazila}, ${p.district} · ${S.meters.length} meter${S.meters.length === 1 ? "" : "s"} · ${fromReadings ? "from your meter readings and appliances" : "estimates from your appliances"}`;
  $("d-meters").innerHTML = S.meters.map(meterCard).join("");
  renderToday();
  $("me-initial").textContent = p.display_name[0]?.toUpperCase() ?? "?";
  $("me-user").textContent = p.username; $("me-place").textContent = `${p.upazila}, ${p.district}`;
  $("a-sub").textContent = `@${p.username} · ${p.upazila}, ${p.district}`;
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
    if (!S.weather) loadWeather();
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


// ---------------------------------------------------------------- read my meter
const OCR_URL = `${SUPABASE_URL}/functions/v1/ocr-meter`;
const R = { blob: null, ocr: null, warned: "" };

function openRead(meterId) {
  if (!S.meters.length) return openEditor(null);
  const sel = $("r-meter");
  sel.innerHTML = S.meters.map((m) => `<option value="${m.id}">${esc(m.label)} · ${m.billing}</option>`).join("");
  if (meterId) sel.value = meterId;
  resetRead(); showApp("v-read");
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
  $("r-last").textContent = x.lastKwh ? `Last reading: ${n1(x.lastKwh.kwh)} kWh on ${fmtDate(isoLocal(x.lastKwh.at))}.` : "This is the first reading for this meter.";
  const rows = x.readings.slice(0, 6).map((r) => `<div><span>${fmtDate(isoLocal(r.at))} · ${r.source === "photo" ? "📷 photo" : "✍️ typed"}</span><b>${[r.kwh != null ? `${n1(r.kwh)} kWh` : "", r.balance != null ? `Tk ${n0(r.balance)}` : ""].filter(Boolean).join(" · ")}<button type="button" class="x" data-del-reading="${r.id}" aria-label="Remove this reading">×</button></b></div>`).join("");
  $("r-history").innerHTML = `<h2>Recent readings</h2>${rows ? `<div class="hist">${rows}</div>` : `<div class="empty">No readings yet for ${esc(m.label)}.</div>`}
    ${x.usage.perDay != null ? `<p class="hint">Real use from readings: <b>${n1(x.usage.perDay)} kWh a day</b> over ${x.usage.spanDays} days.</p>` : ""}
    ${x.usage.dropped ? `<div class="note red">⚠️ <span>A reading is lower than an earlier one, so daily use can't be worked out. Remove the wrong reading with ×. If the meter was replaced, remove the old readings.</span></div>` : ""}`;
}
$("r-history").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-del-reading]"); if (!b) return;
  if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Remove?"; return; }
  const { error } = await sb.from("readings").delete().eq("id", b.dataset.delReading);
  if (error) { $("r-ferr").textContent = "Could not remove the reading."; return; }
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
  catch { R.blob = null; $("r-err").textContent = "This phone could not open that image. Use a JPG or PNG (on iPhone: Settings → Camera → Formats → Most Compatible)."; }
}
$("r-cam").addEventListener("change", (e) => onPick(e.target));
$("r-gal").addEventListener("change", (e) => onPick(e.target));

$("r-read").addEventListener("click", async () => {
  if (!R.blob) return;
  const btn = $("r-read"); btn.disabled = true; btn.textContent = "Reading…"; $("r-err").textContent = "";
  try {
    const fd = new FormData(); fd.append("photo", R.blob, "meter.jpg");
    const r = await fetch(OCR_URL, { method: "POST", headers: { apikey: SUPABASE_KEY }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Could not read the photo (HTTP ${r.status}).`);
    R.ocr = j; showReading(j);
  } catch (x) { $("r-err").textContent = x.message; }
  finally { btn.disabled = false; btn.textContent = "Read the meter →"; }
});
$("r-manual").addEventListener("click", () => { R.ocr = null; showReading(null); });

function showReading(j) {
  R.warned = ""; $("r-ferr").textContent = "";
  $("r-kwh").value = j?.kwh_cumulative ?? ""; $("r-bal").value = j?.balance_tk ?? "";
  if (j) {
    const pct = Math.round(j.confidence * 100);
    $("r-conf").innerHTML = `<span class="pill ${pct >= 85 ? "green" : pct >= 60 ? "amber" : "red"}">${pct}% confident</span>`;
    $("r-notes").textContent = (j.needs_confirmation ? "Please check the digits against your meter. " : "") + (j.notes ?? "");
  } else { $("r-conf").innerHTML = `<span class="pill gray">Typed</span>`; $("r-notes").textContent = "Type the numbers shown on your meter's display."; }
  $("f-reading").hidden = false; renderReadMeter();
  $("f-reading").scrollIntoView({ behavior: "smooth", block: "start" });
}

$("f-reading").addEventListener("submit", async (e) => {
  e.preventDefault();
  const m = curMeter(), err = $("r-ferr"); err.textContent = "";
  const kwh = $("r-kwh").value === "" ? null : +$("r-kwh").value;
  const bal = m.billing === "prepaid" && $("r-bal").value !== "" ? +$("r-bal").value : null;
  if (kwh == null && bal == null) return (err.textContent = "Enter the kWh register" + (m.billing === "prepaid" ? " or the balance." : "."));
  if (kwh != null && !(kwh >= 0 && kwh < 1e7)) return (err.textContent = "The kWh reading looks wrong.");
  if (bal != null && !(bal >= 0 && bal < 1e6)) return (err.textContent = "The balance looks wrong.");
  const x = meterMath(m), last = x.lastKwh;
  if (kwh != null && last) {
    const days = Math.max(0.05, (Date.now() - last.at) / 864e5), rate = (kwh - last.kwh) / days;
    const warn = kwh < last.kwh ? `This is lower than your last reading (${n1(last.kwh)} kWh). Check the digits.` : rate > 300 ? `That would be ${n0(rate)} kWh a day since the last reading. Check the digits.` : "";
    if (warn && R.warned !== warn) { R.warned = warn; return (err.textContent = warn + " Tap Save again if it is right."); }
  }
  const same = R.ocr && (kwh ?? null) === (R.ocr.kwh_cumulative ?? null) && (bal ?? null) === (m.billing === "prepaid" ? (R.ocr.balance_tk ?? null) : null);
  $("r-save").disabled = true;
  const { error } = await sb.from("readings").insert({ meter_id: m.id, kwh, balance_tk: bal, source: same ? "photo" : "manual" });
  $("r-save").disabled = false;
  if (error) return (err.textContent = "Could not save the reading. Try again.");
  await loadAll(); renderDash(); showApp("v-dash");
});

// ---------------------------------------------------------------- go solar
function openSolar() {
  if (!S.meters.length) return openEditor(null);
  const sel = $("sol-meter"), prev = sel.value;
  sel.innerHTML = S.meters.map((m) => `<option value="${m.id}">${esc(m.label)}</option>`).join("");
  if (prev && S.meters.some((m) => m.id === prev)) sel.value = prev;
  renderSolar(); showApp("v-solar");
}
$("sol-meter").addEventListener("change", () => renderSolar());

function renderSolar() {
  const m = S.meters.find((x) => x.id === $("sol-meter").value), x = meterMath(m), A = S.solar;
  if (!A || !x.list.length) { $("sol-body").innerHTML = `<div class="card"><p class="hint">${A ? "Add appliances to this meter first." : "Solar assumptions are not loaded."}</p></div>`; return; }
  const monthKwh = x.actual ? x.actual.projected : x.month, basis = x.actual ? "your meter readings" : "your appliance list";
  const share = E.daytimeShare(x.list) ?? +A.daytime_share;
  const p = E.solarPlan(monthKwh, m.category, { sunHours: +A.sun_hours, performanceRatio: +A.performance_ratio, costPerKw: +A.cost_per_kw, daytimeShare: share, exportCredit: +A.export_credit }, S.tariffs);
  const today = S.weather?.days?.[0];
  const sunToday = today?.radiation_mj != null ? today.radiation_mj / 3.6 : null;
  const years = [...Array(10)].map((_, i) => p.monthlyTkSaved * 12 * (i + 1));
  const maxY = Math.max(...years, p.installCost) || 1;
  const fits = x.list.map((a) => ({ name: a.name, day: a.period === "day" || a.period === "any" || a.period === "always" }));
  const pill = (f) => `<span class="pill ${f.day ? "green" : "amber"}">${f.day ? "☀️" : "🔋"} ${esc(f.name)}${f.day ? "" : " (needs a battery)"}</span>`;
  $("sol-body").innerHTML = `
    <div class="col">
      <div class="card sol-hero">
        <span class="eyebrow" style="text-transform:none;letter-spacing:.02em">A ${p.kw} kW rooftop system could cover</span>
        <div class="big"><b>${p.coverage}%</b><span class="unit">of ${esc(m.label)}'s electricity use<br>(${n0(p.usedMonthKwh)} of ${n0(monthKwh)} kWh a month)</span></div>
        <div class="metrics">
          <div class="stat"><b>${p.kw} kW</b><span>system size</span></div>
          <div class="stat"><b>Tk ${n0(p.monthlyTkSaved)}</b><span>saved a month</span></div>
          <div class="stat"><b>${p.paybackYears == null ? "—" : `${p.paybackYears} yrs`}</b><span>payback</span></div>
          <div class="stat"><b>Tk ${n0(p.installCost)}</b><span>installation (est.)</span></div>
        </div>
        <div class="cmp">
          <div><b>Grid only</b><span>Monthly bill</span><b>Tk ${n0(p.billBefore)}</b></div>
          <div class="on"><b style="color:var(--green)">☀️ Grid + solar</b><span>Monthly bill</span><b>Tk ${n0(p.billAfter)}</b></div>
        </div>
        <p class="hint">Sized to your daytime use (${Math.round(share * 100)}% of your kWh, from when your appliances run). Based on ${basis}.</p>
      </div>
      <div class="card">
        <div class="row"><h2>Savings over 10 years</h2><span class="pill green">Paid back from year ${p.paybackYears == null ? "—" : Math.ceil(p.paybackYears)}</span></div>
        <div class="years">${years.map((v) => `<div class="${v >= p.installCost ? "paid" : ""}" style="height:${(v / maxY) * 100}%" title="Tk ${n0(v)}"></div>`).join("")}</div>
        <div class="yl">${years.map((_, i) => `<span>Y${i + 1}</span>`).join("")}</div>
        <p class="hint">Total saved after 10 years: Tk ${n0(years[9])}, against about Tk ${n0(p.installCost)} to install. At today's tariff; panel wear and price changes are not included.</p>
      </div>
    </div>
    <div class="col">
      <div class="card">
        <h2>What solar can take over</h2>
        <div class="pills">${fits.map(pill).join("")}</div>
        <p class="hint">Daytime loads match solar output. Evening loads need a battery or the grid.</p>
        ${sunToday != null ? `<div class="note amber">☀️ <span>Today in ${esc(S.weather.place)}: about ${n1(sunToday)} hours of full sun (Open-Meteo). The plan uses the yearly average of ${n1(+A.sun_hours)}.</span></div>` : ""}
        <div class="note blue">🔌 <span>Battery-backed systems can sell surplus to the grid at Tk 10.50 per unit under the September 2026 scheme. This plan does not count that income.</span></div>
      </div>
      <div class="card">
        <h2>Assumptions</h2>
        <div class="mini">
          <div><span>Full-sun hours a day</span><b>${n1(+A.sun_hours)}</b></div>
          <div><span>System performance</span><b>${Math.round(+A.performance_ratio * 100)}%</b></div>
          <div><span>Cost per kW</span><b>Tk ${n0(+A.cost_per_kw)}${A.verified ? "" : " ⚠️"}</b></div>
          <div><span>Daytime share of use</span><b>${Math.round(share * 100)}%</b></div>
        </div>
        ${A.verified ? "" : `<div class="note amber">⚠️ <span>The cost per kW is not verified for small home systems. Get an installer quote before deciding.</span></div>`}
        <p class="src">Sources: ${esc(A.source)}</p>
      </div>
    </div>`;
}

// ---------------------------------------------------------------- energy agent
const AG = { msgs: [], busy: false };
const TOOL_LABEL = { get_overview: "your meters", saving_ideas: "saving ideas", estimate_bill: "bill", what_if: "what-if", solar_plan: "solar plan", weather: "weather", tonight_challenge: "tonight's challenge", search_knowledge: "knowledge base" };
const SUGGEST = ["Will my bill cross the next slab?", "What if I run the AC 1 hour less?", "Is solar worth it for my home?", "What should I do tonight?", "আমার বিল কীভাবে কমাবো?"];
// Small, safe formatter: escape first, then **bold**, "- " lists and line breaks.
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
function renderAgent() {
  const log = $("ag-log");
  log.innerHTML = AG.msgs.length ? AG.msgs.map((m) => m.role === "user" ? `<div class="msg u">${esc(m.content)}</div>`
    : `<div class="msg a">${m.tools?.length ? `<div class="chips2">${[...new Set(m.tools.map((t) => TOOL_LABEL[t.name] ?? t.name))].map((l) => `<span>⚡ ${esc(l)}</span>`).join("")}</div>` : ""}${fmt(m.content)}${m.sources?.length ? `<div class="src hint">Sources: ${m.sources.map((s) => esc(s.title)).join("; ")}</div>` : ""}</div>`).join("")
    : `<div class="msg a">Hi ${esc(S.profile?.display_name?.split(" ")[0] ?? "")}! I can check your bill, slab, prepaid balance, solar and tonight's challenge, using your own meters. What would you like to know?</div>`;
  if (AG.busy) log.innerHTML += `<div class="msg a think">Thinking…</div>`;
  log.scrollTop = log.scrollHeight;
  $("ag-sugg").innerHTML = AG.msgs.length > 2 ? "" : SUGGEST.map((q) => `<button type="button" data-q="${esc(q)}">${esc(q)}</button>`).join("");
}
function openAgent() { renderAgent(); showApp("v-agent"); $("ag-q").focus(); }
async function ask(q) {
  q = q.trim(); if (!q || AG.busy) return;
  AG.msgs.push({ role: "user", content: q }); AG.busy = true; $("ag-send").disabled = true; renderAgent();
  try {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/agent`, { method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ messages: AG.msgs.map((m) => ({ role: m.role, content: m.content })).slice(-12) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "The agent could not answer. Try again.");
    AG.msgs.push({ role: "assistant", content: j.answer, tools: j.tools, sources: j.sources, model: j.model });
  } catch (x) { AG.msgs.push({ role: "assistant", content: `⚠️ ${x.message}` }); }
  finally { AG.busy = false; $("ag-send").disabled = false; renderAgent(); }
}
$("f-agent").addEventListener("submit", (e) => { e.preventDefault(); const q = $("ag-q").value; $("ag-q").value = ""; ask(q); });
$("ag-sugg").addEventListener("click", (e) => { const b = e.target.closest("[data-q]"); if (b) ask(b.dataset.q); });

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

route().catch((x) => { console.error(x); showAuth("v-signup"); });
