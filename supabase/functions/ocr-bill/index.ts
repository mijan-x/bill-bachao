// Bill Bachao bill reader: one photo of a Bangladeshi electricity bill -> strict JSON with the billing figures only.
// - Reads numbers only (units, meter readings, energy charge, demand charge, meter rent, VAT, totals, kW). It is told
//   NOT to return names, addresses, phone, NID, account or meter numbers, so no personal data leaves this function.
// - Read twice in parallel: Qwen 3.8 27B (vision) on Cerebras and Gemini, both with a JSON schema at temperature 0.
//   Each reading is scored by three checks (readings match the units; the lines add up; the total equals the BERC LT-A
//   bill for those units) and the most consistent one is returned, with the fields the two models read differently.
// - The photo is never stored: only its SHA-256 is returned and a hashed IP is logged for daily caps.
// - The tariff check uses the same rules as shared/energy.js, which matches 7 real bills (tests/fixtures/real-bills-reb-2026.json).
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
  "Return ONLY printed billing figures you can clearly read. If a value is not visible, return null. Never guess. Ignore handwriting, pen marks and stamps. " +
  "Do NOT return any personal data: no names, addresses, phone, NID, account, customer, meter or seal numbers. " +
  "Bangla digits: ০=0 ১=1 ২=2 ৩=3 ৪=4 ৫=5 ৬=6 ৭=7 ৮=8 ৯=9. Take care: ৪ (4) is not 8, ৮ (8) is not 4, ৭ (7) is not 9, ৬ (6) is not 9. Return Western digits. " +
  "Where the numbers are on a Palli Bidyut bill: the 'মিটার রিডিং' table (left middle) has the rows বর্তমান (i) and পূর্ববর্তী (ii), each with a date (day/month/2-digit year, so 26 = 2026) " +
  "and a reading in the column কিলো ওয়াট ঘণ্টা [kWh]; the row ব্যবহার (iii) = (i) − (ii); the row মোট ব্যবহৃত ইউনিট (Consumption) (vii) is the units for the month. " +
  "The slab table (right middle) ends with the total energy charge (মোট বিদ্যুৎ ব্যবহার/এনার্জি চার্জ (1)). The right-hand column lists ডিমান্ড চার্জ (2), মিটার ভাড়া (4), বিলের পরিমাণ, ভ্যাট (VAT) and প্রদেয় সর্বমোট বিল (Total Bill). " +
  "In the table 'বকেয়া/সমন্বয়সহ মোট বিল', the row মোট (Total) under the column বর্তমান মাস (Present Month) is this month's bill with VAT; arrears (বকেয়া) are separate. Top right: বিল মাস (bill month) and সর্বমোট প্রদেয় বিল (total payable, which includes arrears). " +
  "Fields: bill_month (YYYY-MM), tariff_category (e.g. 'LT-A'), sanctioned_kw (অনুমোদিত লোড), max_demand_kw (সর্বোচ্চ চাহিদা), present_reading_kwh, previous_reading_kwh, " +
  "present_reading_date (YYYY-MM-DD), units_kwh, energy_charge_tk, demand_charge_tk, meter_rent_tk, vat_tk, current_bill_tk (this month's bill with VAT, without arrears), " +
  "arrear_tk (0 if none), total_payable_tk, confidence (0 to 1, how sure you are that the figures are exactly right), notes (one short sentence: utility and any problem such as blur, tilt or folds). " +
  "Before answering, check your digits: present − previous must equal the units, and energy + demand + meter rent + VAT must equal this month's bill. If they do not, read those digits again.";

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

type Read = { reading: Record<string, unknown> | null; model: string; usage: { input: number; output: number } | null; err: string; score?: number };

