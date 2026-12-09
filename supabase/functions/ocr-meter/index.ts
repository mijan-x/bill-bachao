// Bill Bachao meter reader: one photo of an electricity meter display -> strict JSON reading.
// - Qwen 3.8 27B (vision) on Cerebras with a strict JSON schema at temperature 0; the prompt forbids guessing (unreadable -> null).
//   Gemini is a backup only if Qwen fails and a GEMINI_API_KEY secret exists.
// - The photo is never stored: only its SHA-256 is returned (for duplicate checks) and a hashed IP is logged for daily caps.
// - Returns 503 when no model key is set, 429 when a daily cap is reached.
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
const IP_CAP = 20;      // photos per IP per day
const GLOBAL_CAP = 300; // photos per day for the whole public demo

const PROMPT =
  "You read Bangladeshi electricity meter displays (prepaid or postpaid). " +
  "Return ONLY the numbers you can clearly see. If a value is not visible, return null. Never guess. " +
  "kwh_cumulative = the total kWh register; balance_tk = the remaining prepaid balance in taka. " +
  "confidence = how sure you are that the digits are exactly right (0 to 1). " +
  "notes = one short sentence on what you saw (screen type, any problem such as glare or blur).";

const SCHEMA = {
  type: "OBJECT",
  properties: {
    kwh_cumulative: { type: "NUMBER", nullable: true },
    balance_tk: { type: "NUMBER", nullable: true },
    confidence: { type: "NUMBER" },
    notes: { type: "STRING", nullable: true },
  },
  required: ["confidence"],
};

// Same fields for Qwen (strict JSON schema; null via anyOf, every object closed).
const num0 = { anyOf: [{ type: "number" }, { type: "null" }] };
const QSCHEMA = {
  type: "object", additionalProperties: false, required: ["kwh_cumulative", "balance_tk", "confidence", "notes"],
  properties: { kwh_cumulative: num0, balance_tk: num0, confidence: { type: "number" }, notes: { anyOf: [{ type: "string" }, { type: "null" }] } },
};
// Strip code fences in case a JSON-mode reply wraps the object.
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
  if (!ck && !key) return json({ error: "Meter reading is not switched on yet (no model key)." }, 503);

  const bytes = new Uint8Array(await photo.arrayBuffer());
  const photoHash = await sha256Hex(bytes);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ipHash = await sha256Hex("bill-bachao:" + ip);
  const { data: quota, error: qErr } = await db.rpc("take_api_quota", {
    p_feature: "ocr_meter", p_ip_hash: ipHash, p_ip_cap: IP_CAP, p_global_cap: GLOBAL_CAP,
  });
  if (qErr) return json({ error: "Usage check failed, please try again" }, 500);
  if (quota !== "ok") {
    return json({ error: quota === "ip_limit"
      ? `Daily limit reached (${IP_CAP} photos per person). Please try again tomorrow.`
      : "The demo's daily photo limit is reached. Please try again tomorrow." }, 429);
  }

  const b64 = encodeBase64(bytes);
  let reading: { kwh_cumulative?: number | null; balance_tk?: number | null; confidence?: number; notes?: string | null } | null = null;
  let used = "", usage: { input: number; output: number } | null = null, lastErr = "";

  // 1) Qwen 3.8 27B on Cerebras. Low reasoning: enough to check digits against glare, still fast.
  //    If an option is rejected (HTTP 400), retry with a plainer request: strict schema -> JSON mode, low reasoning -> none.
  if (ck) {
    const qm = Deno.env.get("QWEN_MODEL") ?? "qwen-3.8-27b";
    const variants = [
      { reasoning_effort: "low", response_format: { type: "json_schema", json_schema: { name: "meter_reading", strict: true, schema: QSCHEMA } } },
      { reasoning_effort: "none", response_format: { type: "json_schema", json_schema: { name: "meter_reading", strict: true, schema: QSCHEMA } } },
      { reasoning_effort: "none", response_format: { type: "json_object" } },
    ];
    for (const v of variants) {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25_000);
      try {
        const r = await fetch("https://api.cerebras.ai/v1/chat/completions", {
          method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", authorization: `Bearer ${ck}` },
          body: JSON.stringify({ model: qm, temperature: 0, max_tokens: 2048, ...v, messages: [{ role: "user", content: [
            { type: "text", text: PROMPT + " Reply with one JSON object with the keys kwh_cumulative, balance_tk, confidence and notes." },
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
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25_000);
      return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ inline_data: { mime_type: photo!.type, data: b64 } }, { text: PROMPT }] }],
          generationConfig: {
            temperature: 0, responseMimeType: "application/json", responseSchema: SCHEMA, maxOutputTokens: 1024,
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
  if (usage) await db.from("token_usage").insert({ feature: "ocr_meter", model: used, input_tokens: usage.input, output_tokens: usage.output });

  const conf = Math.min(Math.max(Number(reading.confidence) || 0, 0), 1);

  return json({
    kwh_cumulative: reading.kwh_cumulative ?? null,
    balance_tk: reading.balance_tk ?? null,
    confidence: conf,
    notes: reading.notes ?? null,
    needs_confirmation: conf < 0.85 || (reading.kwh_cumulative == null && reading.balance_tk == null),
    photo_sha256: photoHash,
    model: used,
    photo_stored: false,
  });
});
