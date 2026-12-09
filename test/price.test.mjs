import test from 'node:test';
import assert from 'node:assert/strict';
import { estimatePrice, seatType } from '../lib/price.js';
import { checkBooking } from '../lib/plan.js';
const far = new Date(Date.now() + 10 * 86400_000).toISOString();
test('得群 12/10 那趟：桃園送機不指定＋2 張座椅 = 1600', () => {
  const e = estimatePrice({ legs: [{ service: 'dropoff', area: '桃園市', flight_time: far }], car_pref: 'any', seats: 2 });
  assert.equal(e.total, 1600);
});
test('接機賓士 1700、外縣市要報價、包車要報價', () => {
  assert.equal(estimatePrice({ legs: [{ service: 'pickup', area: '桃園市', flight_time: far }], car_pref: 'benz' }).total, 1700);
  assert.equal(estimatePrice({ legs: [{ service: 'dropoff', area: '台北市', flight_time: far }] }).total, null);
  assert.equal(estimatePrice({ legs: [{ service: 'charter', area: '桃園市', start_at: far }] }).total, null);
});
test('座椅種類照年齡：9 個月反向、2 歲正向、6 歲增高墊', () => {
  assert.equal(seatType('7-12個月'), '反向安全座椅');
  assert.equal(seatType('2歲'), '正向安全座椅');
  assert.equal(seatType('6歲'), '增高墊');
});
test('有座椅但沒選年齡會擋；寫入參考車資', () => {
  const base = { name: '測', phone: '0912345678', passengers: 4, legs: [{ service: 'dropoff', airport: '桃園機場 第二航廈', area: '桃園市', address: '楊梅區雙榮路 58 巷', flight_time: far.slice(0, 16), flight_no: 'CI116' }], photos: [] };
  assert.ok(checkBooking({ ...base, child_seat: 2, kid_ages: ['2歲'] }).errors.some((e) => e.includes('年齡')));
  const ok = checkBooking({ ...base, child_seat: 2, kid_ages: ['7-12個月', '2歲'], bags: { l: 2, m: 1, s: 0 } });
  assert.equal(ok.data.luggage, 3);
});
