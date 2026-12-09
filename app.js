import { AIRPORTS, AREAS, plan, fmt, fromTaipei, RULES } from '/lib/plan.js';
import { KID_AGES, seatType, estimatePrice, money } from '/lib/price.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const form = $('#f');
let cfg = { liffId: '', ownerPhone: '0906800735', lineUrl: 'https://lin.ee/WhIHjBQ' };
let lineUserId = '';
let uploaded = null;
// 會員票：從官方 LINE「我的預約」帶進來（#t=），存在這個分頁
const MT_KEY = 'luo:mt';
let memberT = '';
(function () { const m = /[#&]t=([^&]+)/.exec(location.hash); if (m) { memberT = decodeURIComponent(m[1]); try { sessionStorage.setItem(MT_KEY, memberT); } catch {} history.replaceState(null, '', location.pathname + location.search); } else { try { memberT = sessionStorage.getItem(MT_KEY) || ''; } catch {} } })(); // 已上傳的截圖路徑（確認視窗回去改時不用重傳）

// ---------- 表單骨架 ----------
function opts(sel, list, val) { sel.innerHTML = list.map((x) => `<option${x === val ? ' selected' : ''}>${x}</option>`).join(''); }
for (const i of [0, 1]) {
  const box = $(`#leg${i}`);
  box.append($('#legTpl').content.cloneNode(true));
  opts($('[name=airport]', box), AIRPORTS, '桃園機場 第二航廈');
  opts($('[name=area]', box), AREAS, '台北市');
}
opts($('[name=passengers]'), Array.from({ length: 9 }, (_, i) => String(i + 1)), '1');
for (const [n, v] of [['bag_l', '1'], ['bag_m', '0'], ['bag_s', '0']]) opts($(`[name=${n}]`), Array.from({ length: 11 }, (_, i) => String(i)), v);
function drawKids() {
  const n = Number($('[name=child_seat]').value); const box = $('#kids');
  const old = $$('select', box).map((x) => x.value);
  box.innerHTML = Array.from({ length: n }, (_, i) => `<label>孩子 ${i + 1} 年齡<select name="kid_age">${KID_AGES.map((a) => `<option${a === (old[i] || '2歲') ? ' selected' : ''}>${a}</option>`).join('')}</select><small class="stype"></small></label>`).join('');
  $('#kidHint').hidden = !n; kidTypes();
}
function kidTypes() { $$('#kids label').forEach((l) => { $('.stype', l).textContent = `準備：${seatType($('select', l).value)}`; }); }
const kidAges = () => $$('[name=kid_age]').map((x) => x.value);
const bags = () => ({ l: Number($('[name=bag_l]').value), m: Number($('[name=bag_m]').value), s: Number($('[name=bag_s]').value) });

const svc = () => $('[name=service]:checked').value;
const round = () => svc() === 'dropoff' && $('#roundTrip').checked;

function legKind(i) { return i === 0 ? svc() : 'pickup'; }

function layout() {
  const s = svc();
  $('#rtWrap').hidden = s !== 'dropoff';
  $('#leg1').hidden = !round();
  for (const i of [0, 1]) {
    const box = $(`#leg${i}`); const k = legKind(i);
    $('.flightOnly', box).hidden = k === 'charter';
    $('.charterOnly', box).hidden = k !== 'charter';
    $('.tLabel', box).textContent = k === 'dropoff' ? '班機起飛時間' : '班機抵達時間';
    $('.aLabel', box).textContent = k === 'pickup' ? '下車地址' : '上車地址';
  }
  $('#leg0 .legTitle').textContent = s === 'charter' ? '包車時段' : s === 'pickup' ? '接機' : round() ? '去程送機' : '送機';
  $('#noShot').textContent = round() ? '4' : '3';
  $('#noWho').textContent = round() ? '5' : '4';
  $('#noPax').textContent = round() ? '6' : '5';
  // 回程地址預設跟去程一樣
  const a0 = $('#leg0 [name=address]'), a1 = $('#leg1 [name=address]');
  if (round() && !a1.value) { a1.value = a0.value; $('#leg1 [name=area]').value = $('#leg0 [name=area]').value; }
  $('#shots').closest('.card').hidden = s === 'charter' && !round();
  refresh();
}

// ---------- 地圖車程（打完地址 1 秒後去問）----------
const eta = [null, null]; const etaTimer = [0, 0];
const etaKey = (d) => [d.service, d.airport, d.address.trim(), d.flight_time.slice(0, 13)].join('|');
function askEta(i) {
  clearTimeout(etaTimer[i]);
  etaTimer[i] = setTimeout(async () => {
    const d = legData(i);
    if (d.service === 'charter' || d.address.trim().length < 6) return;
    const key = etaKey(d);
    if (eta[i]?.key === key) return;
    eta[i] = { key, loading: true }; refresh();
    try {
      const r = await (await fetch('/api/eta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })).json();
      eta[i] = r.ok ? { key, minutes: r.minutes, km: r.km, source: r.source } : { key, fail: true };
    } catch { eta[i] = { key, fail: true }; }
    refresh();
  }, 1000);
}

function legData(i) {
  const box = $(`#leg${i}`); const v = (n) => $(`[name=${n}]`, box).value;
  const d = { service: legKind(i), airport: v('airport'), flight_kind: v('flight_kind'), flight_time: v('flight_time'), flight_no: v('flight_no'), start_at: v('start_at'), end_at: v('end_at'), area: v('area'), address: v('address') };
  const e = eta[i];
  if (e && e.key === etaKey(d)) d.travel_min = e.minutes;
  return d;
}

// 地址打了縣市就自動帶縣市
function autoArea(box) {
  const a = $('[name=address]', box).value.replace(/臺/g, '台');
  const hit = AREAS.find((x) => a.startsWith(x));
  if (hit) $('[name=area]', box).value = hit;
}

// ---------- 即時顯示：建議上車時間 ----------
function legPlan(l) {
  if (l.service === 'charter') { const s = fromTaipei(l.start_at); return s ? { l, p: plan({ ...l, start_at: s, end_at: fromTaipei(l.end_at) }) } : null; }
  const f = fromTaipei(l.flight_time);
  return f ? { l, p: plan({ ...l, flight_time: f }), f } : null;
}

function etaNote(x) {
  const e = eta[x.i];
  if (e?.loading) return `車程約 ${x.p.travel} 分鐘（地圖估算中…）`;
  if (e && !e.fail && e.minutes === x.p.travel) return `地圖估車程約 ${e.minutes} 分鐘（${e.km} 公里，已含塞車緩衝）。`;
  return `車程約 ${x.p.travel} 分鐘（依縣市預設，司機會再確認）。`;
}

function whenText(x) {
  if (!x) return '';
  const { l, p, f } = x;
  if (l.service === 'dropoff') {
    const lead = RULES.dropoffLead[p.kind] / 60;
    return `建議 <b>${fmt(p.pickupAt)}</b> 上車。${p.kind === 'intl' ? '國際線' : '國內線'}起飛前 ${lead} 小時到機場，${etaNote(x)}`;
  }
  if (l.service === 'pickup') return `司機會在 <b>${fmt(p.pickupAt)}</b> 到機場等你（班機落地 ${fmt(f).slice(-5)}）。${etaNote(x).replace('車程', '回程車程')}`;
  return '';
}

function refresh() {
  const legs = round() ? [legData(0), legData(1)] : [legData(0)];
  const rows = [];
  legs.forEach((l, i) => {
    const x = legPlan(l); if (x) x.i = i;
    const box = $(`#leg${i}`);
    if ($('.when', box)) $('.when', box).innerHTML = whenText(x);
    if (!x) return;
    const tag = l.service === 'dropoff' ? '送機' : l.service === 'pickup' ? '接機' : '包車';
    const t = l.service === 'charter' ? fmt(x.p.pickupAt) : fmt(x.f);
    const what = l.service === 'dropoff' ? '起飛' : l.service === 'pickup' ? '抵達' : '開始';
    rows.push(`<div class="srow"><span class="tag">${tag}</span><div><b>${t}</b> ${what}${l.flight_no ? `　${l.flight_no.toUpperCase()}` : ''}<br><small>${l.service === 'dropoff' ? `上車 ${fmt(x.p.pickupAt)}` : l.service === 'pickup' ? `司機就位 ${fmt(x.p.pickupAt)}` : ''}</small></div></div>`);
  });
  $('#sum').innerHTML = rows.length ? `<h2>你填的時間</h2>${rows.join('')}<p class="hint">日期和星期幾請再看一次，凌晨班機最容易填錯天。</p>${priceHtml(legs)}` : '';
  $('#sum').hidden = !rows.length;
  const tb = $('#sum .tot b[data-to]'); if (tb) countUp(tb); else lastTotal = null;
  $('#ackWrap')?.classList.toggle('need', !$('#ackPrice').checked && rows.length > 0);
}

function priceInput(legs) {
  return {
    legs: legs.map((l) => ({ service: l.service, area: l.area, address: l.address, flight_time: fromTaipei(l.flight_time)?.toISOString(), start_at: fromTaipei(l.start_at)?.toISOString(), end_at: fromTaipei(l.end_at)?.toISOString() })),
    car_pref: $('[name=car_pref]:checked').value, seats: Number($('[name=child_seat]').value), extra_stop: $('#stopChk').checked,
    stop_near: $('[name=stop_near]:checked').value === 'near', pay: $('[name=pay_method]:checked').value,
  };
}
let lastEst = null; let lastTotal = null;
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp(el) {
  const to = Number(el.dataset.to); const suf = el.dataset.suf || '';
  if (calm() || to === lastTotal) { lastTotal = to; return; }
  const from = lastTotal ?? 0; lastTotal = to; const t0 = performance.now(); const dur = 700;
  const tick = (t) => { const k = Math.min(1, (t - t0) / dur); const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); el.textContent = money(v) + suf; if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const row = el.closest('.tot'); row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
}
function priceHtml(legs) {
  const e = estimatePrice(priceInput(legs));
  const rows = e.lines.map(([k, v]) => `<div class="prow"><span>${k}</span><b>${v < 0 ? `-${money(-v)}` : money(v)}</b></div>`).join('');
  const q = e.quote.map((x) => `<div class="prow"><span>${x}</span><b>司機報價</b></div>`).join('');
  const tot = e.total != null ? `<div class="prow tot"><span>${e.from ? '最低參考' : '參考'}</span><b data-to="${e.total}" data-suf="${e.from ? ' 起' : ''}">${money(e.total)}${e.from ? ' 起' : ''}</b></div>` : '';
  const rush = e.notes.map((n) => `<p class="hint">${n}</p>`).join('');
  lastEst = e;
  return `<h2 style="margin-top:14px">參考車資 <span class="pbadge">參考價，不是報價</span></h2><div class="pwarn"><b class="pw1">車資以司機報價為準</b><span>距離、山區、連續假期都會影響價格，送出後司機會回覆實際金額。</span></div>${rows}${q}${tot}${rush}<p class="hint">付款：${$('[name=pay_method]:checked').value}。</p>`;
}

form.addEventListener('input', (e) => {
  const lg = e.target.closest('.leg');
  if (lg && ['address', 'airport', 'flight_time'].includes(e.target.name)) { askEta(lg.id === 'leg1' ? 1 : 0); if (lg.id === 'leg0') askEta(1); }
  if (e.target.name === 'address') autoArea(e.target.closest('.leg'));
  // 回程地址沒自己改過就跟著去程
  if (e.target.closest('#leg0') && ['address', 'area'].includes(e.target.name)) {
    const t = $(`#leg1 [name=${e.target.name}]`);
    if (!t.dataset.own) t.value = e.target.value;
    if (e.target.name === 'address') { const ta = $('#leg1 [name=area]'); if (!ta.dataset.own) ta.value = $('#leg0 [name=area]').value; }
  }
  if (e.target.closest('#leg1') && ['address', 'area'].includes(e.target.name)) e.target.dataset.own = '1';
  refresh();
});
form.addEventListener('change', (e) => {
  if (e.target.name === 'child_seat') drawKids();
  if (e.target.name === 'kid_age') kidTypes();
  if (e.target.id === 'stopChk') $('#stopBox').hidden = !e.target.checked;
  if (e.target.name === 'service' || e.target.id === 'roundTrip') layout(); else refresh();
});

// ---------- 班機截圖：預設 3 格，最多 10 格 ----------
const MAX = 10;
function addShot() {
  const n = $$('.shot').length;
  if (n >= MAX) return;
  const el = document.createElement('label');
  el.className = 'shot';
  el.innerHTML = `<input type="file" accept="image/*" hidden><span class="ph">＋<small>截圖 ${n + 1}</small></span><img alt="" hidden><button type="button" class="rm" hidden aria-label="移除">移除</button>`;
  const inp = $('input', el), img = $('img', el), ph = $('.ph', el), rm = $('.rm', el);
  inp.addEventListener('change', () => {
    const f = inp.files[0]; if (!f) return;
    img.src = URL.createObjectURL(f); img.hidden = false; ph.hidden = true; rm.hidden = false; uploaded = null;
  });
  rm.addEventListener('click', (e) => { e.preventDefault(); inp.value = ''; img.hidden = true; ph.hidden = false; rm.hidden = true; uploaded = null; });
  $('#shots').append(el);
  $('#addShot').hidden = $$('.shot').length >= MAX;
}
for (let i = 0; i < 3; i++) addShot();
$('#addShot').addEventListener('click', addShot);

async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  } catch { return file; }
}

async function uploadShots() {
  if (uploaded) return uploaded;
  const files = $$('.shot input').map((i) => i.files[0]).filter(Boolean);
  if (!files.length) return (uploaded = []);
  const r = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ n: files.length }) });
  if (!r.ok) throw new Error('截圖上傳通道打不開，請稍後再試');
  const { slots } = await r.json();
  const paths = [];
  for (const [i, f] of files.entries()) {
    $('#go').textContent = `上傳截圖 ${i + 1}/${files.length}…`;
    const blob = await shrink(f);
    const up = await fetch(slots[i].url, { method: 'PUT', headers: { 'Content-Type': blob.type || 'image/jpeg', 'x-upsert': 'true' }, body: blob });
    if (!up.ok) throw new Error(`第 ${i + 1} 張截圖上傳失敗，請換一張或重試`);
    paths.push(slots[i].path);
  }
  return (uploaded = paths);
}

