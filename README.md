# Bill Bachao — বিল বাঁচাও

**Live app:** https://bill-bachao-navy.vercel.app (sign up with a username and password, no phone number or email needed, or tap **Open a demo household** to look around a filled-in home without an account)
**First prototype (Nov 2026):** https://mijan-x.github.io/bill-bachao/ (simulated demo household)

Bill Bachao helps electricity users in Bangladesh see their bill coming, cut it, and move use out of the 7 to 11 PM grid peak.
It works from a photo of the meter, the appliances you own and your area's weather.
ClimateSphere AI → Energy Brain · International AI Builders Congress 2026 · Team JU_Segfault

**Rule:** the AI reads and explains; plain, tested code calculates every taka and kWh.

## What the live app does
| Screen | What it does |
|---|---|
| Sign up | Name, username, district (all 64) and upazila, and a password you choose. No email or phone number. You start as an anonymous session; the `account` Edge Function upgrades it to a username login. |
| Recovery code | Shown once at sign-up, to copy or save as a file. With it and your username you can set a new password if you forget yours (Forgot password on the log-in page). Each code works once; the Account page makes a new one. |
| Delete my data | On the Account page: type your username and everything is deleted (login, profile, meters, appliances, readings, recharges, challenge entries, recovery code). |
| Add a meter | One or more meters: home, business, industry or agriculture; prepaid or postpaid; appliances from a catalog with watts and hours a day. |
| Dashboard | This month's projected bill and slab position, which appliances use the most, prepaid balance and days left, recharges, a low-balance warning, and the easiest saving. |
| Weather tips | Today's forecast for your upazila (Open-Meteo, cached 3 hours) turned into tips for your appliances. In dangerous heat (feels like 41°C or more) it never suggests less cooling. |
| Tonight's challenge | Actions from your own appliances that move use out of 7 to 11 PM, a kWh target and a streak. |
| Read my meter | Photo of the meter → the reading (kWh, or the prepaid balance), checked and saved. Readings replace the appliance estimate with measured use and warn before you cross into a dearer slab. The photo is not stored. |
| Go solar | Pick a system size or a share of your units, add a battery, set roof shade and area, and pay in cash or with a solar loan. It shows cost, monthly benefit, payback, 25-year gain, yearly return and seasonal output, from sourced Bangladesh prices and sun data, and compares net metering and self-use, with and without a battery, to mark the setup that pays best. |
| Energy agent | Chat in English, Bangla or Banglish, typed or spoken (no language to pick: speech is transcribed with automatic language detection). It answers from your own meters, readings and weather using the same engine (bill, what-if, saving ideas, solar, challenge) and a knowledge base with named sources. It never states a figure a tool did not give it. Voice uses the browser's speech features: the mic works in Chrome, Edge and Safari; answers can be read aloud (Bangla needs a Bangla voice on the device). |
| Language and theme | A switch in the top-right corner of every page changes the whole app between বাংলা and English (numbers and dates too) and between light and dark. Both choices are remembered on the device. |

The layout adapts: phones get a bottom tab bar and camera button, narrow windows and tablets a slim side rail, and wider screens the full sidebar with two-column cards.

## Screenshots
| Dashboard | Go solar | Energy agent (Bangla) |
|---|---|---|
| ![Dashboard](docs/screenshots/desktop-dashboard.jpg) | ![Go solar](docs/screenshots/desktop-solar.jpg) | ![Energy agent](docs/screenshots/desktop-agent-bangla.jpg) |

| Phone: dashboard | Phone: prepaid meter | Phone: agent |
|---|---|---|
| ![Phone dashboard](docs/screenshots/phone-dashboard.jpg) | ![Phone prepaid](docs/screenshots/phone-prepaid.jpg) | ![Phone agent](docs/screenshots/phone-agent.jpg) |

More in `docs/screenshots/`. Demo walkthrough: `docs/demo-script.md`. The screenshots use a test account with typed-in readings.

## How it is built
| Part | Where | Notes |
|---|---|---|
| Web app | `web/app/` | Plain HTML, CSS and JavaScript, no build step. Hosted on Vercel (root directory `web/app`). Security headers and a content security policy in `vercel.json`. |
| Calculation engine | `shared/energy.js` | One file for tariffs, bills, slab warning, prepaid balance, what-if, solar, weather tips and the challenge. Copied to `web/app/energy.js` and `supabase/functions/agent/energy.js`; a test fails if the copies differ. |
| Database | Supabase (Postgres, Singapore) · `supabase/migrations/` (v2 to v6) | Profiles, meters, appliances, readings, recharges, tariffs, weather cache, solar assumptions, challenges. Row-level security on every table: a user can only reach their own rows. |
| `account` Edge Function | `supabase/functions/account/` | Checks the username and password rules and creates the login; makes recovery codes (only a SHA-256 hash is stored, in a table browsers cannot read), resets a password with a code (10 tries a day per network), and deletes an account. |
| `weather` Edge Function | `supabase/functions/weather/` | Open-Meteo geocoding and forecast, cached per upazila. |
| `ocr-meter` Edge Function | `supabase/functions/ocr-meter/` | Qwen 3.8 27B (vision, on Cerebras) reads the meter photo (kWh register or prepaid balance) into strict JSON. Daily limits per network address and overall. |
| `agent` Edge Function | `supabase/functions/agent/` | Qwen 3.8 27B on Cerebras (`qwen-3.8-27b`) with tool calling; Gemini takes over only if Qwen fails. Reads data with the user's own token, so row-level security applies. 60 questions a day per user, 2,000 overall. Chat is not stored. |
| `transcribe` Edge Function | `supabase/functions/transcribe/` | Gemini 3.5 Transcribe turns speech into text with automatic Bangla or English detection (Gemini Flash-Lite as backup). Signed-in users only, 120 a day per user. The audio is not stored. If it fails, the browser's own speech recognition takes over. |
| Knowledge base | `knowledge/`, `rag/`, `supabase/functions/embed-chunks/` | 5 documents, 28 chunks, hybrid search (keywords and embeddings) with a small knowledge graph. 15 of 15 test questions find the right chunk in the top 3. |

