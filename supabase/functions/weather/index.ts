// Bill Bachao weather: 3-day forecast for the signed-in user's district and upazila, from Open-Meteo (no API key).
// Cached per area in weather_cache for 3 hours, so many users in one upazila cost one upstream call.
// POST (no body needed): uses the caller's profile. Returns { place, days: [{ day, tmax_c, tmin_c, heat_index_c, rain_mm, rain_prob_pct, humidity_pct, radiation_mj, uv_max }] }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const FRESH_MS = 3 * 3600 * 1000;

// Open-Meteo / GeoNames use older English spellings for some districts.
const ALIAS: Record<string, string> = {
  chattogram: "chittagong", cumilla: "comilla", bogura: "bogra", jashore: "jessore", barishal: "barisal",
  chapainawabganj: "nawabganj", jhalokathi: "jhalakati", moulvibazar: "maulvibazar", netrokona: "netrakona",
  khagrachhari: "khagrachari", coxsbazar: "coxsbazar",
};
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "").replace(/(district|division|zila)$/, "");
const districtKey = (d: string) => ALIAS[norm(d)] ?? norm(d);

type Geo = { name: string; latitude: number; longitude: number; admin1?: string; admin2?: string };
async function geocode(q: string): Promise<Geo[]> {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=en&format=json&countryCode=BD`);
  if (!r.ok) return [];
  return (await r.json()).results ?? [];
}
async function locate(district: string, upazila: string) {
  const dk = districtKey(district);
  const inDistrict = (g: Geo) => norm(g.admin2 ?? "").startsWith(dk) || norm(g.name).startsWith(dk);
  const a = (await geocode(upazila)).find(inDistrict);
  if (a) return { lat: a.latitude, lon: a.longitude, place: `${upazila}, ${district}` };
  const b = (await geocode(district)).find(inDistrict) ?? (await geocode(ALIAS[norm(district)] ?? district))[0];
  if (b) return { lat: b.latitude, lon: b.longitude, place: `${district} (district)` };
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who } = await db.auth.getUser(token);
  if (!who?.user) return json({ error: "Sign in first" }, 401);
  const { data: prof } = await db.from("profiles").select("district, upazila").eq("id", who.user.id).maybeSingle();
  if (!prof) return json({ error: "No profile" }, 404);

  const key = `${prof.district}|${prof.upazila}`.toLowerCase();
  const today = new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10); // Bangladesh date (UTC+6)
  const { data: cached } = await db.from("weather_cache").select("*").eq("upazila", key).gte("day", today).order("day").limit(3);
  if (cached && cached.length >= 3 && Date.now() - new Date(cached[0].fetched_at).getTime() < FRESH_MS) {
    return json({ place: cached[0].place, cached: true, days: cached.map(shape) });
  }

  const loc = await locate(prof.district, prof.upazila);
  if (!loc) return json({ error: "Could not find your area on the weather map" }, 404);
  const daily = "temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_sum,precipitation_probability_max,relative_humidity_2m_mean,uv_index_max,shortwave_radiation_sum";
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&daily=${daily}&timezone=Asia%2FDhaka&forecast_days=3`);
  if (!r.ok) {
    if (cached?.length) return json({ place: cached[0].place, cached: true, stale: true, days: cached.map(shape) });
    return json({ error: "Weather service is not answering. Try again later." }, 502);
  }
  const d = (await r.json()).daily;
  const rows = d.time.map((day: string, i: number) => ({
    upazila: key, day, place: loc.place, lat: loc.lat, lon: loc.lon, fetched_at: new Date().toISOString(),
    tmax_c: d.temperature_2m_max[i], tmin_c: d.temperature_2m_min[i], heat_index_c: d.apparent_temperature_max[i],
    rain_mm: d.precipitation_sum[i], rain_prob_pct: d.precipitation_probability_max[i], humidity_pct: Math.round(d.relative_humidity_2m_mean[i]),
    uv_max: d.uv_index_max[i], radiation_mj: d.shortwave_radiation_sum[i],
  }));
  await db.from("weather_cache").upsert(rows, { onConflict: "upazila,day" });
  return json({ place: loc.place, cached: false, days: rows.map(shape) });
});

function shape(r: Record<string, unknown>) {
  const n = (v: unknown) => (v == null ? null : Number(v));
  return { day: r.day, tmax_c: n(r.tmax_c), tmin_c: n(r.tmin_c), heat_index_c: n(r.heat_index_c), rain_mm: n(r.rain_mm),
    rain_prob_pct: n(r.rain_prob_pct), humidity_pct: n(r.humidity_pct), radiation_mj: n(r.radiation_mj), uv_max: n(r.uv_max) };
}
