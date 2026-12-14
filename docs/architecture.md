# Bill Bachao: architecture

**Rule:** the language model reads and explains; one tested engine (`shared/energy.js`) calculates every taka and kWh.

See also [`data.md`](data.md) for the rates, real bills and prices the engine uses, and [`changelog.md`](changelog.md) for recent changes.

## Live system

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
    RAG[("rag_chunks<br/>hybrid search")]
  end

  subgraph EXT["External providers"]
    CER["Cerebras<br/>Qwen 3.8 27B"]
    GEM["Google Gemini<br/>transcribe, voice, backup"]
    OM["Open-Meteo"]
  end

  UI --> ENG1
  UI --> AUTH
  UI -->|"user token, RLS applies"| DB
  UI --> ACC & AG & OCR & SPK & TR & WX
  AG --> ENG2
  AG -->|"user's own token"| DB
  AG --> RAG
  AG --> CER
  AG -. "only if Qwen fails" .-> GEM
  OCR --> CER
  OCR -. "only if Qwen fails" .-> GEM
  SPK --> GEM
  TR --> GEM
  WX --> OM
  EMB --> RAG
```

## Components

| Component | Where | What it does |
|---|---|---|
| Web app | `web/app/` (Vercel) | Dashboard, Read my meter, Go solar, Energy agent, Account. Bangla and English, light and dark, phone, tablet and desktop layouts. |
| Engine | `shared/energy.js`, copied to `web/app/` and `supabase/functions/agent/` | Bills for every tariff, slab rates, prepaid balance and days left, readings to daily use, what-if, weather tips with the heat-safety rule, tonight's challenge, solar sizing and pricing. A test fails if the three copies differ. |
| `account` | Edge Function | Register (anonymous session to username login), recovery codes (stored as SHA-256 only), delete my data. |
| `agent` | Edge Function | Qwen 3.8 27B on Cerebras with eight tools that call the engine on the user's own data. Gemini only if Qwen fails. Chat is not stored. |
| `ocr-meter` | Edge Function | Meter photo to a kWh or prepaid balance reading. The photo is not stored. |
| `transcribe`, `speak` | Edge Functions | Speech to text, and answers read aloud (Gemini), with the browser's own speech as fallback. |
| `weather` | Edge Function | Open-Meteo forecast for the user's upazila, cached 3 hours in `weather_cache`. |
| `embed-chunks` | Edge Function | Fills `gte-small` embeddings for the knowledge base. |
| Database | Supabase Postgres | `profiles`, `meters`, `meter_appliances`, `readings`, `recharges`, `challenges`, `challenge_entries`, `tariffs`, `appliance_catalog`, `solar_prices`, `solar_assumptions`, `weather_cache`, `api_usage` (daily limits), `account_recovery`, and the RAG tables (`rag_chunks`, `kg_nodes`, `kg_edges`, `chunk_entities`). Row level security on every table. |

## How one month's figures are made

1. **Use.** With two or more meter readings, daily use and the month's projection come from the readings. Otherwise they come from the appliances' watts, hours and duty.
2. **Tonight's challenge.** Units the user used less (from the ticked tips) come off the appliance-based month. The daily estimate, evening share and bill all follow that month. Use moved after 11 PM lowers the evening share only, because home rates are the same at every hour.
3. **Bill.** The month's units go through the tariff row for the meter's category: slab energy, demand charge, meter rent and 5% VAT. The card shows the current unit rate, the next slab's rate and the units left before it.
4. **Agent.** The agent calls the same engine with the same data, so its figures match the dashboard.

## Security

- The browser holds only the Supabase publishable key. Model keys and the service role key are Supabase secrets.
- The agent reads data with the user's own token, so row level security applies.
- Meter photos and voice recordings are not stored.
- Changing the password and deleting data ask for the password first (checked in the browser).
- Daily limits per user and overall for the agent, meter photos, voice and password recovery.

## First prototype (November 2026, kept for reference)

Not used by the live app. It was a FastAPI backend (`api/`), a GitHub Pages demo with a simulated household (`web/`), a read-only MCP server (`mcp/`), a local bill redactor (`local/redactor.py`, written but not run) and the `coach` Edge Function. Its tests still run (`pytest -q`).
