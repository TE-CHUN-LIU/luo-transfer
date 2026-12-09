// 參考車資（照羅先生 2026-12-09 回覆的價目；金額＝送機/接機）
// 不挑車、只分大小車（他 12/9 18:23：「以上金額都是不挑車 只分大小車」）。
// 價格無法精準：台北依公里數（50 公里內不爬山 1500/1800、超過 50 公里如信義、汐止、南港、內湖 1800/2100）、爬山另計，
// 所以只有桃園給「預估」，其他縣市一律顯示「起」，客人送出前要勾選「以司機報價為準」。
// 台北、新北、新竹：叫來回每趟折 100；偏遠地區另計。桃園：大溪、龍潭另計。
// 加點 3 公里內 +100，超過另計。臨時叫車 24 小時內 +300、三天內 +200；連續假期另計。
// 包車：8 小時算一天，不跨區 6000 起、超時每小時 800；按小時 800/小時＋基本費 1000。
// 夜間凌晨不加價。安全座椅每趟每張 200。刷卡加 10%。
export const FARE = {
  '桃園市': { small: [1000, 1200], big: [1200, 1400] },
  '台北市': { small: [1300, 1500], big: [1500, 1800] },
  '新北市': { small: [1200, 1400], big: [1300, 1500] },
  '新竹市': { small: [1500, 1800], big: [1800, 2100] },
  '新竹縣': { small: [1500, 1800], big: [1800, 2100] },
};
export const PRICE = {
  seat: 200, stopNear: 100, roundOff: 100, roundOffAreas: ['台北市', '新北市', '新竹市', '新竹縣'],
  rush: [[24, 300], [72, 200]], card: 0.1,
  charter: { dayHours: 8, day: 6000, extraHour: 800, hour: 800, base: 1000 },
};
export const REMOTE = { '桃園市': /大溪|龍潭/ };
export const CAR_PREF = { small: '小車', big: '大車', benz: '大車' };
export const carPrefOf = (v) => (v === 'small' ? 'small' : 'big');
export const EXACT_AREAS = ['桃園市'];
export const FAR_HINT = /信義|汐止|南港|內湖/;
export const PAY = ['現金', '轉帳', '刷卡'];

export function charterFee(hours) {
  const c = PRICE.charter; const h = Math.max(1, Math.ceil(hours));
  const byHour = c.base + c.hour * h;
  const byDay = c.day + Math.max(0, h - c.dayHours) * c.extraHour;
  return Math.min(byHour, byDay);
}

// 孩子年齡 → 座椅種類（司機照這個提早裝好）
export const KID_AGES = ['0-6個月', '7-12個月', '1歲', '1歲半', '2歲', '3歲', '4歲', '5歲', '6歲', '7歲', '8歲', '9歲', '10歲', '11歲', '12歲'];
export function seatType(age) {
  const i = KID_AGES.indexOf(age);
  if (i < 0) return '安全座椅';
  if (i <= 3) return '反向安全座椅';
  if (i <= 6) return '正向安全座椅';
  return '增高墊';
}

// legs: [{service, area, address, flight_time/start_at/end_at(ISO)}]
// 回傳 { total（算得出來才有）, lines[[項目, 金額]], quote[司機報價項目], notes[] }
export function estimatePrice({ legs, car_pref = 'big', seats = 0, extra_stop = false, stop_near = true, pay = '現金' }, now = Date.now()) {
  const car = carPrefOf(car_pref); const lines = []; const quote = []; const notes = []; let ok = true; let from = false;
  const round = legs.length === 2;
  let rushAdd = 0;
  for (const l of legs) {
    const t = new Date(l.flight_time || l.start_at || 0).getTime();
    if (t) { const h = (t - now) / 3600_000; const r = PRICE.rush.find(([hh]) => h < hh); if (r) rushAdd = Math.max(rushAdd, r[1]); }
    if (l.service === 'charter') {
      const s = new Date(l.start_at || 0).getTime(); const e = new Date(l.end_at || 0).getTime();
      if (!s || !e || e <= s) { quote.push('包車請填結束時間，才算得出車資'); ok = false; continue; }
      const h = Math.ceil((e - s) / 3600_000);
      lines.push([`包車 ${h} 小時${h >= PRICE.charter.dayHours ? '（以一天計）' : ''}`, charterFee(h)]);
      notes.push('包車以不跨區為準，跨縣市由司機報價。');
      continue;
    }
    const f = FARE[l.area];
    if (!f) { quote.push(`${l.area || '其他縣市'}出發由司機報價`); ok = false; continue; }
    if (REMOTE[l.area] && REMOTE[l.area].test(l.address || '')) { quote.push(`${(l.address || '').match(REMOTE[l.area])[0]}比較偏遠，由司機報價`); ok = false; continue; }
    const tier = car === 'small' ? 'small' : 'big';
    let p = f[tier][l.service === 'pickup' ? 1 : 0];
    const kind = l.service === 'pickup' ? '接機' : '送機';
    lines.push([`${kind}（${l.area}・${car === 'small' ? '小車' : '大車'}）`, p]);
    if (round && PRICE.roundOffAreas.includes(l.area)) lines.push([`${kind}來回折扣`, -PRICE.roundOff]);
    if (!EXACT_AREAS.includes(l.area)) {
      from = true;
      notes.push(`${l.area}依公里數、會不會爬山而不同，畫面是最低價，司機確認後報價。`);
      if (FAR_HINT.test(l.address || '')) notes.push('信義、汐止、南港、內湖這類較遠的地址，大車通常是 1,800／2,100。');
    }
  }
  const trips = legs.filter((l) => l.service !== 'charter').length;
  if (seats > 0) lines.push([`安全座椅 ${seats} 張${legs.length > 1 ? `×${legs.length} 趟` : ''}`, seats * PRICE.seat * legs.length]);
  if (extra_stop) { if (stop_near) { lines.push(['加點接人（3 公里內）', PRICE.stopNear]); notes.push('加點超過 3 公里由司機另外報價。'); } else { quote.push('加點超過 3 公里由司機報價'); ok = false; } }
  if (rushAdd) lines.push([`臨時預約（出發前 ${rushAdd === 300 ? '24 小時' : '三天'}內）`, rushAdd]);
  let total = lines.reduce((a, [, v]) => a + v, 0);
  if (pay === '刷卡' && total) { const c = Math.round(total * PRICE.card); lines.push(['刷卡 10%', c]); total += c; }
  notes.push('連續假期另計；夜間、凌晨不加價。');
  return { total: ok && lines.length ? total : null, from, lines, quote, notes: [...new Set(notes)] };
}
export const money = (n) => `NT$${Number(n).toLocaleString('en-US')}`;

export function bagText(b) {
  if (!b.bags) return `行李 ${b.luggage} 件`;
  const t = [b.bags.l && `28 吋以上 ${b.bags.l}`, b.bags.m && `24-27 吋 ${b.bags.m}`, b.bags.s && `登機箱/小件 ${b.bags.s}`].filter(Boolean).join('、');
  return t ? `行李 ${t}` : '沒有行李';
}
export function seatText(b) {
  const a = b.kid_ages || [];
  if (!b.child_seat) return '';
  return a.length ? a.map((x) => `${seatType(x)}（${x}）`).join('、') : `兒童座椅 ${b.child_seat} 張`;
}
