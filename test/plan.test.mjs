import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, conflicts, checkBooking, fromTaipei, fmt } from '../lib/plan.js';

const NOW = new Date('2026-12-09T12:00:00+08:00').getTime();

test('送機國際線：起飛前 2.5 小時到機場，往前推車程與準備', () => {
  const p = plan({ service: 'dropoff', flight_kind: 'intl', flight_time: fromTaipei('2026-12-20T08:00'), area: '新北市', airport: '桃園機場 第二航廈' });
  assert.equal(fmt(p.airportAt), '12/20（日）05:30');
  assert.equal(fmt(p.pickupAt), '12/20（日）04:35'); // 新北 55 分
  assert.equal(fmt(p.prepAt), '12/20（日）04:05');
  assert.equal(fmt(p.blockEnd), '12/20（日）06:40'); // 05:30 + 15 下客 + 55 回程
});

test('接機國際線：落地 35 分鐘司機就位，車程前再加準備', () => {
  const p = plan({ service: 'pickup', flight_kind: 'intl', flight_time: fromTaipei('2026-12-20T22:10'), area: '台北市', airport: '桃園機場 第一航廈' });
  assert.equal(fmt(p.pickupAt), '12/20（日）22:45');
  assert.equal(fmt(p.prepAt), '12/20（日）21:25'); // 22:45 − 50 − 30
});

test('司機手動改上車時間、車程後以手動為準', () => {
  const p = plan({ service: 'dropoff', flight_time: fromTaipei('2026-12-20T08:00'), area: '新北市', travel_min: 70, pickup_at: fromTaipei('2026-12-20T04:00') });
  assert.equal(fmt(p.pickupAt), '12/20（日）04:00');
  assert.equal(p.travel, 70);
});

test('兩趟佔用時段重疊會抓出撞期', () => {
  const a = { code: 'A', status: 'pending', service: 'dropoff', flight_time: fromTaipei('2026-12-20T08:00'), area: '台北市' };
  const b = { code: 'B', status: 'pending', service: 'pickup', flight_time: fromTaipei('2026-12-20T06:30'), area: '台北市', airport: '桃園機場 第二航廈' };
  const c = { code: 'C', status: 'pending', service: 'pickup', flight_time: fromTaipei('2026-12-20T15:00'), area: '台北市' };
  assert.deepEqual(conflicts([a, b, c]), [['A', 'B']]);
  assert.deepEqual(conflicts([a, { ...b, status: 'cancelled' }, c]), []);
});

const base = { ack_price: true, name: '王小明', phone: '0912345678', passengers: 2, luggage: 2, photos: [] };

test('班機時間已過、回程比去程早會擋下', () => {
  const r = checkBooking({ ...base, legs: [
    { service: 'dropoff', flight_time: '2026-12-20T08:00', airport: '桃園機場 第二航廈', address: '台北市信義區', flight_no: 'BR198' },
    { service: 'pickup', flight_time: '2026-12-19T20:00', airport: '桃園機場 第二航廈', address: '台北市信義區', flight_no: 'BR197' },
  ] }, NOW);
  assert.ok(r.errors.includes('回程時間比去程還早，請確認回程日期'));
  const past = checkBooking({ ...base, legs: [{ service: 'pickup', flight_time: '2026-12-01T08:00', airport: '松山機場', address: 'x' }] }, NOW);
  assert.ok(past.errors.some((e) => e.includes('已經過了')));
});

test('凌晨班機、沒截圖、班機號格式怪會提醒但不擋', () => {
  const r = checkBooking({ ...base, legs: [{ service: 'dropoff', flight_time: '2026-12-21T01:30', airport: '桃園機場 第一航廈', address: '桃園市中壢區', flight_no: 'abc' }] }, NOW);
  assert.equal(r.errors.length, 0);
  assert.ok(r.warns.some((w) => w.includes('凌晨')));
  assert.ok(r.warns.some((w) => w.includes('格式')));
  assert.ok(r.warns.some((w) => w.includes('截圖')));
});

test('截圖路徑只收上傳通道發的格式，最多 10 張', () => {
  const ok = 'tmp/123e4567-e89b-12d3-a456-426614174000/1.jpg';
  const r = checkBooking({ ...base, photos: [ok, '../etc/passwd', 'bookings/x/1.jpg', ...Array(12).fill(ok)], legs: [{ service: 'charter', start_at: '2026-12-22T09:00', address: '台北車站' }] }, NOW);
  assert.equal(r.data.photos.length, 10);
  assert.ok(r.data.photos.every((p) => p === ok));
});

test('手機格式錯、沒姓名會擋', () => {
  const r = checkBooking({ name: '', phone: '123', legs: [{ service: 'charter', start_at: '2026-12-22T09:00', address: 'x' }] }, NOW);
  assert.ok(r.errors.includes('請填聯絡人姓名'));
  assert.ok(r.errors.some((e) => e.startsWith('手機號碼格式不對')));
});

test('名片上的聯絡方式都能留：備用電話、LINE ID、WhatsApp、偏好', () => {
  const leg = [{ service: 'charter', start_at: '2026-12-22T09:00', address: '台北車站' }];
  const r = checkBooking({ ...base, legs: leg, phone2: '0982-686-494', line_id: 'luo0906', whatsapp: '+886 906 800 735', contact_pref: 'WhatsApp' }, NOW);
  assert.equal(r.errors.length, 0);
  assert.equal(r.data.phone2, '0982686494');
  assert.equal(r.data.whatsapp, '+886906800735');
  assert.equal(r.data.contact_pref, 'WhatsApp');
  const bad = checkBooking({ ...base, legs: leg, contact_pref: 'WhatsApp' }, NOW);
  assert.ok(bad.errors.some((e) => e.includes('WhatsApp')));
  const intl = checkBooking({ ...base, phone: '+85291234567', legs: leg }, NOW);
  assert.equal(intl.errors.length, 0);
});
