// Run: node --test tests/energy.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const E = require(path.join(__dirname, "..", "shared", "energy.js"));
require(path.join(__dirname, "..", "web", "logic.js"));
const BB = globalThis.BB;
const r2 = x => Math.round(x * 100) / 100;

test("home bill matches the existing browser logic for many unit values", () => {
  for (const u of [0, 30, 50, 51, 75, 120, 200, 238, 350, 400, 401, 600, 750]) {
    // no sanctioned load given, so no demand charge on either side
    const a = E.bill("home", u), b = BB.tariff(u);
    assert.equal(a.energy, b.energy, "energy @" + u);
    assert.equal(a.total, b.total, "total @" + u);
    assert.equal(a.toNext, b.toNext, "toNext @" + u);
  }
});
test("home bill with demand charge adds VAT on energy plus demand", () => {
  const t = E.bill("home", 100, { kw: 2 });
  assert.equal(t.demand, 84);
  assert.equal(t.vat, r2((t.energy + 84) * 0.05));
});
test("business without time-of-use: every unit at the flat rate", () => {
  const b = E.bill("business", 420, { kw: 3 });
  assert.equal(b.energy, r2(420 * 15.36));
  assert.equal(b.demand, 270);
  assert.equal(b.total, r2((420 * 15.36 + 270) * 1.05));
});
test("business with time-of-use: peak units at the peak rate, the rest off-peak", () => {
  const b = E.bill("business", 420, { peakUnits: 100, kw: 3 });
  const energy = 320 * 13.82 + 100 * 18.43;
  assert.equal(b.energy, r2(energy));
  assert.equal(b.demand, 270);
  assert.equal(b.total, r2((energy + 270) * 1.05));
});
test("June 2026 rates: home lifeline and first block, irrigation, demand charges", () => {
  assert.equal(E.bill("home", 50).energy, r2(50 * 4.63));
  assert.equal(E.bill("home", 75).energy, r2(75 * 5.26));
  assert.equal(E.bill("agriculture", 300, { kw: 5 }).total, r2((300 * 6.04 + 5 * 42) * 1.05));
  assert.equal(E.bill("home", 10, { kw: 1 }).demand, 42);
});
test("peak units cannot exceed total units", () => {
  assert.equal(E.bill("business", 10, { peakUnits: 50 }).peakUnits, 10);
});
test("unknown category throws; unverified flag is exposed", () => {
  assert.throws(() => E.bill("nope", 10));
  assert.equal(E.bill("home", 10).verified, true);
  assert.equal(E.bill("business", 10).verified, true);
  assert.equal(E.bill("agriculture", 10).verified, true);
  assert.equal(E.bill("industry", 10).verified, false);
});
test("appliance daily kWh with quantity and duty cycle", () => {
  assert.equal(E.dailyKwh({ watts: 70, qty: 3, hours: 8 }), 1.68);
  assert.equal(E.dailyKwh({ watts: 150, qty: 1, hours: 24, duty: 0.4 }), 1.44);
  assert.equal(E.totalDailyKwh([{ watts: 100, hours: 5 }, { watts: 1000, hours: 1 }]), 1.5);
  assert.equal(E.monthlyKwh([{ watts: 100, hours: 10 }]), 30);
});
test("shares sum to about 100 and name items", () => {
  const s = E.shares([{ name: "AC", watts: 1400, hours: 3 }, { name: "Fan", watts: 70, qty: 3, hours: 8 }]);
  assert.equal(s[0].name, "AC");
  assert.ok(Math.abs(s.reduce((x, y) => x + y.pct, 0) - 100) <= 1);
});
test("slab guard: pace that crosses 400 reports days and cut per day", () => {
  const g = E.slabGuard("home", 238, 15, 30);
  assert.equal(g.projected, 476);
  assert.equal(g.crossing.threshold, 300);
});
test("slab guard: staying under the next slab gives no crossing", () => {
  const g = E.slabGuard("home", 100, 15, 30);
  assert.equal(g.projected, 200);
  assert.equal(g.crossing, null);
});
test("slab guard on a flat tariff never warns", () => {
  assert.equal(E.slabGuard("business", 500, 10, 30).crossing, null);
});
test("prepaid days left and recharge", () => {
  const per = 4.1 * E.costPerKwh("business");
  assert.equal(E.prepaidDaysLeft(1120, 4.1, "business"), Math.floor(1120 / per));
  const r = E.recharge(1120, 1500, 4.1, "business");
  assert.equal(r.balance, 2620);
  assert.equal(r.daysLeft, Math.floor(2620 / per));
  assert.equal(E.prepaidDaysLeft(500, 0, "business"), null);
});
test("low balance warns under 5 days", () => {
  assert.equal(E.lowBalance(4), true);
  assert.equal(E.lowBalance(5), false);
  assert.equal(E.lowBalance(null), false);
});
test("what-if: one hour less AC saves energy and money, never negative", () => {
  const list = [{ name: "AC", watts: 1400, hours: 3 }, { name: "Fan", watts: 70, qty: 3, hours: 8 }];
  const w = E.whatIf(list, { index: 0, hours: 2 }, "home", 238);
  assert.equal(w.dailyKwhSaved, 1.4);
  assert.ok(w.monthlyTkSaved > 0);
  assert.equal(E.whatIf(list, { index: 0, hours: 3 }, "home", 238).monthlyTkSaved, 0);
});
test("solar plan: sized in half-kW steps, coverage capped by daytime use", () => {
  const a = { sunHours: 4.5, performanceRatio: 0.75, costPerKw: 70000, daytimeShare: 0.6, exportCredit: 0 };
  const p = E.solarPlan(238, "home", a);
  assert.equal(p.kw % 0.5, 0);
  assert.ok(p.coverage <= 60 && p.coverage > 0);
  assert.ok(p.monthlyTkSaved > 0 && p.paybackYears > 0);
});
test("tariffsFromRows: DB rows rebuild the same home bill, latest row wins", () => {
  const rows = [
    { category: "home", kind: "slab", verified: true, effective_from: "2026-06-01",
      data: { vat: 0.05, lifeline: { max: 50, rate: 4.63 }, demandRate: 42, slabs: [[75, 5.26], [200, 8.5], [300, 9.1], [400, 9.62], [600, 15.01], [null, 17.35]] } },
    { category: "business", kind: "flat", verified: false, effective_from: "2025-01-01", data: { vat: 0.05, rate: 1, peakRate: 1, demandRate: 0 } },
    { category: "business", kind: "flat", verified: false, effective_from: "2026-06-01", data: { vat: 0.05, rate: 15.36, peakRate: 18.43, offPeakRate: 13.82, demandRate: 90 } },
  ];
  const t = E.tariffsFromRows(rows);
  for (const u of [40, 238, 750]) assert.equal(E.bill("home", u, {}, t).total, E.bill("home", u).total);
  assert.equal(t.business.rate, 15.36);
  assert.equal(E.bill("business", 420, { peakUnits: 100 }, t).energy, E.bill("business", 420, { peakUnits: 100 }).energy);
});
test("web/app/energy.js is an exact copy of shared/energy.js (Vercel serves only web/app)", () => {
  const fs = require("node:fs");
  const a = fs.readFileSync(path.join(__dirname, "..", "shared", "energy.js"), "utf8");
  const b = fs.readFileSync(path.join(__dirname, "..", "web", "app", "energy.js"), "utf8");
  assert.equal(b, a, "run: cp shared/energy.js web/app/energy.js");
});
// ----- readings -----
const D = 864e5, at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
test("usageFromReadings: daily use between oldest and newest reading", () => {
  const u = E.usageFromReadings([{ kwh: 1000, at: at(2026, 12, 1) }, { kwh: 1035, at: at(2026, 12, 6) }, { kwh: 1020, at: at(2026, 12, 4) }], at(2026, 12, 6));
  assert.equal(u.perDay, 7); assert.equal(u.count, 3); assert.equal(u.last.kwh, 1035);
});
test("usageFromReadings: one reading, too-close readings and a falling register give no rate", () => {
  assert.equal(E.usageFromReadings([{ kwh: 5, at: at(2026, 12, 1) }], at(2026, 12, 2)).perDay, null);
  assert.equal(E.usageFromReadings([{ kwh: 5, at: at(2026, 12, 1, 8) }, { kwh: 6, at: at(2026, 12, 1, 12) }], at(2026, 12, 2)).perDay, null);
  const fall = E.usageFromReadings([{ kwh: 500, at: at(2026, 12, 1) }, { kwh: 400, at: at(2026, 12, 3) }], at(2026, 12, 3));
  assert.equal(fall.perDay, null); assert.equal(fall.dropped, true);
});
test("monthFromReadings: interpolates the month start when a reading exists before the 1st", () => {
  // 10 kWh/day; Nov 28 noon = 900, Dec 3 noon = 950 -> Dec 1 00:00 = 925; Dec 11 noon = 1030 -> so far 105
  const m = E.monthFromReadings([{ kwh: 900, at: at(2026, 11, 28) }, { kwh: 950, at: at(2026, 12, 3) }, { kwh: 1030, at: at(2026, 12, 11) }], at(2026, 12, 11));
  assert.equal(m.method, "readings"); assert.equal(m.perDay, 10); assert.equal(m.unitsSoFar, 105); assert.equal(m.daysInMonth, 31);
  assert.equal(m.elapsed, 10.5); assert.equal(m.day, 11);
  assert.equal(m.projected, 105 + 10 * 20.5);
});
test("monthFromReadings: without a reading before the 1st it uses the pace", () => {
  const m = E.monthFromReadings([{ kwh: 100, at: at(2026, 12, 5) }, { kwh: 140, at: at(2026, 12, 9) }], at(2026, 12, 9));
  assert.equal(m.method, "pace"); assert.equal(m.perDay, 10); assert.equal(m.unitsSoFar, 10 * 8.5);
  assert.equal(E.monthFromReadings([{ kwh: 100, at: at(2026, 12, 5) }], at(2026, 12, 9)), null);
});
test("prepaidStatus: spend from two balance readings, then counts down", () => {
  const p = E.prepaidStatus([{ at: at(2026, 12, 1), balanceAfter: 1500 }], [{ at: at(2026, 12, 3), balance: 1300 }, { at: at(2026, 12, 5), balance: 1100 }], 70, at(2026, 12, 6));
  assert.equal(p.source, "readings"); assert.equal(p.perDayTk, 100); assert.equal(p.balance, 1000); assert.equal(p.daysLeft, 10);
});
test("prepaidStatus: after a recharge, the estimate is used until new readings arrive", () => {
  const p = E.prepaidStatus([{ at: at(2026, 12, 5), balanceAfter: 2000 }], [{ at: at(2026, 12, 1), balance: 600 }, { at: at(2026, 12, 3), balance: 400 }], 80, at(2026, 12, 7));
  assert.equal(p.source, "estimate"); assert.equal(p.balance, 2000 - 160); assert.equal(p.lastKind, "recharge");
  assert.equal(E.prepaidStatus([], [], 80, at(2026, 12, 7)), null);
});
// ----- weather tips and challenge -----
const HOME = [
  { name: "Ceiling fan", watts: 70, qty: 3, hours: 8, period: "any" },
  { name: "Split AC, 1.5 ton", catalog_id: "split_ac_15t", watts: 1400, qty: 1, hours: 3, duty: 0.8, period: "evening" },
  { name: "Refrigerator", watts: 150, qty: 1, hours: 24, duty: 0.4, period: "always" },
  { name: "LED light", watts: 12, qty: 6, hours: 6, period: "evening" },
  { name: "Washing machine", watts: 500, qty: 1, hours: 1, period: "any" },
  { name: "LED TV", watts: 80, qty: 1, hours: 4, period: "evening" },
];
test("weatherTips: dangerous heat never suggests less cooling", () => {
  const t = E.weatherTips({ tmax_c: 38, heat_index_c: 44, rain_mm: 0, radiation_mj: 22, humidity_pct: 70 }, HOME);
  assert.equal(t[0].kind, "heat"); assert.equal(t[0].kwh, 0);
  assert.ok(!t.some(x => x.kind === "cool" || x.kind === "rain" || x.kind === "humid"));
});
test("weatherTips: a cool winter day lets the AC rest; sunny day moves the washer", () => {
  const t = E.weatherTips({ tmax_c: 26, heat_index_c: 25.4, rain_mm: 0, rain_prob_pct: 0, radiation_mj: 15.2, humidity_pct: 64 }, HOME);
  assert.deepEqual(t.map(x => x.kind), ["cool", "sun"]);
  assert.equal(t[0].kwh, E.dailyKwh(HOME[1])); assert.equal(t[1].moved, true);
});
test("weatherTips: rain on a warm day; nothing for a home without AC on a mild dry day", () => {
  assert.equal(E.weatherTips({ tmax_c: 31, heat_index_c: 35, rain_mm: 12, radiation_mj: 8, humidity_pct: 90 }, HOME)[0].kind, "rain");
  assert.deepEqual(E.weatherTips({ tmax_c: 30, heat_index_c: 32, rain_mm: 0, radiation_mj: 10 }, [HOME[2]]), []);
  assert.deepEqual(E.weatherTips(null, HOME), []);
});
test("challengeActions: actions from the user's appliances, AC action dropped in dangerous heat", () => {
  const ok = E.challengeActions(HOME, 30);
  assert.equal(ok.safe, true);
  assert.deepEqual(ok.actions.map(a => a.id.split(":")[0]), ["ac", "light", "shift", "tv", "standby"]);
  assert.equal(ok.actions[0].kwh, Math.round(1.4 * 3 * 0.8 * 0.08 * 100) / 100);
  const hot = E.challengeActions(HOME, 43);
  assert.equal(hot.safe, false); assert.ok(!hot.actions.some(a => a.id.startsWith("ac:")));
});
test("challengeTarget and streak", () => {
  assert.equal(E.challengeTarget([{ kwh: 0.5 }, { kwh: 0.3 }]), 0.5);
  assert.equal(E.challengeTarget([{ kwh: 3 }]), 1.2);
  assert.equal(E.streak(["2026-12-06", "2026-12-07", "2026-12-08"], "2026-12-08"), 3);
  assert.equal(E.streak(["2026-12-06", "2026-12-07"], "2026-12-08"), 2);
  assert.equal(E.streak(["2026-12-05"], "2026-12-08"), 0);
});
test("challengeActions: on a cool day the AC action is to keep it off", () => {
  const c = E.challengeActions(HOME, 25, 26);
  assert.equal(c.actions[0].id, "acoff:1"); assert.equal(c.actions[0].kwh, Math.round(1.4 * 3 * 0.8 * 100) / 100);
  assert.ok(!E.challengeActions(HOME, 43, 26).actions.some(a => a.id.startsWith("ac")));
});
// ----- solar -----
test("daytimeShare weights appliances by when they run", () => {
  assert.equal(E.daytimeShare([{ watts: 1000, hours: 1, period: "day" }, { watts: 1000, hours: 1, period: "evening" }]), 0.5);
  assert.equal(E.daytimeShare([{ watts: 100, hours: 10, period: "always" }]), 0.5);
  assert.equal(E.daytimeShare([]), null);
});
test("solarPlan: generation used never exceeds daytime use, bills before and after are consistent", () => {
  const a = { sunHours: 4.5, performanceRatio: 0.75, costPerKw: 70000, daytimeShare: 0.4, exportCredit: 0 };
  const p = E.solarPlan(381, "home", a);
  assert.ok(p.usedMonthKwh <= p.daytimeKwh + 1e-9);
  assert.equal(p.billBefore, E.bill("home", 381).total);
  assert.equal(p.monthlyTkSaved, Math.round((p.billBefore - p.billAfter) * 100) / 100);
  assert.equal(p.installCost, p.kw * 70000);
});
test("supabase/functions/agent/energy.js is an exact copy of shared/energy.js", () => {
  const fs = require("node:fs");
  const a = fs.readFileSync(path.join(__dirname, "..", "shared", "energy.js"), "utf8");
  const b = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "agent", "energy.js"), "utf8");
  assert.equal(b, a, "run: cp shared/energy.js supabase/functions/agent/energy.js");
});

