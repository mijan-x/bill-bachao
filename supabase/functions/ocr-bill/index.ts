// Bill Bachao bill reader: one photo of a Bangladeshi electricity bill -> strict JSON with the billing figures only.
// - Reads numbers only (units, meter readings, energy charge, demand charge, meter rent, VAT, totals, kW). It is told
//   NOT to return names, addresses, phone, NID, account or meter numbers, so no personal data leaves this function.
// - Qwen 3.8 27B (vision) on Cerebras with a strict JSON schema at temperature 0; Gemini is a backup only if Qwen fails.
// - The photo is never stored: only its SHA-256 is returned and a hashed IP is logged for daily caps.
// - The app compares these figures with its own estimate for the same units (tests/fixtures/real-bills-reb-2026.json).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

const MAX_BYTES = 6 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const IP_CAP = 20;      // bill photos per IP per day
const GLOBAL_CAP = 300; // bill photos per day overall

const FIELDS = ["bill_month", "tariff_category", "sanctioned_kw", "max_demand_kw", "present_reading_kwh", "previous_reading_kwh",
  "present_reading_date", "units_kwh", "energy_charge_tk", "demand_charge_tk", "meter_rent_tk", "vat_tk", "current_bill_tk",
  "arrear_tk", "total_payable_tk", "confidence", "notes"] as const;

const PROMPT =
  "You read Bangladeshi electricity bills (Palli Bidyut / REB, DPDC, DESCO, NESCO, BPDB, WZPDCO), printed in Bangla or English. " +
  "Return ONLY billing figures you can clearly read; convert Bangla digits (০১২৩৪৫৬৭৮৯) to Western digits. If a value is not visible, return null. Never guess. " +
  "Do NOT return any personal data: no names, addresses, phone, NID, account, customer, meter or seal numbers. " +
  "Fields: bill_month = the bill month as YYYY-MM (বিল মাস); tariff_category = e.g. 'LT-A' (ট্যারিফ ক্যাটাগরি); " +
  "sanctioned_kw = sanctioned load in kW (অনুমোদিত লোড); max_demand_kw = max demand in kW (সর্বোচ্চ চাহিদা); " +
  "present_reading_kwh and previous_reading_kwh = the kWh meter readings (বর্তমান / পূর্ববর্তী); present_reading_date = date of the present reading as YYYY-MM-DD (dates are printed day/month/year); " +
  "units_kwh = units used this month (মোট ব্যবহৃত ইউনিট); energy_charge_tk = total energy charge (এনার্জি চার্জ / মোট বিদ্যুৎ ব্যবহার চার্জ); " +
  "demand_charge_tk = demand charge (ডিমান্ড চার্জ); meter_rent_tk = meter rent (মিটার ভাড়া); vat_tk = VAT for this month (ভ্যাট); " +
  "current_bill_tk = this month's bill including VAT, without arrears; arrear_tk = arrears (বকেয়া), 0 if none; total_payable_tk = total payable by the due date (প্রদেয় সর্বমোট বিল). " +
  "Ignore handwriting and stamps. confidence = how sure you are that the figures are exactly right (0 to 1). " +
  "notes = one short sentence on what you saw (utility, any problem such as blur, folds or missing parts).";

const n = { type: "NUMBER", nullable: true }, s = { type: "STRING", nullable: true };
const SCHEMA = {
  type: "OBJECT",
  properties: { bill_month: s, tariff_category: s, sanctioned_kw: n, max_demand_kw: n, present_reading_kwh: n, previous_reading_kwh: n,
    present_reading_date: s, units_kwh: n, energy_charge_tk: n, demand_charge_tk: n, meter_rent_tk: n, vat_tk: n, current_bill_tk: n,
    arrear_tk: n, total_payable_tk: n, confidence: { type: "NUMBER" }, notes: s },
  required: ["confidence"],
};
const qn = { anyOf: [{ type: "number" }, { type: "null" }] }, qs = { anyOf: [{ type: "string" }, { type: "null" }] };
const QSCHEMA = {
  type: "object", additionalProperties: false, required: [...FIELDS],
  properties: Object.fromEntries(FIELDS.map((f) => [f, f === "confidence" ? { type: "number" } : ["bill_month", "tariff_category", "present_reading_date", "notes"].includes(f) ? qs : qn])),
};
const parseJson = (t: string) => JSON.parse(t.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));

