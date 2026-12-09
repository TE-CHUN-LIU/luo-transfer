import { fmt, taipeiParts, SERVICE_LABEL } from '/lib/plan.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'luo:mt';
let T = '';
const m = /[#&]t=([^&]+)/.exec(location.hash);
if (m) { T = decodeURIComponent(m[1]); try { sessionStorage.setItem(KEY, T); } catch {} history.replaceState(null, '', location.pathname); }
else { try { T = sessionStorage.getItem(KEY) || ''; } catch {} }

const ST = { pending: ['待司機確認', 'pending'], confirmed: ['已確認', ''], done: ['已完成', ''], cancelled: ['已取消', 'cancelled'] };

function card(b, upcoming) {
  const p = b.plan; const [st, cls] = ST[b.status] || [b.status, ''];
  const main = b.service === 'charter' ? `${fmt(p.pickupAt)} 上車` : b.service === 'pickup' ? `${fmt(new Date(b.flight_time).getTime())} 落地` : `${fmt(p.pickupAt)} 上車`;
  const sub = b.service === 'dropoff' ? `${b.flight_no || ''} ${fmt(new Date(b.flight_time).getTime()).slice(-5)} 起飛｜${b.airport}`
    : b.service === 'pickup' ? `${b.flight_no || ''}｜${b.airport}｜司機 ${taipeiParts(p.pickupAt).hm} 就位` : '';
  return `<div class="bk"><div class="t">${main}<small>${SERVICE_LABEL[b.service]}</small></div>
    <div class="m">${esc(sub)}${sub ? '<br>' : ''}${esc(b.address || '')}</div>
    <span class="st ${cls}">${st}</span>
    <div class="row">${upcoming ? '' : `<a class="btn line" href="/?again=${encodeURIComponent(b.code)}">再訂一次</a>`}</div></div>`;
}

async function load() {
  if (!T) { $('#hi').textContent = '請從官方 LINE 進來'; $('#err').textContent = '在羅先生機場接送的官方 LINE，按下方選單「我的預約」就能打開會員中心。'; return; }
  const r = await fetch(`/api/me?t=${encodeURIComponent(T)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { $('#hi').textContent = '連結過期了'; $('#err').textContent = j.message || '請回官方 LINE 再按一次「我的預約」。'; try { sessionStorage.removeItem(KEY); } catch {} return; }
  if (j.t) { T = j.t; try { sessionStorage.setItem(KEY, T); } catch {} }
  const mb = j.member;
  $('#hi').textContent = `${mb.name || '您'}，您好`;
  $('#stat').textContent = mb.booking_count ? `已搭乘 ${mb.booking_count} 次${mb.first_at ? `・${taipeiParts(new Date(mb.first_at).getTime()).y} 年加入` : ''}` : '還沒有搭乘紀錄';
  $('#up').innerHTML = j.upcoming.length ? j.upcoming.map((b) => card(b, true)).join('') : '<p class="empty">目前沒有預約</p>';
  $('#past').innerHTML = j.past.length ? j.past.map((b) => card(b, false)).join('') : '<p class="empty">還沒有紀錄</p>';
  for (const n of ['name', 'phone', 'phone2', 'line_id', 'whatsapp', 'contact_pref']) if (mb[n]) $(`#pf [name=${n}]`).value = mb[n];
  $('#addr').innerHTML = (mb.addresses || []).length ? mb.addresses.map((a) => `<li>${esc(a)}</li>`).join('') : '<li class="empty">預約後會自動記下來</li>';
  $('#body').hidden = false;
  const cfg = await fetch('/api/config').then((x) => x.json()).catch(() => ({}));
  if (cfg.ownerPhone) $('#tel').href = `tel:${cfg.ownerPhone}`;
  if (cfg.lineBasicId) $('#chat').href = `https://line.me/R/ti/p/${cfg.lineBasicId}`;
}

$('#pf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(e.target));
  const r = await fetch('/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fd, t: T }) });
  const j = await r.json().catch(() => ({}));
  $('#pmsg').textContent = r.ok ? '已儲存，下次預約會自動帶入。' : (j.message || '儲存失敗');
});

load();
