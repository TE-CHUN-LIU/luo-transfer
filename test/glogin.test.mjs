import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyGoogle } from '../api/glogin.js';
const now = Date.parse('2026-12-09T12:00:00Z');
const ok = { aud: '520989450355-kstt36vg3b9n8murb6quvi3jpnjvfa8d.apps.googleusercontent.com', iss: 'https://accounts.google.com', email_verified: 'true', exp: String(now / 1000 + 600), email: '35319986@yahoo.com.tw' };
const fx = (p) => async () => ({ ok: true, json: async () => p });
const cred = 'aaa.bbb.ccc';
test('Google 登入：羅先生的 Yahoo 信箱 Google 帳號可以進', async () => {
  assert.equal((await verifyGoogle(cred, now, fx(ok))).email, '35319986@yahoo.com.tw');
  assert.equal((await verifyGoogle(cred, now, fx({ ...ok, email: '35319986@YAHOO.com.tw' }))).email, '35319986@yahoo.com.tw');
});
test('Google 登入：別人的信箱、別的用戶端、過期、未驗證都擋', async () => {
  assert.ok((await verifyGoogle(cred, now, fx({ ...ok, email: 'x@gmail.com' }))).error);
  assert.ok((await verifyGoogle(cred, now, fx({ ...ok, aud: 'other' }))).error);
  assert.ok((await verifyGoogle(cred, now, fx({ ...ok, exp: String(now / 1000 - 1) }))).error);
  assert.ok((await verifyGoogle(cred, now, fx({ ...ok, email_verified: 'false' }))).error);
  assert.ok((await verifyGoogle('not-a-jwt', now, fx(ok))).error);
});
