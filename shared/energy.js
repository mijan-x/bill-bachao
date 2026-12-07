// Bill Bachao calculation engine (single source of truth for app, agent and tests).
// Superset of web/logic.js: same residential tariff plus categories, appliances,
// prepaid balance, slab warning, what-if and solar. Pure functions, no I/O.
// Rates come from a tariff table (the `tariffs` DB table in production). The built-in
// TARIFFS.home entry mirrors api/tariff.py (BERC June 2026). Other categories are
// EXAMPLE values and must be replaced by dated, sourced rows before the demo.
(function (root) {
  const r2 = x => Math.round(x * 100) / 100;
  const VAT = 0.05;

  const TARIFFS = {
    home: { kind: "slab", verified: true, vat: VAT, lifeline: { max: 50, rate: 4.63 }, demandRate: 0,
      slabs: [[75, 5.26], [200, 8.5], [300, 9.1], [400, 9.62], [600, 15.01], [Infinity, 17.35]] },
    business: { kind: "flat", verified: false, vat: VAT, rate: 10.5, peakRate: 13.0, demandRate: 100 },
    industry: { kind: "flat", verified: false, vat: VAT, rate: 9.5, peakRate: 12.0, demandRate: 120 },
    agriculture: { kind: "flat", verified: false, vat: VAT, rate: 5.0, peakRate: 5.0, demandRate: 0 },
  };

  // ---------- bills ----------
  function slabBill(units, t, kw) {
    let energy = 0, blocks = [], rate = t.slabs[t.slabs.length - 1][1], toNext = null;
    if (t.lifeline && units <= t.lifeline.max) {
      energy = units * t.lifeline.rate; rate = t.lifeline.rate; toNext = t.lifeline.max - units;
      blocks.push({ from: 0, to: units, units, rate, tk: r2(energy) });
    } else {
      let lower = 0;
      for (const [upper, rt] of t.slabs) {
        if (units > lower) {
          const inb = Math.min(units, upper) - lower;
          energy += inb * rt;
          blocks.push({ from: lower, to: Math.min(units, upper), units: inb, rate: rt, tk: r2(inb * rt) });
          if (units <= upper) { rate = rt; toNext = upper === Infinity ? null : upper - units; }
        }
        lower = upper;
      }
    }
    const demand = kw * t.demandRate, vat = (energy + demand) * t.vat;
    return { units, energy: r2(energy), demand: r2(demand), vat: r2(vat), total: r2(energy + demand + vat), blocks, rate, toNext };
  }

  // units: total kWh; opts.peakUnits: kWh used in peak hours (flat tariffs); opts.kw: sanctioned load
  function bill(category, units, opts = {}, table = TARIFFS) {
    const t = table[category];
    if (!t) throw new Error("unknown category: " + category);
    const kw = opts.kw || 0;
    if (t.kind === "slab") { const b = slabBill(units, t, kw); b.category = category; b.verified = !!t.verified; return b; }
    const peak = Math.min(opts.peakUnits || 0, units), off = units - peak;
    const energy = off * t.rate + peak * t.peakRate, demand = kw * t.demandRate, vat = (energy + demand) * t.vat;
    return { category, units, energy: r2(energy), demand: r2(demand), vat: r2(vat), total: r2(energy + demand + vat),
      blocks: [], rate: t.rate, toNext: null, peakUnits: peak, verified: !!t.verified };
  }

  function marginalRate(category, units, table = TARIFFS) {
    const t = table[category];
    if (t.kind === "flat") return t.rate;
    if (t.lifeline && units < t.lifeline.max) return t.lifeline.rate;
    for (const [upper, rt] of t.slabs) if (units < upper) return rt;
    return t.slabs[t.slabs.length - 1][1];
  }

  // ---------- appliances ----------
  // item: { watts, qty=1, hours (per day), duty=1 (share of time actually drawing power) }
  const dailyKwh = a => (a.watts * (a.qty || 1) * (a.hours || 0) * (a.duty == null ? 1 : a.duty)) / 1000;
  const totalDailyKwh = list => r2(list.reduce((s, a) => s + dailyKwh(a), 0));
  const monthlyKwh = (list, days = 30) => r2(totalDailyKwh(list) * days);
  function shares(list) {
    const tot = list.reduce((s, a) => s + dailyKwh(a), 0);
    return list.map(a => ({ name: a.name, kwh: r2(dailyKwh(a)), pct: tot ? Math.round((dailyKwh(a) / tot) * 100) : 0 }));
  }

  // ---------- postpaid: slab guard ----------
  // Projects month-end units from usage so far; says when the next slab starts.
  function slabGuard(category, unitsSoFar, day, daysInMonth, table = TARIFFS) {
    const perDay = day > 0 ? unitsSoFar / day : 0, projected = perDay * daysInMonth;
    const t = table[category];
    if (t.kind !== "slab") return { projected: r2(projected), perDay: r2(perDay), crossing: null };
    const edges = t.slabs.map(s => s[0]).filter(u => u !== Infinity);
    const next = edges.find(u => u > unitsSoFar);
    let crossing = null;
    if (next !== undefined && projected > next && perDay > 0) {
      const daysToCross = Math.max(0, (next - unitsSoFar) / perDay);
      const cut = (projected - next) / Math.max(1, daysInMonth - day);
      crossing = { threshold: next, daysToCross: Math.ceil(daysToCross), cutPerDay: r2(cut) };
    }
    return { projected: r2(projected), perDay: r2(perDay), crossing };
  }

  // ---------- prepaid ----------
  const costPerKwh = (category, table = TARIFFS, atUnits = 0) => marginalRate(category, atUnits, table) * (1 + table[category].vat);
  function prepaidDaysLeft(balanceTk, dayKwh, category, table = TARIFFS) {
    const perDay = dayKwh * costPerKwh(category, table);
    return perDay > 0 ? Math.floor(balanceTk / perDay) : null;
  }
  function recharge(balanceTk, amountTk, dayKwh, category, table = TARIFFS) {
    const nb = r2(balanceTk + amountTk);
    return { balance: nb, daysLeft: prepaidDaysLeft(nb, dayKwh, category, table) };
  }
  const lowBalance = (days, warnAt = 5) => days != null && days < warnAt;

  // ---------- what-if ----------
  // change: { index, hours } or { index, qty }; returns kWh/day and monthly Tk saving
  function whatIf(list, change, category, monthUnits, table = TARIFFS) {
    const next = list.map((a, i) => (i === change.index ? Object.assign({}, a, change.hours != null ? { hours: change.hours } : {}, change.qty != null ? { qty: change.qty } : {}) : a));
    const dayDelta = r2(totalDailyKwh(list) - totalDailyKwh(next));
    const before = bill(category, monthUnits, {}, table).total;
    const after = bill(category, Math.max(0, monthUnits - dayDelta * 30), {}, table).total;
    return { dailyKwhSaved: dayDelta, monthlyTkSaved: r2(before - after) };
  }

  // ---------- solar (assumptions are inputs: they live in the solar_assumptions table) ----------
  // a: { sunHours, performanceRatio, costPerKw, daytimeShare, exportCredit }
  function solarPlan(monthKwh, category, a, table = TARIFFS) {
    const dayShare = a.daytimeShare, daytimeKwh = monthKwh * dayShare;
    const kwhPerKwMonth = a.sunHours * a.performanceRatio * 30;
    const kw = Math.max(0.5, Math.round((daytimeKwh / kwhPerKwMonth) * 2) / 2);
    const gen = kw * kwhPerKwMonth, used = Math.min(gen, daytimeKwh);
    const coverage = monthKwh ? used / monthKwh : 0;
    const gridBefore = bill(category, monthKwh, {}, table).total;
    const gridAfter = bill(category, Math.max(0, monthKwh - used), {}, table).total;
    const saving = r2(gridBefore - gridAfter), cost = kw * a.costPerKw;
    return { kw, coverage: Math.round(coverage * 100), monthlyTkSaved: saving, installCost: Math.round(cost),
      paybackYears: saving > 0 ? Math.round((cost / (saving * 12)) * 10) / 10 : null };
  }

  // ---------- load tariff rows from the DB (`tariffs` table) ----------
  // rows: [{ category, kind, data, verified, effective_from }]; latest row per category wins.
  // A null upper bound in data.slabs means "no limit".
  function tariffsFromRows(rows) {
    const out = {}, seen = {};
    for (const r of rows) {
      if (seen[r.category] && seen[r.category] >= r.effective_from) continue;
      seen[r.category] = r.effective_from;
      const d = Object.assign({ kind: r.kind, verified: !!r.verified, source: r.source }, r.data);
      if (d.slabs) d.slabs = d.slabs.map(([u, rt]) => [u == null ? Infinity : u, rt]);
      out[r.category] = d;
    }
    return out;
  }

  root.Energy = { TARIFFS, tariffsFromRows, bill, marginalRate, dailyKwh, totalDailyKwh, monthlyKwh, shares, slabGuard,
    costPerKwh, prepaidDaysLeft, recharge, lowBalance, whatIf, solarPlan };
  if (typeof module !== "undefined" && module.exports) module.exports = root.Energy;
})(typeof window !== "undefined" ? window : globalThis);