async function sha256Hex(data: Uint8Array | string) {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const h = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST a photo as multipart form field 'photo'" }, 405);

  let photo: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("photo");
    photo = f instanceof File ? f : null;
  } catch {
    return json({ error: "Send multipart/form-data with a 'photo' field" }, 400);
  }
  if (!photo) return json({ error: "No photo received" }, 400);
  if (!TYPES.includes(photo.type)) return json({ error: "Upload a JPG, PNG or WEBP photo" }, 415);
  if (photo.size > MAX_BYTES) return json({ error: "Photo too large (max 6 MB)" }, 413);

  const ck = Deno.env.get("CEREBRAS_API_KEY"), key = Deno.env.get("GEMINI_API_KEY");
  if (!ck && !key) return json({ error: "Bill reading is not switched on yet (no model key)." }, 503);

  const bytes = new Uint8Array(await photo.arrayBuffer());
  const photoHash = await sha256Hex(bytes);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ipHash = await sha256Hex("bill-bachao:" + ip);
  const { data: quota, error: qErr } = await db.rpc("take_api_quota", {
    p_feature: "ocr_bill", p_ip_hash: ipHash, p_ip_cap: IP_CAP, p_global_cap: GLOBAL_CAP,
  });
  if (qErr) return json({ error: "Usage check failed, please try again" }, 500);
  if (quota !== "ok") {
    return json({ error: quota === "ip_limit"
      ? `Daily limit reached (${IP_CAP} bill photos per person). Please try again tomorrow.`
      : "Today's bill-photo limit is reached. Please try again tomorrow." }, 429);
  }

  const b64 = encodeBase64(bytes);
  let reading: Record<string, unknown> | null = null;
  let used = "", usage: { input: number; output: number } | null = null, lastErr = "";

  // 1) Qwen 3.8 27B on Cerebras. Low reasoning: enough to check digits against glare, still fast.
  //    If an option is rejected (HTTP 400), retry with a plainer request: strict schema -> JSON mode, low reasoning -> none.
  if (ck) {
    const qm = Deno.env.get("QWEN_MODEL") ?? "qwen-3.8-27b";
    const variants = [
      { reasoning_effort: "low", response_format: { type: "json_schema", json_schema: { name: "bill_reading", strict: true, schema: QSCHEMA } } },
      { reasoning_effort: "none", response_format: { type: "json_schema", json_schema: { name: "bill_reading", strict: true, schema: QSCHEMA } } },
      { reasoning_effort: "none", response_format: { type: "json_object" } },
    ];
    for (const v of variants) {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 40_000);
      try {
        const r = await fetch("https://api.cerebras.ai/v1/chat/completions", {
          method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", authorization: `Bearer ${ck}` },
          body: JSON.stringify({ model: qm, temperature: 0, max_tokens: 4096, ...v, messages: [{ role: "user", content: [
            { type: "text", text: PROMPT + " Reply with one JSON object with exactly these keys: " + FIELDS.join(", ") + "." },
            { type: "image_url", image_url: { url: `data:${photo.type};base64,${b64}` } }] }] }),
        });
        if (r.status === 400) { lastErr = `qwen 400: ${(await r.text()).slice(0, 160)}`; continue; }
        if (!r.ok) { lastErr = `qwen HTTP ${r.status}`; break; }
        const j = await r.json();
        try { reading = parseJson(j?.choices?.[0]?.message?.content ?? ""); } catch { lastErr = "qwen reply was not JSON"; continue; }
        used = `cerebras/${qm}`; usage = j?.usage ? { input: j.usage.prompt_tokens, output: j.usage.completion_tokens } : null;
        break;
      } catch { lastErr = "qwen timed out"; break; } finally { clearTimeout(timer); }
    }
  }

  // 2) Backup: Gemini, only if Qwen failed and the key exists.
  if (!reading && key) {
    const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
    const call = (thinking: boolean, m: string = model) => {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 40_000);
      return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ inline_data: { mime_type: photo!.type, data: b64 } }, { text: PROMPT }] }],
          generationConfig: {
            temperature: 0, responseMimeType: "application/json", responseSchema: SCHEMA, maxOutputTokens: 2048,
            ...(thinking ? { thinkingConfig: { thinkingLevel: "LOW" } } : {}),
          },
        }),
      }).finally(() => clearTimeout(timer));
    };
    let r: Response;
    try {
      r = await call(true);
      if (r.status === 400 && /thinking/i.test(await r.clone().text())) r = await call(false);
    } catch { r = new Response(null, { status: 504 }); }
    if (r.ok) {
      const j = await r.json();
      const text = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
      try { reading = parseJson(text); used = `gemini/${model}`; } catch { lastErr = "gemini reply was not JSON"; }
      const u = j?.usageMetadata; if (u) usage = { input: u.promptTokenCount, output: u.candidatesTokenCount };
    } else lastErr = `gemini HTTP ${r.status}`;
  }

  if (!reading) {
    console.error(lastErr);
    return json({ error: "The AI model could not read this photo. Please retake it.", detail: lastErr }, 502);
  }
  if (usage) await db.from("token_usage").insert({ feature: "ocr_bill", model: used, input_tokens: usage.input, output_tokens: usage.output });

  const conf = Math.min(Math.max(Number(reading.confidence) || 0, 0), 1);
  const num = (k: string) => { const v = reading![k]; const x = typeof v === "string" ? Number(v.replace(/[,\s]/g, "")) : v; return typeof x === "number" && isFinite(x) ? x : null; };
  const str = (k: string) => { const v = reading![k]; return typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : null; };
  const out: Record<string, unknown> = {
    bill_month: str("bill_month"), tariff_category: str("tariff_category"), sanctioned_kw: num("sanctioned_kw"), max_demand_kw: num("max_demand_kw"),
    present_reading_kwh: num("present_reading_kwh"), previous_reading_kwh: num("previous_reading_kwh"), present_reading_date: str("present_reading_date"),
    units_kwh: num("units_kwh"), energy_charge_tk: num("energy_charge_tk"), demand_charge_tk: num("demand_charge_tk"), meter_rent_tk: num("meter_rent_tk"),
    vat_tk: num("vat_tk"), current_bill_tk: num("current_bill_tk"), arrear_tk: num("arrear_tk"), total_payable_tk: num("total_payable_tk"),
    confidence: conf, notes: str("notes") ? String(reading.notes).slice(0, 200) : null,
  };
  // Cross-checks the app can rely on: present - previous should equal the units; the lines should add up to this month's bill.
  const pr = out.present_reading_kwh as number | null, pv = out.previous_reading_kwh as number | null, u = out.units_kwh as number | null;
  const checks = {
    readings_match_units: pr != null && pv != null && u != null ? Math.abs(pr - pv - u) < 0.5 : null,
    lines_add_up: ["energy_charge_tk", "demand_charge_tk", "meter_rent_tk", "vat_tk", "current_bill_tk"].every((k) => out[k] != null)
      ? Math.abs((out.energy_charge_tk as number) + (out.demand_charge_tk as number) + (out.meter_rent_tk as number) + (out.vat_tk as number) - (out.current_bill_tk as number)) <= 2 : null,
  };
  return json({ ...out, checks, needs_confirmation: conf < 0.85 || u == null || checks.readings_match_units === false || checks.lines_add_up === false,
    photo_sha256: photoHash, model: used, photo_stored: false });
});
