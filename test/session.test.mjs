import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { verifySsoTicket, issueSessionCookie, readSession } from '../lib/session.js';

const secret = randomBytes(32).toString('hex');
const mk = (sys, exp, s = secret) => {
  const head = `${sys}~ty~${exp}~${randomBytes(16).toString('hex')}`;
  return `${head}~${createHmac('sha256', s).update(head).digest('hex')}`;
};

test('單一登入票：正確票過、別系統／過期／假簽章擋', () => {
  assert.ok(verifySsoTicket(mk('luo-transfer', Date.now() + 60_000), secret));
  assert.equal(verifySsoTicket(mk('lineoa-bot', Date.now() + 60_000), secret), null);
  assert.equal(verifySsoTicket(mk('luo-transfer', Date.now() - 1), secret), null);
  assert.equal(verifySsoTicket(mk('luo-transfer', Date.now() + 60_000, randomBytes(32).toString('hex')), secret), null);
});

test('後台 cookie 簽發後讀得回來，竄改就失效', () => {
  process.env.ADMIN_SESSION_SECRET = 'x'.repeat(40);
  const c = issueSessionCookie('owner').split(';')[0];
  assert.equal(readSession({ headers: { cookie: c } }).who, 'owner');
  assert.equal(readSession({ headers: { cookie: c.replace(/.$/, (x) => (x === 'a' ? 'b' : 'a')) } }), null);
});
