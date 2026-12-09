// 車程推估：地址 → 座標 → 開車路線分鐘數
// 有 GOOGLE_MAPS_KEY：Google Routes（含預估路況、指定出發時間）
// 沒有：OpenStreetMap 免費路線（不含路況）× 尖峰係數，數字偏保守
import { rest } from './supa.js';
import { taipeiParts } from './plan.js';

export const AIRPORT_LL = {
  '桃園機場 第一航廈': [25.0797, 121.2342],
  '桃園機場 第二航廈': [25.0777, 121.2328],
  '桃園機場 第三航廈': [25.0767, 121.2310],
  '松山機場': [25.0694, 121.5525],
  '台中機場': [24.2647, 120.6206],
  '高雄機場': [22.5771, 120.3500],
};

// 門牌查不到 → 依序退到巷、路段、行政區
export function candidates(addr) {
  const a = String(addr || '').replace(/臺/g, '台').replace(/\s+/g, '').replace(/[（(].*?[)）]/g, '').replace(/【.*?】/g, '');
  const out = [];
  const push = (x) => { x = x.replace(/[,，、]+$/, ''); if (x && !out.includes(x)) out.push(x); };
  const noFloor = a.replace(/\d+樓.*$/, '').replace(/[之-]\d+$/, '');
  push(noFloor);
  push(noFloor.replace(/\d+(之\d+)?號.*$/, ''));
  push(noFloor.replace(/\d+巷.*$/, ''));
  push(noFloor.replace(/\d+弄.*$/, '').replace(/\d+巷.*$/, ''));
  const m = /^(..[市縣])(.{1,3}?[區鄉鎮市])/.exec(a);
  if (m) push(m[1] + m[2]);
  return out.filter((x) => x.length >= 3);
}

async function cached(q) {
  try { const [r] = await rest(`luo_geo_cache?q=eq.${encodeURIComponent(q)}&select=lat,lng,label`); return r || null; } catch { return null; }
}
async function save(q, hit) {
  try { await rest('luo_geo_cache?on_conflict=q', { method: 'POST', body: [{ q, ...hit }], prefer: 'resolution=merge-duplicates,return=minimal' }); } catch { /* 快取失敗不影響 */ }
}

export async function geocode(addr) {
  for (const q of candidates(addr)) {
    const c = await cached(q);
    if (c) return { ...c, q, exact: q === candidates(addr)[0] };
    const u = new URL('https://nominatim.openstreetmap.org/search');
    u.search = new URLSearchParams({ q, format: 'json', limit: '1', countrycodes: 'tw' });
    const r = await fetch(u, { headers: { 'User-Agent': 'luo-transfer/1.0 (booking demo)', 'Accept-Language': 'zh-TW' } }).catch(() => null);
    const j = r && r.ok ? await r.json().catch(() => []) : [];
    if (j[0]) {
      const hit = { lat: Number(j[0].lat), lng: Number(j[0].lon), label: String(j[0].display_name).split(',').slice(0, 3).join(' ') };
      await save(q, hit);
      return { ...hit, q, exact: q === candidates(addr)[0] };
    }
    await new Promise((s) => setTimeout(s, 1000)); // 免費服務一秒一次
  }
  return null;
}

// 沒路況資料時的保守係數（推估值，司機可在後台改）
export function rushFactor(ms) {
  const p = taipeiParts(ms); const wd = '日一二三四五六'.indexOf(p.wd); const h = p.h + Number(p.hm.slice(3)) / 60;
  const weekday = wd >= 1 && wd <= 5;
  if (weekday && ((h >= 7 && h < 9.5) || (h >= 17 && h < 19.5))) return 1.5;
  if (h >= 23 || h < 5.5) return 1.1;
  return 1.25;
}
export const round5 = (m) => Math.max(10, Math.ceil(m / 5) * 5);

async function google(from, to, departMs) {
  const key = process.env.GOOGLE_MAPS_KEY;
  if (!key) return null;
  const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters' },
    body: JSON.stringify({
      origin: { location: { latLng: { latitude: from[0], longitude: from[1] } } },
      destination: { location: { latLng: { latitude: to[0], longitude: to[1] } } },
      travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE',
      ...(departMs > Date.now() + 60_000 ? { departureTime: new Date(departMs).toISOString() } : {}),
    }),
  }).catch(() => null);
  const j = r && r.ok ? await r.json().catch(() => ({})) : {};
  const rt = j.routes?.[0];
  if (!rt?.duration) return null;
  return { min: Number(String(rt.duration).replace('s', '')) / 60, km: rt.distanceMeters / 1000, source: 'google' };
}

async function osrm(from, to) {
  const u = `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=false`;
  const r = await fetch(u).catch(() => null);
  const j = r && r.ok ? await r.json().catch(() => ({})) : {};
  const rt = j.routes?.[0];
  return rt ? { min: rt.duration / 60, km: rt.distance / 1000, source: 'osm' } : null;
}

// service: dropoff（地址→機場）/ pickup（機場→地址）；departMs＝大約出發時間（算尖峰用）
export async function estimate({ service, airport, address, departMs }) {
  const ap = AIRPORT_LL[airport];
  if (!ap || !address) return null;
  const g = await geocode(address);
  if (!g) return null;
  const pt = [g.lat, g.lng];
  const [from, to] = service === 'pickup' ? [ap, pt] : [pt, ap];
  let r = await google(from, to, departMs);
  if (r) r.minutes = round5(r.min * 1.1);
  else {
    r = await osrm(from, to);
    if (!r) return null;
    r.factor = rushFactor(departMs || Date.now());
    r.minutes = round5(r.min * r.factor);
  }
  return { minutes: r.minutes, raw: Math.round(r.min), km: Math.round(r.km), source: r.source, factor: r.factor || null, matched: g.label, exact: g.exact, q: g.q };
}
