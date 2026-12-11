// Bill Bachao energy agent: a chat model with tools over the user's own data and the shared calculation engine.
// Model: Qwen 3.8 27B on Cerebras (fast, tool calling); falls back to Gemini (OpenAI-compatible endpoint) only if Qwen fails and a Gemini key exists.
// The user's data is read with the user's own token, so row-level security applies. Chat history is not stored.
// POST { messages: [{ role: "user"|"assistant", content }] } -> { answer, tools, sources, model }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import "./energy.js"; // shared/energy.js (copy kept equal by tests/energy.test.js)

// deno-lint-ignore no-explicit-any
const E = (globalThis as any).Energy;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const embedder = new Supabase.ai.Session("gte-small");
const DAY_MS = 864e5;

const SYSTEM = (who: string) => `You are Bill Bachao's energy agent for electricity users in Bangladesh (homes first; shops are in beta; industry and farms are coming soon).
${who}
Rules:
- Get every number from a tool. Never invent tariffs, units, bills or savings. If a tool cannot answer, say so.
- Call get_overview first when you need the user's meters, use, bills or balances.
- Households are the main users. Shop (business) figures are beta; industry and agriculture figures are rough, coming-soon estimates: say so when you quote them. Home rates follow the BERC order of 1 June 2026 (lifeline Tk 4.63 and the first 75 units Tk 5.26 were kept by BERC on 4 June 2026).
- Every bill, balance and saving is an estimate, not the official bill. Say "could save about" or "about", never "will save" or a guarantee, and tell the user to check the amount on their real bill. When a tool result says the rates are not verified, say so.
- If the user asks for something the tools cannot support (for example an exact official bill), say so plainly instead of guessing.
- Safety: never advise an AC above 27°C, never advise turning cooling off in dangerous heat (feels like 41°C or more), and never give medical advice (emergency: call 999).
- For general advice (peak hours, safe cooling, tariff rules, app help) use search_knowledge and name the source title.
- Do not state any figure (percentages, kWh, taka, hours, temperatures) that did not come from a tool result. Never do your own arithmetic or add savings up: copy numbers from tool results (for several ideas together use saving_ideas.all_together).
- For "how can I save / cut my bill" questions call saving_ideas and use its numbers. For a specific change call what_if.
- Cooling advice: AC at 26 to 27°C. The evening peak is about 7 to 11 PM; heavy jobs move to after 11 PM.
- Be brief: at most 6 short sentences, a short list or a small table. Write money in whole taka, like "Tk 1,234".`;