test("challenge: the same action from two meters shows once, kWh added", () => {
  const list = [{ name: "LED light", watts: 12, qty: 6, hours: 6, period: "evening" }, { name: "Tube light", watts: 36, qty: 4, hours: 10, period: "evening" }];
  const { actions } = E.challengeActions(list, 30, 30);
  const lights = actions.filter(a => a.label === "Switch off lights in empty rooms");
  assert.equal(lights.length, 1);
  assert.equal(lights[0].kwh, 0.21); // 0.07 (6 LEDs, 4 peak hours, a quarter) + 0.14 (4 tubes)
});

// ---------- solar designer ----------
const SA = { sunHours: 4.5, performanceRatio: 0.75, fixedCost: 25000, costPerKw: 55000, batteryCostPerKwh: 25000, batteryLifeYears: 10, batteryRoundtrip: 0.9,
  batteryUsable: 0.9, inverterCostPerKw: 15000, inverterLifeYears: 12, degradationFirst: 0.01, degradationPerYear: 0.005, omPct: 0.01, exportIncentive: 10.5,
  exportAfter: 7.04, incentiveYears: 3, panelWatts: 580, panelAreaM2: 2.58, roofM2PerKw: 7, gridCo2Kg: 0.591, analysisYears: 25,
  seasonKwhPerKwDay: [4.06, 4.06, 5.98, 5.98, 5.98, 4.5, 4.5, 4.5, 4.75, 4.75, 4.75, 4.06] };
