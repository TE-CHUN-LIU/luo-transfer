import test from 'node:test';
import assert from 'node:assert/strict';
import { estimatePrice, seatType, charterFee } from '../lib/price.js';
import { checkBooking } from '../lib/plan.js';
const now = Date.parse('2026-12-01T00:00:00Z');
const far = '2026-12-20T08:25:00.000Z';
const leg = (o) => ({ service: 'dropoff', area: '桃園市', address: '桃園市楊梅區雙榮路58巷30號', flight_time: far, ...o });
test('得群 12/10 那趟：桃園大車送機＋2 張座椅 = 1600（羅先生實收）', () => {
  assert.equal(estimatePrice({ legs: [leg()], car_pref: 'big', seats: 2 }, now).total, 1600);
  assert.equal(estimatePrice({ legs: [leg()], car_pref: 'any', seats: 2 }, now).total, 1600); // 舊值 any＝大車
});
test('桃園：小車 1000/1200、大車 1200/1400；不挑車（舊的 benz 也算大車）', () => {
  assert.equal(estimatePrice({ legs: [leg()], car_pref: 'small' }, now).total, 1000);
  assert.equal(estimatePrice({ legs: [leg({ service: 'pickup' })], car_pref: 'small' }, now).total, 1200);
  assert.equal(estimatePrice({ legs: [leg({ service: 'pickup' })], car_pref: 'benz' }, now).total, 1400);
  assert.equal(estimatePrice({ legs: [leg()] }, now).from, false);
});
test('台北大車來回 3100 起（標 from）；新竹小車送機 1500 起', () => {
  assert.equal(estimatePrice({ legs: [leg({ area: '台北市', address: '台北市信義區' })] }, now).from, true);
  assert.equal(estimatePrice({ legs: [leg({ area: '台北市', address: '台北市信義區' }), leg({ service: 'pickup', area: '台北市', address: '台北市信義區', flight_time: '2026-12-25T08:00:00Z' })], car_pref: 'big' }, now).total, 3100);
  assert.equal(estimatePrice({ legs: [leg({ area: '新竹縣', address: '竹北市' })], car_pref: 'small' }, now).total, 1500);
});
test('桃園來回不折、大溪龍潭與外縣市要報價', () => {
  assert.equal(estimatePrice({ legs: [leg(), leg({ service: 'pickup', flight_time: '2026-12-25T08:00:00Z' })] }, now).total, 2600);
  assert.equal(estimatePrice({ legs: [leg({ address: '桃園市大溪區' })] }, now).total, null);
  assert.equal(estimatePrice({ legs: [leg({ area: '台中市' })] }, now).total, null);
});
test('臨時：24 小時內 +300、三天內 +200；加點 3 公里內 +100；刷卡 +10%', () => {
  assert.equal(estimatePrice({ legs: [leg({ flight_time: '2026-12-01T20:00:00Z' })] }, now).total, 1500);
  assert.equal(estimatePrice({ legs: [leg({ flight_time: '2026-12-03T00:00:00Z' })] }, now).total, 1400);
  assert.equal(estimatePrice({ legs: [leg()], extra_stop: true }, now).total, 1300);
  assert.equal(estimatePrice({ legs: [leg()], extra_stop: true, stop_near: false }, now).total, null);
  assert.equal(estimatePrice({ legs: [leg()], pay: '刷卡' }, now).total, 1320);
});
test('包車：4 小時 1000+3200=4200、8 小時 6000、10 小時 7600', () => {
  assert.equal(charterFee(4), 4200);
  assert.equal(charterFee(8), 6000);
  assert.equal(charterFee(10), 7600);
  assert.equal(estimatePrice({ legs: [{ service: 'charter', area: '桃園市', start_at: '2026-12-20T00:00:00Z', end_at: '2026-12-20T04:00:00Z' }] }, now).total, 4200);
});
test('座椅種類照年齡：9 個月反向、2 歲正向、6 歲增高墊', () => {
  assert.equal(seatType('7-12個月'), '反向安全座椅');
  assert.equal(seatType('2歲'), '正向安全座椅');
  assert.equal(seatType('6歲'), '增高墊');
});
test('有座椅但沒選年齡會擋；寫入參考車資', () => {
  const t = new Date(Date.now() + 10 * 86400_000 + 8 * 3600_000).toISOString().slice(0, 16);
  const base = { ack_price: true, name: '測', phone: '0912345678', passengers: 4, car_pref: 'big', legs: [{ service: 'dropoff', airport: '桃園機場 第二航廈', area: '桃園市', address: '楊梅區雙榮路 58 巷', flight_time: t, flight_no: 'CI116' }], photos: [] };
  assert.ok(checkBooking({ ...base, child_seat: 2, kid_ages: ['2歲'] }).errors.some((e) => e.includes('年齡')));
  const ok = checkBooking({ ...base, child_seat: 2, kid_ages: ['7-12個月', '2歲'], bags: { l: 2, m: 1, s: 0 } });
  assert.equal(ok.data.luggage, 3);
  assert.equal(ok.data.est_price, 1600);
  assert.ok(checkBooking({ ...ok, ...base, ack_price: false, child_seat: 0 }).errors.some((e) => e.includes('司機確認')));
});
import { conflicts } from '../lib/plan.js';
test('兩位司機撞期：同司機重疊才算；未派車只在超過司機人數時算', () => {
  const mk = (code, h, driver_id) => ({ code, status: 'confirmed', service: 'charter', start_at: `2026-12-20T0${h}:00:00Z`, end_at: `2026-12-20T0${h + 2}:00:00Z`, pickup_at: `2026-12-20T0${h}:00:00Z`, address: 'x', area: '桃園市', driver_id });
  assert.deepEqual(conflicts([mk('A', 1, 1), mk('B', 2, 2)], 2), []);            // 不同司機同時段：可以
  assert.equal(conflicts([mk('A', 1, 1), mk('B', 2, 1)], 2).length, 1);          // 同司機重疊：撞期
  assert.deepEqual(conflicts([mk('A', 1, null), mk('B', 2, null)], 2), []);      // 兩趟未派車、兩位司機：還排得下
  assert.equal(conflicts([mk('A', 1, null), mk('B', 2, null), mk('C', 2, null)], 2).length > 0, true); // 三趟同時段：車子不夠
  assert.equal(conflicts([mk('A', 1, null), mk('B', 2, null)], 1).length, 1);    // 只有一位司機時照舊
});