Keys: the browser only has the Supabase publishable key (`web/app/config.js`), which is safe with row-level security. Model keys and the service role key live in Supabase secrets, never in the repo.

## Real vs placeholder
| Part | Status |
|---|---|
| Home tariff (BERC, June 2026: lifeline, six slabs, 5% VAT) | Real, unit-tested |
| Business and agriculture tariffs (BERC, June 2026: commercial Tk 15.36 flat, or Tk 18.43 peak and Tk 13.82 off-peak; irrigation Tk 6.04) | Real, unit-tested |
| Demand charges (Tk 42 per kW for homes and farms, Tk 90 for shops; unchanged in June 2026) | From a published tariff list; check against a real bill |
| Industry tariff | **Placeholder**, marked unverified in the app and by the agent; published sources disagree on the small-industry rate |
| Solar: sun hours (about 4.5 kWh/m² a day) | Sourced |
| Solar: system cost (Tk 25,000 fixed + Tk 48,000 per kW, so about Tk 2.65 lakh for 5 kW; LiFePO4 battery Tk 20,000 per kWh) | Shop prices from Dec 2026, not installer quotes; the app says so |
| Solar: Tk 10.50 export price (installed by 28 Feb 2027, paid to 28 Feb 2030) | Sourced. Counted only with a battery, as news reports describe the scheme, unless the user ticks that their distribution company confirmed otherwise. 10% of each payout is kept by the distribution company. After the scheme, leftover units are counted at the bulk rate (Tk 8.39 from June 2026), an assumption |
| Solar loan (up to 6% a year, 10 years, 1 year grace) | Sourced from the government's Tk 1,500 crore solar loan fund (Sep 2026); the grace year is assumed to pay interest only |
| Evening peak 7 to 11 PM | From IEEFA, in the knowledge base |
| Weather | Real (Open-Meteo forecast) |
| Meter reading from a photo | Real. Tested on 2 photos of real meters and 1 DPDC bill; more meters, lighting and angles to test. |
| Energy agent | Real, tested in English and Bangla against hand-checked engine figures |
| Appliance watts and hours | Typical values from the catalog; users can change them |

## Run it
```bash
node --test tests/logic.test.js tests/energy.test.js     # 64 JavaScript tests (engine, tariff, safety rules, copies equal)
python -m venv .venv && source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r api/requirements.txt -r mcp/requirements.txt pytest
pytest -q                                                # 18 Python tests (first prototype's API and MCP server)
```
To run the web app locally, serve `web/app/` with any static server (for example `npx serve web/app`). It talks to the live Supabase project.

## First prototype (November 2026)
Kept in the repo; not used by the live app.
| Path | What it does |
|---|---|
| `web/` | First public prototype on GitHub Pages: simulated household "Rina", Slab Guard, home twin, Ask the coach |
| `api/` | FastAPI: tariff, home twin, Slab Guard forecast, meter OCR endpoint |
| `mcp/server.py` | `bill-bachao-mcp`: read-only tools over stdio or Streamable HTTP |
| `local/redactor.py` | Removes personal data from bill photos on the team laptop (Tesseract + Ollama). Written, not yet run. |
| `supabase/functions/coach/` | Hybrid-search coach used by the first prototype |
| `scripts/seed_demo.py`, `db/schema.sql` | Simulated readings and the first schema. Its household tables (empty) were dropped on 8 Dec 2026; the prototype page uses built-in demo data, so it still works. |

## Known limits
- Anonymous sign-ins have no CAPTCHA yet; daily limits on the Edge Functions cap abuse for now.
- The agent's free model tier allows about 30 requests a minute; it waits and retries once when it hits that.
- Meter reading has only been tested on a few photos.

## Team JU_Segfault (Jahangirnagar University)
| Member | GitHub |
|---|---|
| Md Mijanur Rahman (team leader) | [@mijan-x](https://github.com/mijan-x) |
| Redwan Alam Omio | [@redwanalam45](https://github.com/redwanalam45) |
| Antu Dev Nath | [@Maverick-145](https://github.com/Maverick-145) |
| Abu Ayub Md Tamjid | [@Tamjidmd](https://github.com/Tamjidmd) |
| Provat Das | [@Provat84](https://github.com/Provat84) |

## AI tooling disclosure
Code drafted with an AI assistant (Claude) and reviewed and tested by the team. Rules files: `.cursor/rules`. The one-line chunk contexts in `rag/context_lines.json` and the knowledge graph were drafted with Claude and checked by the team. In the app, the energy agent and meter reading use Qwen 3.8 27B on Cerebras, with Gemini as a backup for both; spoken questions are transcribed with Gemini 3.5 Transcribe; the first prototype's coach writes its answers with Gemini.
