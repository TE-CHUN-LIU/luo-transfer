// LINE webhook：加好友歡迎、圖文選單 postback（kw:xxx，不在聊天室送字）、關鍵字、
// 客人傳預約編號 → 綁定這筆預約（之後確認通知推到這裡）、司機打「綁定 <碼>」→ 新預約推給他
import { timingSafeEqual, createHash } from 'node:crypto';
import { verifySignature, reply, push } from '../lib/line.js';
import { readRaw, SITE } from '../lib/http.js';
import { rest } from '../lib/supa.js';
import { setOwner, ownerId } from '../lib/owner.js';
import { legLines, FB_Q, fbAsk } from '../lib/messages.js';
import { memberToken, touchMember } from '../lib/member.js';

export const config = { api: { bodyParser: false } };

const PHONE = () => process.env.OWNER_PHONE || '0906800735';
const PHONE2 = () => process.env.OWNER_PHONE2 || '0982686494';
const BASIC = () => process.env.LINE_BASIC_ID || '@424gsewf';
const CALL_URL = () => process.env.LINE_CALL_URL || 'https://lin.ee/OeWyPu8';
const SHARE_URL = () => `https://line.me/R/nv/recommendOA/${BASIC()}`;
const dash = (p) => p.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1-$2-$3');
function contactCard(text) {
  return {
    type: 'template', altText: '聯絡羅先生',
    template: {
      type: 'buttons', text: text.slice(0, 160),
      actions: [
        { type: 'uri', label: 'LINE 免費通話', uri: CALL_URL() },
        { type: 'uri', label: `打 ${dash(PHONE())}`, uri: `tel:${PHONE()}` },
        { type: 'uri', label: `打 ${dash(PHONE2())}`, uri: `tel:${PHONE2()}` },
        { type: 'uri', label: '分享給朋友', uri: SHARE_URL() },
      ],
    },
  };
}
function shareCard() {
  return {
    type: 'template', altText: '把羅先生機場接送分享給朋友',
    template: {
      type: 'buttons', text: '有朋友要出國或接機嗎？\n按下面選朋友或群組，就能把這個官方帳號傳給他。',
      actions: [
        { type: 'uri', label: '選朋友分享', uri: SHARE_URL() },
        { type: 'uri', label: '線上預約', uri: BOOK_URL() },
      ],
    },
  };
}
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
  '價目': () => [{ type: 'text', text: '機場接送參考價（送機／接機，不挑車、只分大小車）\n桃園：小車 1000/1200、大車 1200/1400\n台北：小車 1300/1500 起、大車 1500/1800 起\n新北：小車 1200/1400 起、大車 1300/1500 起\n新竹：小車 1500/1800 起、大車 1800/2100 起\n台北、新北、新竹依公里數與是否爬山報價，較遠的區域（例如信義、汐止、南港、內湖）大車約 1800/2100。\n\n安全座椅：每趟每張 200\n加點：3 公里內 100，超過另計\n臨時叫車：24 小時內加 300、三天內加 200\n包車：8 小時一天 6000 起，超時每小時 800；按小時 800／小時加基本費 1000\n刷卡加 10%。夜間凌晨不加價，連續假期另計。大溪、龍潭等偏遠地區另計。\n\n以上都是參考，實際車資以司機確認後的報價為準。' }],
  '車型': () => [{ type: 'text', text: '有小車和大車。\n大車最多可載 9 位乘客，全家出國、大件行李、高爾夫球袋都放得下；只分大車、小車，不指定車款。人多或行李多請選大車。\n安全座椅可加裝（每趟每張 200 元），預約時選孩子年齡，司機會準備反向、正向座椅或增高墊。' }],
  '須知': () => [{ type: 'text', text: '1. 送機：國際線建議起飛前 2.5 小時到機場，國內線 1 小時。\n2. 接機：司機會留意班機落地時間，延誤也會等。\n3. 凌晨班機請特別確認日期，00:00 之後算隔天。\n4. 班機改時間請直接在這裡傳訊息。' }],
  '聯絡': () => [contactCard('可以用 LINE 免費通話，也可以打手機。\n司機開車沒接到，請直接在這裡留言。')],
  '分享': () => [shareCard()],
  '常見問題': () => [{
    type: 'text', text: '想知道哪一項？點下面的按鈕。',
    quickReply: { items: [['車型', '車型介紹'], ['價目', '車資怎麼算'], ['須知', '接送須知'], ['聯絡', '打給司機']].map(([k, label]) => ({ type: 'action', action: { type: 'postback', label, data: `kw:${k}` } })) },
  }],
};

function match(text) {
  const s = String(text || '').trim();
  if (/我的預約|查預約/.test(s)) return '我的預約';
  if (/預約|訂車|叫車|接送|接機|送機|包車/.test(s)) return '預約';
  if (/價|多少錢|費用|報價/.test(s)) return '價目';
  if (/車型|幾人|行李/.test(s)) return '車型';
  if (/須知|注意|延誤/.test(s)) return '須知';
  if (/電話|聯絡/.test(s)) return '聯絡';
  if (/分享|推薦|介紹給/.test(s)) return '分享';
  if (/常見問題|問題|FAQ/i.test(s)) return '常見問題';
  return null;
}

function memberCard(uid, text) {
  const t = memberToken(uid);
  return {
    type: 'template', altText: '我的預約',
    template: {
      type: 'buttons', text: text.slice(0, 160),
      actions: [
        { type: 'uri', label: '打開會員中心', uri: `${SITE()}/me/#t=${t}` },
        { type: 'uri', label: '預約新行程', uri: `${SITE()}/#t=${t}` },
      ],
    },
  };
}

