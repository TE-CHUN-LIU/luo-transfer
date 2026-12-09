import { fmt, taipeiParts, SERVICE_LABEL, AIRPORTS } from '/lib/plan.js';
import { bagText, seatText, money } from '/lib/price.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hm = (ms) => taipeiParts(ms).hm;
const DAY = 86400_000;
const STATUS = { pending: '待確認', confirmed: '已確認', done: '已完成', cancelled: '已取消' };

const VIEWS = ['day', 'week', 'month'];
const qs0 = new URLSearchParams(location.search);
let state = { list: [], conflicts: [], drivers: [], dsel: sessionStorage.getItem('lt:dsel') || 'all', weekStart: startOfWeek(Date.now()), tab: 'cal',
  view: VIEWS.includes(qs0.get('v')) ? qs0.get('v') : (sessionStorage.getItem('lt:view') || 'week'),
  anchor: dayStart(qs0.get('d') ? new Date(`${qs0.get('d')}T12:00:00+08:00`).getTime() : Date.now()), range: null };
if (!VIEWS.includes(state.view)) state.view = 'week';

function dayStart(ms) { return new Date(`${taipeiParts(ms).ymd}T00:00:00+08:00`).getTime(); }
function monthStart(ms) { const p = taipeiParts(ms); return new Date(`${p.ymd.slice(0, 7)}-01T00:00:00+08:00`).getTime(); }
function addMonths(ms, n) { const p = taipeiParts(ms); let y = Number(p.ymd.slice(0, 4)), m = Number(p.ymd.slice(5, 7)) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return new Date(`${y}-${String(m + 1).padStart(2, '0')}-01T00:00:00+08:00`).getTime(); }
// 資料抓取範圍：涵蓋目前檢視的整個月份前後各一週
function wantRange() { const ms = monthStart(state.anchor); return [ms - 14 * DAY, addMonths(ms, 1) + 14 * DAY]; }

function startOfWeek(ms) {
  const p = taipeiParts(ms); const d = new Date(`${p.ymd}T00:00:00+08:00`).getTime();
  const wd = '日一二三四五六'.indexOf(p.wd); return d - ((wd + 6) % 7) * DAY; // 週一開始
}

async function api(path, opt = {}) {
  const r = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opt });
  if (r.status === 401) { showLogin(); throw new Error('login'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || '讀取失敗');
  return j;
}

function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }

