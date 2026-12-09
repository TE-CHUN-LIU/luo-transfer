// 前台／後台問車程：{service, airport, address, flight_time(ISO 或台北時間), flight_kind}
import { estimate } from '../lib/eta.js';
import { plan, fromTaipei } from '../lib/plan.js';
import { body } from '../lib/http.js';

export function departGuess(b) {
  const f = fromTaipei(b.flight_time) || (b.flight_time ? new Date(b.flight_time) : null);
  if (!f || Number.isNaN(f.getTime())) return Date.now();
  const p = plan({ ...b, flight_time: f });
  return b.service === 'pickup' ? (p.exitAt || p.pickupAt) : p.pickupAt;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ message: '只接受 POST' });
  const b = body(req);
  if (!['dropoff', 'pickup'].includes(b.service) || String(b.address || '').length < 4) return res.status(200).json({ ok: false });
  try {
    const r = await estimate({ service: b.service, airport: b.airport, address: String(b.address).slice(0, 120), departMs: departGuess(b) });
    return res.status(200).json(r ? { ok: true, ...r } : { ok: false });
  } catch { return res.status(200).json({ ok: false }); }
}