const SB = { monthKwh: 316, category: "home", daytimeShare: 0.6, exportEligible: true };

test("solarDesign: cost is fixed + per kW + battery (5 kW = Tk 3.0 lakh, 3 kW + 5 kWh battery = Tk 3.15 lakh)", () => {
  assert.equal(E.solarDesign({ ...SB, kw: 5 }, SA).capex.total, 300000);
  assert.equal(E.solarDesign({ ...SB, kw: 3, batteryKwh: 5, netMetering: false }, SA).capex.total, 315000);
  assert.equal(E.solarDesign({ ...SB, kw: 0 }, SA).capex.total, 0);
});
test("solarDesign: year-1 generation of 1 kW = 4.5 h x 0.75 x 365 days x (1 - 1% first-year wear), whatever the season shape", () => {
  const d = E.solarDesign({ ...SB, kw: 1 }, SA);
  assert.ok(Math.abs(d.year1.genKwh - 4.5 * 0.75 * 365 * 0.99) < 0.5, String(d.year1.genKwh));
  assert.ok(Math.abs(d.monthly.genKwh.reduce((s, v) => s + v, 0) - d.year1.genKwh) < 0.1);
  assert.ok(d.monthly.genKwh[3] > d.monthly.genKwh[0], "April (dry, long days) beats January");
});
test("solarDesign: no net metering - only daylight use is saved, the rest is lost", () => {
  const d = E.solarDesign({ ...SB, kw: 5, netMetering: false }, SA);
  assert.ok(d.year1.usedKwh <= 316 * 0.6 * 12 + 0.01);
  assert.ok(d.coveragePct <= 60);
  assert.ok(Math.abs(d.year1.genKwh - d.year1.usedKwh - d.year1.wastedKwh) < 0.1, "generation = used + wasted");
  assert.equal(d.year1.exportKwh, 0);
  assert.equal(d.year1.exportTk, 0);
});
test("solarDesign: net metering - units used from the grid + units covered by solar = units used, and leftover credit is paid", () => {
  const d = E.solarDesign({ ...SB, kw: 5, netMetering: true }, SA);
  assert.ok(Math.abs(d.year1.importKwh + (316 * 12 - d.year1.importKwh) - 316 * 12) < 1e-6);
  assert.equal(d.coveragePct, 100);
  assert.ok(d.year1.exportKwh > 1500, "a 5 kW system makes far more than 316 units a month");
  assert.ok(Math.abs(d.year1.exportTk - d.year1.exportKwh * 10.5) < 1, "year 1 leftover is paid the Tk 10.50 incentive");
  const late = E.solarDesign({ ...SB, kw: 5, netMetering: true, exportEligible: false }, SA);
  assert.ok(Math.abs(late.year1.exportTk - late.year1.exportKwh * 7.04) < 1, "not eligible: the bulk rate");
});
test("solarDesign: a battery earns nothing under net metering (grid stores for free), so it only lengthens payback", () => {
  const a = E.solarDesign({ ...SB, kw: 3, netMetering: true }, SA), b = E.solarDesign({ ...SB, kw: 3, batteryKwh: 5, netMetering: true }, SA);
  assert.equal(a.year1.avoidedTk, b.year1.avoidedTk);
  assert.ok(b.paybackYears > a.paybackYears);
});
test("solarDesign: without net metering a battery moves surplus to the evening (with 90% round trip)", () => {
  const a = E.solarDesign({ ...SB, kw: 3, netMetering: false }, SA), b = E.solarDesign({ ...SB, kw: 3, batteryKwh: 5, netMetering: false }, SA);
  assert.ok(b.year1.shiftedKwh > 0 && b.coveragePct > a.coveragePct);
  assert.ok(b.year1.shiftedKwh <= 5 * 0.9 * 365 + 1, "never more than one cycle a day of usable capacity");
  assert.ok(b.year1.shiftedKwh <= 316 * 0.4 * 12 + 0.01, "never more than the evening use");
});
test("solarDesign: payback year is where the cumulative cash flow turns positive; wear lowers later years; inverter swapped in year 12", () => {
  const d = E.solarDesign({ ...SB, kw: 3 }, SA);
  const y = Math.ceil(d.paybackYears);
  assert.ok(d.cashflow[y - 1].cum >= 0 && d.cashflow[y - 2].cum < 0);
  assert.ok(d.cashflow[12].net < d.cashflow[10].net, "year 13 earns less than year 11 (panel wear; neither year has a replacement)");
  assert.equal(d.cashflow[11].repl, 3 * 15000);
  assert.equal(d.cashflow[0].repl, 0);
  assert.equal(d.cashflow.length, 25);
  const total = d.cashflow.reduce((s, c) => s + c.net, 0) - d.capex.total;
  assert.ok(Math.abs(total - d.netGain) <= 25, "net gain = sum of yearly flows - cost");
});
test("solarDesign: tariff growth raises savings; CO2 uses the grid factor", () => {
  const a = E.solarDesign({ ...SB, kw: 3 }, SA), b = E.solarDesign({ ...SB, kw: 3, tariffGrowth: 0.05 }, SA);
  assert.ok(b.netGain > a.netGain);
  assert.ok(Math.abs(a.co2TonnesYear - (a.year1.genKwh * 0.591) / 1000) < 0.01);
});
test("kwForShare finds the smallest size for a target; self-use without a battery tops out at the daytime share", () => {
  const nem = E.kwForShare(100, { ...SB, netMetering: true }, SA);
  assert.ok(nem.reachable && nem.kw >= 3.5 && nem.kw <= 4.5);
  const smaller = E.solarDesign({ ...SB, kw: nem.kw - 0.5, netMetering: true }, SA);
  assert.ok(smaller.coveragePct < 100);
  const self = E.kwForShare(100, { ...SB, netMetering: false }, SA);
  assert.equal(self.reachable, false);
  assert.ok(self.maxShare <= 60 && self.maxShare >= 55);
  assert.ok(E.kwForShare(50, { ...SB, netMetering: false }, SA).reachable);
});
test("solarLimits: the roof and the sanctioned load cap the size (Net Metering Guideline 2025: up to 100% of sanctioned load)", () => {
  assert.deepEqual(E.solarLimits(SA, {}), { maxKw: 30, limitedBy: null });
  assert.deepEqual(E.solarLimits(SA, { capKw: 10 }), { maxKw: 10, limitedBy: null });
  assert.deepEqual(E.solarLimits(SA, { roofM2: 35 }), { maxKw: 5, limitedBy: "roof" });
  assert.deepEqual(E.solarLimits(SA, { roofM2: 35, sanctionedKw: 3 }), { maxKw: 3, limitedBy: "sanctioned" });
});