// ---------- 送出 ----------
function payload(confirmed) {
  const fd = new FormData(form);
  return {
    name: fd.get('name'), phone: fd.get('phone'), passengers: fd.get('passengers'), child_seat: fd.get('child_seat'),
    kid_ages: kidAges(), bags: bags(), car_pref: fd.get('car_pref'), pay_method: fd.get('pay_method'), stop_near: fd.get('stop_near'), ack_price: $('#ackPrice').checked, extra_stop: $('#stopChk').checked ? fd.get('extra_stop') : '',
    note: fd.get('note'), website: fd.get('website'), line_user_id: lineUserId, t: memberT,
    phone2: fd.get('phone2'), line_id: fd.get('line_id'), whatsapp: fd.get('whatsapp'), contact_pref: fd.get('contact_pref'),
    legs: round() ? [legData(0), legData(1)] : [legData(0)], photos: uploaded || [], confirmed,
  };
}

async function send(confirmed) {
  const go = $('#go'); $('#err').textContent = ''; go.disabled = true;
  try {
    await uploadShots();
    go.textContent = '送出中…';
    const r = await fetch('/api/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload(confirmed)) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { $('#err').innerHTML = (j.errors || ['送出失敗，請再試一次']).join('<br>'); return; }
    if (j.needConfirm) { showConfirm(j.warns); return; }
    showDone(j);
  } catch (e) {
    $('#err').textContent = e.message || '網路不穩，請再試一次';
  } finally { go.disabled = false; go.textContent = '確認時間，送出預約'; }
}

function showConfirm(warns) {
  $('#warns').innerHTML = warns.map((w) => `<li>${w}</li>`).join('') + `<li class="sumli">${$('#sum').innerHTML}</li>`;
  $('#confirm').hidden = false;
}
$('#back').addEventListener('click', () => { $('#confirm').hidden = true; });
$('#sure').addEventListener('click', () => { $('#confirm').hidden = true; send(true); });

function showDone(j) {
  form.hidden = true; $('#done').hidden = false;
  $('#doneCode').textContent = `預約編號 ${j.code}`;
  $('#doneLegs').innerHTML = j.legs.map((l) => `<p><span class="tag">${({ dropoff: '送機', pickup: '接機', charter: '包車' })[l.service]}</span> ${l.service === 'pickup' ? '司機就位' : '上車'} ${fmt(l.pickup_at)}</p>`).join('');
  if (j.member) { $('#doneMe').hidden = false; $('#doneLine').hidden = true; }
  else if (cfg.lineBasicId && !lineUserId) {
    // 把預約編號傳進官方 LINE，之後確認通知就推得到這位客人
    $('#doneLine').href = `https://line.me/R/oaMessage/${cfg.lineBasicId}/?${encodeURIComponent(`我的預約編號 ${j.code}`)}`;
    $('#doneLine').textContent = '把預約編號傳到官方 LINE';
    $('#doneHint').hidden = false;
  } else $('#doneLine').href = cfg.lineUrl;
  history.pushState({ done: 1 }, '', '#done');
  scrollTo(0, 0);
}
window.addEventListener('popstate', () => { if (!location.hash.includes('done')) { $('#done').hidden = true; form.hidden = false; } });

function nudgeAck() {
  const w = $('#ackWrap'); w.classList.remove('shake'); void w.offsetWidth; w.classList.add('shake', 'need');
  w.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' });
  $('#err').textContent = '請先勾選「車資以司機確認後的報價為準」。';
}
function showPriceSheet() {
  const e = lastEst;
  $('#psAmt').textContent = e && e.total != null ? `網頁參考 ${money(e.total)}${e.from ? ' 起' : ''}` : '這趟由司機報價';
  $('#priceSheet').hidden = false;
  requestAnimationFrame(() => $('#priceSheet').classList.add('open'));
}
function hidePriceSheet() { $('#priceSheet').classList.remove('open'); setTimeout(() => { $('#priceSheet').hidden = true; }, calm() ? 0 : 250); }
$('#psBack').addEventListener('click', () => { hidePriceSheet(); $('#sum').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' }); });
$('#psGo').addEventListener('click', () => { hidePriceSheet(); send(false); });
$('#priceSheet').addEventListener('click', (e) => { if (e.target.id === 'priceSheet') hidePriceSheet(); });
$('#ackPrice').addEventListener('change', () => { $('#ackWrap').classList.toggle('need', !$('#ackPrice').checked); if ($('#ackPrice').checked && /勾選/.test($('#err').textContent)) $('#err').textContent = ''; });

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!$('#ackPrice').checked) { nudgeAck(); return; }
  showPriceSheet();
});

