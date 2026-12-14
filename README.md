<div align="center">

<img src="docs/assets/banner.svg" alt="Bill Bachao banner: Save electricity. Save money. Shape a smarter grid." width="100%">

# Bill Bachao &nbsp;·&nbsp; বিল বাঁচাও

**Save Electricity. Save Money. Shape a Smarter Grid.**

An AI energy assistant for electricity users in Bangladesh. It reads your meter from a photo, estimates your bill, and shows how to cut it and how to move use out of the 7 to 11 PM grid peak, in Bangla, English and Banglish.

<br>

[![Live demo](https://img.shields.io/badge/Live%20demo-bill--bachao--navy.vercel.app-2ee67a?style=for-the-badge&labelColor=0a1226)](https://bill-bachao-navy.vercel.app)

![Finalist](https://img.shields.io/badge/International%20AI%20Builders%20Congress%202026-Finalist-2ee67a?labelColor=0a1226)
![Track](https://img.shields.io/badge/Track-ClimateSphere%20AI%20%C2%B7%20Energy%20Brain-5fd7ee?labelColor=0a1226)
![Team](https://img.shields.io/badge/Team-JU__Segfault-5fd7ee?labelColor=0a1226)
![Tests](https://img.shields.io/badge/tests-80%20JS%20%2B%2025%20Python%20passing-2ee67a?labelColor=0a1226)

[Live app](https://bill-bachao-navy.vercel.app) &nbsp;|&nbsp; [Features](#key-features) &nbsp;|&nbsp; [Screenshots](#product-showcase) &nbsp;|&nbsp; [Architecture](#system-architecture) &nbsp;|&nbsp; [AI engineering](#ai-engineering) &nbsp;|&nbsp; [Real vs estimated](#real-vs-estimated-data) &nbsp;|&nbsp; [Run it](#getting-started) &nbsp;|&nbsp; [Data](docs/data.md) &nbsp;|&nbsp; [Changelog](docs/changelog.md) &nbsp;|&nbsp; [Team](#team-ju_segfault)

</div>

<br>

> **Try it without signing up:** open the live app and tap **Open a demo household** on the sign-up screen. You get a filled-in home with eight weeks of readings. Or sign up with just a username and password (no phone number, no email).

---

## Hackathon recognition

<table>
<tr>
<td width="50%">

**International AI Builders Congress 2026**<br>
Organised by CloudCamp BD with DIU

</td>
<td width="50%">

**Track:** ClimateSphere AI · Energy Brain<br>
**Result:** Finalist<br>
**Team:** JU_Segfault, Jahangirnagar University

</td>
</tr>
</table>

---

## The problem

Households are the first users this project is built for, and for them electricity is a monthly surprise.

- **The bill is progressive.** Home units are charged in slabs. Under the June 2026 tariff the rate climbs from Tk 4.63 for the first 50 units (lifeline) to Tk 15.01 for units 401 to 600 and Tk 17.35 above that, plus 5% VAT. Crossing a slab late in the month quietly raises the price of every unit after it.
- **Few people can see their use.** The meter shows a number; it does not say which appliance causes it, what this month will cost, or how close the next slab is.
- **The evening peak strains the grid.** Demand peaks between 7 and 11 PM, when lights, fans, TVs and cooling run together. Moving flexible use out of those hours helps the household and the grid.
- **Advice is generic or missing.** Most energy tips ignore the user's own appliances, local weather and the real tariff, and some (such as "switch the AC off") are unsafe in dangerous heat.

## Our solution

Bill Bachao turns the meter and the household's own appliances into a plan.

| You want to | Bill Bachao |
|---|---|
| Understand your use | Dashboard of this month's projected bill, slab position, and which appliances use the most |
| Estimate and cut your bill | Bill breakdown (energy, VAT, demand charge), a "what if I run the AC one hour less" calculator, and ranked saving ideas |
| Skip typing numbers | Photo of the meter becomes the reading (kWh, or the prepaid balance) |
| See what you used | A new meter photo a few days later shows the kWh used since the last reading and the daily average |
| Avoid the peak | A nightly 7 to 11 PM challenge built from your own appliances. The goal counts units used less, and those come off that meter's kWh a month, daily estimate and bill. Use moved after 11 PM eases the peak and lowers the evening share, but not a home bill (home rates are the same at every hour) |
| Decide with the weather | Forecast for your upazila turned into appliance tips, with a heat-safety rule |
| Explore solar | Four battery-backed choices (cover all my units, cover my daytime use, start small, or a custom size from 4 lead-acid and 4 lithium batteries), priced from in-stock listings on Bangladesh seller sites, with the energy it makes a day and the monthly saving. The lead-acid bank is the most 2.4 kWh units that fit the need, with one 620 W panel per unit and an inverter at the battery's voltage; lithium is only in the custom size |
| Ask in your own words | Energy agent in Bangla, English or Banglish, typed or spoken |

**Scope, in order of priority:** homes first. Shops are in **beta**. Industry and agriculture are shown as **coming soon** and give only rough estimates. See [Real vs estimated data](#real-vs-estimated-data).

---

## Key features

<table>
<tr>
<td width="33%" valign="top">

**1. Intelligent energy dashboard**<br>
Projected bill, units used so far, appliance breakdown and the easiest saving. One line shows the rate you pay now, the next slab's rate, where it starts and how many units are left. Daily estimate, monthly units, evening share and taka all come from the same month.

</td>
<td width="33%" valign="top">

**2. AI meter reading (OCR)**<br>
Photo of a meter becomes a checked reading. A later photo shows the kWh used since the last one. The photo is not stored. Measured readings replace appliance estimates.

</td>
<td width="33%" valign="top">

**3. Bill prediction**<br>
Tariff-exact bill from tested code: energy, 5% VAT, demand charge, for the meter's category.

</td>
</tr>
<tr>
<td valign="top">

**4. Appliance analysis**<br>
Catalog of appliances with watts and hours a day (editable). Shows the share of each, and what-if changes in kWh and taka.

</td>
<td valign="top">

**5. Weather-aware tips**<br>
Open-Meteo forecast for your upazila, cached for 3 hours. In dangerous heat (feels like 41 °C or more) it never suggests less cooling.

</td>
<td valign="top">

**6. Peak-hour challenges**<br>
Actions from your own appliances for 7 to 11 PM. The goal and the "kWh saved this month" box count only units used less, the ones that change the bill and the dashboard's kWh a month, daily estimate and taka. Use moved after 11 PM lowers the evening share only. Tonight's streak is kept.

</td>
</tr>
<tr>
<td valign="top">

**7. Solar calculator**<br>
Three ready choices (cover all my units, daytime use, start small) plus a custom size (pick one of 4 lead-acid or 4 lithium batteries and 1 to 6 panels; the inverter is matched to the battery), each with a battery: shows the cost of each part, installation at about 4% of the equipment (up to 5% for large systems), and the kWh it can make a day. Priced from a refreshable price book of Bangladesh seller listings.

</td>
<td valign="top">

**8. Multilingual energy agent**<br>
Chat in Bangla, English or Banglish. It calls the same engine the dashboard uses, so its taka and kWh figures match the app.

</td>
<td valign="top">

**9. Prepaid balance monitoring**<br>
Balance and days left from balance readings and recharges, with a low-balance warning under 5 days.

</td>
</tr>
<tr>
<td valign="top">

**10. Bangla and English interface**<br>
One switch changes the whole app, numbers and dates included. Light and dark theme. Phone, tablet and desktop layouts: two columns from 1240 px wide, one column below that, with the two "where it goes" cards side by side on tablets.

</td>
<td valign="top">

**Account and privacy**<br>
Username and password only. One-time recovery codes. Changing the password and "Delete my data" (which removes everything) both ask for your password first. The profile row and privacy note in the sidebar open the Account page.

</td>
<td valign="top">

**Voice**<br>
Speak your question (automatic Bangla or English detection). Answers are read aloud with Gemini's natural voice (device voice as fallback).

</td>
</tr>
</table>

---

## Product showcase

| Dashboard | Go solar | Energy agent (Bangla) |
|:--:|:--:|:--:|
| <img src="docs/screenshots/desktop-dashboard.jpg" alt="Desktop dashboard with projected bill and appliance breakdown"> | <img src="docs/screenshots/desktop-solar.jpg" alt="Solar calculator"> | <img src="docs/screenshots/desktop-agent-bangla.jpg" alt="Energy agent answering in Bangla"> |
| Projected bill, current and next slab rate, appliance share | Battery bank, panels, inverter and the cost of each part | Bangla answer from the user's own meter data |

| Read my meter | Weather and tonight's challenge |
|:--:|:--:|
| <img src="docs/screenshots/desktop-read-meter.jpg" alt="Meter photo reading screen"> | <img src="docs/screenshots/desktop-weather-challenge.jpg" alt="Weather tips and tonight's peak-hour challenge"> |
| Photo or typed numbers become a checked reading | Forecast tips and the 7 to 11 PM challenge (goal in units used less) |

| Phone: dashboard | Phone: prepaid meter | Phone: agent |
|:--:|:--:|:--:|
| <img src="docs/screenshots/phone-dashboard.jpg" alt="Phone dashboard in Bangla" width="240"> | <img src="docs/screenshots/phone-prepaid.jpg" alt="Prepaid meter on a phone" width="240"> | <img src="docs/screenshots/phone-agent.jpg" alt="Energy agent on a phone" width="240"> |

<sub>Dashboard, Go solar, Read my meter, weather and challenge, and both phone dashboards were captured on 14 December 2026 from the current code with a test household (Belkuchi, Sirajganj). The two energy agent screenshots are from 8 December 2026 and show a real answer from the live agent. A walkthrough is in [`docs/demo-script.md`](docs/demo-script.md).</sub>

---

## How it works

```mermaid
flowchart LR
  A([Create account]) --> B[Add meters]
  B --> C[Pick appliances<br/>watts and hours]
  C --> D{Reading}
  D -- photo --> E[AI reads the meter]
  D -- typed --> F[Enter the numbers]
  E --> G[Dashboard<br/>projected bill and slab]
  F --> G
  G --> H[Saving ideas and<br/>weather tips]
  H --> I[Tonight's 7 to 11 PM<br/>challenge]
  G --> J[Go solar<br/>3 battery-backed options<br/>+ custom size]
  G --> K[Ask the energy agent<br/>Bangla, English, Banglish]
```

1. **Create an account** with a username and password. A recovery code is shown once.
2. **Add meters**: home (main use), shop (beta). Prepaid or postpaid.
3. **Configure appliances** from the catalog, with hours a day.
4. **Upload a meter photo or type the reading.** Two readings a few days apart give measured daily use.
5. **See consumption and the bill estimate**, with the rate you pay now, the next slab's rate and how many units are left before it.
6. **Get personal recommendations**: the easiest saving, weather tips, what-if.
7. **Join tonight's peak-hour challenge.** Units you use less come straight off the month's estimate and bill.
8. **Explore solar**: pick cover all, daytime, start small or a custom size; every system includes a battery.

---

## System architecture

```mermaid
flowchart TB
  subgraph Client["Browser (Vercel, static site, no build step)"]
    UI["web/app<br/>HTML, CSS, JS<br/>Bangla and English"]
    ENG1["energy.js<br/>calculation engine"]
  end

  subgraph SB["Supabase (Singapore)"]
    AUTH["Auth<br/>anonymous session upgraded to username login"]
    DB[("Postgres<br/>row level security on every table")]
    subgraph FN["Edge Functions"]
      ACC["account<br/>register, recover, delete"]
      AG["agent<br/>tool calling"]
      OCR["ocr-meter<br/>meter photo to JSON"]
      SPK["speak<br/>Gemini voice"]
      TR["transcribe<br/>speech to text"]
      WX["weather"]
      EMB["embed-chunks"]
    end
    ENG2["energy.js<br/>identical copy"]
    RAG[("rag_chunks<br/>hybrid search<br/>keywords + gte-small")]
  end

  subgraph EXT["External providers"]
    CER["Cerebras<br/>Qwen 3.8 27B"]
    GEM["Google Gemini<br/>3.5 Transcribe and backup models"]
    OM["Open-Meteo<br/>forecast and geocoding"]
  end

  UI --> ENG1
  UI --> AUTH
  UI -->|"user token, RLS applies"| DB
  UI --> ACC
  UI --> AG
  UI --> OCR
  UI --> SPK
  UI --> TR
  UI --> WX
  ACC --> AUTH
  AG --> ENG2
  AG -->|"user's own token"| DB
  AG --> RAG
  AG --> CER
  AG -. "only if Qwen fails" .-> GEM
  OCR --> CER
  SPK --> GEM
  OCR -. "only if Qwen fails" .-> GEM
  TR --> GEM
  WX --> OM
  WX --> DB
  EMB --> RAG

  DEV["Device voice and browser speech recognition<br/>fallbacks"]
  UI -. "if Gemini voice fails" .-> DEV
```

**What is live and what is not**

| Component | Status |
|---|---|
| Web app, `account`, `agent`, `ocr-meter`, `transcribe`, `speak`, `weather`, `embed-chunks` Edge Functions | Live |
| Postgres with row level security, anonymous-to-username auth | Live |
| RAG knowledge base (hybrid search) | Live, used by the agent's `search_knowledge` tool |
| `speak` Edge Function (Gemini 3.1 Flash TTS) | Live: reads answers aloud in Bangla and English; the app falls back to the device voice if it fails |
| First prototype (`web/`, `api/`, `mcp/`, `coach` function, `local/redactor.py`) | **Historical**, kept in the repo, not used by the live app |

---

## AI engineering

> ### The AI reads and explains; deterministic code calculates every taka and kWh.
>
> The language model never does the maths. Every bill, saving, payback and balance comes from one tested engine, `shared/energy.js`. The model only decides which tool to call and explains the result.

**How the engine keeps the model honest**

- The agent has **eight tools** (`get_overview`, `estimate_bill`, `what_if`, `saving_ideas`, `solar_plan`, `weather`, `tonight_challenge`, `search_knowledge`). Each one runs engine code on the user's own data and returns figures.
- The system prompt tells the model to state only figures a tool returned, to say "could save" instead of "will save", to say when rates are not verified, and to say plainly when the tools cannot support an answer.
- The dashboard and the agent call the **same** engine file. A test fails if the three copies (`shared/`, `web/app/`, `supabase/functions/agent/`) differ.

**Agent and tool calling.** `supabase/functions/agent/` runs Qwen 3.8 27B on Cerebras (`qwen-3.8-27b`, low reasoning effort) through an OpenAI-compatible chat API. Gemini (`gemini-3.5-flash-lite`) takes over only if Qwen fails. Data is read with the user's own token, so row level security limits it to that user's rows. Chat is not stored.

**Meter image recognition.** `ocr-meter` sends the photo to Qwen 3.8 27B (vision) and asks for strict JSON: the kWh register, or the prepaid balance. The photo is never stored; only its SHA-256 is returned for duplicate checks. Gemini is the backup.

**RAG knowledge retrieval.** Five documents in [`knowledge/`](knowledge) (tariff, peak hours, cooling, safety, app FAQ) are split by `##` section into 28 chunks, each with a one-line context. Search is hybrid: full-text plus `gte-small` embeddings (384 dimensions, built into Supabase Edge Functions), fused with reciprocal rank fusion (k = 60), with a small knowledge graph (18 entities, 21 relations) and a safety boost for chunks tied to a named risk. On our own 15-question test set the right chunk was in the top 3 for 15 of 15 questions (small set written by the team; see [`rag/eval_results.json`](rag/eval_results.json)).

**Multilingual interaction.** The agent answers in Bangla when the question is in Bangla script or Banglish (Bangla in English letters), and in English when it is in English. Speech is transcribed by Gemini 3.5 Transcribe with automatic language detection (Gemini Flash-Lite as backup); if that fails, the browser's own speech recognition is used.

**Fallback behaviour.** Qwen first, Gemini on failure. The agent waits and retries once on a per-minute rate limit. If the written answer is not available, the first-prototype coach shows ranked sources only.

**Privacy and safety in the AI path.** Meter photos and voice recordings are not stored. The agent only sees the signed-in user's data. The heat-safety rule is in code, not only in the prompt: in dangerous heat the engine never produces a "use less cooling" tip or challenge action.

---

## Technology stack

| Category | Used in the live app |
|---|---|
| Frontend | Plain HTML, CSS and JavaScript (ES modules, no build step), `@supabase/supabase-js` v2 from jsDelivr |
| Backend | Supabase Edge Functions (Deno, TypeScript) |
| Database | Supabase Postgres (Singapore), row level security, `pgvector` embeddings, full-text search |
| AI / LLM | Qwen 3.8 27B on Cerebras; Google Gemini as backup |
| Speech | Gemini 3.5 Transcribe (input); Gemini 3.1 Flash TTS (output), device voice as fallback |
| OCR / vision | Qwen 3.8 27B vision (Gemini backup) |
| Weather | Open-Meteo forecast and geocoding |
| Knowledge retrieval | Hybrid search (full-text + `gte-small` embeddings), reciprocal rank fusion, small knowledge graph |
| Testing | Node's built-in test runner (JavaScript), pytest (Python) |
| Hosting | Vercel (static, root directory `web/app`, security headers and CSP in `vercel.json`); Supabase |

---

## Accuracy, privacy and security

**Implemented**

| Area | What we do |
|---|---|
| Deterministic tariffs | One engine computes every bill. Tariff rows load from the `tariffs` table, so rates can be corrected without a new release. |
| Row level security | On every table. A user can only reach their own rows. |
| User-specific access | The agent reads with the user's token, not a service key. |
| Key protection | The browser holds only the Supabase publishable key. Model keys and the service role key are Supabase secrets, never in the repo. `.env` is git-ignored. |
| Meter photos | Not stored. Only a hash is returned. |
| Voice recordings | Not stored. Signed-in users only. |
| Accounts | No email or phone. Recovery codes are stored only as a SHA-256 hash in a table browsers cannot read. "Delete my data" removes the login and all rows. Changing the password and deleting data ask for the current password, checked by signing in again with it. |
| AI response limits | The agent may state only tool figures, uses "could save", and flags unverified rates. |
| Rate limiting | Daily limits through a database function: agent 60 questions per user and 2,000 overall; meter photos 20 per network address and 300 overall; voice 120 per user and 3,000 overall; password recovery 10 tries per network a day. |
| Browser headers | Content security policy, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (camera and microphone for this site only). |

**Not done yet**

- No CAPTCHA on anonymous sign-in; the daily limits cap abuse for now.
- Leaked-password protection is a Supabase dashboard setting that is not turned on yet.
- The password check before changing it or deleting data runs in the browser. It is not repeated on the server yet, so someone who already holds a login session and calls the account service directly could skip it.
- No independent security audit.

---

## Real vs estimated data

Every figure in the app is an **estimate, not your official bill**. The app says so next to each bill and shows the BERC order date the rates follow. The full rate table, the 7 real bills line by line and the solar price book are in [`docs/data.md`](docs/data.md).

| Part | Status |
|---|---|
| Home tariff (lifeline Tk 4.63 for the first 50 units, first slab Tk 5.26 to 75 units, then Tk 8.50, 9.10, 9.62, 15.01 and 17.35; 5% VAT) | **Checked against 7 real bills.** Postpaid LT-A home bills from one Palli Bidyut Samity (Manikganj), July to November 2026, 5 meters, 0 to 495 units, Tk 99 to Tk 5,268: the energy charge, demand charge, meter rent, VAT and total match **to the taka** on every bill ([`tests/fixtures/real-bills-reb-2026.json`](tests/fixtures/real-bills-reb-2026.json), pinned in `tests/energy.test.js`). Not yet checked against DPDC, DESCO, NESCO or prepaid bills. |
| Business (shop) tariff: Tk 15.36 flat, or Tk 18.43 peak and Tk 13.82 off-peak | Sourced from press reports of the same order. Offered as **beta**. |
| Agriculture (irrigation) tariff: Tk 6.04 | Sourced from press reports; shown as **coming soon**, rough estimate only. |
| Industry tariff | **Placeholder** (Tk 9.5 and Tk 12 in code), marked unverified. Published sources disagree on the small-industry rate. Shown as coming soon. |
| Demand charge and meter rent | Home: Tk 42 per kW of the bill's **max demand** (সর্বোচ্চ চাহিদা; 2 kW on bills with a 1.67 to 1.86 kW sanctioned load, 1 kW for 0.60 kW), and **Tk 10 meter rent** on these Palli Bidyut bills, both confirmed by the 7 real bills. Each meter now stores its max demand and meter rent (typed in from the bill); when they are unknown the estimate leaves them out and says so. Shop (Tk 90 per kW) is from a published tariff list. |
| Evening peak 7 to 11 PM | From IEEFA, in the knowledge base |
| Solar: sun hours (about 4.5 kWh/m² a day) | Sourced |
| Solar: battery, inverter and panel prices | **Seller listings checked 13 Dec 2026** (Solar24, GP Tech BD, Solaric Watt, BDStall; IPS Bazar BD and BD Solar Energy compared). Only in-stock, complete, compatible listings count; the cheapest per product is used. The 4.8, 9.6 and 19.2 kWh lead-acid banks are 2, 4 and 8 of the listed 12 V 200 Ah tubular battery at its price each (the price script keeps them in step). Stored with seller, URL and date in `solar_prices` (`data/solar-prices/`). **Not installer quotes.** |
| Solar: frames, cables and protection (Tk 3,000 + Tk 4,000 per kW) | **Estimate, needs verification.** |
| Solar: installation | About 4% of the equipment subtotal for lower totals, rising to 5% from Tk 400,000 (base share configurable between 3% and 5%). |
| Solar sizing | Project rule, not an engineering formula. The need is a daily figure in kWh: all daily units (cover all), daytime units (daytime; the share comes from the appliance times of day), or 25% of daily units (start small). The lead-acid bank is the most 2.4 kWh units that do not exceed the need, built from the largest packs first (8 kWh a day gives 4.8 + 2.4); a need under 2.4 gets one unit. Panels (620 W): one per 2.4 kWh unit. The inverter has the voltage of the bank's largest pack. Lithium is offered in Custom only. |
| Solar: Tk 10.50 export price and solar loan | Kept in the engine, but **not counted in the app's options**: they use off-grid hybrid inverters (self-use with a battery), which do not export. |
| Home bill formula | Energy at the slab rates (rounded to the taka) + Tk 42 × max-demand kW + meter rent + 5% VAT on those three (rounded). Matches the 7 real bills above and six sample bills of a third-party calculator. |
| Weather | Real forecast data from Open-Meteo, cached 3 hours. |
| Meter OCR | Tested on **2 photos of real meters and 1 DPDC bill**. A small test: more meters, lighting and angles are still to be tested. |
| Energy agent | Tested in English and Bangla against hand-checked engine figures. Not a large evaluation. |
| Appliance watts and hours | Typical catalog values; users can change them. |

---

## Getting started

**Prerequisites:** Node.js (the tests use its built-in test runner; developed on Node 22), Python 3 (developed on 3.13), Git. For your own backend: a Supabase project and the Supabase CLI.

```bash
git clone https://github.com/mijan-x/bill-bachao.git
cd bill-bachao

# Run the web app locally. It talks to the live Supabase project from web/app/config.js.
npx serve web/app
```

**Tests**

```bash
node --test tests/logic.test.js tests/energy.test.js     # 80 JavaScript tests

python -m venv .venv && source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r api/requirements.txt -r mcp/requirements.txt pytest
pytest -q                                                # 25 Python tests
```

**Refresh solar prices**

```bash
# Hand-reviewed listings (or the output of scripts/prices/fetch_woocommerce.py) -> new price book + SQL
python scripts/prices/prices.py --book data/solar-prices/book.json \
  --listings data/solar-prices/listings-2026-12-13.json --write --sql /tmp/prices.sql
```

A price changes only when a complete, in-stock, compatible listing is cheaper; a price that cannot be verified is kept and marked `needs_verification`. The fetcher checks `robots.txt` and waits 2 seconds between requests.

**Use your own Supabase project (optional)**

1. Apply the files in [`supabase/migrations/`](supabase/migrations) in date order. They create the tables, row level security, tariffs, solar assumptions and the quota function. Load the knowledge base with [`rag/load.sql`](rag/load.sql), then call the `embed-chunks` function to fill the embeddings.
2. Put your project URL and publishable key in `web/app/config.js` (`SUPABASE_URL`, `SUPABASE_KEY`). Never put a service role key in the browser.
3. Set the secrets the functions read: `CEREBRAS_API_KEY` and `GEMINI_API_KEY`. Optional overrides: `QWEN_MODEL`, `GEMINI_MODEL`, `TRANSCRIBE_MODEL`, `TTS_MODEL`, `TTS_VOICE`. `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions by Supabase.
4. Deploy each function in [`supabase/functions/`](supabase/functions) (for example `supabase functions deploy agent`). The `agent` function requires a signed-in user; `account` is public by design.
5. Serve or deploy `web/app`.

[`.env.example`](.env.example) lists the variables for the first prototype's Python API (`GEMINI_API_KEY`, `GEMINI_MODEL`, Supabase keys, `ALLOWED_ORIGINS`, `REDACTOR_URL`, `REDACTOR_API_KEY`, `OLLAMA_URL`). Copy it to `.env`; never commit `.env`.

---

## Testing

| Suite | Command | What it checks |
|---|---|---|
| Engine, `tests/energy.test.js` | `node --test tests/energy.test.js` | Home, business and agriculture bills; slab guard; prepaid balance and days left; what-if; readings to daily use and month projection; weather tips and the heat-safety rule; challenge actions and streak; the solar model: the lead-acid bank in 2.4 kWh units (for example 8 kWh gives 4.8 + 2.4), the daytime and 25% needs with the 2.4 kWh minimum, one panel per unit, the inverter's voltage, installation 4% rising to 5%, missing prices, and Custom's 4 lead-acid and 4 lithium batteries with 1 to 6 panels; tariff rows from the database; and that the engine copies in `web/app/` and `supabase/functions/agent/` are identical to `shared/energy.js`. |
| Prototype logic, `tests/logic.test.js` | `node --test tests/logic.test.js` | Home tariff slabs, VAT and demand charge, the first prototype's twin and its safety rules (for example no challenge in dangerous heat), and that Python and JavaScript agree (412 units gives Tk 3,684.58). |
| Python, `tests/test_*.py` | `pytest -q` | The first prototype's tariff, twin and Slab Guard maths, its FastAPI endpoints (including the refusal to guess a meter reading without a key), its MCP server, and the solar price-book rules (cheaper compatible in-stock listings only; unverifiable prices kept and flagged; lead-acid banks follow their unit battery). |

Current result: **80 JavaScript and 25 Python tests pass.** There are no automated end-to-end browser tests; the live app was checked by hand and with scripted sessions.

---

## Limitations and roadmap

**Current limitations**

- **Estimates, not official bills.** The home formula matches 7 real Palli Bidyut bills to the taka. Bills from DPDC, DESCO, NESCO and prepaid meters are not checked yet.
- **Appliance-based figures until there are readings.** A meter with fewer than two readings is estimated from the watts and hours the user enters. The challenge's "kWh saved" is also worked out from appliances, not measured by the meter.
- **Solar is a guide, not a quote.** Prices are seller listings, not installer quotes. The frames, cables and protection cost is an unverified estimate, and the sizing is a project rule, not an engineering design.
- **Homes first.** Shops are in beta. Industry and agriculture are coming soon, and the industry tariff is a placeholder.
- **Meter reading is lightly tested.** It was tested on 2 real meter photos and 1 DPDC bill. Each reading is checked only by the model and a sanity check, so a wrong reading can still happen.
- **Read-aloud depends on a free quota.** When Gemini's free voice quota runs out, the app uses the device voice, which may be missing or robotic for Bangla.
- **Security gaps.** There is no CAPTCHA on anonymous sign-in, and leaked-password protection is off. The password check before changing the password or deleting data runs in the browser only.
- **Third-party AI.** The models (Qwen on Cerebras, Gemini) can fail or change.
- **No automated end-to-end browser tests.** The live app was checked by hand and with scripted sessions.

**Planned**

- Check DPDC, DESCO, NESCO and prepaid bills against the engine the same way, to the taka.
- Verify demand charges and the industry tariff against the BERC order.
- Test meter reading on more meters, lighting and angles.
- Add a CAPTCHA, turn on leaked-password protection, and repeat the password check on the server.
- Add shop, industry and farm features after households are solid.

<details>
<summary><b>First prototype (November 2026), kept in the repo</b></summary>

Not used by the live app. Live prototype: <https://mijan-x.github.io/bill-bachao/> (simulated household).

| Path | What it does |
|---|---|
| `web/` | Prototype on GitHub Pages: simulated household "Rina", Slab Guard, home twin, Ask the coach |
| `api/` | FastAPI: tariff, home twin, Slab Guard forecast, meter OCR endpoint |
| `mcp/server.py` | `bill-bachao-mcp`: read-only tools over stdio or Streamable HTTP |
| `local/redactor.py` | Removes personal data from bill photos on a laptop (Tesseract + Ollama). Written, not yet run. |
| `supabase/functions/coach/` | Hybrid-search coach used by the prototype |
| `scripts/seed_demo.py`, `db/schema.sql` | Simulated readings and the first schema |

See also [`rag/README.md`](rag/README.md). The live system is described in [`docs/architecture.md`](docs/architecture.md).

</details>

---

## Team JU_Segfault

Jahangirnagar University

| Member | Role | GitHub |
|---|---|---|
| Md Mijanur Rahman | Team leader | [@mijan-x](https://github.com/mijan-x) |
| Redwan Alam Omio | Member | [@redwanalam45](https://github.com/redwanalam45) |
| Antu Dev Nath | Member | [@Maverick-145](https://github.com/Maverick-145) |
| Abu Ayub Md Tamjid | Member | [@Tamjidmd](https://github.com/Tamjidmd) |
| Provat Das | Member | [@Provat84](https://github.com/Provat84) |

---

## Acknowledgements

- **Competition:** International AI Builders Congress 2026, organised by CloudCamp BD with DIU.
- **AI providers:** Cerebras (Qwen 3.8 27B inference), Google (Gemini models and Gemini 3.5 Transcribe).
- **Data and APIs:** [Open-Meteo](https://open-meteo.com) for weather. Tariff and solar facts from public reports by The Daily Star, The Business Standard, The Financial Express, bdnews24, Prothom Alo, Dhaka Tribune, BSS and IEEFA, as cited in the knowledge base and database rows.
- **Infrastructure:** Supabase (database, auth, Edge Functions), Vercel (hosting), GitHub.
- **Open source:** `@supabase/supabase-js`, the `gte-small` embedding model, Node.js, pytest, FastAPI.

**AI tooling disclosure.** Code was drafted with an AI assistant (Claude) and reviewed and tested by the team. ChatGPT was used for prompt generation, small analyses and research during the build; it is not part of the running app. The one-line chunk contexts in `rag/context_lines.json` and the knowledge graph were drafted with Claude and checked by the team. Inside the app, the energy agent and meter reading use Qwen 3.8 27B on Cerebras with Gemini as backup, and spoken questions are transcribed with Gemini 3.5 Transcribe.

<div align="center"><sub>Bill Bachao | Team JU_Segfault | International AI Builders Congress 2026</sub></div>