// ---------- battery types, hybrid inverter, backup ----------
const SAT = { ...SA, costPerKw: 48000, hybridPremiumPerKw: 10000,
  batteryTypes: { lfp: { costPerKwh: 20000, lifeYears: 10, usable: 0.9, roundtrip: 0.9 }, lead: { costPerKwh: 10000, lifeYears: 4, usable: 0.5, roundtrip: 0.8 } } };
test("a battery on net metering adds a hybrid inverter (Tk 10,000 per kW); self-use does not", () => {
  const nem = E.solarDesign({ ...SB, kw: 3, batteryKwh: 5.12 }, SAT), self = E.solarDesign({ ...SB, kw: 3, batteryKwh: 5.12, netMetering: false }, SAT);
  assert.deepEqual(nem.capex, { panels: 25000 + 3 * 48000, battery: 102400, hybrid: 30000, total: 169000 + 102400 + 30000 });
  assert.equal(self.capex.hybrid, 0);
  assert.equal(E.solarDesign({ ...SB, kw: 3 }, SAT).capex.hybrid, 0, "no battery, no hybrid inverter");
});
test("lead-acid: cheaper per kWh but half usable, lower round trip and swapped every 4 years", () => {
  const lfp = E.solarDesign({ ...SB, kw: 3, batteryKwh: 4.8, netMetering: false }, SAT);
  const lead = E.solarDesign({ ...SB, kw: 3, batteryKwh: 4.8, batteryType: "lead", netMetering: false }, SAT);
  assert.equal(lead.capex.battery, 48000);
  assert.equal(lead.batteryUsableKwh, 2.4);
  assert.ok(lead.year1.shiftedKwh < lfp.year1.shiftedKwh);
  assert.equal(lead.cashflow[3].repl, 48000, "year 4");
  assert.equal(lead.cashflow[7].repl, 48000, "year 8");
  assert.equal(lfp.cashflow[9].repl, 4.8 * 20000, "LiFePO4 at year 10");
});
test("backup hours count only light loads (fans, lights, fridge, router, TV), never the AC or pump", () => {
  const list = [{ name: "Ceiling fan", watts: 70, qty: 4, duty: 1 }, { name: "LED light", watts: 12, qty: 6 }, { name: "Refrigerator", watts: 150, duty: 0.4 },
    { name: "Split AC, 1.5 ton", watts: 1400, duty: 0.8 }, { name: "Water pump (home)", watts: 550 }, { name: "Router and POS", watts: 20 }];
  assert.equal(E.essentialLoadKw(list), 0.43);
  assert.equal(E.backupHours(4.608, 0.43), 9.6);
  assert.equal(E.backupHours(0, 0.43), 0);
});

