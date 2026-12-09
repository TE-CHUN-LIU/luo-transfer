// 會員中心資料：GET ?t=票 → 會員資料＋預約；POST {t, name, phone} 改資料
import { readMemberToken, memberToken } from '../lib/member.js';
import { rest } from '../lib/supa.js';
import { plan } from '../lib/plan.js';
import { body } from '../lib/http.js';

const COLS = 'code,trip_group,leg,status,service,flight_no,flight_kind,airport,flight_time,start_at,end_at,address,area,passengers,luggage,child_seat,car_type,pickup_at,travel_min,car_pref,bags,kid_ages,pay_method,est_price,price';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const b = req.method === 'POST' ? body(req) : (req.query || {});
  const uid = readMemberToken(b.t);
  if (!uid) return res.status(401).json({ message: '會員連結過期了，請回官方 LINE 再按一次「我的預約」。' });
  try {
    if (req.method === 'POST') {
      const name = String(b.name || '').trim().slice(0, 30); const phone = String(b.phone || '').replace(/[\s-]/g, '');
      if (!name || !/^(09\d{8}|0\d{8,9}|\+\d{8,15})$/.test(phone)) return res.status(400).json({ message: '姓名或手機格式不對' });
      const ph2 = String(b.phone2 || '').replace(/[\s-]/g, '');
      const row = { line_user_id: uid, name, phone, phone2: ph2 || null, line_id: String(b.line_id || '').trim().slice(0, 40) || null,
        whatsapp: String(b.whatsapp || '').replace(/[^\d+]/g, '').slice(0, 20) || null,
        contact_pref: ['電話', 'LINE', 'WhatsApp'].includes(b.contact_pref) ? b.contact_pref : '電話', updated_at: new Date().toISOString() };
      await rest('luo_members?on_conflict=line_user_id', { method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=minimal' });
      return res.status(200).json({ ok: true });
    }
    const [m] = await rest(`luo_members?line_user_id=eq.${uid}&select=name,phone,phone2,line_id,whatsapp,contact_pref,addresses,booking_count,first_at`);
    const list = await rest(`luo_bookings?line_user_id=eq.${uid}&select=${COLS}&order=pickup_at.desc&limit=50`);
    const now = Date.now();
    const rows = list.map((x) => ({ ...x, plan: plan(x) }));
    return res.status(200).json({
      member: m || { name: null, phone: null, addresses: [], booking_count: 0 },
      upcoming: rows.filter((x) => x.plan.blockEnd > now && x.status !== 'cancelled' && x.status !== 'done').reverse(),
      past: rows.filter((x) => !(x.plan.blockEnd > now && x.status !== 'cancelled' && x.status !== 'done')),
      t: memberToken(uid), // 每次打開就續期
    });
  } catch { return res.status(500).json({ message: '讀取失敗，請稍後再試' }); }
}
