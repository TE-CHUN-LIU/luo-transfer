import { KID_AGES, PAY, estimatePrice, carPrefOf, CAR_PREF } from './price.js';
// 車程時間規劃：從班機時間推出「出門準備／到點接人／抵達機場／車子被佔用的時段」。
// 前台（客人看建議上車時間）和後台（司機排車）共用這一份，數字改這裡就兩邊一起變。

export const RULES = {
  dropoffLead: { intl: 150, domestic: 60 },   // 送機：起飛前幾分鐘要到機場
  pickupWait: { intl: 35, domestic: 5 },      // 接機：落地後幾分鐘司機要在機場就位
  pickupExit: { intl: 50, domestic: 20 },     // 接機：落地後旅客大約幾分鐘出關
  prep: 30,                                   // 出門前準備（檢查車、加油、整理座椅）
  dropBuffer: 15,                             // 下客、搬行李
  charterBefore: 30,
  charterAfter: 30,
};

// 到桃園機場的預設車程（分鐘），司機可以在後台每一筆自己改
export const AREA_MIN = {
  '台北市': 50, '新北市': 55, '基隆市': 70, '桃園市': 30, '新竹市': 60, '新竹縣': 55,
  '苗栗縣': 75, '台中市': 130, '宜蘭縣': 100, '其他': 60,
};
export const AREAS = Object.keys(AREA_MIN);

export const AIRPORTS = ['桃園機場 第一航廈', '桃園機場 第二航廈', '桃園機場 第三航廈', '松山機場', '台中機場', '高雄機場'];

export function defaultTravel(area, airport) {
  if (airport === '松山機場') return ({ '台北市': 25, '新北市': 35, '基隆市': 40, '桃園市': 50 })[area] ?? 60;
  return AREA_MIN[area] ?? 60;
}

const M = 60_000;
const t = (d) => (d instanceof Date ? d.getTime() : new Date(d).getTime());

// b: { service, flight_kind, flight_time, start_at, end_at, area, airport, travel_min, pickup_at }
export function plan(b) {
  const kind = b.flight_kind === 'domestic' ? 'domestic' : 'intl';
  const travel = Number(b.travel_min) > 0 ? Number(b.travel_min) : defaultTravel(b.area, b.airport);
  const out = { travel, kind };
  if (b.service === 'dropoff') {
    const flight = t(b.flight_time);
    const airportAt = flight - RULES.dropoffLead[kind] * M;
    const pickupAt = b.pickup_at ? t(b.pickup_at) : airportAt - travel * M;
    out.pickupAt = pickupAt;
    out.airportAt = pickupAt + travel * M;
    out.prepAt = pickupAt - RULES.prep * M;
    out.blockStart = out.prepAt;
    out.blockEnd = out.airportAt + (RULES.dropBuffer + travel) * M;
    out.leadMin = Math.round((flight - out.airportAt) / M);
  } else if (b.service === 'pickup') {
    const flight = t(b.flight_time);
    const pickupAt = b.pickup_at ? t(b.pickup_at) : flight + RULES.pickupWait[kind] * M;
    out.pickupAt = pickupAt;               // 司機在機場就位
    out.exitAt = flight + RULES.pickupExit[kind] * M;
    out.prepAt = pickupAt - (travel + RULES.prep) * M;
    out.blockStart = out.prepAt;
    out.blockEnd = Math.max(out.exitAt, pickupAt) + (RULES.dropBuffer + travel) * M;
  } else {
    const start = t(b.start_at);
    const end = b.end_at ? t(b.end_at) : start + 4 * 60 * M;
    out.pickupAt = b.pickup_at ? t(b.pickup_at) : start;
    out.prepAt = out.pickupAt - (RULES.prep + Math.min(travel, 30)) * M;
    out.blockStart = out.prepAt;
    out.blockEnd = end + RULES.charterAfter * M;
  }
  return out;
}

// 撞期（2026-12-09 兩位司機）：同一位司機的兩趟佔用時段重疊才算；
// 還沒派車的，同一時間的車程超過司機人數（車子不夠）也算。取消的不算。
export function conflicts(list, drivers = 1) {
  const live = list.filter((b) => b.status !== 'cancelled').map((b) => ({ b, p: plan(b) }))
    .sort((x, y) => x.p.blockStart - y.p.blockStart);
  const busyAt = (t) => live.filter((x) => x.p.blockStart <= t && t < x.p.blockEnd).length;
  const pairs = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length && live[j].p.blockStart < live[i].p.blockEnd; j++) {
      const a = live[i].b.driver_id, c = live[j].b.driver_id;
      if (a && c) { if (a === c) pairs.push([live[i].b.code, live[j].b.code]); continue; }
      if (busyAt(live[j].p.blockStart) > drivers) pairs.push([live[i].b.code, live[j].b.code]);
    }
  }
  return pairs;
}

