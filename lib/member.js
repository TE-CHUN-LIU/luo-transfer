// 會員＝LINE 好友。用 LINE userId 當會員編號，不另設帳密。
// 會員中心網址帶簽章票（30 天），從官方 LINE 按「我的預約」拿到。
import { createHmac, timingSafeEqual } from 'node:crypto';
import { rest } from './supa.js';

const SECRET = () => process.env.MEMBER_SECRET || '';
const DAYS = 30;

export function memberToken(uid, now = Date.now()) {
  if (!SECRET() || !/^U[0-9a-f]{32}$/.test(uid)) return '';
  const exp = Math.floor(now / 1000) + DAYS * 86400;
  const head = `${uid}.${exp}`;
  return `${head}.${createHmac('sha256', SECRET()).update(head).digest('base64url')}`;
}

export function readMemberToken(t, now = Date.now()) {
  if (!SECRET()) return null;
  const m = /^(U[0-9a-f]{32})\.(\d{9,11})\.([A-Za-z0-9_-]{43})$/.exec(String(t || ''));
  if (!m) return null;
  const want = createHmac('sha256', SECRET()).update(`${m[1]}.${m[2]}`).digest();
  const got = Buffer.from(m[3], 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  if (Number(m[2]) * 1000 < now) return null;
  return m[1];
}

// 預約成立或綁定時更新會員資料：姓名電話用最新的、地址留最近 5 個不重複
export async function touchMember(uid, { name, phone, address, count = 0, extra = {} }) {
  if (!uid) return;
  const [cur] = await rest(`luo_members?line_user_id=eq.${uid}&select=*`);
  const addrs = [address, ...((cur?.addresses) || [])].filter(Boolean).filter((a, i, arr) => arr.indexOf(a) === i).slice(0, 5);
  const row = {
    line_user_id: uid, name: name || cur?.name || null, phone: phone || cur?.phone || null, addresses: addrs,
    booking_count: (cur?.booking_count || 0) + count, updated_at: new Date().toISOString(),
    ...(count ? { last_booking_at: new Date().toISOString() } : {}),
    ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)),
  };
  await rest('luo_members?on_conflict=line_user_id', { method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=minimal' });
}
