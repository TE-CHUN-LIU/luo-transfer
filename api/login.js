// 後台密碼登入（另有系統總覽單一登入 /api/sso）
import { timingSafeEqual, createHash } from 'node:crypto';
import { issueSessionCookie, clearSessionCookie } from '../lib/session.js';
import { body } from '../lib/http.js';

const hash = (s) => createHash('sha256').update(String(s)).digest();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ message: '只接受 POST' });
  const b = body(req);
  if (b.logout) { res.setHeader('Set-Cookie', clearSessionCookie); return res.status(200).json({ ok: true }); }
  const pw = process.env.ADMIN_PASSWORD || '';
  if (!pw || !process.env.ADMIN_SESSION_SECRET) return res.status(404).json({ message: '後台還沒設定密碼' });
  if (!timingSafeEqual(hash(b.password || ''), hash(pw))) {
    await new Promise((r) => setTimeout(r, 800));
    return res.status(401).json({ message: '密碼不對' });
  }
  res.setHeader('Set-Cookie', issueSessionCookie('owner'));
  return res.status(200).json({ ok: true });
}
