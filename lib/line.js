// LINE Messaging API（沒設權杖就安靜略過，網頁照樣能用）
import { createHmac, timingSafeEqual } from 'node:crypto';
// 權杖：有長期權杖就用；否則用 Channel ID＋secret 換無狀態權杖（15 分鐘，快取 10 分鐘）
let cache = { t: '', exp: 0 };
async function token() {
  if (process.env.LINE_CHANNEL_ACCESS_TOKEN) return process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const id = process.env.LINE_CHANNEL_ID; const sec = process.env.LINE_CHANNEL_SECRET;
  if (!id || !sec) return '';
  if (cache.t && cache.exp > Date.now()) return cache.t;
  const r = await fetch('https://api.line.me/oauth2/v3/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: sec }) });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) return '';
  cache = { t: j.access_token, exp: Date.now() + 10 * 60_000 };
  return cache.t;
}

export const lineReady = () => Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN || (process.env.LINE_CHANNEL_ID && process.env.LINE_CHANNEL_SECRET));

export function verifySignature(raw, sig) {
  const secret = process.env.LINE_CHANNEL_SECRET || '';
  if (!secret || !sig) return false;
  const a = createHmac('sha256', secret).update(raw).digest();
  const b = Buffer.from(String(sig), 'base64');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function call(path, body) {
  const tk = await token();
  if (!tk) return { skipped: true };
  const r = await fetch(`https://api.line.me/v2/bot/message/${path}`, {
    method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { ok: r.ok, status: r.status, text: r.ok ? '' : (await r.text()).slice(0, 200) };
}
export const push = (to, messages) => (to ? call('push', { to, messages }) : { skipped: true });
export const reply = (replyToken, messages) => call('reply', { replyToken, messages });
