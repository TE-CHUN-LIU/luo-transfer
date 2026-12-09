// 從家群資訊系統「系統總覽」免登入進來（單一登入）。
// 票：系統代號~操作者~到期毫秒~隨機碼~簽章（HMAC-SHA256），60 秒內有效、只能用一次（隨機碼寫進 mmt 專案 sso_used_tickets，主鍵擋重複）。
// 驗過就發這個後台自己的 cookie。沒設 SSO_SECRET 就是沒開放。
import { verifySsoTicket, issueSessionCookie } from '../lib/session.js';

const FAIL = '這個連結不對或已經失效，請回系統總覽重新按一次。';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ message: '只接受 POST' });
  const secret = process.env.SSO_SECRET || '';
  const supaUrl = process.env.SUPABASE_URL || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!secret || !supaUrl || !serviceKey || !process.env.ADMIN_SESSION_SECRET) return res.status(404).json({ message: '這裡沒有開放免登入' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const ticket = verifySsoTicket(body?.ticket, secret);
  if (!ticket) return res.status(401).json({ message: FAIL });
  try {
    const used = await fetch(`${supaUrl}/rest/v1/sso_used_tickets`, {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ nonce: ticket.nonce, system: ticket.system, who: ticket.who }),
    });
    if (!used.ok) return res.status(401).json({ message: FAIL });
  } catch {
    return res.status(401).json({ message: FAIL });
  }
  res.setHeader('Set-Cookie', issueSessionCookie(ticket.who));
  return res.status(200).json({ ok: true });
}
