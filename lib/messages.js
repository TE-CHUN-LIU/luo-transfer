// 推播文字（不放 emoji）
import { plan, fmt, SERVICE_LABEL, taipeiParts } from './plan.js';
import { SITE } from './http.js';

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
  out.push(`${head.passengers} 人・行李 ${head.luggage} 件${head.child_seat ? `・兒童座椅 ${head.child_seat}` : ''}・${head.car_type}`);
  out.push(`班機截圖 ${head.photos.length} 張`);
  if (head.note) out.push(`備註：${head.note}`);
  if (flags.length) out.push('', '要留意：', ...flags.map((f) => `- ${f}`));
  out.push('', `到後台確認：${SITE()}/admin/#b=${head.code}`);
  return out.join('\n');
}

export function customerReceived(rows) {
  const out = [`${rows[0].name} 您好，預約已收到（編號 ${rows[0].trip_group || rows[0].code}）。`, ''];
  for (const b of rows) out.push(...legLines(b).L, '');
  out.push('司機核對班機截圖後會再傳「預約確認」給您，上車時間以確認訊息為準。');
  return out.join('\n');
}

export function customerConfirmed(b) {
  const p = plan(b);
  const when = b.service === 'pickup'
    ? `司機會在 ${fmt(p.pickupAt)} 到 ${b.airport} 等您，出關後請打 ${process.env.OWNER_PHONE || '0906-800-735'}。`
    : `司機會在 ${fmt(p.pickupAt)} 到「${b.address}」接您。`;
  return [`預約確認（${b.code}）`, '', ...legLines(b).L, '', when, '班機有異動請直接在這裡傳訊息，或來電告知。'].join('\n');
}