async function readQwen(ck: string, type: string, b64: string): Promise<Read> {
  const qm = Deno.env.get("QWEN_MODEL") ?? "qwen-3.8-27b";
  const variants = [
    { reasoning_effort: "medium", response_format: { type: "json_schema", json_schema: { name: "bill_reading", strict: true, schema: QSCHEMA } } },
    { reasoning_effort: "low", response_format: { type: "json_schema", json_schema: { name: "bill_reading", strict: true, schema: QSCHEMA } } },
    { reasoning_effort: "none", response_format: { type: "json_object" } },
  ];
  let err = "";
  for (const v of variants) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 45_000);
    try {
      const r = await fetch("https://api.cerebras.ai/v1/chat/completions", {
        method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", authorization: `Bearer ${ck}` },
        body: JSON.stringify({ model: qm, temperature: 0, max_tokens: 8192, ...v, messages: [{ role: "user", content: [
          { type: "text", text: PROMPT + " Reply with one JSON object with exactly these keys: " + FIELDS.join(", ") + "." },
          { type: "image_url", image_url: { url: `data:${type};base64,${b64}` } }] }] }),
      });
      if (r.status === 400) { err = `qwen 400: ${(await r.text()).slice(0, 160)}`; continue; }
      if (!r.ok) { err = `qwen HTTP ${r.status}`; break; }
      const j = await r.json();
      try { return { reading: parseJson(j?.choices?.[0]?.message?.content ?? ""), model: `cerebras/${qm}`, err: "",
        usage: j?.usage ? { input: j.usage.prompt_tokens, output: j.usage.completion_tokens } : null }; }
      catch { err = "qwen reply was not JSON"; continue; }
    } catch { err = "qwen timed out"; break; } finally { clearTimeout(timer); }
  }
  return { reading: null, model: `cerebras/${qm}`, usage: null, err };
}

async function readGemini(key: string, type: string, b64: string): Promise<Read> {
  const models = [Deno.env.get("GEMINI_BILL_MODEL") ?? "gemini-3.5-flash", Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite"];
  let err = "";
  for (const m of [...new Set(models)]) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 45_000);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ inline_data: { mime_type: type, data: b64 } }, { text: PROMPT }] }],
          generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: SCHEMA, maxOutputTokens: 4096 } }),
      });
      if (!r.ok) { err += ` gemini ${m} HTTP ${r.status}`; continue; }
      const j = await r.json();
      const text = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
      const u = j?.usageMetadata;
      try { return { reading: parseJson(text), model: `gemini/${m}`, err: "", usage: u ? { input: u.promptTokenCount, output: u.candidatesTokenCount } : null }; }
      catch { err += ` gemini ${m} not JSON`; }
    } catch { err += ` gemini ${m} timed out`; } finally { clearTimeout(timer); }
  }
  return { reading: null, model: "gemini", usage: null, err };
}

const KEYS = ["bill_month", "tariff_category", "sanctioned_kw", "max_demand_kw", "present_reading_kwh", "previous_reading_kwh", "present_reading_date",
  "units_kwh", "energy_charge_tk", "demand_charge_tk", "meter_rent_tk", "vat_tk", "current_bill_tk", "arrear_tk", "total_payable_tk"];