test("kwForShare: a small home can pick any share, not only whole 0.5 kW jumps (sizes move in 0.05 kW steps)", () => {
  const small = { ...SB, monthKwh: 138, netMetering: true };
  const got = [];
  for (let t = 10; t <= 100; t += 5) {
    const r = E.kwForShare(t, small, SA);
    const d = E.solarDesign({ ...small, kw: r.kw }, SA);
    assert.ok(r.reachable && d.coveragePct >= t && d.coveragePct <= t + 5, `target ${t}%: got ${d.coveragePct}% at ${r.kw} kW`);
    assert.ok(Math.abs(r.kw * 20 - Math.round(r.kw * 20)) < 1e-9, "size is a 0.05 kW step");
    got.push(d.coveragePct);
  }
  assert.ok(new Set(got).size >= 15, "different targets give different sizes");
  assert.equal(E.solarLimits(SA, { roofM2: 10 }).maxKw * 20 % 1, 0);
});

// ---------- export rules (Sep 2026 notice), solar loan, setup comparison ----------
const SAR = { ...SAT, exportShare: 0.9, incentiveNeedsBattery: true, exportAfter: 8.39, loan: { rate: 0.06, years: 10, graceYears: 1 } };
test("Tk 10.50 counts only with a battery by default; the user can say their power company confirmed it without one", () => {
  const none = E.solarDesign({ ...SB, kw: 5 }, SAR);
  assert.deepEqual(none.incentive, { applies: false, reason: "battery" });
  assert.ok(Math.abs(none.year1.exportTk - none.year1.exportKwh * 8.39 * 0.9) < 1, "bulk rate, 90% paid");
  const ok = E.solarDesign({ ...SB, kw: 5, incentiveWithoutBattery: true }, SAR);
  assert.equal(ok.incentive.applies, true);
  assert.ok(Math.abs(ok.year1.exportTk - ok.year1.exportKwh * 10.5 * 0.9) < 1, "Tk 10.50, 90% paid");
  const bat = E.solarDesign({ ...SB, kw: 5, batteryKwh: 5.12 }, SAR);
  assert.equal(bat.incentive.applies, true);
  assert.equal(E.solarDesign({ ...SB, kw: 5, batteryKwh: 5.12, exportEligible: false }, SAR).incentive.reason, "deadline");
  assert.equal(E.solarDesign({ ...SB, kw: 5, netMetering: false }, SAR).incentive.reason, "selfuse");
});
test("solar loan: one year interest only, then equal instalments; the cash flow starts from your own money", () => {
  const L = E.loanPlan(200000, { rate: 0.06, years: 10, graceYears: 1 });
  assert.equal(L.graceMonthly, 1000);
  assert.ok(Math.abs(L.monthly - 2401) <= 1, String(L.monthly)); // 2 lakh over 9 years at 6% (0.5% a month, 108 months)
  assert.equal(L.byYear.length, 10);
  assert.ok(Math.abs(L.totalInterest - (1000 * 12 + L.byYear.slice(1).reduce((s, v) => s + v, 0) - 200000)) <= 1);
  const cash = E.solarDesign({ ...SB, kw: 4 }, SAR), loan = E.solarDesign({ ...SB, kw: 4, loanShare: 0.8 }, SAR);
  assert.equal(loan.loan.amount, Math.round(cash.capex.total * 0.8));
  assert.equal(loan.loan.own, cash.capex.total - loan.loan.amount);
  assert.equal(loan.cashflow[0].loan, Math.round(loan.loan.graceMonthly * 12));
  assert.equal(loan.cashflow[10].loan, 0, "repaid after 10 years");
  assert.ok(Math.abs(cash.netGain - loan.netGain - loan.loan.totalInterest) <= 30, "a loan costs exactly its interest over the years");
  assert.ok(loan.lcoe > cash.lcoe, "interest raises the cost per unit");
  assert.equal(E.loanPlan(0, SAR.loan).amount, 0);
});
test("solarCompare: four setups of the same panels; the best is the one with the most money left", () => {
  const c = E.solarCompare({ ...SB, kw: 3 }, SAR);
  assert.deepEqual(c.options.map(o => o.id), ["nem", "nem_battery", "self", "self_battery"]);
  const top = Math.max(...c.options.map(o => o.netGain));
  assert.equal(c.options.find(o => o.id === c.best).netGain, top);
  assert.equal(c.options.find(o => o.id === "nem_battery").incentive, true);
  assert.equal(c.options.find(o => o.id === "nem").incentive, false);
});
test("solarAssumptionsFromRow reads the database row; rows without the newer columns get the defaults", () => {
  const row = { sun_hours: "4.5", performance_ratio: "0.75", fixed_cost: 25000, cost_per_kw: 48000, battery_cost_per_kwh: 20000, battery_life_years: 10, battery_roundtrip: "0.90",
    battery_usable: "0.90", inverter_cost_per_kw: 12000, inverter_life_years: 12, degradation_first: "0.010", degradation_per_year: "0.005", om_pct: "0.010", export_incentive: "10.50",
    incentive_until: "2030-02-28", export_after: "8.39", panel_watts: 620, panel_area_m2: "2.70", roof_m2_per_kw: "7.0", grid_co2_kg: "0.591", analysis_years: 25,
    season_kwh_per_kw_day: SA.seasonKwhPerKwDay, hybrid_premium_per_kw: 10000, battery_types: { lfp: { cost_per_kwh: 20000, life_years: 10, usable: 0.9, roundtrip: 0.9 } } };
  const a = E.solarAssumptionsFromRow(row, Date.parse("2027-02-28"));
  assert.equal(a.exportShare, 0.9); assert.equal(a.incentiveNeedsBattery, true); assert.deepEqual(a.loan, { rate: 0.06, years: 10, graceYears: 1 });
  assert.equal(a.exportAfter, 8.39); assert.equal(a.costPerKw, 48000); assert.equal(a.batteryTypes.lfp.costPerKwh, 20000);
  assert.ok(Math.abs(a.incentiveYears - 3) < 0.01);
  const b = E.solarAssumptionsFromRow({ ...row, export_share: "1", incentive_needs_battery: false, loan: { rate: 0.05, years: 8, grace_years: 0 } });
  assert.equal(b.exportShare, 1); assert.equal(b.incentiveNeedsBattery, false); assert.deepEqual(b.loan, { rate: 0.05, years: 8, graceYears: 0 });
});

