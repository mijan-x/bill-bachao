// Bill Bachao voice input: one short recording of a spoken question -> text.
// The speaker may use Bangla, English or both mixed in one sentence (Banglish); no language is chosen in the app.
// Gemini 3.5 Transcribe detects the language and handles code-switching; Bangla words come back in Bangla script and
// English words in English letters. Backup: a general Gemini model asked to transcribe the same audio.
// (Qwen 3.8 27B, used everywhere else, takes text and images only, not audio.)
// The recording is never stored. Signed-in users only; daily caps per user and overall.
// POST multipart/form-data { audio: Blob } -> { text, lang: "bn" | "en" | "mixed", model }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const MAX_BYTES = 3 * 1024 * 1024; // about 3 minutes of compressed speech; the app stops at 30 seconds
const USER_CAP = 120, GLOBAL_CAP = 3000;

const PROMPT =
  "Transcribe this short voice question about electricity bills, meters or solar in Bangladesh, exactly as spoken. " +
  "The speaker may use Bangla, English, or a mix of both in one sentence (Banglish). " +
  "Write Bangla words in Bangla script and English words in English letters; keep numbers as digits. " +
  "Output only the transcript, with no notes. If nothing is said, output nothing.";

// Share of Bangla letters among all letters -> bn / en / mixed.
function langOf(t: string) {
  const bn = (t.match(/[ঀ-৿]/g) ?? []).length, en = (t.match(/[A-Za-z]/g) ?? []).length;
  if (!bn && !en) return "en";
  const s = bn / (bn + en);
  return s > 0.85 ? "bn" : s < 0.15 ? "en" : "mixed";
}
const clean = (t: string) => t.replace(/^["'“”\s]+|["'“”\s]+$/g, "").replace(/\s+/g, " ").trim();

async function gemini(key: string, model: string, body: unknown) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25_000);
  try {
    return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body),
    });
  } finally { clearTimeout(timer); }
}
const textOf = (j: any) => (j?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who } = await admin.auth.getUser(token);
  if (!who?.user) return json({ error: "Sign in first" }, 401);

  let audio: File | null = null;
  try { const f = (await req.formData()).get("audio"); audio = f instanceof File ? f : null; } catch { /* below */ }
  if (!audio || !audio.size) return json({ error: "No recording received" }, 400);
  if (audio.size > MAX_BYTES) return json({ error: "The recording is too long. Keep it under 30 seconds." }, 413);
  // Browsers send audio/webm (Chrome, Edge, Android), audio/ogg (Firefox) or audio/mp4 (Safari). Drop codec suffixes.
  let mime = (audio.type || "audio/webm").split(";")[0].trim().toLowerCase();
  if (mime === "video/webm") mime = "audio/webm";
  if (mime === "audio/x-m4a") mime = "audio/mp4";

  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "Voice input is not switched on yet (no speech key)." }, 503);

  const idHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("voice:" + who.user.id))))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data: quota } = await admin.rpc("take_api_quota", { p_feature: "voice", p_ip_hash: idHash, p_ip_cap: USER_CAP, p_global_cap: GLOBAL_CAP });
  if (quota !== "ok") return json({ error: "Today's voice limit is reached. Please type your question." }, 429);

  const b64 = encodeBase64(new Uint8Array(await audio.arrayBuffer()));
  const audioPart = { inline_data: { mime_type: mime, data: b64 } };
  let text = "", model = "", lastErr = "";

  // 1) Gemini 3.5 Transcribe. Hint Bangla and English; if the hint is refused, let it detect on its own.
  const tm = Deno.env.get("TRANSCRIBE_MODEL") ?? "gemini-3.5-transcribe";
  for (const codes of [["bn-BD", "en-US"], []]) {
    try {
      const r = await gemini(key, tm, { contents: [{ role: "user", parts: [audioPart] }],
        generationConfig: { audioTranscriptionConfig: { languageCodes: codes, mode: "SMART", customVocabulary: ["kWh", "DESCO", "DPDC", "BPDB", "NESCO", "Palli Bidyut", "prepaid", "postpaid", "solar", "Bill Bachao"] } } });
      if (r.ok) { text = clean(textOf(await r.json())); model = tm; break; }
      lastErr = `${tm} HTTP ${r.status}: ${(await r.text()).slice(0, 160)}`;
      if (r.status !== 400) break;
    } catch (e) { lastErr = `${tm}: ${String(e).slice(0, 120)}`; break; }
  }
  // 2) Backup: a general Gemini model that understands audio, told how to write mixed speech.
  if (!model) {
    const gm = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
    try {
      const r = await gemini(key, gm, { contents: [{ role: "user", parts: [audioPart, { text: PROMPT }] }], generationConfig: { temperature: 0, maxOutputTokens: 512 } });
      if (r.ok) { text = clean(textOf(await r.json())); model = gm; } else lastErr += ` | ${gm} HTTP ${r.status}: ${(await r.text()).slice(0, 160)}`;
    } catch (e) { lastErr += ` | ${gm}: ${String(e).slice(0, 120)}`; }
  }
  if (!model) { console.error(lastErr); return json({ error: "Could not understand the recording. Please try again.", detail: lastErr }, 502); }
  if (!text) return json({ error: "Didn't hear anything. Tap the mic and speak." }, 422);
  return json({ text, lang: langOf(text), model });
});
