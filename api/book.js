// 客人送出預約：檢查 → 截圖從 tmp 搬到 bookings/<編號>/ → 寫表 → 推播司機（與客人）
import { randomBytes } from 'node:crypto';
import { checkBooking, plan } from '../lib/plan.js';
import { rest, exists, move } from '../lib/supa.js';
import { push } from '../lib/line.js';
import { ownerNew, customerReceived } from '../lib/messages.js';
import { body } from '../lib/http.js';
import { ownerId } from '../lib/owner.js';
import { estimate } from '../lib/eta.js';
import { departGuess } from './eta.js';
import { readMemberToken, touchMember } from '../lib/member.js';

const code = () => 'LT' + randomBytes(4).toString('hex').toUpperCase().slice(0, 6);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ message: '只接受 POST' });
  const b = body(req);
  if (b.website) return res.status(200).json({ ok: true, code: 'LT000000' }); // 機器人陷阱欄
  const { errors, warns, data } = checkBooking(b);
  const memberUid = readMemberToken(b.t);
  if (memberUid) data.line_user_id = memberUid;
  if (errors.length) return res.status(400).json({ errors, warns });
  if (warns.length && !b.confirmed) return res.status(200).json({ needConfirm: true, warns });

  const c = code();
  const photos = [];
  for (const [i, p] of data.photos.entries()) {
    if (!(await exists(p))) continue;
    const to = `bookings/${c}/${i + 1}.jpg`;
    if (await move(p, to)) photos.push(to);
  }
  const group = data.legs.length > 1 ? c : null;
  // 用地圖估車程（最多等 8 秒，失敗就用縣市預設）
  const etas = await Promise.all(data.legs.map((leg) => (leg.service === 'charter' ? null
    : Promise.race([estimate({ service: leg.service, airport: leg.airport, address: leg.address, departMs: departGuess(leg) }).catch(() => null), new Promise((r) => setTimeout(() => r(null), 8000))]))));
  const rows = data.legs.map((leg, i) => {
    const row = {
      code: data.legs.length > 1 ? `${c}-${i + 1}` : c, trip_group: group, leg: data.legs.length > 1 ? (i ? 'return' : 'go') : null,
      name: data.name, phone: data.phone, line_user_id: data.line_user_id, passengers: data.passengers, luggage: data.luggage,
      child_seat: data.child_seat, car_type: data.car_type, note: data.note, photos, ...leg,
      car_pref: data.car_pref, bags: data.bags, kid_ages: data.kid_ages, extra_stop: data.extra_stop, pay_method: data.pay_method, est_price: data.est_price, est_from: data.est_from,
      phone2: data.phone2, line_id: data.line_id, whatsapp: data.whatsapp, contact_pref: data.contact_pref,
    };
    if (etas[i]) { row.travel_min = etas[i].minutes; row.eta_source = etas[i].source; row.eta_km = etas[i].km; }
    const p = plan(row);
    row.travel_min = p.travel;
    row.pickup_at = new Date(p.pickupAt).toISOString();
    return row;
  });
  try {
    await rest('luo_bookings', { method: 'POST', body: rows, prefer: 'return=minimal' });
  } catch (e) {
    return res.status(500).json({ errors: ['系統忙線，請稍後再送一次，或直接來電'] });
  }
  if (data.line_user_id) await touchMember(data.line_user_id, { name: data.name, phone: data.phone, address: data.legs[0]?.address, count: 1, extra: { phone2: data.phone2, line_id: data.line_id, whatsapp: data.whatsapp, contact_pref: data.contact_pref } }).catch(() => {});
  const owner = await ownerId();
  const notes = [];
  if (owner) notes.push(push(owner, [{ type: 'text', text: ownerNew(rows, warns) }]));
  if (data.line_user_id) notes.push(push(data.line_user_id, [{ type: 'text', text: customerReceived(rows) }]));
  await Promise.allSettled(notes);
  return res.status(200).json({ ok: true, member: Boolean(data.line_user_id), code: c, legs: rows.map((r) => ({ code: r.code, service: r.service, pickup_at: r.pickup_at })) });
}
