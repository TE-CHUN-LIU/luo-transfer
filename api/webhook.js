// LINE webhook：加好友送歡迎＋預約按鈕；圖文選單按鈕用 postback（kw:xxx），不在聊天室送字
import { verifySignature, reply } from '../lib/line.js';
import { readRaw, SITE } from '../lib/http.js';

export const config = { api: { bodyParser: false } };

const PHONE = () => process.env.OWNER_PHONE || '0906800735';

function bookButton(text) {
  return {
    type: 'template', altText: text.split('\n')[0],
    template: {
      type: 'buttons', text: text.slice(0, 160),
      actions: [
        { type: 'uri', label: '線上預約', uri: process.env.LIFF_ID ? `https://liff.line.me/${process.env.LIFF_ID}` : `${SITE()}/` },
        { type: 'uri', label: '直接來電', uri: `tel:${PHONE()}` },
      ],
    },
  };
}

export const ANSWERS = {
  '預約': () => [bookButton('機場接送、包車都可以線上預約。\n填好班機並上傳訂位截圖，司機核對後回覆確認。')],
  '價目': () => [{ type: 'text', text: '車資依上下車地點、車型、時段計算。\n線上預約填好地址就送出，司機會回覆報價，確認後才算成立。' }],
  '車型': () => [{ type: 'text', text: '轎車：乘客 1–3 位、行李 2–3 件\n休旅車：乘客 1–4 位、行李 4–5 件\n九人座：乘客 5–8 位或行李多\n兒童座椅可加裝，預約時勾選即可。' }],
  '須知': () => [{ type: 'text', text: '1. 送機：國際線建議起飛前 2.5 小時到機場，國內線 1 小時。\n2. 接機：司機會追蹤班機，延誤不用另外通知。\n3. 凌晨班機請特別確認日期，00:00 之後算隔天。\n4. 班機改時間請直接在這裡傳訊息。' }],
  '聯絡': () => [bookButton(`羅先生 ${PHONE()}\n也可以直接在這裡留言。`)],
};

function match(text) {
  const s = String(text || '').trim();
  if (/預約|訂車|叫車|接送|接機|送機|包車/.test(s)) return '預約';
  if (/價|多少錢|費用|報價/.test(s)) return '價目';
  if (/車型|幾人|行李/.test(s)) return '車型';
  if (/須知|注意|延誤/.test(s)) return '須知';
  if (/電話|聯絡/.test(s)) return '聯絡';
  return null;
}

export default async function handler(req, res) {
  const raw = await readRaw(req);
  if (!verifySignature(raw, req.headers['x-line-signature'])) return res.status(401).end();
  let events = [];
  try { events = JSON.parse(raw.toString('utf8')).events || []; } catch { /* 空事件 */ }
  for (const ev of events) {
    let key = null;
    if (ev.type === 'follow') {
      await reply(ev.replyToken, [bookButton('謝謝加入。機場接送、專車預約都可以在這裡完成。\n下方選單按「線上預約」就能開始。')]);
      continue;
    }
    if (ev.type === 'postback' && String(ev.postback?.data || '').startsWith('kw:')) key = ev.postback.data.slice(3);
    if (ev.type === 'message' && ev.message?.type === 'text') key = match(ev.message.text);
    if (key && ANSWERS[key]) await reply(ev.replyToken, ANSWERS[key]());
  }
  return res.status(200).json({ ok: true });
}
