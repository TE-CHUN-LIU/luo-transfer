// 司機後台資料：行事曆區間清單（含準備時間與撞期）、單筆明細（含截圖）、更新狀態與上車時間
import { readSession } from '../lib/session.js';
import { rest, signRead } from '../lib/supa.js';
import { push, lineReady } from '../lib/line.js';
import { plan, conflicts } from '../lib/plan.js';
import { customerConfirmed, rateAsk, driverAssigned, driverUnassigned } from '../lib/messages.js';
import { ownerId } from '../lib/owner.js';
import { body } from '../lib/http.js';
import { estimate } from '../lib/eta.js';
import { departGuess } from './eta.js';

const COLS = 'phone2,line_id,whatsapp,contact_pref,eta_source,eta_km,code,created_at,status,service,trip_group,leg,name,phone,line_user_id,flight_no,flight_kind,airport,flight_time,start_at,end_at,address,area,passengers,luggage,child_seat,car_type,note,photos,car_pref,bags,kid_ages,extra_stop,pay_method,est_price,est_from,price,feedback,travel_min,pickup_at,owner_note,is_sample,driver_id';
const DCOLS = 'id,name,phone,car,plate,color,active,sort,bind_code,line_user_id';
const pubDriver = ({ line_user_id, ...d }) => ({ ...d, bound: Boolean(line_user_id) });
async function drivers() { return rest(`luo_drivers?select=${DCOLS}&order=sort.asc,id.asc`); }
const withPlan = (b) => { const p = plan(b); return { ...b, plan: p }; };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const s = readSession(req);
  if (!s) return res.status(401).json({ message: '請先登入' });
  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      if (q.members) {
        const ms = await rest('luo_members?select=line_user_id,name,phone,phone2,line_id,whatsapp,contact_pref,booking_count,first_at,last_booking_at,addresses&order=last_booking_at.desc.nullslast&limit=300');
        return res.status(200).json({ members: ms.map(({ line_user_id, ...m }) => ({ ...m, id: line_user_id.slice(-6) })) });
      }
      if (q.code) {
        const [b] = await rest(`luo_bookings?code=eq.${encodeURIComponent(q.code)}&select=${COLS}`);
        if (!b) return res.status(404).json({ message: '找不到這筆' });
        const sib = b.trip_group ? await rest(`luo_bookings?trip_group=eq.${b.trip_group}&select=code,service,flight_time,start_at,status`) : [];
        return res.status(200).json({ booking: withPlan(b), photos: await signRead(b.photos || []), siblings: sib.filter((x) => x.code !== b.code) });
      }
      const from = new Date(q.from || Date.now() - 86400_000).toISOString();
      const to = new Date(q.to || Date.now() + 31 * 86400_000).toISOString();
      const list = await rest(`luo_bookings?pickup_at=gte.${from}&pickup_at=lt.${to}&select=${COLS}&order=pickup_at.asc&limit=500`);
      const pending = await rest('luo_bookings?status=eq.pending&select=code&limit=200');
      const ds = await drivers();
      const n = Math.max(1, ds.filter((d) => d.active).length);
      return res.status(200).json({ who: s.who, line: lineReady(), list: list.map(withPlan), conflicts: conflicts(list, n), pending: pending.length, drivers: ds.map(pubDriver) });
    }
    if (req.method === 'POST') {
      const b = body(req);
      if (b.driver) { // 新增或修改司機
        const d = b.driver; const clean = (v, n) => String(v ?? '').trim().slice(0, n);
        const row = { name: clean(d.name, 20) || '司機', phone: clean(d.phone, 20) || null, car: clean(d.car, 30) || null, plate: clean(d.plate, 12).toUpperCase() || null, active: d.active !== false };
        if (d.color) row.color = clean(d.color, 10);
        if (d.id) await rest(`luo_drivers?id=eq.${Number(d.id)}`, { method: 'PATCH', body: row, prefer: 'return=minimal' });
        else await rest('luo_drivers', { method: 'POST', body: [{ ...row, bind_code: String(Math.floor(100000 + Math.random() * 900000)), sort: 99, color: row.color || 'green' }], prefer: 'return=minimal' });
        return res.status(200).json({ drivers: (await drivers()).map(pubDriver) });
      }
      const code = String(b.code || '');
      const [cur] = await rest(`luo_bookings?code=eq.${encodeURIComponent(code)}&select=${COLS}`);
      if (!cur) return res.status(404).json({ message: '找不到這筆' });
      const patch = { updated_at: new Date().toISOString() };
      if (['pending', 'confirmed', 'done', 'cancelled'].includes(b.status)) patch.status = b.status;
      if (b.travel_min !== undefined) patch.travel_min = Math.max(5, Math.min(600, Number(b.travel_min) || 60));
      if (b.pickup_at) { const d = new Date(b.pickup_at); if (!Number.isNaN(d.getTime())) patch.pickup_at = d.toISOString(); }
      if (b.reestimate && cur.service !== 'charter') {
        const e = await estimate({ service: cur.service, airport: cur.airport, address: cur.address, departMs: departGuess(cur) }).catch(() => null);
        if (!e) return res.status(200).json({ booking: withPlan(cur), message: '地圖找不到這個地址，請手動填車程' });
        Object.assign(patch, { travel_min: e.minutes, eta_source: e.source, eta_km: e.km });
        b.reset_pickup = true;
      }
      if (b.reset_pickup) { const p = plan({ ...cur, ...patch, pickup_at: null }); patch.pickup_at = new Date(p.pickupAt).toISOString(); }
      if (b.price !== undefined) patch.price = b.price === '' || b.price === null ? null : Math.max(0, Math.min(99999, Math.round(Number(b.price) || 0)));
      if (typeof b.owner_note === 'string') patch.owner_note = b.owner_note.slice(0, 500);
      if (b.driver_id !== undefined) patch.driver_id = b.driver_id === '' || b.driver_id === null ? null : Number(b.driver_id) || null;
      const [nb] = await rest(`luo_bookings?code=eq.${encodeURIComponent(code)}`, { method: 'PATCH', body: patch, prefer: 'return=representation' });
      let pushed = null; let driverPushed = null;
      const ds = await drivers(); const dOf = (id) => ds.find((d) => d.id === id) || null;
      const drv = dOf(nb.driver_id);
      if ('driver_id' in patch && patch.driver_id !== cur.driver_id) {
        const owner = await ownerId();
        const was = dOf(cur.driver_id);
        if (was?.line_user_id && was.line_user_id !== owner) await push(was.line_user_id, [{ type: 'text', text: driverUnassigned(nb) }]).catch(() => {});
        if (drv?.line_user_id && drv.line_user_id !== owner) driverPushed = await push(drv.line_user_id, [{ type: 'text', text: driverAssigned(nb) }]).catch(() => null);
        else if (drv) driverPushed = { ok: false, reason: drv.line_user_id ? 'self' : 'unbound' };
      }
      if (patch.status === 'confirmed' && cur.status !== 'confirmed' && nb.line_user_id) {
        pushed = await push(nb.line_user_id, [{ type: 'text', text: customerConfirmed(nb, drv) }]);
      }
      if (patch.status === 'done' && cur.status !== 'done' && nb.line_user_id && !nb.feedback) {
        pushed = await push(nb.line_user_id, [rateAsk(nb.code)]);
      }
      return res.status(200).json({ booking: withPlan(nb), pushed, driverPushed });
    }
    return res.status(405).json({ message: '不支援' });
  } catch (e) {
    return res.status(500).json({ message: '讀取失敗，請重新整理' });
  }
}