const TOOLS = [
  { name: "get_overview", description: "The user's meters with category, billing, appliances, estimated and measured use, projected bill, slab position and prepaid balance.", parameters: { type: "object", properties: {} } },
  { name: "estimate_bill", description: "Bill breakdown for a meter. Without units it uses this month's projection.", parameters: { type: "object", properties: { meter: { type: "string", description: "Meter name, e.g. 'Home meter'. Optional." }, units: { type: "number", description: "kWh for the month. Optional." } } } },
  { name: "what_if", description: "Change one appliance's hours per day or quantity and get the kWh and taka saved per month.", parameters: { type: "object", properties: { meter: { type: "string" }, appliance: { type: "string", description: "Appliance name, e.g. 'AC'" }, hours_per_day: { type: "number" }, quantity: { type: "integer" } }, required: ["appliance"] } },
  { name: "saving_ideas", description: "Ranked ways to cut this meter's bill: for each appliance, the kWh and taka saved per month by running it one hour less a day.", parameters: { type: "object", properties: { meter: { type: "string" } } } },
  { name: "solar_plan", description: "Rooftop solar design for a meter: cost, monthly benefit, payback, 25-year gain. Optional kw (size), battery_kwh (packs sold: LiFePO4 2.56, 5.12, 10.24, 15.36; lead-acid 2.4, 4.8, 9.6), battery_type (lfp or lead), net_metering (default true), loan_share (0 to 1). Without kw it picks the size that covers all units.", parameters: { type: "object", properties: { meter: { type: "string" }, kw: { type: "number" }, battery_kwh: { type: "number" }, battery_type: { type: "string", enum: ["lfp", "lead"] }, net_metering: { type: "boolean" }, loan_share: { type: "number", description: "Share of the cost borrowed as a solar loan, 0 to 1" } } } },
  { name: "weather", description: "Forecast for the user's area (3 days) and weather tips for their appliances.", parameters: { type: "object", properties: {} } },
  { name: "tonight_challenge", description: "Tonight's 7 to 11 PM challenge: actions from the user's appliances and kWh each moves.", parameters: { type: "object", properties: {} } },
  { name: "search_knowledge", description: "Search Bill Bachao's knowledge base (tariff rules, peak hours, safe cooling, app help).", parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
].map((f) => ({ type: "function", function: f }));

type Ctx = { db: SupabaseClient; admin: SupabaseClient; profile: Record<string, string>; meters: any[]; tariffs: any; solar: any; sources: any[] };

const toEngine = (a: any) => ({ name: a.name, catalog_id: a.catalog_id, watts: +a.watts, qty: +a.qty, hours: +a.hours, duty: +a.duty, period: a.period });
function pickMeter(c: Ctx, name?: string) {
  if (!c.meters.length) return null;
  if (!name) return c.meters[0];
  const n = name.toLowerCase();
  return c.meters.find((m) => m.label.toLowerCase() === n) ?? c.meters.find((m) => m.label.toLowerCase().includes(n) || n.includes(m.label.toLowerCase())) ?? c.meters[0];
}
function meterFacts(c: Ctx, m: any) {
  const list = (m.meter_appliances ?? []).map(toEngine);
  const day = E.totalDailyKwh(list), month = E.monthlyKwh(list);
  const kwhR = (m.readings ?? []).filter((r: any) => r.kwh != null).map((r: any) => ({ kwh: +r.kwh, at: new Date(r.read_at).getTime() }));
  const actual = E.monthFromReadings(kwhR);
  const units = actual ? actual.projected : month;
  const bill = E.bill(m.category, units, { kw: +m.sanctioned_kw || 0 }, c.tariffs);
  const out: Record<string, unknown> = {
    meter: m.label, category: m.category, billing: m.billing, rates_verified: !!c.tariffs[m.category]?.verified,
    appliances: list.map((a: any) => ({ name: a.name, qty: a.qty, watts: a.watts, hours_per_day: a.hours, kwh_per_day: E.dailyKwh(a) })),
    estimated_kwh_per_day: day, estimated_kwh_per_month: month,
    measured: actual ? { kwh_per_day: actual.perDay, units_so_far_this_month: actual.unitsSoFar, projected_month_kwh: actual.projected } : null,
    month_bill_tk: bill.total, bill_basis: actual ? "meter readings" : "appliance estimate",
  };
  if (actual && c.tariffs[m.category]?.kind === "slab") {
    const g = E.slabGuard(m.category, actual.unitsSoFar, Math.max(0.5, actual.elapsed), actual.daysInMonth, c.tariffs);
    out.slab_warning = g.crossing ? { will_cross_kwh: g.crossing.threshold, in_days: g.crossing.daysToCross, cut_kwh_per_day_to_stay_under: g.crossing.cutPerDay } : null;
  } else if (bill.toNext != null) out.kwh_until_next_slab = bill.toNext;
  if (m.billing === "prepaid") {
    const perDayKwh = actual ? actual.perDay : day;
    const st = E.prepaidStatus(
      (m.recharges ?? []).map((r: any) => ({ at: new Date(r.created_at).getTime(), balanceAfter: +(r.balance_after_tk ?? r.amount_tk) })),
      (m.readings ?? []).filter((r: any) => r.balance_tk != null).map((r: any) => ({ at: new Date(r.read_at).getTime(), balance: +r.balance_tk })),
      perDayKwh * E.costPerKwh(m.category, c.tariffs));
    out.prepaid = st ? { balance_tk: st.balance, days_left: st.daysLeft, spend_tk_per_day: st.perDayTk, basis: st.source } : "no balance recorded yet";
  }
  return { out, list, units };
}
async function weatherDays(c: Ctx) {
  const key = `${c.profile.district}|${c.profile.upazila}`.toLowerCase();
  const today = new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);
  const { data } = await c.admin.from("weather_cache").select("*").eq("upazila", key).gte("day", today).order("day").limit(3);
  return data ?? [];
}