// ---------- 登入：系統總覽單一登入（#sso=票）或密碼 ----------
async function boot() {
  const g = /[#&]g=([\w-]+\.[\w-]+\.[\w-]+)/.exec(location.hash);
  if (g) {
    history.replaceState(history.state, '', location.pathname + location.search); // 憑證不留在網址
    const r = await fetch('/api/glogin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: g[1] }) });
    if (!r.ok) { $('#lerr').textContent = (await r.json().catch(() => ({}))).message || 'Google 登入失敗'; showLogin(); return; }
  }
  const m = /[#&]sso=([^&]+)/.exec(location.hash);
  if (m) {
    history.replaceState(history.state, '', location.pathname + location.search); // 票不留在網址
    const r = await fetch('/api/sso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket: decodeURIComponent(m[1]) }) });
    if (!r.ok) { $('#lerr').textContent = (await r.json().catch(() => ({}))).message || '免登入失敗'; showLogin(); return; }
  }
  try { await load(); } catch { /* 已切到登入畫面 */ }
}

$('#lf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: new FormData(e.target).get('password') }) });
  if (!r.ok) { $('#lerr').textContent = (await r.json().catch(() => ({}))).message || '登入失敗'; return; }
  $('#login').hidden = true; load();
});
$('#logout').addEventListener('click', async (e) => { e.preventDefault(); await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"logout":1}' }); showLogin(); });

async function load() {
  const [from, to] = wantRange(); state.range = [from, to];
  const j = await api(`/api/admin?from=${new Date(from).toISOString()}&to=${new Date(to).toISOString()}`);
  state.list = j.list; state.conflicts = j.conflicts; state.drivers = j.drivers || [];
  $('#pcount').textContent = j.pending || '';
  $('#lineWarn').hidden = j.line; if (!j.line) $('#lineWarn').textContent = '官方 LINE 還沒接上：新預約不會推播到手機，客人也收不到確認訊息。網頁預約、行事曆照常可用。';
  $('#app').hidden = false;
  render();
  const b = /[#&]b=([A-Z0-9-]+)/.exec(location.hash); if (b) openDetail(b[1], false);
}

const badSet = () => new Set(state.conflicts.flat());
const drv = (id) => state.drivers.find((d) => d.id === id);
const chip = (b) => { const d = drv(b.driver_id); return d ? `<span class="dchip c-${esc(d.color)}">${esc(d.name)}</span>` : (b.status === 'cancelled' ? '' : '<span class="dchip none">未派車</span>'); };
const shown = (b) => state.dsel === 'all' || (state.dsel === 'none' ? !b.driver_id : String(b.driver_id) === state.dsel);
function renderFilter() {
  const opts = [['all', '全部'], ...state.drivers.filter((d) => d.active).map((d) => [String(d.id), d.name]), ['none', '未派車']];
  if (!opts.some(([k]) => k === state.dsel)) state.dsel = 'all';
  $('#dfilter').innerHTML = state.drivers.filter((d) => d.active).length > 1 ? opts.map(([k, l]) => `<button data-dsel="${k}" aria-pressed="${k === state.dsel}">${esc(l)}</button>`).join('') : '';
}

// ---------- 下一趟提醒 ----------
function renderNext() {
  const now = Date.now();
  const nx = state.list.filter((b) => b.status !== 'cancelled' && b.status !== 'done' && b.plan.blockEnd > now).sort((a, b) => a.plan.prepAt - b.plan.prepAt)[0];
  const el = $('#next');
  if (!nx) { el.hidden = true; return; }
  const left = nx.plan.prepAt - now;
  const leftTxt = left <= 0 ? '現在就該出發準備' : left < DAY ? `還有 ${Math.floor(left / 3600_000)} 小時 ${Math.floor((left % 3600_000) / 60_000)} 分` : `還有 ${Math.floor(left / DAY)} 天`;
  el.hidden = false;
  el.innerHTML = `<div class="nlabel">下一趟</div><div class="nmain"><b>${fmt(nx.plan.prepAt)}</b> 出發準備　<span class="${left < 3 * 3600_000 ? 'urgent' : ''}">${leftTxt}</span></div>
    <div class="nsub">${chip(nx)}${SERVICE_LABEL[nx.service]}｜${esc(nx.name)}｜${nx.service === 'pickup' ? `${hm(nx.plan.pickupAt)} 機場就位` : `${hm(nx.plan.pickupAt)} 到點接人`}　<a href="#b=${nx.code}" data-open="${nx.code}">看明細</a></div>`;
}

// ---------- 行事曆（週）----------
function card(b, bad) {
  const p = b.plan;
  const span = Math.max(1, p.blockEnd - p.blockStart);
  const pct = (x) => `${Math.max(0, Math.min(100, ((x - p.blockStart) / span) * 100)).toFixed(1)}%`;
  const what = b.service === 'charter' ? `${esc(b.address)}` : `${esc(b.flight_no || '班機未填')}　${b.service === 'dropoff' ? '起飛' : '抵達'} ${hm(b.flight_time)}　${esc((b.airport || '').replace('桃園機場 ', '桃園'))}`;
  return `<a class="trip s-${b.status}${bad ? ' bad' : ''}${b.is_sample ? ' sample' : ''}" href="#b=${b.code}" data-open="${b.code}">
    <div class="trow"><span class="tag">${SERVICE_LABEL[b.service]}</span><b class="tt">${hm(p.prepAt)} 準備 → ${hm(p.pickupAt)} ${b.service === 'pickup' ? '就位' : '接人'}</b>${chip(b)}<span class="st">${STATUS[b.status]}</span></div>
    <div class="tmeta">${esc(b.name)}・${b.passengers} 人 ${b.luggage} 件・${what}</div>
    <div class="bar" title="車子佔用 ${hm(p.blockStart)}–${hm(p.blockEnd)}"><i class="seg-prep" style="left:0;width:${pct(p.pickupAt)}"></i><i class="seg-go" style="left:${pct(p.pickupAt)};width:2%"></i><span class="bend">佔用到 ${hm(p.blockEnd)}</span></div>
    ${bad ? `<div class="badtxt">${b.driver_id ? '這位司機另一趟時間重疊' : '同時段車子不夠，請派車或調整'}</div>` : ''}
    ${b.photos?.length ? `<div class="ph">截圖 ${b.photos.length} 張</div>` : b.service !== 'charter' ? '<div class="ph none">沒有截圖</div>' : ''}
  </a>`;
}

const byDay = (d) => state.list.filter((b) => shown(b) && taipeiParts(b.plan.prepAt).ymd === taipeiParts(d).ymd).sort((x, y) => x.plan.prepAt - y.plan.prepAt);
const live = (arr) => arr.filter((b) => b.status !== 'cancelled');

function dayBlock(d, bad, today) {
  const p = taipeiParts(d); const items = byDay(d);
  return `<section class="dayblock" id="d-${p.ymd}"><h3>${p.m}/${p.d}（${p.wd}）${p.ymd === today ? '<em>今天</em>' : ''}</h3>${items.length ? items.map((b) => card(b, bad.has(b.code))).join('') : '<p class="empty">沒有車程</p>'}</section>`;
}

function renderCal() {
  renderFilter();
  const bad = badSet(); const today = taipeiParts(Date.now()).ymd; const v = state.view;
  document.querySelectorAll('.viewseg button').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.view === v)));
  const unit = { day: '天', week: '週', month: '個月' }[v];
  $('#prevW').textContent = `上一${unit === '個月' ? '個月' : unit}`; $('#nextW').textContent = `下一${unit === '個月' ? '個月' : unit}`;
  $('#strip').hidden = v !== 'week'; $('#month').hidden = v !== 'month';
  let showToday;
  if (v === 'day') {
    const p = taipeiParts(state.anchor);
    $('#wlabel').textContent = `${p.m}/${p.d}（${p.wd}）${p.ymd === today ? '今天' : ''}`;
    $('#agenda').innerHTML = dayBlock(state.anchor, bad, today);
    showToday = p.ymd !== today;
  } else if (v === 'week') {
    const ws = startOfWeek(state.anchor);
    const days = Array.from({ length: 7 }, (_, i) => ws + i * DAY);
    const a = taipeiParts(ws), z = taipeiParts(ws + 6 * DAY);
    $('#wlabel').textContent = `${a.m}/${a.d} – ${z.m}/${z.d}`;
    $('#strip').innerHTML = days.map((d) => {
      const p = taipeiParts(d); const n = live(byDay(d)); const hasBad = n.some((b) => bad.has(b.code));
      return `<a href="?tab=cal&v=day&d=${p.ymd}" data-goday="${p.ymd}" class="day${p.ymd === today ? ' today' : ''}${hasBad ? ' hasbad' : ''}"><small>週${p.wd}</small><b>${p.d}</b><i>${n.length ? `${n.length} 趟` : ''}</i></a>`;
    }).join('');
    $('#agenda').innerHTML = days.map((d) => dayBlock(d, bad, today)).join('');
    showToday = !days.some((d) => taipeiParts(d).ymd === today);
  } else {
    const ms = monthStart(state.anchor); const me = addMonths(ms, 1); const p0 = taipeiParts(ms);
    $('#wlabel').textContent = `${p0.ymd.slice(0, 4)} 年 ${p0.m} 月`;
    const gs = startOfWeek(ms); const cells = [];
    for (let d = gs; d < me || cells.length % 7; d += DAY) cells.push(d);
    $('#month').innerHTML = '<div class="mhead">' + '一二三四五六日'.split('').map((w) => `<span>${w}</span>`).join('') + '</div><div class="mgrid">' + cells.map((d) => {
      const p = taipeiParts(d); const n = live(byDay(d)); const out = d < ms || d >= me; const hasBad = n.some((b) => bad.has(b.code));
      return `<a href="?tab=cal&v=day&d=${p.ymd}" data-goday="${p.ymd}" class="mday${out ? ' out' : ''}${p.ymd === today ? ' today' : ''}${n.length ? ' has' : ''}${hasBad ? ' hasbad' : ''}"><b>${p.d}</b>${n.length ? `<i>${n.length} 趟</i>` : ''}</a>`;
    }).join('') + '</div>';
    const withTrips = []; for (let d = ms; d < me; d += DAY) if (byDay(d).length) withTrips.push(d);
    $('#agenda').innerHTML = withTrips.length ? `<h3 class="mlist">這個月的車程</h3>${withTrips.map((d) => dayBlock(d, bad, today)).join('')}` : '<p class="empty">這個月沒有車程</p>';
    showToday = taipeiParts(ms).ymd.slice(0, 7) !== today.slice(0, 7);
  }
  $('#todayBtn').hidden = !showToday;
}

function setCal(patch, push = true) {
  Object.assign(state, patch);
  try { sessionStorage.setItem('lt:view', state.view); } catch {}
  const q = `?tab=cal&v=${state.view}&d=${taipeiParts(state.anchor).ymd}`;
  if (push) history.pushState({ tab: 'cal' }, '', q); else history.replaceState(history.state, '', q);
  const [f, t] = wantRange();
  if (state.range && (f < state.range[0] || t > state.range[1])) reloadList().catch(() => {}); else renderCal();
}
function step(n) {
  const a = state.anchor;
  const next = state.view === 'day' ? a + n * DAY : state.view === 'week' ? a + n * 7 * DAY : addMonths(a, n);
  setCal({ anchor: dayStart(next + 3 * 3600_000) }, false); // 換日換週不塞進返回紀錄，返回直接回上一頁
}

function renderLists() {
  const bad = badSet();
  const pend = state.list.filter((b) => b.status === 'pending').sort((a, b) => a.plan.prepAt - b.plan.prepAt);
  $('#plist').innerHTML = pend.length ? pend.map((b) => card(b, bad.has(b.code))).join('') : '<p class="empty">沒有待確認的預約</p>';
  const all = [...state.list].sort((a, b) => a.plan.prepAt - b.plan.prepAt);
  $('#alist').innerHTML = all.length ? all.map((b) => card(b, bad.has(b.code))).join('') : '<p class="empty">還沒有預約</p>';
}

function render() {
  renderNext(); renderCal(); renderLists();
  document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.tab === state.tab)));
  ['cal', 'pending', 'all', 'members', 'drivers'].forEach((t) => { $(`#tab-${t}`).hidden = t !== state.tab; });
  if (state.tab === 'members') loadMembers();
  if (state.tab === 'drivers') renderDrivers();
}