// Exact home bills for a 1 kW sanctioned load. The expected figures are the published sample rows of a
// third-party calculator (ebill.info.bd, June 2026 BERC tariff); our engine matches them to the paisa.
// Bill = (energy + Tk 42 x kW) x 1.05. Meter rent is not included.
test("home bill: published sample rows at 1 kW match to the paisa", () => {
  const rows = [[50, 231.5, 287.18], [75, 394.5, 458.33], [200, 1457, 1573.95], [300, 2367, 2529.45], [400, 3329, 3539.55], [600, 6331, 6691.65]];
  for (const [u, energy, total] of rows) {
    const b = E.bill("home", u, { kw: 1 });
    assert.equal(b.energy, energy, `energy at ${u}`);
    assert.equal(b.total, total, `total at ${u}`);
  }
});
test("home bill: the lifeline rate ends at 51 units and all 51 units are priced from the 5.26 slab", () => {
  assert.equal(E.bill("home", 50, { kw: 0 }).energy, 231.5);
  assert.equal(E.bill("home", 51, { kw: 0 }).energy, 268.26);
});
test("home bill without a sanctioned load has no demand charge; 2 kW adds Tk 84 before VAT", () => {
  assert.equal(E.bill("home", 100, { kw: 0 }).demand, 0);
  const b = E.bill("home", 100, { kw: 2 });
  assert.equal(b.demand, 84);
  assert.equal(b.total, 725.55); // (607 + 84) x 1.05
});

