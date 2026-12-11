// Bill Bachao voice output: a short piece of text -> natural speech (Bangla, English or both mixed).
// The phone's built-in Bangla voice is often robotic or missing, so answers are read by Gemini text-to-speech,
// which detects the language from the text itself. The app falls back to the device voice if this function is unavailable.
// Nothing is stored. Signed-in users only; daily caps per user and overall (shared with voice input).
// POST { text } -> audio/wav (24 kHz, 16-bit, mono)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { decodeBase64 } from "jsr:@std/encoding@1/base64";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const MAX_CHARS = 700;
const USER_CAP = 150, GLOBAL_CAP = 3000;

// Gemini returns raw 16-bit PCM; browsers need a WAV header to play it.
function wav(pcm: Uint8Array, rate = 24000) {
  const h = new DataView(new ArrayBuffer(44));
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) h.setUint8(o + i, t.charCodeAt(i)); };
  s(0, "RIFF"); h.setUint32(4, 36 + pcm.length, true); s(8, "WAVE"); s(12, "fmt ");
  h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true);
  s(36, "data"); h.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length); out.set(new Uint8Array(h.buffer), 0); out.set(pcm, 44);
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who } = await admin.auth.getUser(token);
  if (!who?.user) return json({ error: "Sign in first" }, 401);

  let text = "";
  try { const b = await req.json(); text = typeof b.text === "string" ? b.text.replace(/\s+/g, " ").trim() : ""; } catch { return json({ error: "Send JSON" }, 400); }
  if (!text) return json({ error: "Nothing to read" }, 400);
  if (text.length > MAX_CHARS) return json({ error: "Text is too long to read in one go" }, 413);

  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "Voice output is not switched on yet (no speech key)." }, 503);

  const idHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tts:" + who.user.id))))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data: quota } = await admin.rpc("take_api_quota", { p_feature: "voice", p_ip_hash: idHash, p_ip_cap: USER_CAP, p_global_cap: GLOBAL_CAP });
  if (quota !== "ok") return json({ error: "Today's voice limit is reached." }, 429);

  const model = Deno.env.get("TTS_MODEL") ?? "gemini-3.1-flash-tts-preview";
  const voice = Deno.env.get("TTS_VOICE") ?? "Sulafat";
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25_000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Read this aloud in a clear, warm, natural voice at an easy pace, as a helpful Bangladeshi guide would: ${text}` }] }],
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      }),
    });
    if (!r.ok) { console.error("tts", r.status, (await r.text()).slice(0, 200)); return json({ error: "Could not make the voice" }, 502); }
    const part = (await r.json())?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
    if (!part) return json({ error: "Could not make the voice" }, 502);
    return new Response(wav(decodeBase64(part.inlineData.data)), { headers: { ...cors, "content-type": "audio/wav", "cache-control": "no-store" } });
  } catch (e) {
    console.error("tts", String(e).slice(0, 160));
    return json({ error: "Could not make the voice" }, 502);
  } finally { clearTimeout(timer); }
});
