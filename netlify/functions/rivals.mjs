// glorifybrando: Marvel Rivals account lookup
// Netlify runs this at https://YOUR-NETLIFY-SITE/api/rivals?player=NAME_OR_UID
// It needs one environment variable in Netlify: MR_API_KEY (your key from marvelrivalsapi.com).

const API = "https://marvelrivalsapi.com/api/v1";
const ROMAN = { 1: "I", 2: "II", 3: "III" };

export default async (req) => {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json; charset=utf-8",
  };
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const reply = (status, body, extra = {}) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, ...extra } });

  const key = (globalThis.Netlify && Netlify.env.get("MR_API_KEY")) || process.env.MR_API_KEY;
  if (!key) return reply(500, { error: "The site owner hasn't added the stats key yet." });

  const player = (new URL(req.url).searchParams.get("player") || "").trim();
  if (!player) return reply(400, { error: "Type your in-game name or UID first." });
  if (player.length > 40 || !/^[\p{L}\p{N} _.#-]+$/u.test(player))
    return reply(400, { error: "That name has characters the lookup can't use." });

  const headers = { "X-API-Key": key, Accept: "application/json" };
  // Ask for a fresh copy of the profile, but don't wait long for it.
  try { await Promise.race([fetch(API + "/player/" + encodeURIComponent(player) + "/update", { headers }), new Promise((r) => setTimeout(r, 2500))]); } catch (e) {}

  let data;
  try {
    const r = await fetch(API + "/player/" + encodeURIComponent(player), { headers });
    if (r.status === 404) return reply(404, { error: "No Marvel Rivals player found with that name. Try your UID from your in-game profile." });
    if (r.status === 401 || r.status === 403) return reply(502, { error: "The stats service rejected this site's key." });
    if (r.status === 429) return reply(429, { error: "Too many lookups right now. Try again in a minute." });
    if (!r.ok) return reply(502, { error: "The stats service is having trouble (" + r.status + "). Try again later." });
    data = await r.json();
  } catch (e) {
    return reply(502, { error: "Couldn't reach the stats service. Try again later." });
  }
  if (data && data.is_private) return reply(403, { error: "This profile is private in Marvel Rivals, so its stats can't be loaded." });

  return reply(200, trim(data), { "Cache-Control": "public, max-age=60", "Netlify-CDN-Cache-Control": "public, max-age=120" });
};

export const config = { path: "/api/rivals" };

function trim(d) {
  const p = (d && d.player) || {};
  const seasons = (p.info && p.info.rank_game_season) || {};
  const latest = Object.values(seasons).sort((a, b) => (b.update_time || 0) - (a.update_time || 0))[0] || {};
  const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const hero = (h) => ({ name: h.hero_name, matches: n(h.matches), wins: n(h.wins), kills: n(h.kills), deaths: n(h.deaths), assists: n(h.assists) });
  return {
    name: d.name || p.name || "",
    uid: d.uid || p.uid || null,
    rank: rankName(p.rank && p.rank.rank),
    rs: latest.rank_score != null ? Math.round(Number(latest.rank_score)) : null,
    heroesRanked: (d.heroes_ranked || []).map(hero),
    heroesUnranked: (d.heroes_unranked || []).map(hero),
  };
}

function rankName(s) {
  if (!s) return "";
  const t = String(s).trim().replace(/\s+/g, " ");
  const m = t.match(/^(.*?)\s*\b(3|2|1|iii|ii|i)$/i);
  const base = (m ? m[1] : t).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  if (!m) return base;
  return base + " " + (/^\d$/.test(m[2]) ? ROMAN[m[2]] : m[2].toUpperCase());
}