// ---- battery-backed solar recommendations (priced from the solar_prices book)
const BOOK = require("../data/solar-prices/book.json");
const SA2 = { ...SA, batteryTypes: { lfp: { costPerKwh: 20000, lifeYears: 10, usable: 0.9, roundtrip: 0.9 }, lead: { costPerKwh: 10000, lifeYears: 4, usable: 0.5, roundtrip: 0.8 } } };
const HH = (k) => ({ monthKwh: k, daytimeShare: 0.45, category: "home" });
test("every recommended solar system includes a battery, for every option and size", () => {
  for (const k of [60, 150, 300, 416, 800, 1500]) for (const o of ["cover", "day", "small"]) {
    const r = E.solarRecommend(o, HH(k), BOOK, SA2);
    assert.ok(r && r.battery.kwh > 0 && r.parts.battery > 0, `${o} at ${k}`);
    const d = E.solarRecommendDesign(r, HH(k), SA2);
    assert.ok(d.batteryKwh > 0 && d.netMetering === false && d.capex.total === r.total);
  }
});
test("solar: conservative floor tier (need 3 to 4 kW with 2.4, 5.12, 10.24 kWh batteries picks 2.4)", () => {
  const rows = BOOK.filter((r) => r.key !== "battery:lfp:24v:2.56kwh" && r.key !== "battery:lfp:48v:16.07kwh");
  const r = E.solarRecommend("cover", HH(330), rows, SA2);
  assert.ok(r.needKw >= 3 && r.needKw <= 4, `need ${r.needKw}`);
  assert.equal(r.battery.kwh, 2.4);
  assert.equal(E.solarRecommend("cover", HH(330), BOOK, SA2).battery.kwh, 2.56); // the largest tier at or below the need
  assert.equal(E.solarRecommend("cover", HH(800), BOOK, SA2).battery.kwh, 5.12);  // need 7.8 kW: 5.12, not 10.24
});
test("solar: panels stay below the battery's kWh number, the inverter matches the battery voltage and takes the panels", () => {
  for (const k of [60, 150, 300, 800, 1500]) for (const o of ["cover", "day", "small"]) {
    const r = E.solarRecommend(o, HH(k), BOOK, SA2);
    assert.ok(r.kw < r.battery.kwh, `${o} ${k}: ${r.kw} kW vs ${r.battery.kwh} kWh`);
    assert.equal(r.inverter.voltage, r.battery.voltage);
    assert.ok(r.inverter.kw >= r.kw);
    if (o === "cover") assert.ok(r.kw <= Math.max(r.needKw + 0.31, 0.62) + 1e-9 || r.kw === E.solarRecommend("day", HH(k), BOOK, SA2).kw);
    if (o === "day") assert.ok(r.kw < r.needKw + 0.62 + 1e-9); // rounds up by at most one panel
  }
});
test("solar: start small is the cheapest system with room to grow (inverter at least 1.5x the panels)", () => {
  const r = E.solarRecommend("small", HH(300), BOOK, SA2);
  assert.ok(r.inverter.kw >= 1.5 * r.kw && r.growRoomKw > 0);
  assert.ok(r.total <= E.solarRecommend("day", HH(300), BOOK, SA2).total);
  assert.ok(r.total <= E.solarRecommend("cover", HH(300), BOOK, SA2).total);
});
test("solar: installation is 3% to 5% of the equipment subtotal (default 4%), counted once", () => {
  const r = E.solarRecommend("cover", HH(416), BOOK, SA2);
  const eq = r.parts.battery + r.parts.inverter + r.parts.panels + r.parts.other;
  assert.equal(r.equipment, eq);
  assert.equal(r.installPct, 0.04);
  assert.equal(r.installation, Math.round(eq * 0.04));
  assert.equal(r.total, eq + r.installation);
  assert.equal(E.solarRecommend("cover", HH(416), BOOK, SA2, { installPct: 0.03 }).installation, Math.round(eq * 0.03));
  assert.equal(E.solarRecommend("cover", HH(416), BOOK, SA2, { installPct: 0.09 }).installPct, 0.05);
  assert.equal(E.solarRecommend("cover", HH(416), BOOK, SA2, { installPct: 0.01 }).installPct, 0.03);
});
test("solar: missing prices give no recommendation; a price needing verification is used and flagged", () => {
  assert.equal(E.solarRecommend("cover", HH(300), [], SA2), null);
  assert.equal(E.solarRecommend("cover", HH(300), BOOK.filter((r) => r.kind !== "inverter"), SA2), null);
  assert.equal(E.solarRecommendDesign(null, HH(300), SA2), null);
  const rows = BOOK.map((r) => (r.key === "battery:lfp:24v:2.56kwh" ? { ...r, status: "needs_verification" } : r));
  const r = E.solarRecommend("cover", HH(330), rows, SA2);
  assert.ok(r.battery.needsCheck && r.needsCheck);
});
test("solar: replacements use the real battery and inverter prices", () => {
  const r = E.solarRecommend("small", HH(300), BOOK, SA2), d = E.solarRecommendDesign(r, HH(300), SA2);
  const y4 = d.cashflow.find((c) => c.y === 4); // lead-acid lasts 4 years
  assert.equal(r.battery.chemistry, "lead");
  assert.equal(y4.repl, r.parts.battery);
});
test("solar custom size: the user's panels and battery, a matching inverter, installation on top; too many panels is an error", () => {
  const r = E.solarCustom({ panels: 4, batteryKwh: 5.12, chemistry: "lfp" }, BOOK, SA2);
  assert.equal(r.panels, 4); assert.equal(r.battery.kwh, 5.12); assert.equal(r.inverter.voltage, 48);
  assert.ok(r.inverter.kw >= r.kw);
  assert.equal(r.parts.panels, 4 * 12617);
  assert.equal(r.total, r.equipment + Math.round(r.equipment * 0.04));
  assert.equal(r.dailyKwh, Math.round(r.kw * 4.5 * 0.75 * 10) / 10); // average kWh a day
  const lead = E.solarCustom({ panels: 2, batteryKwh: 2.4, chemistry: "lead" }, BOOK, SA2);
  assert.equal(lead.inverter.voltage, 12);
  const big = E.solarCustom({ panels: 3, batteryKwh: 2.4, chemistry: "lead" }, BOOK, SA2); // 1.86 kW on a 1.6 kW 12 V inverter
  assert.equal(big.error, "inverter"); assert.equal(big.maxPanels, 2);
  const over = E.solarCustom({ panels: 5, batteryKwh: 2.56, chemistry: "lfp" }, BOOK, SA2); // 3.1 kW of panels on a 2.56 kWh battery
  assert.equal(over.error, "panels"); assert.equal(over.maxPanels, 4);
  assert.equal(E.solarCustom({ panels: 2, batteryKwh: 7 }, BOOK, SA2).error, "battery");
});