async function loadMembers() {
  try {
    const { members } = await api('/api/admin?members=1');
    const tel = (p) => String(p || '').replace(/[^\d+]/g, '');
    $('#mlist').innerHTML = members.length ? members.map((m) => `<div class="card mem">
      <div class="trow"><b class="tt">${esc(m.name || '（還沒留姓名）')}</b><span class="st">搭乘 ${m.booking_count} 次</span></div>
      <div class="tmeta">${m.last_booking_at ? `最近預約 ${fmt(new Date(m.last_booking_at).getTime())}` : '還沒預約過'}・希望用${esc(m.contact_pref || '電話')}聯絡</div>
      <div class="tmeta">${[m.phone2 && `備用 ${esc(m.phone2)}`, m.line_id && `LINE ${esc(m.line_id)}`, m.whatsapp && `WhatsApp ${esc(m.whatsapp)}`].filter(Boolean).join('｜')}</div>
      ${(m.addresses || []).length ? `<div class="tmeta">常用地址：${m.addresses.map(esc).join('、')}</div>` : ''}
      <div class="acts">${m.phone ? `<a class="btn gold" href="tel:${tel(m.phone)}">打給 ${esc(m.phone)}</a>` : ''}${m.whatsapp ? `<a class="btn line" href="https://wa.me/${tel(m.whatsapp).replace('+', '')}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>
    </div>`).join('') : '<p class="empty">還沒有會員</p>';
  } catch (e) { if (e.message !== 'login') $('#mlist').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

function renderDrivers() {
  const tel = (p) => String(p || '').replace(/[^\d+]/g, '');
  const row = (d) => `<form class="card drv" data-did="${d?.id || ''}">
    <div class="trow"><b class="tt">${d ? `<span class="dchip c-${esc(d.color)}">${esc(d.name)}</span>` : '新增司機'}</b>${d ? `<span class="st">${d.bound ? 'LINE 已綁定' : 'LINE 還沒綁定'}</span>` : ''}</div>
    <div class="grid2"><label>姓名<input name="name" maxlength="20" value="${esc(d?.name || '')}" required></label><label>手機<input name="phone" inputmode="tel" maxlength="20" value="${esc(d?.phone || '')}"></label></div>
    <div class="grid2"><label>車款<input name="car" maxlength="30" placeholder="例：賓士 V-Class" value="${esc(d?.car || '')}"></label><label>車牌<input name="plate" maxlength="12" value="${esc(d?.plate || '')}"></label></div>
    ${d && !d.bound ? `<p class="hint">請 ${esc(d.name)} 加這個官方 LINE 好友，在聊天室傳：<b>綁定 ${esc(d.bind_code)}</b>。綁好後，派給他的車程會直接傳到他的 LINE。</p>` : ''}
    <div class="acts"><button class="btn ${d ? 'line' : 'gold'}">${d ? '儲存' : '新增'}</button>${d?.phone ? `<a class="btn line" href="tel:${tel(d.phone)}">打給他</a>` : ''}${d && d.sort !== 1 ? `<button type="button" class="btn line danger" data-off="${d.id}">${d.active ? '停用' : '恢復'}</button>` : ''}</div>
    <p class="fine dmsg"></p></form>`;
  $('#dlist').innerHTML = state.drivers.map(row).join('') + row(null);
}
$('#dlist').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target; const fd = new FormData(f);
  try {
    const r = await api('/api/admin', { method: 'POST', body: JSON.stringify({ driver: { id: f.dataset.did || null, name: fd.get('name'), phone: fd.get('phone'), car: fd.get('car'), plate: fd.get('plate') } }) });
    state.drivers = r.drivers; renderDrivers(); renderCal();
  } catch (err) { if (err.message !== 'login') f.querySelector('.dmsg').textContent = err.message; }
});
$('#dlist').addEventListener('click', async (e) => {
  const id = e.target.closest('[data-off]')?.dataset.off; if (!id) return;
  const d = drv(Number(id));
  const r = await api('/api/admin', { method: 'POST', body: JSON.stringify({ driver: { ...d, active: !d.active } }) });
  state.drivers = r.drivers; renderDrivers(); reloadList().catch(() => {});
});
document.addEventListener('click', (e) => {
  const k = e.target.closest('[data-dsel]')?.dataset.dsel; if (!k) return;
  state.dsel = k; try { sessionStorage.setItem('lt:dsel', k); } catch {} renderCal();
});

// 分頁切換寫進瀏覽紀錄，按返回回到上一個分頁
document.querySelector('.tabs').addEventListener('click', (e) => {
  const t = e.target.closest('button')?.dataset.tab; if (!t || t === state.tab) return;
  state.tab = t; history.pushState({ tab: t }, '', `?tab=${t}`); render();
});
$('#prevW').addEventListener('click', () => step(-1));
$('#nextW').addEventListener('click', () => step(1));
$('#todayBtn').addEventListener('click', () => setCal({ anchor: dayStart(Date.now()) }, false));
document.querySelectorAll('.viewseg button').forEach((b) => b.addEventListener('click', () => { if (b.dataset.view !== state.view) setCal({ view: b.dataset.view }); }));
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-goday]'); if (!a) return;
  e.preventDefault(); setCal({ view: 'day', anchor: new Date(`${a.dataset.goday}T00:00:00+08:00`).getTime() });
});
state.tab = new URLSearchParams(location.search).get('tab') || 'cal';

// ---------- 單筆明細 ----------
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-open]'); if (!a) return;
  e.preventDefault(); openDetail(a.dataset.open, true);
});

function toLocalInput(ms) { const p = taipeiParts(ms); return `${p.ymd}T${p.hm}`; }
const gcalTime = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function calTitle(b) { return `${SERVICE_LABEL[b.service]}｜${b.name}${b.flight_no ? `｜${b.flight_no}` : ''}`; }
function calDesc(b) {
  const p = b.plan;
  return [`出發準備 ${fmt(p.prepAt)}`, `${b.service === 'pickup' ? '機場就位' : '到點接人'} ${fmt(p.pickupAt)}`,
    b.flight_time ? `班機 ${b.flight_no || ''} ${fmt(b.flight_time)} ${b.service === 'dropoff' ? '起飛' : '抵達'} ${b.airport || ''}` : '',
    `地址 ${b.address || ''}`, `${b.name} ${b.phone}`, `${b.passengers} 人・行李 ${b.luggage} 件・${b.car_type}`, drv(b.driver_id) ? `司機 ${drv(b.driver_id).name}` : '', b.note ? `備註 ${b.note}` : '',
    `${location.origin}/admin/#b=${b.code}`].filter(Boolean).join('\n');
}
function gcalLink(b) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: calTitle(b), dates: `${gcalTime(b.plan.blockStart)}/${gcalTime(b.plan.blockEnd)}`, details: calDesc(b), location: b.address || '' });
  return `https://calendar.google.com/calendar/render?${q}`;
}
function icsDownload(b) {
  const e = (s) => String(s).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//luo-transfer//TW', 'BEGIN:VEVENT', `UID:${b.code}@luo-transfer`, `DTSTAMP:${gcalTime(Date.now())}`,
    `DTSTART:${gcalTime(b.plan.blockStart)}`, `DTEND:${gcalTime(b.plan.blockEnd)}`, `SUMMARY:${e(calTitle(b))}`, `DESCRIPTION:${e(calDesc(b))}`, `LOCATION:${e(b.address || '')}`,
    'BEGIN:VALARM', 'TRIGGER:-PT60M', 'ACTION:DISPLAY', 'DESCRIPTION:一小時後出發準備', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = `${b.code}.ics`; a.click();
}