async function runTool(c: Ctx, name: string, args: any): Promise<unknown> {
  switch (name) {
    case "get_overview":
      if (!c.meters.length) return { meters: [], note: "No meters yet. The user can add one in the app." };
      return { name: c.profile.display_name, area: `${c.profile.upazila}, ${c.profile.district}`, meters: c.meters.map((m) => meterFacts(c, m).out) };
    case "estimate_bill": {
      const m = pickMeter(c, args.meter); if (!m) return { error: "no meters" };
      const units = args.units != null ? Math.max(0, +args.units) : meterFacts(c, m).units;
      const b = E.bill(m.category, units, { kw: +m.sanctioned_kw || 0 }, c.tariffs);
      return { meter: m.label, category: m.category, units, energy_tk: b.energy, demand_tk: b.demand, vat_tk: b.vat, total_tk: b.total,
        slab_blocks: b.blocks.map((x: any) => ({ from: x.from, to: x.to, rate_tk: x.rate, tk: x.tk })), rates_verified: b.verified };
    }
    case "what_if": {
      const m = pickMeter(c, args.meter); if (!m) return { error: "no meters" };
      const f = meterFacts(c, m), q = String(args.appliance ?? "").toLowerCase();
      const words = q.split(/\W+/).filter(Boolean);
      const i = f.list.findIndex((a: any) => a.name.toLowerCase().includes(q)) >= 0 ? f.list.findIndex((a: any) => a.name.toLowerCase().includes(q))
        : f.list.findIndex((a: any) => words.some((w) => a.name.toLowerCase().split(/\W+/).includes(w)));
      if (i < 0) return { error: `No appliance like "${args.appliance}" on ${m.label}`, appliances: f.list.map((a: any) => a.name) };
      const change: any = { index: i };
      if (args.hours_per_day != null) change.hours = Math.min(24, Math.max(0, +args.hours_per_day));
      if (args.quantity != null) change.qty = Math.max(0, Math.round(+args.quantity));
      if (change.hours == null && change.qty == null) return { error: "Give hours_per_day or quantity" };
      const w = E.whatIf(f.list, change, m.category, f.units, c.tariffs);
      const before = E.bill(m.category, f.units, {}, c.tariffs).total;
      return { meter: m.label, appliance: f.list[i].name, from: { hours_per_day: f.list[i].hours, quantity: f.list[i].qty }, to: { hours_per_day: change.hours ?? f.list[i].hours, quantity: change.qty ?? f.list[i].qty },
        kwh_saved_per_day: w.dailyKwhSaved, tk_saved_per_month: Math.round(w.monthlyTkSaved), bill_before_tk: Math.round(before), bill_after_tk: Math.round(before - w.monthlyTkSaved), month_units_basis: f.units };
    }
    case "saving_ideas": {
      const m = pickMeter(c, args.meter); if (!m) return { error: "no meters" };
      const f = meterFacts(c, m);
      const ideas = f.list.map((a: any, i: number) => ({ a, i })).filter(({ a }: any) => a.hours >= 2 && a.period !== "always")
        .map(({ a, i }: any) => { const w = E.whatIf(f.list, { index: i, hours: a.hours - 1 }, m.category, f.units, c.tariffs);
          return { appliance: a.name, change: `${a.hours} to ${a.hours - 1} hours a day`, kwh_saved_per_day: w.dailyKwhSaved, tk_saved_per_month: Math.round(w.monthlyTkSaved) }; })
        .filter((x: any) => x.tk_saved_per_month > 0).sort((x: any, y: any) => y.tk_saved_per_month - x.tk_saved_per_month);
      const cut = f.list.map((a: any) => (a.hours >= 2 && a.period !== "always" ? { ...a, hours: a.hours - 1 } : a));
      const dayCut = E.totalDailyKwh(f.list) - E.totalDailyKwh(cut);
      const billNow = E.bill(m.category, f.units, {}, c.tariffs).total, billAll = E.bill(m.category, Math.max(0, f.units - dayCut * 30), {}, c.tariffs).total;
      return { meter: m.label, month_units_basis: f.units, ideas,
        all_together: { tk_saved_per_month: Math.round(billNow - billAll), bill_before_tk: Math.round(billNow), bill_after_tk: Math.round(billAll) },
        always_on_not_included: f.list.filter((a: any) => a.period === "always").map((a: any) => a.name),
        also: "AC at 26 to 27 C; move the washing machine, iron and pump to after 11 PM (moves load out of the 7 to 11 PM peak)." };
    }
    case "solar_plan": {
      const m = pickMeter(c, args.meter); if (!m || !c.solar) return { error: "no meter or no solar assumptions" };
      const f = meterFacts(c, m), A = c.solar, share = E.daytimeShare(f.list) ?? +A.daytime_share;
      const a = E.solarAssumptionsFromRow(A);
      const base = { monthKwh: f.units, category: m.category, daytimeShare: share, netMetering: args.net_metering !== false, batteryKwh: Math.max(0, +args.battery_kwh || 0), batteryType: args.battery_type === "lead" ? "lead" : "lfp",
        exportEligible: Date.now() <= new Date(A.install_deadline).getTime(), loanShare: Math.max(0, Math.min(1, +args.loan_share || 0)) };
      const kw = +args.kw > 0 ? +args.kw : E.kwForShare(100, base, a, c.tariffs).kw;
      const d = E.solarDesign({ ...base, kw }, a, c.tariffs);
      const load = E.essentialLoadKw(f.list);
      return { meter: m.label, system_kw: d.kw, battery_kwh: d.batteryKwh, battery_type: d.batteryKwh ? d.batteryType : null, net_metering: d.netMetering, covers_percent_of_use: d.coveragePct, total_cost_tk: d.capex.total,
        cost_parts_tk: { panels_inverter_install: d.capex.panels, battery: d.capex.battery, hybrid_inverter_extra: d.capex.hybrid },
        power_cut_backup_hours: d.batteryKwh ? E.backupHours(d.batteryUsableKwh, load) : 0,
        tk_benefit_per_month: Math.round(d.monthly.netTk), tk_10_50_export_price_counted: d.incentive.applies, why_not_counted: d.incentive.reason,
        loan: d.loan.amount ? { amount_tk: d.loan.amount, up_front_tk: d.loan.own, monthly_instalment_tk: d.loan.monthly, years: d.loan.years, grace_years: d.loan.graceYears, interest_total_tk: d.loan.totalInterest } : null, payback_years: d.paybackYears, payback_years_without_export_income: d.paybackNoExport,
        net_gain_tk_over_years: d.netGain, years: d.years, irr_percent: d.irr == null ? null : Math.round(d.irr * 1000) / 10, bill_before_tk: Math.round(d.monthly.billBefore),
        bill_after_tk: Math.round(d.monthly.billAfter), panels: d.panelCount, roof_m2: d.roofM2, daytime_share: share, cost_per_kw_verified: !!A.verified,
        note: "Costs are market estimates, not installer quotes; get two quotes. Tk 10.50 per exported unit (Power Division notice, 1 Sep 2026) is for systems installed by 28 Feb 2027, paid to 28 Feb 2030; news reports tie it to battery-backed systems, so it is counted only with a battery unless the user's distribution company confirms otherwise. The distribution company keeps 10% of each export payout. Leftover units after that are counted at the bulk rate. On-grid panels without a battery switch off in a power cut. A government solar loan fund lends at up to 6% a year for up to 10 years with one year interest only. The solar section of the app lets the user change size, share, battery, loan and roof, and compares setups." };
    }
    case "weather": {
      const days = await weatherDays(c);
      if (!days.length) return { error: "No forecast cached yet. Open the dashboard once to load it." };
      const list = c.meters.flatMap((m) => (m.meter_appliances ?? []).map(toEngine));
      const d0 = { ...days[0], tmax_c: +days[0].tmax_c, heat_index_c: +days[0].heat_index_c, rain_mm: +days[0].rain_mm, rain_prob_pct: +days[0].rain_prob_pct, humidity_pct: +days[0].humidity_pct, radiation_mj: +days[0].radiation_mj };
      return { place: days[0].place, days: days.map((d: any) => ({ day: d.day, max_c: +d.tmax_c, min_c: +d.tmin_c, feels_like_c: +d.heat_index_c, rain_chance_pct: d.rain_prob_pct })),
        tips: E.weatherTips(d0, list).map((t: any) => ({ title: t.title, text: t.text, kwh: t.kwh })), source: "Open-Meteo" };
    }
    case "tonight_challenge": {
      const days = await weatherDays(c), d0 = days[0];
      const list = c.meters.flatMap((m) => (m.meter_appliances ?? []).map(toEngine));
      const ch = E.challengeActions(list, d0 ? +d0.heat_index_c : null, d0 ? +d0.tmax_c : null);
      return { window: "7 to 11 PM", safe_to_cut_cooling: ch.safe, target_kwh: E.challengeTarget(ch.actions), actions: ch.actions.map((a: any) => ({ action: a.label, kwh: a.kwh })) };
    }
    case "search_knowledge": {
      const q = String(args.query ?? "").slice(0, 300);
      const emb = await embedder.run(q, { mean_pool: true, normalize: true });
      const { data, error } = await c.admin.rpc("hybrid_search", { query_text: q, query_embedding: JSON.stringify(Array.from(emb as number[])), match_count: 3 });
      if (error) return { error: "search failed" };
      const hits = (data ?? []).map((h: any) => ({ title: `${h.doc_title} — ${h.section}`, url: h.source_url, text: String(h.chunk_text).slice(0, 900) }));
      for (const h of hits) if (!c.sources.some((s) => s.title === h.title)) c.sources.push({ title: h.title, url: h.url });
      return { results: hits };
    }
  }
  return { error: `unknown tool ${name}` };
}