// ---------- 設定／LINE 內開啟 ----------
(async () => {
  try { cfg = { ...cfg, ...(await (await fetch('/api/config')).json()) }; } catch { /* 用預設 */ }
  const tel = cfg.ownerPhone.replace(/\D/g, '');
  $('#callBtn').href = `tel:${tel}`; $('#callBtn').textContent = `直接來電 ${tel.replace(/(\d{4})(\d{3})(\d{3})/, '$1-$2-$3')}`;
  if (cfg.liffId && /Line\//i.test(navigator.userAgent)) {
    const s = document.createElement('script'); s.src = 'https://static.line-scdn.net/liff/edge/2/sdk.js';
    s.onload = async () => {
      try { await window.liff.init({ liffId: cfg.liffId }); if (window.liff.isLoggedIn()) lineUserId = (await window.liff.getProfile()).userId; } catch { /* 沒拿到就當一般網頁 */ }
    };
    document.head.append(s);
  }
})();

// 會員：自動帶入姓名、電話、聯絡方式、常用地址；「再訂一次」帶入上次行程
(async () => {
  if (!memberT) return;
  try {
    const r = await fetch(`/api/me?t=${encodeURIComponent(memberT)}`);
    if (!r.ok) { try { sessionStorage.removeItem(MT_KEY); } catch {} memberT = ''; return; }
    const j = await r.json(); const m = j.member;
    const set = (n, v) => { const el = form.querySelector(`[name=${n}]`); if (el && v && !el.value) el.value = v; };
    set('name', m.name); set('phone', m.phone); set('phone2', m.phone2); set('line_id', m.line_id); set('whatsapp', m.whatsapp);
    if (m.contact_pref) { const r2 = form.querySelector(`[name=contact_pref][value="${m.contact_pref}"]`); if (r2) r2.checked = true; }
    $('#myAddr').innerHTML = (m.addresses || []).map((a) => `<option value="${a.replace(/"/g, '&quot;')}"></option>`).join('');
    const again = new URLSearchParams(location.search).get('again');
    const src = again && [...j.upcoming, ...j.past].find((x) => x.code === again);
    if (src) {
      const svcEl = form.querySelector(`[name=service][value=${src.service}]`); if (svcEl) svcEl.checked = true;
      layout();
      const box = $('#leg0');
      for (const n of ['airport', 'flight_kind', 'area', 'address']) if (src[n]) $(`[name=${n}]`, box).value = src[n];
      for (const n of ['passengers', 'child_seat']) if (src[n] != null) form.querySelector(`[name=${n}]`).value = String(src[n]);
      if (src.bags) for (const k of ['l', 'm', 's']) $(`[name=bag_${k}]`).value = String(src.bags[k] || 0);
      if (src.car_pref) { const c = form.querySelector(`[name=car_pref][value=${src.car_pref === 'small' ? 'small' : 'big'}]`); if (c) c.checked = true; }
      drawKids(); (src.kid_ages || []).forEach((a, i) => { const el = $$('[name=kid_age]')[i]; if (el) el.value = a; }); kidTypes();
    } else if (m.addresses?.[0]) set('address', m.addresses[0]);
    $('#memberBar').hidden = false;
    $('#memberBar').innerHTML = `<b>${(m.name || '會員').replace(/[<>&]/g, '')}</b> 您好，資料已自動帶入${m.booking_count ? `（已搭乘 ${m.booking_count} 次）` : ''}。確認通知會傳到您的 LINE。`;
    autoArea($('#leg0')); askEta(0); refresh();
  } catch { /* 帶不進來就當一般預約 */ }
})();

// 預設時間：明天早上 08:00
(function () {
  const d = new Date(Date.now() + 8 * 3600_000 + 86400_000);
  const v = `${d.toISOString().slice(0, 10)}T08:00`;
  $$('[name=flight_time]').forEach((i) => { i.min = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 16); i.placeholder = v; });
})();
layout();
