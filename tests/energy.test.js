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
    const a = E.bill("home", u), b = BB.tariff(u);
    assert.equal(a.energy, b.energy, "energy @" + u);
    assert.equal(a.total, b.total, "total @" + u);
    assert.equal(a.toNext, b.toNext, "toNext @" + u);
  }
});
test("home bill with demand charge adds VAT on energy plus demand", () => {
  const t = E.bill("home", 100, { kw: 2 }, Object.assign({}, E.TARIFFS, { home: Object.assign({}, E.TARIFFS.home, { demandRate: 42 }) }));
  assert.equal(t.demand, 84);
  assert.equal(t.vat, r2((t.energy + 84) * 0.05));
});
test("flat tariff: peak units cost the peak rate", () => {
  const b = E.bill("business", 420, { peakUnits: 100, kw: 3 });
  const energy = 320 * 10.5 + 100 * 13;
  assert.equal(b.energy, r2(energy));
  assert.equal(b.demand, 300);
  assert.equal(b.total, r2((energy + 300) * 1.05));
});
test("peak units cannot exceed total units", () => {
  assert.equal(E.bill("business", 10, { peakUnits: 50 }).peakUnits, 10);
});
test("unknown category throws; unverified flag is exposed", () => {
  assert.throws(() => E.bill("nope", 10));
  assert.equal(E.bill("home", 10).verified, true);
  assert.equal(E.bill("business", 10).verified, false);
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
      data: { vat: 0.05, lifeline: { max: 50, rate: 4.63 }, demandRate: 0, slabs: [[75, 5.26], [200, 8.5], [300, 9.1], [400, 9.62], [600, 15.01], [null, 17.35]] } },
    { category: "business", kind: "flat", verified: false, effective_from: "2025-01-01", data: { vat: 0.05, rate: 1, peakRate: 1, demandRate: 0 } },
    { category: "business", kind: "flat", verified: false, effective_from: "2026-06-01", data: { vat: 0.05, rate: 10.5, peakRate: 13, demandRate: 100 } },
  ];
  const t = E.tariffsFromRows(rows);
  for (const u of [40, 238, 750]) assert.equal(E.bill("home", u, {}, t).total, E.bill("home", u).total);
  assert.equal(t.business.rate, 10.5);
});
test("web/app/energy.js is an exact copy of shared/energy.js (Vercel serves only web/app)", () => {
  const fs = require("node:fs");
  const a = fs.readFileSync(path.join(__dirname, "..", "shared", "energy.js"), "utf8");
  const b = fs.readFileSync(path.join(__dirname, "..", "web", "app", "energy.js"), "utf8");
  assert.equal(b, a, "run: cp shared/energy.js web/app/energy.js");
});