async function myBookings(uid) {
  await touchMember(uid, {}).catch(() => {}); // 第一次按就建會員
  const now = new Date(Date.now() - 6 * 3600_000).toISOString();
  const list = await rest(`luo_bookings?line_user_id=eq.${uid}&pickup_at=gte.${now}&status=neq.cancelled&select=*&order=pickup_at.asc&limit=3`);
  const st = { pending: '待司機確認', confirmed: '已確認', done: '已完成' };
  if (!list.length) return [memberCard(uid, '目前沒有進行中的預約。\n會員中心可以看搭乘紀錄，預約時資料自動帶入。')];
  const sum = list.map((b) => [`${b.code}｜${st[b.status] || b.status}`, ...legLines(b).L.slice(0, 1)].join('\n')).join('\n\n');
  return [{ type: 'text', text: sum }, memberCard(uid, `接下來有 ${list.length} 趟。完整時間、班機截圖、搭乘紀錄都在會員中心。`)];
}

async function bindBooking(uid, code) {
  const rows = await rest(`luo_bookings?or=(code.eq.${code},trip_group.eq.${code})&select=*&order=pickup_at.asc`);
  if (!rows.length) return [{ type: 'text', text: `找不到預約編號 ${code}，請確認後再傳一次，或直接來電 ${PHONE()}。` }];
  if (rows.some((r) => r.line_user_id && r.line_user_id !== uid)) return [{ type: 'text', text: '這個預約編號已經綁定在別的 LINE 帳號。' }];
  await rest(`luo_bookings?or=(code.eq.${code},trip_group.eq.${code})`, { method: 'PATCH', body: { line_user_id: uid, updated_at: new Date().toISOString() }, prefer: 'return=minimal' });
  if (!rows[0].line_user_id) await touchMember(uid, { name: rows[0].name, phone: rows[0].phone, address: rows[0].address, count: 1 }).catch(() => {});
  const lines = rows.map((b) => legLines(b).L.join('\n')).join('\n\n');
  return [{ type: 'text', text: `已收到 ${code}，之後的確認通知會傳到這裡。\n\n${lines}\n\n司機核對截圖後會再通知您上車時間。` }, memberCard(uid, '已經幫您建好會員。下次預約按「預約新行程」，姓名電話地址會自動帶入。')];
}

async function feedback(uid, pb) {
  const [kind, code, a, b] = pb.split(':');
  const [bk] = await rest(`luo_bookings?code=eq.${encodeURIComponent(code)}&select=code,name,line_user_id,feedback`);
  if (!bk || bk.line_user_id !== uid) return [{ type: 'text', text: '找不到這趟預約。' }];
  const fb = { ...(bk.feedback || {}) };
  if (kind === 'rate') fb.score = Math.max(1, Math.min(5, Number(a) || 5));
  else if (FB_Q.some(([k]) => k === a)) fb[a] = b === '1';
  fb.at = new Date().toISOString();
  await rest(`luo_bookings?code=eq.${encodeURIComponent(code)}`, { method: 'PATCH', body: { feedback: fb }, prefer: 'return=minimal' });
  const next = FB_Q.findIndex(([k]) => fb[k] === undefined);
  if (next >= 0) return [fbAsk(code, next)];
  const owner = await ownerId();
  if (owner && kind === 'fb') await push(owner, [{ type: 'text', text: `${bk.name}（${code}）評分 ${fb.score || '-'} 分｜備水 ${fb.water ? '有' : '沒有'}｜濕紙巾 ${fb.wipe ? '有' : '沒有'}｜留 LINE ${fb.line ? '有' : '沒有'}` }]).catch(() => {});
  return [bookButton('謝謝您的回饋，司機都會看到。\n下次預約直接按下方選單「線上預約」，資料會自動帶入。')];
}

async function handle(ev) {
  const uid = ev.source?.userId;
  if (ev.type === 'follow') return reply(ev.replyToken, [bookButton('謝謝加入。機場接送、專車預約都可以在這裡完成。\n下方選單按「線上預約」就能開始。')]);
  let key = null; let text = '';
  if (ev.type === 'postback' && String(ev.postback?.data || '').startsWith('kw:')) key = ev.postback.data.slice(3);
  if (ev.type === 'message' && ev.message?.type === 'text') { text = ev.message.text.trim(); key = match(text); }
  const pb = ev.type === 'postback' ? String(ev.postback?.data || '') : '';
  if (uid && /^(rate|fb):/.test(pb)) return reply(ev.replyToken, await feedback(uid, pb));
  const bind = /^綁定\s*(\S+)$/.exec(text);
  if (bind && uid && process.env.OWNER_BIND_CODE && same(bind[1], process.env.OWNER_BIND_CODE)) {
    await setOwner(uid);
    await rest('luo_drivers?sort=eq.1', { method: 'PATCH', body: { line_user_id: uid }, prefer: 'return=minimal' }).catch(() => {});
    return reply(ev.replyToken, [{ type: 'text', text: '綁定完成。之後有新預約會推到這個聊天室。' }]);
  }
  if (bind && uid) { // 其他司機：「綁定 <六碼>」→ 派給他的車程推到他的 LINE
    const [d] = await rest(`luo_drivers?bind_code=eq.${encodeURIComponent(bind[1].replace(/\s/g, ''))}&select=id,name`);
    if (d) {
      await rest(`luo_drivers?id=eq.${d.id}`, { method: 'PATCH', body: { line_user_id: uid }, prefer: 'return=minimal' });
      return reply(ev.replyToken, [{ type: 'text', text: `${d.name}，綁定完成。之後派給你的車程會傳到這裡，出車要的資料都在訊息裡。` }]);
    }
    return reply(ev.replyToken, [{ type: 'text', text: '綁定碼不對，請跟羅先生再確認一次。' }]);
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