type Provider = { name: string; url: string; key: string; model: string; extra: Record<string, unknown> };
function providers(): Provider[] {
  const out: Provider[] = [];
  const ck = Deno.env.get("CEREBRAS_API_KEY");
  if (ck) out.push({ name: "cerebras", url: "https://api.cerebras.ai/v1/chat/completions", key: ck, model: Deno.env.get("QWEN_MODEL") ?? "qwen-3.8-27b", extra: { reasoning_effort: "low" } });
  const gk = Deno.env.get("GEMINI_API_KEY");
  if (gk) out.push({ name: "gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", key: gk, model: Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite", extra: {} });
  return out;
}
// first = true forces at least one tool call, so every first answer is grounded in the user's data or the knowledge base.
async function complete(p: Provider, messages: unknown[], first = false) {
  const body = (extra: Record<string, unknown>) => JSON.stringify({ model: p.model, messages, tools: TOOLS, tool_choice: first ? "required" : "auto", temperature: 0.3, max_tokens: 1200, ...extra });
  const go = async (extra: Record<string, unknown>) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25_000);
    try { return await fetch(p.url, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` }, body: body(extra) }); }
    finally { clearTimeout(t); }
  };
  let r = await go(p.extra);
  if (r.status === 400 && Object.keys(p.extra).length) r = await go({}); // a model that rejects an optional field
  if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 1500)); r = await go(p.extra); } // per-minute limit: wait once
  if (!r.ok) throw new Error(`${p.name} HTTP ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return await r.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: who } = await admin.auth.getUser(token);
  if (!who?.user) return json({ error: "Sign in first" }, 401);
  const db = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });

  let body: { messages?: { role: string; content: string }[] } = {};
  try { body = await req.json(); } catch { return json({ error: "Send JSON" }, 400); }
  const history = (body.messages ?? []).filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));
  if (!history.length || history[history.length - 1].role !== "user") return json({ error: "Ask a question" }, 400);

  const idHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("agent:" + who.user.id)))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data: quota } = await admin.rpc("take_api_quota", { p_feature: "agent", p_ip_hash: idHash, p_ip_cap: 60, p_global_cap: 2000 });
  if (quota !== "ok") return json({ error: quota === "ip_limit" ? "You reached today's 60 questions. Try again tomorrow." : "The agent's daily limit is reached. Try again tomorrow." }, 429);

  const [prof, meters, tariffs, solar] = await Promise.all([
    db.from("profiles").select("display_name, username, district, upazila").maybeSingle(),
    db.from("meters").select("id,label,category,billing,sanctioned_kw,created_at, meter_appliances(name,catalog_id,watts,qty,hours,duty,period), recharges(amount_tk,balance_after_tk,created_at), readings(kwh,balance_tk,read_at)").order("created_at"),
    db.from("tariffs").select("category,kind,data,source,verified,effective_from"),
    db.from("solar_assumptions").select("*").order("effective_from", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!prof.data) return json({ error: "No profile" }, 404);
  const c: Ctx = { db, admin, profile: prof.data, meters: meters.data ?? [], tariffs: Object.assign({}, E.TARIFFS, E.tariffsFromRows(tariffs.data ?? [])), solar: solar.data, sources: [] };
  const who_ = `The user is ${prof.data.display_name} in ${prof.data.upazila}, ${prof.data.district}. Their meters: ${c.meters.map((m) => `${m.label} (${m.category}, ${m.billing})`).join("; ") || "none yet"}. Today is ${new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10)} (Bangladesh).`;

  // Answer language follows the latest question: Bangla script (U+0980 to U+09FF) or mixed speech -> Bangla;
  // English letters -> English, unless it is Banglish (Bangla written in English letters), which the model recognises -> Bangla.
  const lastQ = history[history.length - 1].content, bangla = /[\u0980-\u09FF]/.test(lastQ);
  const base: any[] = [{ role: "system", content: SYSTEM(who_) }, ...history.slice(0, -1),
    { role: "user", content: `${lastQ}\n\n(${bangla ? "Answer in Bangla (বাংলা)." : "Answer in English. But if the question is Banglish (Bangla words written in English letters, e.g. 'amar bill koto'), answer in Bangla (বাংলা)."})` }];
  let messages: any[] = [...base];
  let used: { name: string; args: unknown }[] = [];
  const ps = providers();
  if (!ps.length) return json({ error: "The agent is not switched on (no model key)." }, 503);
  let pi = 0, answer = "";
  for (let round = 0; round < 6; round++) {
    let res: any;
    try { res = await complete(ps[pi], messages, round === 0); }
    catch (e) {
      console.error(String(e));
      // Switch provider and restart this question from scratch: another model cannot continue a tool chain it did not start.
      if (pi + 1 < ps.length) { pi++; round = -1; messages = [...base]; used = []; c.sources.length = 0; continue; }
      return json({ error: "The agent could not answer right now. Please try again." }, 502);
    }
    const msg = res.choices?.[0]?.message;
    if (!msg) break;
    const calls = msg.tool_calls ?? [];
    if (!calls.length) { answer = (msg.content ?? "").trim(); break; }
    messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: calls });
    for (const call of calls) {
      let args: any = {};
      try { args = JSON.parse(call.function?.arguments || "{}"); } catch { /* keep empty */ }
      let result: unknown;
      try { result = await runTool(c, call.function?.name, args); } catch (e) { result = { error: String(e).slice(0, 200) }; }
      used.push({ name: call.function?.name, args });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result).slice(0, 6000) });
    }
  }
  if (!answer) answer = "Sorry, I could not finish that. Please ask again in a simpler way.";
  return json({ answer, tools: used, sources: c.sources, model: `${ps[pi].name}/${ps[pi].model}` });
});
