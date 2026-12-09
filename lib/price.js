// 參考車資（照羅先生 2026-12-09 在 LINE 報給客人的價目）
// 送機：不指定大車 1200、指定賓士 1400；接機＝送機＋300；安全座椅每張 200。
// 只有桃園市出發的價目是確定的；其他縣市、包車、加點都由司機報價。
export const PRICE = { dropoff: { any: 1200, benz: 1400 }, pickupAdd: 300, seat: 200, rushAdd: 300, rushHours: 24 };
export const CAR_PREF = { any: '不指定車款（大車，賓士有空免費升級）', benz: '指定賓士' };
export const PAY = ['現金', '轉帳'];

// 孩子年齡 → 座椅種類（司機照這個提早裝好）
export const KID_AGES = ['0-6個月', '7-12個月', '1歲', '1歲半', '2歲', '3歲', '4歲', '5歲', '6歲', '7歲', '8歲', '9歲', '10歲', '11歲', '12歲'];
export function seatType(age) {
  const i = KID_AGES.indexOf(age);
  if (i < 0) return '安全座椅';
  if (i <= 3) return '反向安全座椅';
  if (i <= 6) return '正向安全座椅';
  return '增高墊';
}

// legs: [{service, area, flight_time/start_at(ISO)}]；回傳 { total, lines[], quote(司機報價項目)[], rush }
export function estimatePrice({ legs, car_pref = 'any', seats = 0, extra_stop = false }, now = Date.now()) {
  const lines = []; const quote = []; let total = 0; let ok = true; let rush = false;
  const base = PRICE.dropoff[car_pref] || PRICE.dropoff.any;
  for (const l of legs) {
    if (l.service === 'charter') { quote.push('包車依時數報價'); ok = false; continue; }
    if (l.area !== '桃園市') { quote.push(`${l.area || '其他縣市'}出發由司機報價`); ok = false; continue; }
    const p = l.service === 'pickup' ? base + PRICE.pickupAdd : base;
    lines.push([`${l.service === 'pickup' ? '接機' : '送機'}（${car_pref === 'benz' ? '賓士' : '不指定車款'}）`, p]);
    total += p;
    const t = new Date(l.flight_time || l.start_at || 0).getTime();
    if (t && t - now < PRICE.rushHours * 3600_000) rush = true;
  }
  if (seats > 0) { const s = seats * PRICE.seat * Math.max(1, legs.filter((l) => l.service !== 'charter').length); lines.push([`安全座椅 ${seats} 張`, s]); total += s; }
  if (extra_stop) quote.push('加點接人由司機報價');
  return { total: ok && lines.length ? total : null, lines, quote, rush };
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
