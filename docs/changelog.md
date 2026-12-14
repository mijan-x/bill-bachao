# Bill Bachao: changelog

The live app is at <https://bill-bachao-navy.vercel.app>. Dates are when the change reached the `main` branch.

## 14 December 2026

**Dashboard**
- One slab line per meter: the rate you pay now, the next slab's rate, where it starts and the units left (for example "Now Tk 9.62/kWh · Tk 15.01 after 400 kWh (69 left)").
- Layout: two columns from 1240 px wide; one column below that, with the two "where it goes" cards side by side on tablets. "Add another meter" sits under the weather card.
- Fewer lines: the separate "Tonight: …" notes and the estimate hint were removed.

**Tonight's challenge**
- Units used less come off the month's estimate. The daily estimate, kWh a month, evening share and taka now all follow the same adjusted month.
- The goal and the "kWh saved this month" box count only units used less, the ones that change the bill. Use moved after 11 PM lowers the evening share only.
- The progress bar updates as tips are ticked. The "−x kWh" pills and the points box were removed.

**Go solar**
- New sizing: the lead-acid bank is built in 2.4 kWh units from the daily need, with one 620 W panel per unit and an inverter at the battery's voltage. Start small is 25% of daily use, with a 2.4 kWh minimum.
- Custom size: 4 lead-acid and 4 lithium batteries, with 1 to 6 panels.
- Installation is about 4% of the equipment, rising to 5% for large systems. The energy agent's solar answers follow the same rules.

**Account**
- Profile header, My meters with Read and Edit, and settings rows for password, recovery code and Delete my data.
- Changing the password asks for the current password. Delete my data asks for the username, then the password.
- The sidebar's profile row and privacy note open the Account page.

**Bills**
- Each meter stores its max demand and meter rent from the bill. The engine reproduces 7 real Palli Bidyut bills to the taka.
- Bill-photo reading was tried and removed. Only meter photos are read, and a new reading shows the kWh used since the previous one.

**Voice**
- Spoken answers start sooner: the first short sentence is fetched first, then two chunks ahead.

**Docs**
- README screenshots retaken from the current app, real limitations and plans, architecture of the live system, this changelog and [`data.md`](data.md).

## 13 December 2026

- Go solar: battery-backed options priced from a Bangladesh seller price book (listings checked 13 Dec), installation 4%, simpler cards. Payback, cash flow and the no-battery choices were removed.
- Home bill notes when the demand charge or meter rent is not included.
- Voice: the natural server voice is tried first; the device voice takes over for 10 minutes after a failure.

## 12 December 2026

- Households first: shops are beta, industry and agriculture coming soon. Every bill says it is an estimate, with the rate source and date. "Could save" wording.
- Home tariff fixed after BERC's 4 June 2026 revision: lifeline stays Tk 4.63, the first 75 units Tk 5.26.
- Answers read aloud with Gemini text-to-speech (natural Bangla), device voice as fallback.
- README redesigned.

## 11 December 2026

- BERC June 2026 rates for home, business and irrigation; demand charges.
- Recovery codes (sign-up, account, forgot password) and Delete my data.
- Demo household button for judges, with no password.

## 9 December 2026

- Qwen 3.8 27B on Cerebras for the agent and meter photo reading; Gemini only as backup.
- Voice input with automatic Bangla, English and Banglish detection.

## 8 December 2026

- Version 2 built: calculation engine, database with row level security, accounts, meter setup, dashboard, Read my meter, prepaid balance, weather tips, tonight's challenge, Go solar and the energy agent with tool calling.
- Bangla/English and light/dark switches on every page; phone, tablet and desktop layouts.

## November 2026

- First prototype: FastAPI backend, a GitHub Pages demo with a simulated household, MCP server and the RAG coach. Kept in the repo for reference.
