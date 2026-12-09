// 司機（業主）的 LINE userId：env OWNER_USER_ID 優先，否則讀 luo_settings（在聊天室打「綁定 <碼>」寫入）
import { rest } from './supa.js';
export async function ownerId() {
  if (process.env.OWNER_USER_ID) return process.env.OWNER_USER_ID;
  try { const [r] = await rest('luo_settings?key=eq.owner_user_id&select=value'); return r?.value || null; } catch { return null; }
}
export async function setOwner(uid) {
  await rest('luo_settings?on_conflict=key', { method: 'POST', body: [{ key: 'owner_user_id', value: uid, updated_at: new Date().toISOString() }], prefer: 'resolution=merge-duplicates,return=minimal' });
}
