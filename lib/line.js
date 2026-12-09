// LINE Messaging API（沒設權杖就安靜略過，網頁照樣能用）
import { createHmac, timingSafeEqual } from 'node:crypto';
const TOKEN = () => process.env.LINE_CHANNEL_ACCESS_TOKEN || '';

export const lineReady = () => Boolean(TOKEN());

export function verifySignature(raw, sig) {
  const secret = process.env.LINE_CHANNEL_SECRET || '';
  if (!secret || !sig) return false;
  const a = createHmac('sha256', secret).update(raw).digest();
  const b = Buffer.from(String(sig), 'base64');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function call(path, body) {
  if (!TOKEN()) return { skipped: true };
  const r = await fetch(`https://api.line.me/v2/bot/message/${path}`, {
    method: 'POST', headers: { Authorization: `Bearer ${TOKEN()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { ok: r.ok, status: r.status, text: r.ok ? '' : (await r.text()).slice(0, 200) };
}
export const push = (to, messages) => (to ? call('push', { to, messages }) : { skipped: true });
export const reply = (replyToken, messages) => call('reply', { replyToken, messages });