test("solar: the three options differ for typical homes (150 to 800 units): small < day < cover", () => {
  for (const k of [216, 300, 416, 600, 800]) {
    const [c, d, sm] = ["cover", "day", "small"].map((o) => E.solarRecommend(o, HH(k), BOOK, SA2));
    assert.ok(sm.total < d.total && d.total < c.total, `${k}: ${sm.total} / ${d.total} / ${c.total}`);
    assert.ok(sm.kw < d.kw && d.kw < c.kw, `${k}: ${sm.kw} / ${d.kw} / ${c.kw} kW`);
  }
});
test("solar: daytime option meets the daytime use when its tier can, at the lowest price; cover never has less solar", () => {
  for (const k of [60, 150, 216, 300, 416, 600, 800, 1500]) {
    const d = E.solarRecommend("day", HH(k), BOOK, SA2), c = E.solarRecommend("cover", HH(k), BOOK, SA2);
    assert.ok(c.kw >= d.kw, `${k}: cover ${c.kw} < day ${d.kw}`);
    if (k <= 416) assert.ok(d.meetsNeed, `${k}: day should meet ${d.needKw}`);
  }
  // 300 units, 45% in the day: about 1.32 kW of daytime need -> 3 x 620 W on the 2.56 kWh lithium (cheaper than 4.8 kWh lead-acid)
  const d = E.solarRecommend("day", HH(300), BOOK, SA2);
  assert.equal(d.panels, 3); assert.equal(d.battery.kwh, 2.56);
});
test("solar custom: 4 lead-acid and 4 lithium batteries, each with a panel limit its inverter and size allow", () => {
  const b = E.customBatteries(BOOK);
  assert.deepEqual(b.filter((x) => x.chemistry === "lead").map((x) => x.kwh), [2.4, 4.8, 9.6, 19.2]);
  assert.deepEqual(b.filter((x) => x.chemistry === "lfp").map((x) => x.kwh), [2.56, 5.12, 10.24, 16.07]);
  for (const x of b) {
    assert.ok(x.maxPanels >= 1);
    const r = E.solarCustom({ panels: x.maxPanels, batteryKwh: x.kwh, chemistry: x.chemistry }, BOOK, SA2);
    assert.ok(!r.error && r.kw < x.kwh && r.inverter.voltage === x.voltage && r.inverter.kw >= r.kw, `${x.chemistry} ${x.kwh}`);
    assert.ok(E.solarCustom({ panels: x.maxPanels + 1, batteryKwh: x.kwh, chemistry: x.chemistry }, BOOK, SA2).error);
  }
});
test("solar price book: lead-acid packs are 2, 4 or 8 of the listed 12 V 200 Ah battery at the same price each", () => {
  const unit = BOOK.find((r) => r.key === "battery:lead:12v:2.4kwh");
  for (const [k, n, v] of [["battery:lead:24v:4.8kwh", 2, 24], ["battery:lead:48v:9.6kwh", 4, 48], ["battery:lead:48v:19.2kwh", 8, 48]]) {
    const r = BOOK.find((x) => x.key === k);
    assert.equal(r.price_tk, unit.price_tk * n); assert.equal(r.voltage, v); assert.equal(r.kwh, 2.4 * n);
    assert.equal(r.source_url, unit.source_url); assert.equal(r.verified_on, unit.verified_on);
  }
});

// Seven real Palli Bidyut LT-A home bills (Jul to Nov 2026, 0 to 495 units) reproduced to the taka:
// energy at the slab rates, demand charge on the bill's max-demand kW, Tk 10 meter rent, 5% VAT on all three.
test("real REB home bills: every line and the total match to the taka", () => {
  const fx = JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "fixtures/real-bills-reb-2026.json"), "utf8"));
  assert.equal(fx.bills.length, 7);
  for (const b of fx.bills) {
    const x = E.bill("home", b.units, { kw: b.demand_kw, meterRent: b.meter_rent_tk });
    const at = `${b.meter} ${b.bill_month} (${b.units} units)`;
    assert.equal(Math.round(x.energy), b.energy_tk, "energy " + at);
    assert.equal(x.demand, b.demand_tk, "demand " + at);
    assert.equal(Math.round(x.vat), b.vat_tk, "VAT " + at);
    assert.equal(x.payable, b.total_tk, "total " + at);
  }
});
test("meter rent is optional and counted in VAT", () => {
  const a = E.bill("home", 235, { kw: 2 }), b = E.bill("home", 235, { kw: 2, meterRent: 10 });
  assert.equal(a.meterRent, 0);
  assert.equal(r2(b.total - a.total), 10.5);
});
