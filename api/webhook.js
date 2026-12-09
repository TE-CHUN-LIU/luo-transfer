// LINE webhook：加好友歡迎、圖文選單 postback（kw:xxx，不在聊天室送字）、關鍵字、
// 客人傳預約編號 → 綁定這筆預約（之後確認通知推到這裡）、司機打「綁定 <碼>」→ 新預約推給他
import { timingSafeEqual, createHash } from 'node:crypto';
import { verifySignature, reply } from '../lib/line.js';
import { readRaw, SITE } from '../lib/http.js';
import { rest } from '../lib/supa.js';
import { setOwner } from '../lib/owner.js';
import { legLines } from '../lib/messages.js';

export const config = { api: { bodyParser: false } };

const PHONE = () => process.env.OWNER_PHONE || '0906800735';
const BOOK_URL = () => (process.env.LIFF_ID ? `https://liff.line.me/${process.env.LIFF_ID}` : `${SITE()}/`);
const same = (a, b) => { const h = (x) => createHash('sha256').update(String(x)).digest(); return timingSafeEqual(h(a), h(b)); };

function bookButton(text) {
  return {
    type: 'template', altText: text.split('\n')[0],
    template: {
      type: 'buttons', text: text.slice(0, 160),
      actions: [
        { type: 'uri', label: '線上預約', uri: BOOK_URL() },
        { type: 'uri', label: '直接來電', uri: `tel:${PHONE()}` },
      ],
    },
  };
}

export const ANSWERS = {
  '預約': () => [bookButton('機場接送、包車都可以線上預約。\n填好班機並上傳訂位截圖，司機核對後回覆確認。')],
  '價目': () => [{ type: 'text', text: '車資依上下車地點、車型、時段計算。\n線上預約填好地址送出，司機會回覆報價，確認後才算成立。' }],
  '車型': () => [{ type: 'text', text: '轎車：乘客 1–3 位、行李 2–3 件\n休旅車：乘客 1–4 位、行李 4–5 件\n九人座：乘客 5–8 位或行李多\n兒童座椅可加裝，預約時選即可。' }],
  '須知': () => [{ type: 'text', text: '1. 送機：國際線建議起飛前 2.5 小時到機場，國內線 1 小時。\n2. 接機：司機會留意班機落地時間，延誤也會等。\n3. 凌晨班機請特別確認日期，00:00 之後算隔天。\n4. 班機改時間請直接在這裡傳訊息。' }],
  '聯絡': () => [bookButton(`羅先生 ${PHONE()}\n也可以直接在這裡留言。`)],
};

function match(text) {
  const s = String(text || '').trim();
  if (/我的預約|查預約/.test(s)) return '我的預約';
  if (/預約|訂車|叫車|接送|接機|送機|包車/.test(s)) return '預約';
  if (/價|多少錢|費用|報價/.test(s)) return '價目';
  if (/車型|幾人|行李/.test(s)) return '車型';
  if (/須知|注意|延誤/.test(s)) return '須知';
  if (/電話|聯絡/.test(s)) return '聯絡';
  return null;
}

async function myBookings(uid) {
  const now = new Date(Date.now() - 6 * 3600_000).toISOString();
  const list = await rest(`luo_bookings?line_user_id=eq.${uid}&pickup_at=gte.${now}&status=neq.cancelled&select=*&order=pickup_at.asc&limit=5`);
  if (!list.length) return [bookButton('目前沒有進行中的預約。\n送出預約後，把預約編號傳到這裡，之後的確認通知就會送到這個聊天室。')];
  const st = { pending: '待司機確認', confirmed: '已確認', done: '已完成' };
  return [{ type: 'text', text: list.map((b) => [`${b.code}｜${st[b.status] || b.status}`, ...legLines(b).L].join('\n')).join('\n\n') }];
}

async function bindBooking(uid, code) {
  const rows = await rest(`luo_bookings?or=(code.eq.${code},trip_group.eq.${code})&select=*&order=pickup_at.asc`);
  if (!rows.length) return [{ type: 'text', text: `找不到預約編號 ${code}，請確認後再傳一次，或直接來電 ${PHONE()}。` }];
  if (rows.some((r) => r.line_user_id && r.line_user_id !== uid)) return [{ type: 'text', text: '這個預約編號已經綁定在別的 LINE 帳號。' }];
  await rest(`luo_bookings?or=(code.eq.${code},trip_group.eq.${code})`, { method: 'PATCH', body: { line_user_id: uid, updated_at: new Date().toISOString() }, prefer: 'return=minimal' });
  const lines = rows.map((b) => legLines(b).L.join('\n')).join('\n\n');
  return [{ type: 'text', text: `已收到 ${code}，之後的確認通知會傳到這裡。\n\n${lines}\n\n司機核對截圖後會再通知您上車時間。` }];
}

async function handle(ev) {
  const uid = ev.source?.userId;
  if (ev.type === 'follow') return reply(ev.replyToken, [bookButton('謝謝加入。機場接送、專車預約都可以在這裡完成。\n下方選單按「線上預約」就能開始。')]);
  let key = null; let text = '';
  if (ev.type === 'postback' && String(ev.postback?.data || '').startsWith('kw:')) key = ev.postback.data.slice(3);
  if (ev.type === 'message' && ev.message?.type === 'text') { text = ev.message.text.trim(); key = match(text); }
  const bind = /^綁定\s*(\S+)$/.exec(text);
  if (bind && uid && process.env.OWNER_BIND_CODE && same(bind[1], process.env.OWNER_BIND_CODE)) {
    await setOwner(uid);
    return reply(ev.replyToken, [{ type: 'text', text: '綁定完成。之後有新預約會推到這個聊天室。' }]);
  }
  const code = /\b(LT[0-9A-F]{6}|SAMPLE\d)\b/i.exec(text)?.[1]?.toUpperCase();
  if (code && uid) return reply(ev.replyToken, await bindBooking(uid, code));
  if (key === '我的預約' && uid) return reply(ev.replyToken, await myBookings(uid));
  if (key && ANSWERS[key]) return reply(ev.replyToken, ANSWERS[key]());
  return null;
}

export default async function handler(req, res) {
  const raw = await readRaw(req);
  if (!verifySignature(raw, req.headers['x-line-signature'])) return res.status(401).end();
  let events = [];
  try { events = JSON.parse(raw.toString('utf8')).events || []; } catch { /* 空事件 */ }
  for (const ev of events) { try { await handle(ev); } catch (e) { console.error('webhook', e.message); } }
  return res.status(200).json({ ok: true });
}
