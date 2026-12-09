// 用 Google 帳號登入後台（2026-12-09）：共用登入頁 login.li-chun.com/glogin/?to=luo 登入後，把 Google 憑證放在 /admin/#g= 帶回來，
// 這裡向 Google 驗（aud 是家群那組用戶端、iss 是 Google、信箱已驗證、沒過期），信箱在白名單才發後台 session。
// 羅先生的 Google 帳號是用 Yahoo 信箱註冊的（35319986@yahoo.com.tw），Google 回來的 email 就是這個。
import { issueSessionCookie } from '../lib/session.js';
import { body } from '../lib/http.js';

const CLIENT_ID = '520989450355-kstt36vg3b9n8murb6quvi3jpnjvfa8d.apps.googleusercontent.com';
const DEFAULT_EMAILS = ['35319986@yahoo.com.tw', 'ty0220722000@gmail.com']; // 羅先生、家群（維護用）
export const allowed = () => (process.env.ADMIN_EMAILS ? process.env.ADMIN_EMAILS.split(',') : DEFAULT_EMAILS).map((s) => s.trim().toLowerCase()).filter(Boolean);

export async function verifyGoogle(cred, now = Date.now(), fx = fetch) {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(String(cred || ''))) return { error: 'Google 驗證沒有通過，請再按一次。' };
  let p = null;
  try { const r = await fx('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(cred)); p = r.ok ? await r.json() : null; } catch { p = null; }
  const aud = process.env.GOOGLE_CLIENT_ID || CLIENT_ID;
  if (!p || p.aud !== aud || !/^(https:\/\/)?accounts\.google\.com$/.test(String(p.iss)) || String(p.email_verified) !== 'true' || !(Number(p.exp) * 1000 > now)) return { error: 'Google 驗證沒有通過，請再按一次。' };
  const email = String(p.email || '').toLowerCase();
  if (!allowed().includes(email)) return { error: `${email} 沒有後台權限。請用羅先生的 Google 帳號登入，或改用密碼。`, email };
  return { email };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ message: '只接受 POST' });
  if (!process.env.ADMIN_SESSION_SECRET) return res.status(404).json({ message: '後台還沒設定' });
  const v = await verifyGoogle(body(req).credential);
  if (v.error) { await new Promise((r) => setTimeout(r, 500)); return res.status(401).json({ message: v.error }); }
  res.setHeader('Set-Cookie', issueSessionCookie(v.email));
  return res.status(200).json({ ok: true, email: v.email });
}
