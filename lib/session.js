// 後台登入狀態（cookie，HMAC 簽章，12 小時）＋ 系統總覽單一登入票驗證
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SSO_SYSTEMS = ['luo-transfer'];
const COOKIE = 'lt_admin';

export function verifySsoTicket(ticket, secret, now = Date.now()) {
  if (!/^[0-9a-f]{64}$/.test(String(secret || ''))) return null;
  const parts = String(ticket || '').split('~');
  if (parts.length !== 5 || !/^[0-9a-f]{64}$/.test(parts[4]) || !/^[0-9a-f]{32}$/.test(parts[3])) return null;
  const expected = createHmac('sha256', secret).update(parts.slice(0, 4).join('~')).digest();
  const given = Buffer.from(parts[4], 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const exp = Number(parts[2]);
  if (!SSO_SYSTEMS.includes(parts[0]) || !(exp > now) || exp > now + 5 * 60_000) return null;
  return { system: parts[0], who: parts[1].slice(0, 60), exp, nonce: parts[3] };
}

function sign(payload) {
  return createHmac('sha256', process.env.ADMIN_SESSION_SECRET || '').update(payload).digest('hex');
}

export function issueSessionCookie(who, now = Date.now()) {
  const payload = `${who.replace(/[^0-9a-zA-Z._@+-]/g, '').slice(0, 60) || 'platform'}~${now + 12 * 3600_000}`;
  const v = `${payload}~${sign(payload)}`;
  return `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${12 * 3600}`;
}

export function readSession(req, now = Date.now()) {
  if (!process.env.ADMIN_SESSION_SECRET) return null;
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.cookie || '');
  if (!m) return null;
  const parts = m[1].split('~');
  if (parts.length !== 3) return null;
  const expected = Buffer.from(sign(parts.slice(0, 2).join('~')), 'hex');
  const given = Buffer.from(parts[2], 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (!(Number(parts[1]) > now)) return null;
  return { who: parts[0] };
}

export const clearSessionCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
