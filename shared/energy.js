// Bill Bachao calculation engine (single source of truth for app, agent and tests).
// Superset of web/logic.js: same residential tariff plus categories, appliances,
// prepaid balance, slab warning, what-if and solar. Pure functions, no I/O.
// Rates come from a tariff table (the `tariffs` DB table in production). The built-in
// TARIFFS entries follow the BERC order effective 1 June 2026 (bdnews24 and Ittefaq, 3 June 2026):
// home mirrors api/tariff.py; business is LT commercial and office, agriculture is LT irrigation.
// Demand charges (Tk per kW of sanctioned load, unchanged in June 2026) are from ebill.info.bd's tariff list;
// check them against a real bill. Industry is still an EXAMPLE value (sources disagree) and stays unverified.
(function (root) {
  const r2 = x => Math.round(x * 100) / 100;
  const VAT = 0.05;

  const TARIFFS = {
    home: { kind: "slab", verified: true, vat: VAT, lifeline: { max: 50, rate: 4.63 }, demandRate: 42,
      slabs: [[75, 5.26], [200, 8.5], [300, 9.1], [400, 9.62], [600, 15.01], [Infinity, 17.35]] },
    // rate: flat rate for a meter without time-of-use; with peak units, the rest are billed at offPeakRate.
    business: { kind: "flat", verified: true, vat: VAT, rate: 15.36, peakRate: 18.43, offPeakRate: 13.82, demandRate: 90 },
    industry: { kind: "flat", verified: false, vat: VAT, rate: 9.5, peakRate: 12.0, demandRate: 120 },
    agriculture: { kind: "flat", verified: true, vat: VAT, rate: 6.04, peakRate: 6.04, demandRate: 42 },
  };

  // ---------- bills ----------
  function slabBill(units, t, kw, rent = 0) {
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
    return finish({ units, blocks, rate, toNext }, energy, kw * t.demandRate, rent, t.vat);
  }

  // Totals as a utility bill prints them (checked against 7 real Palli Bidyut LT-A bills, Jul to Nov 2026):
  // VAT is 5% of energy + demand + meter rent, and the payable bill is the rounded energy charge
  // + demand + meter rent + the rounded VAT. `total` keeps paisa; `payable` is the whole-taka amount on the bill.
  function finish(out, energy, demand, rent, vatRate) {
    const vat = (energy + demand + rent) * vatRate;
    return Object.assign(out, { energy: r2(energy), demand: r2(demand), meterRent: r2(rent), vat: r2(vat),
      total: r2(energy + demand + rent + vat), payable: Math.round(energy) + Math.round(demand) + Math.round(rent) + Math.round(vat) });
  }

  // units: total kWh; opts.peakUnits: kWh used in peak hours (flat tariffs);
  // opts.kw: the kW the demand charge is billed on (the bill's "max demand", often the sanctioned load rounded up);
  // opts.meterRent: Tk a month (Tk 10 on Palli Bidyut single-phase bills); left out when unknown.
  function bill(category, units, opts = {}, table = TARIFFS) {
    const t = table[category];
    if (!t) throw new Error("unknown category: " + category);
    const kw = opts.kw || 0, rent = opts.meterRent || 0;
    if (t.kind === "slab") { const b = slabBill(units, t, kw, rent); b.category = category; b.verified = !!t.verified; return b; }
    const peak = Math.min(opts.peakUnits || 0, units), off = units - peak;
    const offRate = peak > 0 && t.offPeakRate != null ? t.offPeakRate : t.rate;
    const energy = off * offRate + peak * t.peakRate;
    return finish({ category, units, blocks: [], rate: t.rate, toNext: null, peakUnits: peak, verified: !!t.verified }, energy, kw * t.demandRate, rent, t.vat);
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
  // Share of a home's kWh used in daylight, from appliance periods (day 100%, always/any 50%, evening/night 0%).
  const DAY_FRACTION = { day: 1, always: 0.5, any: 0.5, evening: 0, night: 0 };
  function daytimeShare(list) {
    const tot = list.reduce((s, x) => s + dailyKwh(x), 0);
    if (!tot) return null;
    return Math.round((list.reduce((s, x) => s + dailyKwh(x) * (DAY_FRACTION[x.period] ?? 0.5), 0) / tot) * 100) / 100;
  }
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
      paybackYears: saving > 0 ? Math.round((cost / (saving * 12)) * 10) / 10 : null,
      genMonthKwh: r2(gen), usedMonthKwh: r2(used), daytimeKwh: r2(daytimeKwh), billBefore: gridBefore, billAfter: gridAfter };
  }


  // ---------- solar designer: any size, net metering or self-use, optional battery, 25-year cash flow ----------
  // a: assumptions (camelCase, from the solar_assumptions row): sunHours, performanceRatio, fixedCost, costPerKw,
  //    batteryCostPerKwh, batteryLifeYears, batteryRoundtrip, batteryUsable, inverterCostPerKw, inverterLifeYears,
  //    degradationFirst, degradationPerYear, omPct, exportIncentive, exportAfter, incentiveYears, panelWatts, panelAreaM2,
  //    roofM2PerKw, gridCo2Kg, analysisYears, seasonKwhPerKwDay[12]
  //    exportShare (part of each export payout the owner gets), incentiveNeedsBattery, loan { rate, years, graceYears }
  // inp: { monthKwh, category, kw, batteryKwh, daytimeShare, derate, netMetering, exportEligible, incentiveWithoutBattery,
  //        tariffGrowth, loanShare }
  // Two ways to use the panels:
  //  - netMetering true: a two-way meter credits every exported unit against later imports (credits carry forward,
  //    leftover credit is paid every 3 months at the export rate). When the grid stores your surplus for free a battery
  //    earns nothing; it is only backup, so its cost counts and its energy does not.
  //  - netMetering false: only what you use in daylight (plus what a battery moves to the evening) is saved; the rest is lost.
  const DAYS_PM = 365 / 12;
  function seasonFactors(season) {
    const s = Array.isArray(season) && season.length === 12 ? season.map(Number) : Array(12).fill(1);
    const m = s.reduce((x, y) => x + y, 0) / 12;
    return s.map(v => v / m);
  }
  // Battery chemistry: a.batteryTypes[type] = { costPerKwh, lifeYears, usable, roundtrip } (nominal kWh);
  // falls back to the flat battery* fields. LiFePO4 by default.
  function batterySpec(a, type) {
    const t = (a.batteryTypes && a.batteryTypes[type || "lfp"]) || null;
    return t ? { costPerKwh: t.costPerKwh, lifeYears: t.lifeYears, usable: t.usable, roundtrip: t.roundtrip }
      : { costPerKwh: a.batteryCostPerKwh, lifeYears: a.batteryLifeYears, usable: a.batteryUsable, roundtrip: a.batteryRoundtrip };
  }
  // Panels + on-grid inverter + installation, the battery, and (only with a battery on net metering) the extra cost of a
  // grid-tie hybrid inverter over an on-grid one. Self-use with a battery can run on an off-grid hybrid inverter that costs
  // about the same as an on-grid one, so no extra there.
  function solarCapex(kw, batteryKwh, a, inp = {}) {
    if (!(kw > 0)) return { panels: 0, battery: 0, hybrid: 0, total: 0 };
    // A priced recommendation (solarRecommend) passes its own costs: everything except the battery counts as "panels".
    if (inp.capex) return { panels: Math.round(inp.capex.total - inp.capex.battery), battery: Math.round(inp.capex.battery), hybrid: 0, total: Math.round(inp.capex.total) };
    const b = batterySpec(a, inp.batteryType), bk = batteryKwh || 0;
    const panels = a.fixedCost + kw * a.costPerKw, battery = bk * b.costPerKwh;
    const hybrid = bk > 0 && inp.netMetering !== false ? kw * (a.hybridPremiumPerKw || 0) : 0;
    return { panels: Math.round(panels), battery: Math.round(battery), hybrid: Math.round(hybrid), total: Math.round(panels + battery + hybrid) };
  }
  // One year of running. ageFactor = panel wear, rate = Tk paid for each leftover exported unit.
  function solarYear(inp, a, table, ageFactor, rate) {
    const { monthKwh, category, kw, batteryKwh = 0, derate = 1, netMetering = true } = inp, f = seasonFactors(a.seasonKwhPerKwDay);
    const dayKwh = monthKwh * inp.daytimeShare, eveKwh = monthKwh - dayKwh;
    const before = bill(category, monthKwh, {}, table).total;
    const t = { gen: 0, used: 0, shifted: 0, credited: 0, exported: 0, wasted: 0, imported: 0, avoided: 0, exportTk: 0, billAfter: 0 }, gens = [];
    let credit = 0;
    for (let m = 0; m < 12; m++) {
      const gen = kw * a.sunHours * a.performanceRatio * derate * DAYS_PM * f[m] * ageFactor;
      let billed;
      if (netMetering) {
        const net = monthKwh - gen;
        if (net <= 0) { credit += -net; billed = 0; t.used += Math.min(gen, dayKwh); t.credited += monthKwh - Math.min(gen, dayKwh); }
        else { const use = Math.min(credit, net); credit -= use; billed = net - use; t.used += Math.min(gen, dayKwh); t.credited += Math.max(0, gen - Math.min(gen, dayKwh)) + use; }
        if ((m + 1) % 3 === 0 && credit > 0) { t.exported += credit; t.exportTk += credit * rate; credit = 0; }
      } else {
        const used = Math.min(gen, dayKwh), surplus = gen - used;
        const B = batterySpec(a, inp.batteryType), cap = batteryKwh * B.usable * DAYS_PM;
        const shifted = batteryKwh > 0 ? Math.min(surplus * B.roundtrip, eveKwh, cap) : 0;
        t.used += used; t.shifted += shifted; t.wasted += surplus - (batteryKwh > 0 ? shifted / B.roundtrip : 0);
        billed = monthKwh - used - shifted;
      }
      const after = bill(category, Math.max(0, billed), {}, table).total;
      t.gen += gen; t.imported += billed; t.avoided += before - after; t.billAfter += after; gens.push(gen);
    }
    return { ...t, billBefore: before * 12, gens };
  }
  // Tk 10.50 export price (Power Division notice, 1 Sep 2026): for systems installed by the deadline, on net metering.
  // News reports tie it to battery-backed systems and the notice prices it on solar plus battery, so by default
  // (a.incentiveNeedsBattery) it counts only with a battery, unless the user's distribution company confirmed otherwise.
  function incentiveStatus(inp, a) {
    if (inp.netMetering === false) return { applies: false, reason: "selfuse" };
    if (!inp.exportEligible) return { applies: false, reason: "deadline" };
    if (a.incentiveNeedsBattery && !(inp.batteryKwh > 0) && !inp.incentiveWithoutBattery) return { applies: false, reason: "battery" };
    return { applies: true, reason: null };
  }
  // Solar loan: loanShare of the cost borrowed at a.loan.rate a year (all fees in), a.loan.graceYears paying interest only,
  // then equal monthly instalments to the end of a.loan.years. Returns the Tk paid in each year (index 0 = year 1).
  function loanPlan(amount, loan) {
    const L = loan || {}, rate = +L.rate || 0, years = Math.max(1, Math.round(+L.years || 10)), grace = Math.max(0, Math.min(years - 1, Math.round(+L.graceYears || 0)));
    if (!(amount > 0)) return { amount: 0, graceMonthly: 0, monthly: 0, totalInterest: 0, years: 0, graceYears: 0, rate, byYear: [] };
    const r = rate / 12, n = (years - grace) * 12, graceMonthly = amount * r;
    const monthly = r > 0 ? (amount * r) / (1 - Math.pow(1 + r, -n)) : amount / n;
    const byYear = [...Array(years)].map((_, i) => (i < grace ? graceMonthly : monthly) * 12);
    return { amount: Math.round(amount), graceMonthly: Math.round(graceMonthly), monthly: Math.round(monthly), years, graceYears: grace, rate,
      totalInterest: Math.round(byYear.reduce((s, v) => s + v, 0) - amount), byYear };
  }
  function solarRun(inp, a, table, exportOn) {
    const years = a.analysisYears || 25, capex = solarCapex(inp.kw, inp.batteryKwh, a, inp), g = inp.tariffGrowth || 0, B = batterySpec(a, inp.batteryType);
    const incYears = incentiveStatus(inp, a).applies ? Math.max(0, Math.min(a.incentiveYears ?? 3, 3)) : 0;
    const paidShare = a.exportShare ?? 1; // the distribution company keeps 10% of each payout (maintenance charge)
    const loan = loanPlan(capex.total * Math.max(0, Math.min(1, inp.loanShare || 0)), a.loan);
    const own = capex.total - loan.amount;
    const flows = [-own], yearly = [];
    let cum = -own, payback = null, totalGen = 0, totalCost = capex.total;
    for (let y = 1; y <= years; y++) {
      const age = (1 - a.degradationFirst) * Math.pow(1 - a.degradationPerYear, y - 1);
      const share = Math.max(0, Math.min(1, incYears - (y - 1)));
      const rate = exportOn ? (share * a.exportIncentive + (1 - share) * a.exportAfter) * paidShare : 0;
      const r = solarYear(inp, a, table, age, rate), scale = Math.pow(1 + g, y - 1);
      const om = a.omPct * capex.panels, loanPay = loan.byYear[y - 1] || 0;
      let repl = 0;
      if (inp.kw > 0 && y % a.inverterLifeYears === 0) repl += inp.inverterPrice != null ? inp.inverterPrice : inp.kw * a.inverterCostPerKw;
      if (inp.batteryKwh > 0 && y % B.lifeYears === 0) repl += inp.batteryPrice != null ? inp.batteryPrice : inp.batteryKwh * B.costPerKwh;
      const net = r.avoided * scale + r.exportTk - om - repl - loanPay;
      const prev = cum; cum += net; flows.push(net); totalGen += r.gen; totalCost += om + repl;
      if (payback == null && cum >= 0 && net > 0) payback = (y - 1) + (-prev) / net;
      yearly.push({ y, gen: r.gen, avoided: r.avoided * scale, exportTk: r.exportTk, om, repl, loanPay, net, cum, r });
    }
    totalCost += loan.totalInterest; // what the solar units cost over the panels' life, loan interest included
    return { capex, flows, yearly, payback, totalGen, totalCost, net: cum, loan, own };
  }
  function irr(flows) {
    const npv = r => flows.reduce((s, v, i) => s + v / Math.pow(1 + r, i), 0);
    if (!(flows[0] < 0) || npv(0) <= 0) return null;
    let lo = 0, hi = 1;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (npv(mid) > 0) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  function solarDesign(inp, a, table = TARIFFS) {
    const kw = Math.max(0, inp.kw || 0), batteryKwh = Math.max(0, inp.batteryKwh || 0);
    const i2 = { ...inp, kw, batteryKwh, derate: inp.derate ?? 1, netMetering: inp.netMetering !== false };
    const withEx = solarRun(i2, a, table, true), noEx = solarRun(i2, a, table, false);
    const y1 = withEx.yearly[0], r1 = y1.r, monthKwh = inp.monthKwh;
    const panelCount = kw > 0 ? Math.max(1, Math.round((kw * 1000) / a.panelWatts)) : 0;
    const benefit1 = y1.avoided + y1.exportTk - y1.om;
    const offset = monthKwh * 12 - r1.imported;
    return {
      kw, batteryKwh, batteryType: inp.batteryType || "lfp", batteryUsableKwh: r2(batteryKwh * batterySpec(a, inp.batteryType).usable), netMetering: i2.netMetering, panelCount, panelWatts: a.panelWatts, roofM2: Math.round(kw * a.roofM2PerKw),
      capex: withEx.capex, incentive: incentiveStatus(i2, a), exportPaidShare: a.exportShare ?? 1,
      loan: { amount: withEx.loan.amount, own: Math.round(withEx.own), monthly: withEx.loan.monthly, graceMonthly: withEx.loan.graceMonthly, graceYears: withEx.loan.graceYears,
        years: withEx.loan.years, rate: withEx.loan.rate, totalInterest: withEx.loan.totalInterest },
      year1: { genKwh: r2(r1.gen), usedKwh: r2(r1.used), shiftedKwh: r2(r1.shifted), creditKwh: r2(r1.credited), exportKwh: r2(r1.exported), wastedKwh: r2(r1.wasted),
        importKwh: r2(r1.imported), billBefore: r2(r1.billBefore), billAfter: r2(r1.billAfter), avoidedTk: r2(y1.avoided), exportTk: r2(y1.exportTk), omTk: r2(y1.om), netTk: r2(benefit1) },
      monthly: { genKwh: r1.gens.map(r2), billBefore: r2(r1.billBefore / 12), billAfter: r2(r1.billAfter / 12), avoidedTk: r2(y1.avoided / 12), exportTk: r2(y1.exportTk / 12), netTk: r2(benefit1 / 12) },
      coveragePct: monthKwh ? Math.round((offset / 12 / monthKwh) * 100) : 0,
      genVsUsePct: monthKwh ? Math.round((r1.gen / 12 / monthKwh) * 100) : 0,
      paybackYears: withEx.payback == null ? null : Math.round(withEx.payback * 10) / 10,
      paybackNoExport: noEx.payback == null ? null : Math.round(noEx.payback * 10) / 10,
      irr: irr(withEx.flows), netGain: Math.round(withEx.net), netGainNoExport: Math.round(noEx.net), years: a.analysisYears || 25,
      lcoe: withEx.totalGen > 0 ? r2(withEx.totalCost / withEx.totalGen) : null,
      co2TonnesYear: r2((r1.gen * a.gridCo2Kg) / 1000),
      cashflow: withEx.yearly.map(y => ({ y: y.y, net: Math.round(y.net), cum: Math.round(y.cum), repl: Math.round(y.repl), loan: Math.round(y.loanPay) })),
    };
  }
  // The four ways to set up the same panels, side by side: net metering or self-use, each without and with a battery.
  // battery: { kwh, type } (the app passes one 5.12 kWh LiFePO4 pack). Best = largest net gain over the years.
  function solarCompare(inp, a, table = TARIFFS, battery = { kwh: 5.12, type: "lfp" }) {
    const opts = [
      { id: "nem", netMetering: true, batteryKwh: 0 },
      { id: "nem_battery", netMetering: true, batteryKwh: battery.kwh },
      { id: "self", netMetering: false, batteryKwh: 0 },
      { id: "self_battery", netMetering: false, batteryKwh: battery.kwh },
    ].map(o => {
      const d = solarDesign({ ...inp, netMetering: o.netMetering, batteryKwh: o.batteryKwh, batteryType: battery.type }, a, table);
      return { id: o.id, netMetering: o.netMetering, batteryKwh: o.batteryKwh, cost: d.capex.total, monthlyNet: d.monthly.netTk, paybackYears: d.paybackYears,
        netGain: d.netGain, coveragePct: d.coveragePct, incentive: d.incentive.applies };
    });
    const best = opts.reduce((b, o) => (o.netGain > b.netGain ? o : b), opts[0]);
    return { options: opts, best: best.id };
  }
  // ---------------------------------------------------------------- battery-backed solar recommendations
  // Every system the app recommends has a battery. Prices come from the solar_prices table: one row per compatible
  // product (a battery of one chemistry, voltage and size; an off-grid hybrid inverter of one battery voltage and rating;
  // a panel of one wattage), each with the best verified offer from Bangladesh sellers. Rows: { kind, chemistry, voltage,
  // kwh, kw, watts, price_tk, status, verified_on }. Rows needing verification keep their last price and are flagged.
  function priceBook(rows) {
    const ok = (r) => r && +r.price_tk > 0 && r.status !== "inactive";
    const map = (r) => ({ key: r.key, kind: r.kind, chemistry: r.chemistry, voltage: +r.voltage || null, kwh: +r.kwh || null, kw: +r.kw || null, watts: +r.watts || null,
      price: +r.price_tk, needsCheck: r.status !== "verified", verifiedOn: r.verified_on || null });
    const list = (rows || []).filter(ok).map(map);
    return {
      batteries: list.filter(r => r.kind === "battery" && r.kwh > 0 && r.voltage > 0).sort((x, y) => x.kwh - y.kwh || x.price - y.price),
      inverters: list.filter(r => r.kind === "inverter" && r.kw > 0 && r.voltage > 0).sort((x, y) => x.price - y.price),
      panels: list.filter(r => r.kind === "panel" && r.watts > 0).sort((x, y) => x.price / x.watts - y.price / y.watts || x.watts - y.watts),
    };
  }
  // Conservative tier. Batteries within 15% of each other count as one tier (2.4 and 2.56 kWh are both "about 2.4 kWh";
  // 4.8 and 5.12; 9.6 and 10.24). The tier is the largest one whose smallest battery is at or below the need (the number of
  // kW of panels the need calls for), or the smallest tier if every battery is larger. Returns the largest kWh in that tier.
  function floorTier(batteries, need) {
    const sizes = [...new Set(batteries.map(b => b.kwh))].sort((x, y) => x - y), tiers = [];
    for (const k of sizes) { const t = tiers[tiers.length - 1]; if (t && k <= t[0] * 1.15 + 1e-9) t.push(k); else tiers.push([k]); }
    const fit = tiers.filter(t => t[0] <= need + 1e-9);
    const t = fit.length ? fit[fit.length - 1] : tiers[0];
    return { kwh: t[t.length - 1], tier: t };
  }
  // Every complete system the price book allows: a battery, an inverter of the battery's voltage that can take the panels
  // (headroom = inverter kW / panel kW it must reach), and 1 or more panels whose total kW stays below the battery's kWh number.
  function allSystems(book, cfg = {}, headroom = 1, maxKw = Infinity) {
    const p = book.panels[0], out = [];
    if (!p) return out;
    const bos = (kw) => (cfg.bosFixed ?? 3000) + (cfg.bosPerKw ?? 4000) * kw;
    for (const bat of book.batteries) for (const inv of book.inverters.filter(v => v.voltage === bat.voltage)) {
      for (let n = 1; ; n++) {
        const kw = (n * p.watts) / 1000;
        if (kw >= bat.kwh - 1e-9 || kw * headroom > inv.kw + 1e-9 || kw > maxKw + 1e-9) break;
        out.push({ battery: bat, inverter: inv, panel: p, panels: n, kw: Math.round(kw * 100) / 100, cost: bat.price + inv.price + n * p.price + bos(kw) });
      }
    }
    return out;
  }
  const cheapest = (list) => list.reduce((b, s) => (!b || s.cost < b.cost - 1e-9 || (Math.abs(s.cost - b.cost) < 1e-9 && s.kw > b.kw) ? s : b), null);
  // option: "cover" (all my units), "day" (my daytime use) or "small" (an entry system that can grow).
  // inp: { monthKwh, daytimeShare }. cfg: { installPct (0.03 to 0.05, default 0.04), bosFixed, bosPerKw }.
  // The battery for "cover" and "day" comes from the conservative floor tier of that option's need (floorTier).
  //  - small: the cheapest complete system of about 1 kW or less whose inverter is at least 1.5x the panels (room to grow).
  //  - day:   the cheapest system in its tier whose panels reach the daytime use; if none can, the most solar the tier allows.
  //  - cover: the most panels the tier allows up to the need, rounded to the nearest panel (at least one), never less solar than "day";
  //           it may still cover only part of the use (meetsNeed false).
  function solarRecommend(option, inp, rows, a, cfg = {}) {
    const book = priceBook(rows);
    if (!book.batteries.length || !book.inverters.length || !book.panels.length) return null;
    const perKwDay = a.sunHours * a.performanceRatio, dayKwh = (inp.monthKwh * 12) / 365;
    const share = Math.max(0, Math.min(1, inp.daytimeShare ?? 0.6));
    const target = option === "small" ? null : option === "day" ? dayKwh * share : dayKwh;
    const all = allSystems(book, cfg);
    if (!all.length) return null;
    const inTier = (needKw) => { const t = floorTier(book.batteries, needKw).kwh; return all.filter(s => s.battery.kwh <= t + 1e-9); };
    const most = (list) => { const top = Math.max(...list.map(s => s.kw)); return cheapest(list.filter(s => s.kw >= top - 1e-9)); };
    const pickDay = () => {
      const need = (dayKwh * share) / perKwDay, list = inTier(need), meet = list.filter(s => s.kw >= need * 0.95 - 1e-9);
      return meet.length ? cheapest(meet) : most(list);
    };
    let sys;
    if (option === "small") sys = cheapest(allSystems(book, cfg, 1.5, 1.3)) || cheapest(all);
    else if (option === "day") sys = pickDay();
    else {
      const half = book.panels[0].watts / 2000; // panels to the nearest whole panel: at most half a panel over the need
      const need = dayKwh / perKwDay, list = inTier(need), under = list.filter(s => s.kw <= need + half + 1e-9);
      sys = under.length ? most(under) : cheapest(list.filter(s => s.panels === 1));
      const d = pickDay();
      if (d && d.kw > sys.kw + 1e-9) sys = d; // "cover all" never gets less solar than "daytime"
    }
    if (!sys) return null;
    return priceSystem(option, sys, cfg, { needKw: target == null ? null : target / perKwDay, perKwDay, target });
  }
  // Costs of a chosen set of parts: equipment (battery, inverter, panels, frames and cables) and installation as a share of it.
  function priceSystem(option, sys, cfg, { needKw = null, perKwDay, target = null }) {
    const pct = Math.max(0.03, Math.min(0.05, cfg.installPct == null ? 0.04 : +cfg.installPct));
    const other = Math.round((cfg.bosFixed ?? 3000) + (cfg.bosPerKw ?? 4000) * sys.kw);
    const parts = { battery: sys.battery.price, inverter: sys.inverter.price, panels: sys.panels * sys.panel.price, other };
    const equipment = parts.battery + parts.inverter + parts.panels + parts.other;
    const installation = Math.round(equipment * pct);
    const dailyGen = sys.kw * perKwDay;
    return {
      option, needKw: needKw == null ? null : Math.round(needKw * 100) / 100, kw: sys.kw, panels: sys.panels, panelWatts: sys.panel.watts,
      battery: { kwh: sys.battery.kwh, chemistry: sys.battery.chemistry, voltage: sys.battery.voltage, price: sys.battery.price, needsCheck: sys.battery.needsCheck },
      inverter: { kw: sys.inverter.kw, voltage: sys.inverter.voltage, price: sys.inverter.price, needsCheck: sys.inverter.needsCheck },
      parts, equipment, installPct: pct, installation, total: equipment + installation,
      needsCheck: sys.battery.needsCheck || sys.inverter.needsCheck || sys.panel.needsCheck,
      // Average energy the panels make in a day (kWh/day), and whether that reaches the option's aim. Never promised.
      dailyKwh: Math.round(dailyGen * 10) / 10,
      meetsNeed: target == null ? null : dailyGen >= target * 0.95,
      growRoomKw: Math.max(0, Math.round((sys.inverter.kw - sys.kw) * 100) / 100),
      checkedOn: [sys.battery.verifiedOn, sys.inverter.verifiedOn, sys.panel.verifiedOn].filter(Boolean).sort()[0] || null,
    };
  }
  // How many panels a battery can take: its inverter (largest one of the same voltage) must carry them, and their kW must stay
  // below the battery's kWh number.
  function panelLimits(book, bat) {
    const p = book.panels[0];
    if (!p || !bat) return { byInverter: 0, byBattery: 0, max: 0 };
    const invKw = Math.max(0, ...book.inverters.filter(v => v.voltage === bat.voltage).map(v => v.kw));
    const byInverter = Math.floor((invKw * 1000) / p.watts + 1e-9), byBattery = Math.max(0, Math.ceil((bat.kwh * 1000) / p.watts - 1e-9) - 1);
    return { byInverter, byBattery, max: Math.min(byInverter, byBattery) };
  }
  // The batteries Custom offers: one of each size and chemistry (the cheapest), lead-acid first, small to large.
  function customBatteries(rows) {
    const book = priceBook(rows), seen = new Map();
    for (const b of book.batteries) { const k = `${b.kwh}:${b.chemistry}`; if (!seen.has(k) || b.price < seen.get(k).price) seen.set(k, b); }
    return [...seen.values()].map(b => ({ ...b, maxPanels: panelLimits(book, b).max })).filter(b => b.maxPanels >= 1)
      .sort((x, y) => (x.chemistry === y.chemistry ? x.kwh - y.kwh : x.chemistry === "lead" ? -1 : 1));
  }
  // Custom size: the user picks how many panels and which battery (a priced battery, by kWh and chemistry); the app adds
  // the cheapest inverter of the battery's voltage that can take the panels. { error: "panels" } when the panels' kW would
  // reach the battery's kWh number, { error: "inverter" } when no inverter can take them; both give maxPanels.
  function solarCustom(choice, rows, a, cfg = {}) {
    const book = priceBook(rows), p = book.panels[0];
    if (!book.batteries.length || !book.inverters.length || !p) return null;
    const bat = book.batteries.filter(b => Math.abs(b.kwh - (+choice.batteryKwh)) < 1e-6 && (!choice.chemistry || b.chemistry === choice.chemistry))
      .sort((x, y) => x.price - y.price)[0];
    if (!bat) return { error: "battery" };
    const n = Math.max(1, Math.round(+choice.panels || 1)), kw = (n * p.watts) / 1000, lim = panelLimits(book, bat);
    if (n > lim.byBattery) return { error: "panels", maxPanels: lim.max };
    const inv = book.inverters.find(v => v.voltage === bat.voltage && v.kw + 1e-9 >= kw);
    if (!inv) return { error: "inverter", maxPanels: lim.max };
    return priceSystem("custom", { battery: bat, inverter: inv, panel: p, panels: n, kw: Math.round(kw * 100) / 100 }, cfg, { perKwDay: a.sunHours * a.performanceRatio });
  }
  // A recommendation run through the year-by-year model: self-use with the battery (off-grid hybrid inverters do not
  // export), replacements at the real battery and inverter prices.
  function solarRecommendDesign(rec, inp, a, table = TARIFFS) {
    if (!rec) return null;
    return solarDesign({ ...inp, kw: rec.kw, batteryKwh: rec.battery.kwh, batteryType: rec.battery.chemistry === "lead" ? "lead" : "lfp", netMetering: false,
      exportEligible: false, loanShare: 0, capex: { total: rec.total, battery: rec.parts.battery }, batteryPrice: rec.parts.battery, inverterPrice: rec.parts.inverter }, a, table);
  }

  // The solar_assumptions row (snake_case, numbers as strings) -> the engine's assumptions. Missing newer columns get the
  // values the app used before they existed, so an older row still works.
  function solarAssumptionsFromRow(A, now = Date.now()) {
    const yrs = Math.max(0, Math.min(3, (new Date(A.incentive_until).getTime() - now) / (365.25 * 864e5)));
    const L = A.loan || {};
    return {
      sunHours: +A.sun_hours, performanceRatio: +A.performance_ratio, fixedCost: +A.fixed_cost, costPerKw: +A.cost_per_kw,
      batteryCostPerKwh: +A.battery_cost_per_kwh, batteryLifeYears: +A.battery_life_years, batteryRoundtrip: +A.battery_roundtrip, batteryUsable: +A.battery_usable,
      hybridPremiumPerKw: +(A.hybrid_premium_per_kw ?? 0),
      batteryTypes: Object.fromEntries(Object.entries(A.battery_types ?? {}).map(([k, t]) => [k, { costPerKwh: +t.cost_per_kwh, lifeYears: +t.life_years, usable: +t.usable, roundtrip: +t.roundtrip }])),
      inverterCostPerKw: +A.inverter_cost_per_kw, inverterLifeYears: +A.inverter_life_years, degradationFirst: +A.degradation_first, degradationPerYear: +A.degradation_per_year,
      omPct: +A.om_pct, exportIncentive: +A.export_incentive, exportAfter: +A.export_after, incentiveYears: yrs, panelWatts: +A.panel_watts, panelAreaM2: +A.panel_area_m2,
      roofM2PerKw: +A.roof_m2_per_kw, gridCo2Kg: +A.grid_co2_kg, analysisYears: +A.analysis_years, seasonKwhPerKwDay: A.season_kwh_per_kw_day,
      exportShare: A.export_share == null ? 0.9 : +A.export_share,
      incentiveNeedsBattery: A.incentive_needs_battery == null ? true : !!A.incentive_needs_battery,
      loan: { rate: L.rate == null ? 0.06 : +L.rate, years: L.years == null ? 10 : +L.years, graceYears: L.grace_years == null ? 1 : +L.grace_years },
    };
  }
  // Power-cut backup: the loads a home keeps on from a battery (fans, lights, fridge, router, TV), as an average draw in kW.
  // Heavy loads (AC, pump, iron, motors) are left out on purpose: a small battery is not sized for them.
  const ESSENTIAL = /fan|light|bulb|tube|lamp|fridge|refrigerator|router|wi-?fi|tv|television|charger/i;
  const HEAVY = /(^|\W)ac(\W|$)|air ?con|pump|iron|motor|compressor|heater|geyser|oven|cooker/i;
  function essentialLoadKw(list) {
    return r2(list.filter(x => ESSENTIAL.test(x.name || "") && !HEAVY.test(x.name || ""))
      .reduce((s, x) => s + (x.watts * (x.qty || 1) * (x.duty == null ? 1 : x.duty)) / 1000, 0));
  }
  // Hours a full battery keeps those loads on (usable kWh / kW, after a 90% inverter loss).
  const backupHours = (usableKwh, loadKw) => (usableKwh > 0 && loadKw > 0 ? Math.round(((usableKwh * 0.9) / loadKw) * 10) / 10 : 0);

  // Largest size the roof, the sanctioned load (Net Metering Guideline 2025: up to 100%) and the model allow.
  // capKw: the ceiling when nothing else limits it (30 kW by default; the app uses 10 kW for homes).
  // Sizes move in 0.05 kW (50 W) steps from 0.2 kW, so any share of the units can be picked, not just whole 0.5 kW jumps.
  const KW_STEP = 0.05, KW_MIN = 0.2;
  const kwFloor = (x) => Math.floor(x / KW_STEP + 1e-9) * KW_STEP;
  const kwR = (x) => Math.round(x * 100) / 100;
  function solarLimits(a, { roofM2, sanctionedKw, capKw = 30 } = {}) {
    let max = capKw, by = null;
    if (roofM2 > 0) { const r = kwR(kwFloor(roofM2 / a.roofM2PerKw)); if (r < max) { max = r; by = "roof"; } }
    if (sanctionedKw > 0 && kwR(kwFloor(sanctionedKw)) < max) { max = kwR(kwFloor(sanctionedKw)); by = "sanctioned"; }
    return { maxKw: Math.max(KW_MIN, max), limitedBy: by };
  }
  // Smallest size (0.05 kW steps) whose share of the home's own units reaches targetPct; if it never does
  // (self-use without a battery stops at the daytime share), the smallest size that gives the highest share.
  // The share never falls as the size grows, so a binary search over the steps finds it in about 10 runs.
  function kwForShare(targetPct, base, a, table = TARIFFS, maxKw = 30) {
    const n = Math.max(0, Math.floor((maxKw - KW_MIN) / KW_STEP + 1e-9));
    const kwAt = (i) => kwR(KW_MIN + i * KW_STEP);
    const share = (i) => solarDesign({ ...base, kw: kwAt(i) }, a, table).coveragePct;
    const first = (goal) => { let lo = 0, hi = n; while (lo < hi) { const mid = (lo + hi) >> 1; if (share(mid) >= goal) hi = mid; else lo = mid + 1; } return lo; };
    const top = share(n);
    if (top >= targetPct) { const i = first(targetPct); return { kw: kwAt(i), reachable: true, maxShare: top }; }
    return { kw: kwAt(first(top)), reachable: false, maxShare: top };
  }

  // ---------- meter readings (times are epoch ms; months use the runtime's local calendar) ----------
  const DAY_MS = 864e5;
  // readings: [{ kwh, at }] (any order; entries without kwh are ignored).
  // Daily use from the oldest and newest readings within `windowDays`; needs at least half a day between them.
  function usageFromReadings(readings, now = Date.now(), windowDays = 60) {
    const rs = readings.filter(r => r.kwh != null && r.at <= now && r.at >= now - windowDays * DAY_MS).sort((a, b) => a.at - b.at);
    if (rs.length < 2) return { perDay: null, last: rs[rs.length - 1] || null, count: rs.length, spanDays: 0, dropped: false };
    const first = rs[0], last = rs[rs.length - 1], span = (last.at - first.at) / DAY_MS;
    if (span < 0.5) return { perDay: null, last, count: rs.length, spanDays: span, dropped: false };
    const diff = last.kwh - first.kwh;
    if (diff < 0) return { perDay: null, last, count: rs.length, spanDays: span, dropped: true }; // register went down: replaced meter or a misread
    return { perDay: r2(diff / span), last, count: rs.length, spanDays: Math.round(span * 10) / 10, dropped: false };
  }
  // Units used so far this calendar month and the month-end projection, from readings.
  // If a reading exists on or before the 1st, the month-start value is interpolated between the two readings around it;
  // otherwise units so far = daily use x days elapsed (method "pace").
  function monthFromReadings(readings, now = Date.now()) {
    const u = usageFromReadings(readings, now);
    if (u.perDay == null) return null;
    const d = new Date(now), start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const day = (now - start) / DAY_MS;
    const rs = readings.filter(r => r.kwh != null && r.at <= now).sort((a, b) => a.at - b.at);
    const before = [...rs].reverse().find(r => r.at <= start), after = rs.find(r => r.at > start);
    let soFar, method = "pace";
    if (before && after && after.kwh >= before.kwh) {
      const atStart = before.kwh + (after.kwh - before.kwh) * ((start - before.at) / (after.at - before.at));
      soFar = u.last.kwh - atStart; method = "readings";
    } else soFar = u.perDay * day;
    return { perDay: u.perDay, unitsSoFar: r2(Math.max(0, soFar)), day: Math.max(1, Math.ceil(day)), elapsed: Math.round(day * 100) / 100, daysInMonth,
      projected: r2(Math.max(0, soFar) + u.perDay * (daysInMonth - day)), method };
  }
  // Prepaid balance from recharges ({ at, balanceAfter }) and balance readings ({ at, balance }).
  // Spend per day comes from two balance readings with no recharge between them; otherwise from estTkPerDay.
  function prepaidStatus(recharges, balanceReadings, estTkPerDay, now = Date.now()) {
    const ev = [...recharges.map(r => ({ at: r.at, bal: r.balanceAfter, kind: "recharge" })),
                ...balanceReadings.map(r => ({ at: r.at, bal: r.balance, kind: "reading" }))]
      .filter(e => e.bal != null && e.at <= now).sort((a, b) => a.at - b.at);
    if (!ev.length) return null;
    let perDay = estTkPerDay, source = "estimate";
    for (let i = ev.length - 1; i > 0; i--) {
      const a = ev[i - 1], b = ev[i];
      if (b.kind === "recharge") break;
      if (a.kind === "reading" && b.kind === "reading") {
        const days = (b.at - a.at) / DAY_MS;
        if (days >= 0.5 && a.bal > b.bal) { perDay = (a.bal - b.bal) / days; source = "readings"; }
        break;
      }
      if (a.kind === "recharge") break;
    }
    const last = ev[ev.length - 1], since = (now - last.at) / DAY_MS;
    const balance = Math.max(0, last.bal - perDay * since);
    return { balance: r2(balance), perDayTk: r2(perDay), source, daysLeft: perDay > 0 ? Math.floor(balance / perDay) : null, lastAt: last.at, lastKind: last.kind };
  }

  // ---------- weather tips and the evening challenge ----------
  const isAC = a => /(^|\W)AC(\W|$)|air ?con/i.test(a.name || "") || /(^|_)ac(_|$)/.test(a.catalog_id || "");
  const isLight = a => /light|bulb|tube|lamp/i.test(a.name || "");
  const isTV = a => /\btv\b|television/i.test(a.name || "");
  const isFan = a => /fan/i.test(a.name || "") && !isAC(a);
  const isShiftable = a => a.period !== "always" && /pump|wash|iron|rice cooker|motor|compressor|dryer|geyser|heater/i.test(a.name || "");
  const kwhIn = (a, hours) => (a.watts * (a.qty || 1) * Math.min(a.hours || 0, hours) * (a.duty == null ? 1 : a.duty)) / 1000;
  const sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
  const HEAT_DANGER_C = 41; // feels-like temperature; above it we never suggest less cooling

  // w: one forecast day { tmax_c, heat_index_c, rain_mm, rain_prob_pct, humidity_pct, radiation_mj }
  function weatherTips(w, list) {
    if (!w) return [];
    const ac = list.filter(isAC), fans = list.filter(isFan), shift = list.filter(isShiftable);
    const feels = w.heat_index_c ?? w.tmax_c, rain = (w.rain_mm || 0) >= 5 || (w.rain_prob_pct || 0) >= 60;
    const acDay = sum(ac, dailyKwh), acPeak = sum(ac, a => kwhIn(a, 4));
    const tips = [];
    if (feels >= HEAT_DANGER_C) tips.push({ kind: "heat", title: "Dangerous heat today", kwh: 0,
      text: "Keep cooling on, especially for children, elders and anyone unwell. Set the AC to 26 to 27°C, close curtains in the afternoon and drink water." });
    else if (w.tmax_c >= 33 && ac.length) tips.push({ kind: "hot", title: "Hot afternoon: pre-cool before 5 PM", kwh: r2(acPeak * 0.08),
      text: "Cool the room before the evening peak, then hold the AC at 26°C with the curtains closed." });
    if (feels < HEAT_DANGER_C && w.tmax_c < 28 && ac.length) tips.push({ kind: "cool", title: "Cool day: the AC can rest", kwh: r2(acDay),
      text: "It stays below 28°C today. Fans or open windows are enough." });
    else if (rain && ac.length && w.tmax_c < 33) tips.push({ kind: "rain", title: "Rain today: skip the AC", kwh: r2(acDay * 0.3),
      text: "Rain cools the air. Fans on low are enough until the evening." });
    else if (w.tmax_c < 24 && fans.length) tips.push({ kind: "cool", title: "Chilly day: fans on low or off", kwh: r2(sum(fans, dailyKwh) * 0.3), text: "Below 24°C most rooms are comfortable without fans." });
    if ((w.radiation_mj || 0) >= 15 && (w.rain_prob_pct || 0) < 30 && shift.length) tips.push({ kind: "sun", title: "Sunny day: heavy jobs at midday", kwh: r2(sum(shift, dailyKwh)), moved: true,
      text: `Run the ${shift.map(a => a.name.toLowerCase()).slice(0, 2).join(" and ")} at midday instead of the evening peak.` });
    if ((w.humidity_pct || 0) >= 80 && w.tmax_c >= 28 && w.tmax_c < 33 && ac.length && feels < HEAT_DANGER_C) tips.push({ kind: "humid", title: "Humid day: use dry mode", kwh: r2(acDay * 0.1),
      text: "The AC's dry mode with a fan feels cool at a lower power." });
    return tips.slice(0, 2);
  }

  // Actions that move or cut use in the 7 to 11 PM evening peak (IEEFA), from the user's own appliances.
  // tmaxC: the day's high; below 28°C the AC action becomes "keep it off".
  function challengeActions(list, feelsLikeC, tmaxC) {
    const out = [], safe = feelsLikeC == null || feelsLikeC < HEAT_DANGER_C, cool = tmaxC != null && tmaxC < 28;
    list.forEach((a, i) => {
      if (isAC(a) && safe && cool) out.push({ id: `acoff:${i}`, label: `Keep the ${a.name} off tonight (fans are enough)`, kwh: r2(kwhIn(a, 4)) });
      else if (isAC(a) && safe) out.push({ id: `ac:${i}`, label: `Set the ${a.name} 2°C warmer (26°C) from 7 to 11 PM`, kwh: r2(kwhIn(a, 4) * 0.08) });
      else if (isShiftable(a)) out.push({ id: `shift:${i}`, label: `Run the ${a.name.toLowerCase()} after 11 PM`, kwh: r2(dailyKwh(a)) });
      else if (isLight(a)) out.push({ id: `light:${i}`, label: "Switch off lights in empty rooms", kwh: r2(kwhIn(a, 4) * 0.25) });
      else if (isTV(a)) out.push({ id: `tv:${i}`, label: "One hour less TV tonight", kwh: r2((a.watts * (a.qty || 1)) / 1000) });
    });
    out.push({ id: "standby", label: "Unplug chargers and standby devices", kwh: 0.05 });
    // Several meters can give the same action (lights at home and in the shop): show it once with the kWh added up.
    const merged = [];
    for (const a of out) {
      const same = merged.find(m => m.label === a.label);
      if (same) same.kwh = r2(same.kwh + a.kwh); else merged.push(Object.assign({}, a));
    }
    return { safe, actions: merged.filter(a => a.kwh > 0) };
  }
  // A reachable target: the day's target, or 60% of what this home can move if that is less.
  const challengeTarget = (actions, base = 1.2) => Math.max(0.2, Math.min(base, Math.round(sum(actions, a => a.kwh) * 0.6 * 10) / 10));
  // days: ISO dates with an entry that moved energy; counts back from today (or from yesterday if today is not logged yet).
  function streak(days, todayIso) {
    const set = new Set(days), d = new Date(todayIso + "T12:00:00Z");
    if (!set.has(todayIso)) d.setUTCDate(d.getUTCDate() - 1);
    let n = 0;
    while (set.has(d.toISOString().slice(0, 10))) { n++; d.setUTCDate(d.getUTCDate() - 1); }
    return n;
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

  root.Energy = { TARIFFS, tariffsFromRows, daytimeShare, weatherTips, challengeActions, challengeTarget, streak, usageFromReadings, monthFromReadings, prepaidStatus, bill, marginalRate, dailyKwh, totalDailyKwh, monthlyKwh, shares, slabGuard,
    costPerKwh, prepaidDaysLeft, recharge, lowBalance, whatIf, solarPlan, solarDesign, solarCompare, solarAssumptionsFromRow, loanPlan, solarLimits, kwForShare, KW_STEP, KW_MIN, seasonFactors, batterySpec, essentialLoadKw, backupHours, priceBook, solarRecommend, solarCustom, panelLimits, customBatteries, solarRecommendDesign };
  if (typeof module !== "undefined" && module.exports) module.exports = root.Energy;
})(typeof window !== "undefined" ? window : globalThis);
