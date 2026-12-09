import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates, rushFactor, round5 } from '../lib/eta.js';

test('地址查不到門牌時依序退到巷、路段、行政區', () => {
  assert.deepEqual(candidates('新北市板橋區文化路一段100號5樓'), ['新北市板橋區文化路一段100號', '新北市板橋區文化路一段', '新北市板橋區']);
  assert.deepEqual(candidates('臺北市大安區和平東路二段96巷7弄3號'), ['台北市大安區和平東路二段96巷7弄3號', '台北市大安區和平東路二段96巷7弄', '台北市大安區和平東路二段', '台北市大安區']);
  assert.ok(!candidates('新北市板橋區【測試】文化路一段 1 號')[0].includes('測試'));
});

test('尖峰係數：平日早上上班時間最高、深夜最低', () => {
  assert.equal(rushFactor(new Date('2026-12-10T08:00:00+08:00')), 1.5);
  assert.equal(rushFactor(new Date('2026-12-13T08:00:00+08:00')), 1.25); // 週日
  assert.equal(rushFactor(new Date('2026-12-10T02:00:00+08:00')), 1.1);
  assert.equal(round5(36.2), 40);
});
