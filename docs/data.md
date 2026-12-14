# Bill Bachao: the data the app uses

Updated 14 December 2026. Every figure below is in the repository and is used by the live app or its tests.

## Home tariff (BERC order of June 2026, revised 4 June)

| Units in the month | Tk per kWh |
|---|---|
| Lifeline: 0 to 50 (only when the whole month is 50 units or less) | 4.63 |
| 1 to 75 | 5.26 |
| 76 to 200 | 8.50 |
| 201 to 300 | 9.10 |
| 301 to 400 | 9.62 |
| 401 to 600 | 15.01 |
| Above 600 | 17.35 |

Plus a demand charge of Tk 42 per kW of the bill's max demand, meter rent (Tk 10 on Palli Bidyut bills), and 5% VAT on the three. Source of truth in code: `shared/energy.js`. The rows are also in the `tariffs` table, so a rate can be corrected without a new release.

Other categories:

| Category | Rate | Status |
|---|---|---|
| Business (shop) | Tk 15.36 flat, or Tk 18.43 peak and Tk 13.82 off-peak; Tk 90 per kW | From press reports of the same order. Beta. |
| Agriculture (irrigation) | Tk 6.04 | From press reports. Coming soon. |
| Industry | Tk 9.5 and Tk 12 | Placeholder, marked unverified. Coming soon. |

## Real bills used to check the engine

Seven postpaid LT-A home bills from one Palli Bidyut Samity (Manikganj), July to November 2026, shared by a household with consent. Names, account, meter and NID numbers are left out. File: [`tests/fixtures/real-bills-reb-2026.json`](../tests/fixtures/real-bills-reb-2026.json).

| Meter | Month | Units | Max demand kW | Energy Tk | Demand Tk | Rent Tk | VAT Tk | Total Tk |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| A | Jul 2026 | 5 | 2 | 23 | 84 | 10 | 6 | 123 |
| A | Sep 2026 | 495 | 6 | 4,755 | 252 | 10 | 251 | 5,268 |
| A | Nov 2026 | 235 | 2 | 1,776 | 84 | 10 | 93 | 1,963 |
| B | Jul 2026 | 195 | 2 | 1,415 | 84 | 10 | 75 | 1,584 |
| C | Jul 2026 | 65 | 1 | 342 | 42 | 10 | 20 | 414 |
| D | Jul 2026 | 0 | 2 | 0 | 84 | 10 | 5 | 99 |
| E | Jul 2026 | 80 | 2 | 437 | 84 | 10 | 27 | 558 |

The engine reproduces every line of all seven bills to the taka. The test is in `tests/energy.test.js`. Bills from DPDC, DESCO, NESCO and prepaid meters are not checked yet.

## Solar price book (seller listings checked 13 December 2026)

Only in-stock, complete, compatible listings count, and the cheapest per product is used. These are not installer quotes. File: [`data/solar-prices/book.json`](../data/solar-prices/book.json), raw listings in `listings-2026-12-13.json`, loaded into the `solar_prices` table.

| Part | Size | Price Tk | Seller |
|---|---|---:|---|
| Lead-acid battery, 12 V | 2.4 kWh | 26,000 | BDStall |
| Lead-acid bank, 24 V | 4.8 kWh (2 units) | 52,000 | BDStall |
| Lead-acid bank, 48 V | 9.6 kWh (4 units) | 104,000 | BDStall |
| Lead-acid bank, 48 V | 19.2 kWh (8 units) | 208,000 | BDStall |
| Lithium (LiFePO4), 24 V | 2.56 kWh | 45,000 | Solar24 |
| Lithium (LiFePO4), 48 V | 5.12 kWh | 85,000 | Solar24 |
| Lithium (LiFePO4), 48 V | 10.24 kWh | 165,000 | GP Tech BD |
| Lithium (LiFePO4), 48 V | 16.07 kWh | 230,000 | Solar24 |
| Inverter, 12 V | 1.6 kW | 19,500 | Solaric Watt |
| Inverter, 24 V | 3.2 kW | 26,500 | Solaric Watt |
| Inverter, 48 V | 6 kW | 64,000 | Solaric Watt |
| Panel | 620 W | 12,617 | GP Tech BD |

The book also lists 625, 720 and 730 W panels; the app uses the 620 W panel.

Other solar costs in the engine:

- Frames, cables and protection: Tk 3,000 + Tk 4,000 per kW of panels (an estimate that still needs checking).
- Installation: 4% of the equipment up to Tk 150,000, rising to 5% at Tk 400,000.

## Solar sizing rule

- The need is a daily figure in kWh (monthly units × 12 ÷ 365):
  - **Cover all my units:** all daily units.
  - **Cover my daytime use:** daytime units. The share comes from each appliance's time of day.
  - **Start small:** 25% of daily units.
- The lead-acid bank is the most 2.4 kWh units that do not exceed the need, built from the largest packs first (8 kWh a day gives 4.8 + 2.4). A need under 2.4 kWh gets one unit.
- One 620 W panel per 2.4 kWh unit.
- The inverter has the voltage of the bank's largest pack. More inverters are added if the panels need them.
- **Custom size:** any of the 4 lead-acid or 4 lithium batteries, with 1 to 6 panels. Lithium is offered only here.

## Tonight's challenge

- Tips are built from the meter's own appliances for 7 to 11 PM.
- Units used less (lights off, less TV, AC off on a cool day, standby off) count toward the goal. They come off that meter's month: the daily estimate, kWh a month, evening share and bill all follow.
- Use moved after 11 PM lowers the evening share only. Home rates are the same at every hour, so it does not change a home bill.
- In dangerous heat (feels like 41 °C or more) no tip asks for less cooling.

## Other data

| Data | Detail |
|---|---|
| Weather | Open-Meteo forecast for the user's upazila, cached 3 hours (`weather_cache`). |
| Evening peak, 7 to 11 PM | From IEEFA, in the knowledge base. |
| Appliance catalog | Typical watts, hours and duty in `appliance_catalog`; users can change them. |
| Knowledge base | 5 documents in `knowledge/`, 28 chunks, 18 entities, 21 relations. Hybrid search found the right chunk in the top 3 for 15 of 15 test questions ([`rag/eval_results.json`](../rag/eval_results.json)). |
| Meter reading | Tested on 2 real meter photos and 1 DPDC bill. |
| Daily limits | Agent 60 questions per user and 2,000 overall; meter photos 20 per network address and 300 overall; voice 120 per user and 3,000 overall; password recovery 10 tries per network a day. |
| Tests | 80 JavaScript and 25 Python tests pass. |