// Normalise a model reply: numbers as numbers (Bangla digits and commas tolerated), short strings, confidence 0..1.
function clean(rd: Record<string, unknown>) {
  const bn = (t: string) => t.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const num = (k: string) => { const v = rd[k]; const x = typeof v === "string" ? Number(bn(v).replace(/[,\s]/g, "")) : v; return typeof x === "number" && isFinite(x) ? x : null; };
  const str = (k: string, n = 40) => { const v = rd[k]; return typeof v === "string" && v.trim() ? bn(v.trim()).slice(0, n) : null; };
  const out: Record<string, unknown> = {};
  for (const k of KEYS) out[k] = ["bill_month", "tariff_category", "present_reading_date"].includes(k) ? str(k) : num(k);
  out.confidence = Math.min(Math.max(Number(rd.confidence) || 0, 0), 1);
  out.notes = str("notes", 200);
  return out;
}
// Home (LT-A) bill from units, the same rules as shared/energy.js (BERC June 2026; 7 real Palli Bidyut bills matched to the taka).
function homeBill(units: number, kw: number, rent: number) {
  let e = 0;
  if (units <= 50) e = units * 4.63;
  else { let lo = 0; for (const [up, rt] of [[75, 5.26], [200, 8.5], [300, 9.1], [400, 9.62], [600, 15.01], [Infinity, 17.35]]) { if (units > lo) e += (Math.min(units, up) - lo) * rt; lo = up; } }
  const d = kw * 42;
  return Math.round(e) + Math.round(d) + Math.round(rent) + Math.round((e + d + rent) * 0.05);
}
// Three independent checks of one reading; a reading that passes all three is almost certainly right.
function consistency(o: Record<string, unknown>) {
  const n = (k: string) => o[k] as number | null;
  const pr = n("present_reading_kwh"), pv = n("previous_reading_kwh"), u = n("units_kwh"), cur = n("current_bill_tk");
  const parts = ["energy_charge_tk", "demand_charge_tk", "meter_rent_tk", "vat_tk"].map(n);
  const kw = n("max_demand_kw") ?? (n("sanctioned_kw") != null ? Math.ceil(n("sanctioned_kw")!) : null);
  const checks = {
    readings_match_units: pr != null && pv != null && u != null ? Math.abs(pr - pv - u) < 0.5 : null,
    lines_add_up: cur != null && parts.every((x) => x != null) ? Math.abs(parts.reduce((s, x) => s + x!, 0) - cur) <= 2 : null,
    matches_tariff: u != null && cur != null && kw != null && /^LT-?A/i.test(String(o.tariff_category ?? "LT-A"))
      ? Math.abs(homeBill(u, kw, n("meter_rent_tk") ?? 10) - cur) <= 2 : null,
  };
  const score = (checks.readings_match_units ? 3 : 0) + (checks.lines_add_up ? 2 : 0) + (checks.matches_tariff ? 3 : 0) + (u != null ? 1 : 0) + (cur != null ? 1 : 0);
  return { checks, score };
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
  const [q, g] = await Promise.all([ck ? readQwen(ck, photo.type, b64) : Promise.resolve(null), key ? readGemini(key, photo.type, b64) : Promise.resolve(null)]);
  const cands = [q, g].filter((x): x is Read => !!x && !!x.reading);
  if (!cands.length) {
    const why = [q?.err, g?.err].filter(Boolean).join(" | ");
    console.error(why);
    return json({ error: "The AI model could not read this photo. Please retake it, flat and straight, filling the frame.", detail: why }, 502);
  }
  for (const c of cands) c.score = consistency(clean(c.reading!)).score;
  cands.sort((x, y) => y.score - x.score);
  const best = cands[0];
  for (const c of cands) if (c.usage) await db.from("token_usage").insert({ feature: "ocr_bill", model: c.model, input_tokens: c.usage.input, output_tokens: c.usage.output });
  const reading = best.reading!, used = best.model;
  const out = clean(reading), cons = consistency(out);
  // Fields the two models read differently (when both answered): shown to the user to check first.
  const other = cands.find((c) => c !== best);
  const SHOWN = ["present_reading_kwh", "units_kwh", "current_bill_tk", "present_reading_date", "max_demand_kw", "meter_rent_tk"];
  const allPass = cons.checks.readings_match_units && cons.checks.lines_add_up && cons.checks.matches_tariff;
  const disagree = other && !allPass ? SHOWN.filter((k) => { const o = clean(other.reading!)[k]; return out[k] != null && o != null && o !== out[k]; }) : [];
  console.log(JSON.stringify({ picked: used, scores: cands.map((c) => [c.model, c.score]), checks: cons.checks, disagree }));
  return json({ ...out, checks: cons.checks, disagree, needs_confirmation: (out.confidence as number) < 0.85 || cons.score < 7 || disagree.length > 0,
    photo_sha256: photoHash, model: used, photo_stored: false });
});