async function openDetail(code, push) {
  if (push) history.pushState({ b: code, tab: state.tab }, '', `${location.pathname}${location.search}#b=${code}`);
  $('#drawer').hidden = false; document.body.classList.add('lock');
  $('#dbody').innerHTML = '<p class="empty">讀取中…</p>';
  try {
    const j = await api(`/api/admin?code=${encodeURIComponent(code)}`);
    drawDetail(j);
  } catch (e) { if (e.message !== 'login') $('#dbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

function drawDetail({ booking: b, photos, siblings }) {
  const p = b.plan; const bad = badSet().has(b.code);
  const tel = b.phone.replace(/[^\d+]/g, '');
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address || '')}`;
  const steps = [
    ['出發準備', p.prepAt, '檢查車況、加油、整理座椅'],
    [b.service === 'pickup' ? '機場就位' : '到點接人', p.pickupAt, b.service === 'pickup' ? `${b.airport}，旅客約 ${hm(p.exitAt)} 出關` : b.address],
    ...(b.service === 'dropoff' ? [['抵達機場', p.airportAt, `起飛前 ${Math.round(p.leadMin / 6) / 10} 小時`]] : []),
    ...(b.flight_time ? [[b.service === 'dropoff' ? '班機起飛' : '班機落地', new Date(b.flight_time).getTime(), `${b.flight_no || '班機未填'}　${b.flight_kind === 'domestic' ? '國內線' : '國際線'}`]] : []),
    ['車子空出來', p.blockEnd, b.service === 'charter' ? '包車結束後' : '含回程車程'],
  ].sort((x, y) => x[1] - y[1]);
  $('#dbody').innerHTML = `
    <h2 id="dtitle"><span class="tag">${SERVICE_LABEL[b.service]}</span> ${esc(b.name)} <small class="st s-${b.status}">${STATUS[b.status]}</small></h2>
    ${b.is_sample ? '<p class="hint">這筆是展示用的範例資料。</p>' : ''}
    ${bad ? `<p class="badtxt">${b.driver_id ? '這位司機另一趟時間重疊，請改派或調整時間。' : '同時段的車程比司機多，請派車或調整時間。'}</p>` : ''}
    <p class="code">編號 ${b.code}${siblings.length ? `　<a href="#b=${siblings[0].code}" data-open="${siblings[0].code}">看${b.leg === 'go' ? '回程' : '去程'}</a>` : ''}</p>
    <ol class="timeline">${steps.map(([k, t, d]) => `<li><b>${fmt(t)}</b><span>${k}</span><small>${esc(d || '')}</small></li>`).join('')}</ol>
    <div class="acts">
      <a class="btn gold" href="tel:${tel}">打給 ${esc(b.phone)}</a>
      <a class="btn line" href="${map}" target="_blank" rel="noopener">導航到地址</a>
    </div>
    <h3>班機截圖（${photos.length}）</h3>
    ${photos.length ? `<div class="gal">${photos.map((u, i) => u ? `<button class="g" data-img="${esc(u)}"><img src="${esc(u)}" alt="截圖 ${i + 1}" loading="lazy"></button>` : '').join('')}</div>` : '<p class="hint">客人沒有上傳截圖，記得打電話核對班機時間。</p>'}
    <dl class="kv">
      ${b.flight_no ? `<dt>班機</dt><dd>${esc(b.flight_no)}　<a href="https://www.google.com/search?q=${encodeURIComponent(b.flight_no + ' 班機動態')}" target="_blank" rel="noopener">查班機動態</a></dd>` : ''}
      ${b.airport ? `<dt>機場</dt><dd>${esc(b.airport)}</dd>` : ''}
      <dt>地址</dt><dd>${esc(b.address || '')}（${esc(b.area || '')}）</dd>
      ${[b.phone2 && `<dt>備用電話</dt><dd><a href="tel:${b.phone2}">${esc(b.phone2)}</a></dd>`, b.line_id && `<dt>LINE ID</dt><dd>${esc(b.line_id)}</dd>`, b.whatsapp && `<dt>WhatsApp</dt><dd><a href="https://wa.me/${b.whatsapp.replace(/[^\d]/g, '')}" target="_blank" rel="noopener">${esc(b.whatsapp)}</a></dd>`].filter(Boolean).join('')}
      <dt>聯絡偏好</dt><dd>${esc(b.contact_pref || '電話')}</dd>
      <dt>乘客</dt><dd>${b.passengers} 人・${esc(bagText(b))}</dd>
      <dt>車款</dt><dd>${esc(b.car_type)}</dd>
      ${b.child_seat ? `<dt>安全座椅</dt><dd class="hl">${esc(seatText(b))}</dd>` : ''}
      ${b.extra_stop ? `<dt>加點</dt><dd class="hl">${esc(b.extra_stop)}</dd>` : ''}
      <dt>車資</dt><dd>${b.price != null ? `<b>${money(b.price)}</b>（已報價）` : b.est_price ? `網頁參考 ${money(b.est_price)}${b.est_from ? ' 起' : ''}${b.trip_group ? '（來回合計）' : ''}，請確認後填報價` : '要報價'}・付${esc(b.pay_method || '現金')}</dd>
      ${b.feedback?.score ? `<dt>客人評分</dt><dd>${'★'.repeat(b.feedback.score)}${'☆'.repeat(5 - b.feedback.score)}　備水${b.feedback.water ? '有' : b.feedback.water === false ? '沒有' : '-'}・濕紙巾${b.feedback.wipe ? '有' : b.feedback.wipe === false ? '沒有' : '-'}・留LINE${b.feedback.line ? '有' : b.feedback.line === false ? '沒有' : '-'}</dd>` : ''}
      ${b.note ? `<dt>備註</dt><dd>${esc(b.note)}</dd>` : ''}
      <dt>會員</dt><dd>${b.line_user_id ? '是（LINE 已綁定，確認後自動通知客人）' : '不是（從網頁預約，確認後請自己聯絡客人）'}</dd>
    </dl>
    <h3>派給哪位司機</h3>
    <div class="dpick">${[...state.drivers.filter((d) => d.active || d.id === b.driver_id).map((d) => [d.id, d.name, d.color]), ['', '先不派', 'none']].map(([id, n, c]) => `<button class="dchip big c-${esc(c)}" data-assign="${id}" aria-pressed="${String(b.driver_id ?? '') === String(id)}">${esc(n)}</button>`).join('')}</div>
    <h3>調整時間</h3>
    <p class="hint">車程 ${p.travel} 分鐘：${b.eta_source === 'google' ? `Google 地圖含路況估算${b.eta_km ? `，${b.eta_km} 公里` : ''}` : b.eta_source === 'osm' ? `地圖路線估算${b.eta_km ? `，${b.eta_km} 公里` : ''}，已加塞車緩衝` : '依縣市預設'}。</p>
    <div class="grid2">
      <label>${b.service === 'pickup' ? '機場就位時間' : '接人時間'}<input type="datetime-local" id="ePick" value="${toLocalInput(p.pickupAt)}"></label>
      <label>車程（分鐘）<input type="number" id="eTravel" min="5" max="600" value="${p.travel}" inputmode="numeric"></label>
    </div>
    <label>報給客人的車資（元，確認時會一起傳給客人）<input type="number" id="ePrice" inputmode="numeric" min="0" max="99999" value="${b.price ?? (b.est_from ? '' : b.est_price) ?? ''}" placeholder="例：1600"></label>
    <label>司機備註（客人看不到）<textarea id="eNote" rows="2">${esc(b.owner_note || '')}</textarea></label>
    <div class="acts">
      <button class="btn line" data-act="save">儲存調整</button>
      <button class="btn line" data-act="reset">照班機重算</button>
      ${b.service !== 'charter' ? '<button class="btn line" data-act="reestimate">用地圖重算車程</button>' : ''}
    </div>
    <h3>狀態</h3>
    <div class="acts">
      ${b.status !== 'confirmed' ? '<button class="btn gold" data-act="confirmed">確認接單</button>' : ''}
      ${b.status !== 'done' ? '<button class="btn line" data-act="done">標成已完成</button>' : ''}
      ${b.status !== 'cancelled' ? '<button class="btn line danger" data-act="cancelled">取消這趟</button>' : '<button class="btn line" data-act="pending">恢復成待確認</button>'}
    </div>
    <h3>放進手機行事曆</h3>
    <div class="acts">
      <a class="btn line" href="${gcalLink(b)}" target="_blank" rel="noopener">加到 Google 日曆</a>
      <button class="btn line" data-act="ics">下載行事曆檔（iPhone）</button>
    </div>
    <p class="fine" id="dmsg"></p>`;
  $('#dbody').onclick = async (e) => {
    const img = e.target.closest('[data-img]');
    if (img) { $('#viewer img').src = img.dataset.img; $('#viewer').hidden = false; return; }
    const asg = e.target.closest('[data-assign]');
    if (asg) {
      try {
        const r = await api('/api/admin', { method: 'POST', body: JSON.stringify({ code: b.code, driver_id: asg.dataset.assign }) });
        await reloadList(); drawDetail({ booking: r.booking, photos, siblings });
        const d = drv(r.booking.driver_id); const dp = r.driverPushed;
        $('#dmsg').textContent = !d ? '已改成未派車。' : dp?.ok ? `已派給 ${d.name}，這趟資料已傳到他的 LINE。` : dp?.reason === 'self' ? `已派給 ${d.name}。` : `已派給 ${d.name}。他的 LINE 還沒綁定，請另外通知他（綁定方法在「司機」分頁）。`;
        $('#dmsg').scrollIntoView({ block: 'nearest' });
      } catch (err) { if (err.message !== 'login') $('#dmsg').textContent = err.message; }
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
    if (act === 'ics') return icsDownload(b);
    const payload = { code: b.code };
    if (act === 'save') Object.assign(payload, { pickup_at: new Date(`${$('#ePick').value}:00+08:00`).toISOString(), travel_min: Number($('#eTravel').value), owner_note: $('#eNote').value, price: $('#ePrice').value });
    else if (act === 'reset') Object.assign(payload, { travel_min: Number($('#eTravel').value), reset_pickup: true });
    else if (act === 'reestimate') payload.reestimate = true;
    else { payload.status = act; if (act === 'confirmed' && $('#ePrice').value !== '') payload.price = $('#ePrice').value; }
    try {
      const r = await api('/api/admin', { method: 'POST', body: JSON.stringify(payload) });
      await reloadList();
      drawDetail({ booking: r.booking, photos, siblings });
      $('#dmsg').textContent = r.message ? r.message : act === 'reestimate' ? `已用地圖重算：車程 ${r.booking.plan.travel} 分鐘，接人時間跟著改了。` : act === 'done' ? (r.pushed?.ok ? '已完成，評分問卷已傳給客人。' : '已完成。') : act === 'confirmed' ? (r.pushed?.ok ? '已確認，LINE 確認訊息（含車資）已傳給客人。' : '已確認。客人沒有綁 LINE，記得打電話告知上車時間。') : '已儲存。';
    } catch (err) { if (err.message !== 'login') $('#dmsg').textContent = err.message; }
  };
}

async function reloadList() {
  const [from, to] = wantRange(); state.range = [from, to];
  const j = await api(`/api/admin?from=${new Date(from).toISOString()}&to=${new Date(to).toISOString()}`);
  state.list = j.list; state.conflicts = j.conflicts; state.drivers = j.drivers || []; $('#pcount').textContent = j.pending || ''; render();
}

function closeDetail() { $('#drawer').hidden = true; document.body.classList.remove('lock'); }
$('#dclose').addEventListener('click', () => { if (history.state?.b) history.back(); else { closeDetail(); history.replaceState(null, '', location.pathname + location.search); } });
$('#drawer').addEventListener('click', (e) => { if (e.target.id === 'drawer') $('#dclose').click(); });
$('#viewer').addEventListener('click', () => { $('#viewer').hidden = true; });
window.addEventListener('popstate', () => {
  const q = new URLSearchParams(location.search);
  state.tab = q.get('tab') || 'cal';
  if (VIEWS.includes(q.get('v'))) state.view = q.get('v');
  if (q.get('d')) state.anchor = new Date(`${q.get('d')}T00:00:00+08:00`).getTime();
  const b = /#b=([A-Z0-9-]+)/.exec(location.hash);
  if (b) openDetail(b[1], false); else closeDetail();
  render();
});

boot();
