// 推播文字（不放 emoji）
import { plan, fmt, SERVICE_LABEL, taipeiParts } from './plan.js';
import { SITE } from './http.js';
import { money, bagText, seatText } from './price.js';

const hm = (ms) => taipeiParts(ms).hm;

export function legLines(b) {
  const p = plan(b);
  const L = [];
  if (b.service === 'dropoff') {
    L.push(`${SERVICE_LABEL.dropoff}｜${fmt(p.pickupAt)} 上車`);
    L.push(`班機 ${b.flight_no || '未填'} ${fmt(b.flight_time)} 起飛｜${b.airport}`);
    L.push(`上車地址：${b.address}`);
  } else if (b.service === 'pickup') {
    L.push(`${SERVICE_LABEL.pickup}｜班機 ${b.flight_no || '未填'} ${fmt(b.flight_time)} 抵達｜${b.airport}`);
    L.push(`下車地址：${b.address}`);
  } else {
    L.push(`${SERVICE_LABEL.charter}｜${fmt(b.start_at)}${b.end_at ? ` 到 ${hm(b.end_at)}` : ''}`);
    L.push(`上車地點：${b.address}`);
  }
  return { p, L };
}

export function ownerNew(rows, flags) {
  const head = rows[0];
  const contact = [head.phone2 && `備用 ${head.phone2}`, head.line_id && `LINE ${head.line_id}`, head.whatsapp && `WhatsApp ${head.whatsapp}`].filter(Boolean).join('｜');
  const out = [`新預約 ${head.trip_group || head.code}${rows.length > 1 ? '（來回）' : ''}`, `${head.name} ${head.phone}`, ...(contact ? [contact] : []), `希望用${head.contact_pref || '電話'}聯絡`, ''];
  for (const b of rows) {
    const { p, L } = legLines(b);
    out.push(...L);
    out.push(`出發準備 ${hm(p.prepAt)}｜${b.service === 'pickup' ? '機場就位' : '到點接人'} ${hm(p.pickupAt)}｜車子佔用到 ${hm(p.blockEnd)}`);
    out.push('');
  }
  out.push(...paxLines(head));
  out.push(head.est_price ? `網頁參考價 ${money(head.est_price)}${head.est_from ? ' 起' : ''}${rows.length > 1 ? '（來回合計）' : ''}｜付款 ${head.pay_method || '現金'}｜請回報實際車資` : `車資：要報價｜付款 ${head.pay_method || '現金'}`);
  out.push(`班機截圖 ${head.photos.length} 張`);
  if (head.note) out.push(`備註：${head.note}`);
  if (flags.length) out.push('', '要留意：', ...flags.map((f) => `- ${f}`));
  out.push('', `到後台確認：${SITE()}/admin/#b=${head.code}`);
  return out.join('\n');
}

export function paxLines(b) {
  const L = [`${b.passengers} 人｜${bagText(b)}｜${b.car_type}`];
  if (b.child_seat) L.push(`安全座椅：${seatText(b)}`);
  if (b.extra_stop) L.push(`加點：${b.extra_stop}`);
  return L;
}

export function customerReceived(rows) {
  const out = [`${rows[0].name} 您好，預約已收到（編號 ${rows[0].trip_group || rows[0].code}）。`, ''];
  for (const b of rows) out.push(...legLines(b).L, '');
  out.push(...paxLines(rows[0]));
  if (rows[0].est_price) out.push(`網頁參考價 ${money(rows[0].est_price)}${rows[0].est_from ? ' 起' : ''}，實際車資以司機報價為準。`);
  out.push('');
  out.push('司機核對班機截圖後會再傳「預約確認」給您，上車時間以確認訊息為準。');
  return out.join('\n');
}

export function driverLine(d) {
  if (!d) return [];
  return [`司機：${d.name}${d.phone ? ` ${d.phone}` : ''}`, ...(d.car || d.plate ? [`車輛：${[d.car, d.plate].filter(Boolean).join(' ')}`] : [])];
}

export function customerConfirmed(b, driver) {
  const p = plan(b);
  const when = b.service === 'pickup'
    ? `司機會在 ${fmt(p.pickupAt)} 到 ${b.airport} 等您，出關後請打 ${driver?.phone || process.env.OWNER_PHONE || '0906-800-735'}。`
    : `司機會在 ${fmt(p.pickupAt)} 到「${b.address}」接您。`;
  const fee = b.price ?? b.est_price;
  return [`預約確認（${b.code}）`, '', ...legLines(b).L, ...paxLines(b), ...(b.price != null ? [`車資 ${money(b.price)}（司機報價）｜${b.pay_method || '現金'}`] : ['車資：司機會另外跟您確認']), ...driverLine(driver), '', when, '班機有異動請直接在這裡傳訊息，或來電告知。'].join('\n');
}

// 搭完請客人評分（照羅先生原本的問法：評分 1-5、車上有沒有備水、濕紙巾）
const qr = (items) => ({ items: items.map(([label, data]) => ({ type: 'action', action: { type: 'postback', label, data } })) });
export function rateAsk(code) {
  return { type: 'text', text: `謝謝您搭乘（${code}）。\n請為這趟的司機評分，1 到 5 分，5 分最滿意。`, quickReply: qr([5, 4, 3, 2, 1].map((n) => [`${n} 分`, `rate:${code}:${n}`])) };
}
export const FB_Q = [['water', '車上有準備飲用水嗎？'], ['wipe', '車上有濕紙巾嗎？'], ['line', '司機有留下 LINE，方便您下次預約嗎？']];
export function fbAsk(code, i) {
  const [k, q] = FB_Q[i];
  return { type: 'text', text: q, quickReply: qr([['有', `fb:${code}:${k}:1`], ['沒有', `fb:${code}:${k}:0`]]) };
}

// 派車給司機：他不用登入後台，這則訊息就有出車要的全部資料
export function driverAssigned(b) {
  const { p, L } = legLines(b);
  const tel = String(b.phone || '').replace(/[^\d+]/g, '');
  return [`派車給你（${b.code}）`, '', ...L,
    `出發準備 ${fmt(p.prepAt)}｜${b.service === 'pickup' ? '機場就位' : '到點接人'} ${fmt(p.pickupAt)}`, '',
    `客人：${b.name} ${b.phone}`, ...paxLines(b),
    ...(b.price != null ? [`車資 ${money(b.price)}｜${b.pay_method || '現金'}`] : []),
    ...(b.note ? [`客人備註：${b.note}`] : []), ...(b.owner_note ? [`派車備註：${b.owner_note}`] : []), '',
    `導航：https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address || '')}`,
    `打給客人：tel:${tel}`].join('\n');
}
export function driverUnassigned(b) {
  return `這趟改派給別的司機，不用出車了（${b.code}｜${fmt(plan(b).pickupAt)}｜${b.name}）。`;
}