// 台北時間 'YYYY-MM-DDTHH:mm' ↔ Date
export function fromTaipei(s) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(s || ''))) return null;
  const d = new Date(`${s}:00+08:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function taipeiParts(ms) {
  const d = new Date(t(ms) + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return {
    y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: '日一二三四五六'[d.getUTCDay()],
    hm: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`, h: d.getUTCHours(),
    ymd: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`,
  };
}
export function fmt(ms) {
  const x = taipeiParts(ms);
  return `${x.m}/${x.d}（${x.wd}）${x.hm}`;
}

const SERVICE = ['dropoff', 'pickup', 'charter'];
const PHONE = /^(09\d{8}|0\d{8,9}|\+\d{8,15})$/;

// 一段行程的檢查。回傳 { leg, errors[], warns[] }
export function checkLeg(raw, now = Date.now()) {
  const errors = []; const warns = [];
  const leg = {
    service: SERVICE.includes(raw.service) ? raw.service : null,
    flight_no: String(raw.flight_no || '').toUpperCase().replace(/\s+/g, '').slice(0, 10) || null,
    flight_kind: raw.flight_kind === 'domestic' ? 'domestic' : 'intl',
    airport: AIRPORTS.includes(raw.airport) ? raw.airport : null,
    address: String(raw.address || '').trim().slice(0, 120) || null,
    area: AREAS.includes(raw.area) ? raw.area : '其他',
  };
  if (!leg.service) errors.push('請選服務項目');
  if (leg.service === 'charter') {
    const s = fromTaipei(raw.start_at); const e = fromTaipei(raw.end_at);
    if (!s) errors.push('請填包車開始時間'); else leg.start_at = s.toISOString();
    if (e) leg.end_at = e.toISOString();
    if (s && e && e <= s) errors.push('包車結束時間要晚於開始時間');
    if (s && s.getTime() < now) errors.push('包車時間已經過了，請確認日期');
    if (!leg.address) errors.push('請填上車地點');
  } else if (leg.service) {
    const f = fromTaipei(raw.flight_time);
    if (!f) errors.push(leg.service === 'dropoff' ? '請填班機起飛時間' : '請填班機抵達時間');
    else {
      leg.flight_time = f.toISOString();
      if (f.getTime() < now) errors.push('班機時間已經過了，請確認日期');
      if (f.getTime() > now + 400 * 86400_000) errors.push('班機時間超過一年，請確認年份');
      const h = taipeiParts(f).h;
      if (h < 6) warns.push(`凌晨 ${taipeiParts(f).hm} 的班機，日期請再確認一次：是 ${fmt(f)}，不是前一天晚上`);
    }
    if (!leg.airport) errors.push('請選機場');
    if (!leg.address) errors.push(leg.service === 'dropoff' ? '請填上車地址' : '請填下車地址');
    if (!leg.flight_no) warns.push('沒有填班機號碼，司機無法追蹤延誤');
    else if (!/^[A-Z0-9]{2}\d{1,5}[A-Z]?$/.test(leg.flight_no)) warns.push(`班機號碼「${leg.flight_no}」格式看起來不對，常見長這樣：CI100、BR198、JX800`);
  }
  return { leg, errors, warns };
}

export function checkBooking(body, now = Date.now()) {
  const errors = []; const warns = [];
  const name = String(body.name || '').trim().slice(0, 30);
  const phone = String(body.phone || '').replace(/[\s-]/g, '');
  if (!name) errors.push('請填聯絡人姓名');
  if (!PHONE.test(phone)) errors.push('手機號碼格式不對（國外號碼請加 +，例如 +85291234567）');
  if (body.phone2 && !PHONE.test(String(body.phone2).replace(/[\s-]/g, ''))) warns.push('備用電話格式看起來不對，司機可能打不通');
  if (body.contact_pref === 'WhatsApp' && !String(body.whatsapp || '').replace(/[^\d]/g, '')) errors.push('選了用 WhatsApp 聯絡，請填 WhatsApp 號碼');
  if (body.contact_pref === 'LINE' && !String(body.line_id || '').trim() && !body.t) errors.push('選了用 LINE 聯絡，請填 LINE ID');
  const pax = Math.max(1, Math.min(9, Number(body.passengers) || 1));
  const bg = body.bags && typeof body.bags === 'object' ? body.bags : null;
  const n10 = (v) => Math.max(0, Math.min(10, Number(v) || 0));
  const bagsD = bg ? { l: n10(bg.l), m: n10(bg.m), s: n10(bg.s) } : null;
  const bags = bagsD ? bagsD.l + bagsD.m + bagsD.s : Math.max(0, Math.min(30, Number(body.luggage) || 0));
  const kids = Math.max(0, Math.min(3, Number(body.child_seat) || 0));
  const kidAges = (Array.isArray(body.kid_ages) ? body.kid_ages : []).map(String).filter((a) => KID_AGES.includes(a)).slice(0, kids);
  if (kids && kidAges.length < kids) errors.push('請選每位孩子的年齡，司機才能準備對的安全座椅');
  if (kids >= pax) errors.push('乘客人數要包含大人和小孩，請再確認人數');
  if (bagsD && bagsD.l * 1 + bagsD.m * 0.7 + pax > 14) warns.push(`${pax} 位乘客加 ${bags} 件行李，可能塞不下，司機會再跟你確認`);
  const carPref = carPrefOf(body.car_pref);
  if (body.ack_price !== true) errors.push('請勾選「車資以司機確認後的報價為準」再送出');
  const stopNear = body.stop_near !== false && body.stop_near !== 'far';
  const extraStop = String(body.extra_stop || '').trim().slice(0, 120) || null;
  const legsIn = Array.isArray(body.legs) ? body.legs.slice(0, 2) : [];
  if (!legsIn.length) errors.push('沒有行程資料');
  const legs = legsIn.map((l) => {
    const r = checkLeg(l, now);
    errors.push(...r.errors); warns.push(...r.warns);
    return r.leg;
  });
  if (legs.length === 2 && legs[0].flight_time && legs[1].flight_time) {
    const a = new Date(legs[0].flight_time).getTime(); const b = new Date(legs[1].flight_time).getTime();
    if (b <= a) errors.push('回程時間比去程還早，請確認回程日期');
    else if (b - a < 12 * 3600_000) warns.push('去程和回程相隔不到 12 小時，請確認回程日期');
  }
  const photos = (Array.isArray(body.photos) ? body.photos : []).filter((p) => /^tmp\/[0-9a-f-]{36}\/\d{1,2}\.(jpg|png|webp)$/.test(p)).slice(0, 10);
  if (legs.some((l) => l.service !== 'charter') && !photos.length) warns.push('沒有上傳班機截圖，司機只能照你填的時間');
  return {
    errors, warns,
    data: {
      name, phone, passengers: pax, luggage: bags, child_seat: kids,
      car_type: CAR_PREF[carPref], car_pref: carPref,
      bags: bagsD, kid_ages: kidAges, extra_stop: extraStop ? `${extraStop}${stopNear ? '（3 公里內）' : '（超過 3 公里）'}` : null,
      pay_method: PAY.includes(body.pay_method) ? body.pay_method : '現金',
      note: String(body.note || '').trim().slice(0, 300) || null,
      phone2: PHONE.test(String(body.phone2 || '').replace(/[\s-]/g, '')) ? String(body.phone2).replace(/[\s-]/g, '') : null,
      line_id: String(body.line_id || '').trim().replace(/^@?/, (x) => x).slice(0, 40) || null,
      whatsapp: String(body.whatsapp || '').replace(/[^\d+]/g, '').slice(0, 20) || null,
      contact_pref: ['電話', 'LINE', 'WhatsApp'].includes(body.contact_pref) ? body.contact_pref : '電話',
      line_user_id: /^U[0-9a-f]{32}$/.test(String(body.line_user_id || '')) ? body.line_user_id : null,
      photos, legs,
      ...((e) => ({ est_price: e.total, est_from: e.from }))(estimatePrice({ legs, car_pref: carPref, seats: kids, extra_stop: Boolean(extraStop), stop_near: stopNear, pay: PAY.includes(body.pay_method) ? body.pay_method : '現金' }, now)),
    },
  };
}

export const SERVICE_LABEL = { dropoff: '送機', pickup: '接機', charter: '包車' };
