// Supabase REST／Storage（只在伺服器用 service role）
const URL_ = () => process.env.SUPABASE_URL || '';
const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
export const BUCKET = 'luo-flight';
const h = (extra = {}) => ({ apikey: KEY(), Authorization: `Bearer ${KEY()}`, 'Content-Type': 'application/json', ...extra });

export async function rest(path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${URL_()}/rest/v1/${path}`, { method, headers: h(prefer ? { Prefer: prefer } : {}), body: body ? JSON.stringify(body) : undefined });
  const txt = await r.text();
  if (!r.ok) throw new Error(`supabase ${r.status}: ${txt.slice(0, 200)}`);
  return txt ? JSON.parse(txt) : null;
}

// 給客人直接從手機傳檔的一次性上傳網址（2 小時內有效）
export async function signUpload(path) {
  const r = await fetch(`${URL_()}/storage/v1/object/upload/sign/${BUCKET}/${path}`, { method: 'POST', headers: h(), body: '{}' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.url) throw new Error(`sign upload ${r.status}`);
  return `${URL_()}/storage/v1${j.url}`;
}

export async function signRead(paths, expiresIn = 3600) {
  if (!paths.length) return [];
  const r = await fetch(`${URL_()}/storage/v1/object/sign/${BUCKET}`, { method: 'POST', headers: h(), body: JSON.stringify({ expiresIn, paths }) });
  const j = await r.json().catch(() => []);
  return paths.map((p) => {
    const hit = Array.isArray(j) ? j.find((x) => x.path === p) : null;
    return hit?.signedURL ? `${URL_()}/storage/v1${hit.signedURL}` : null;
  });
}

export async function exists(path) {
  const r = await fetch(`${URL_()}/storage/v1/object/info/${BUCKET}/${path}`, { headers: h() });
  return r.ok;
}

export async function move(from, to) {
  const r = await fetch(`${URL_()}/storage/v1/object/move`, { method: 'POST', headers: h(), body: JSON.stringify({ bucketId: BUCKET, sourceKey: from, destinationKey: to }) });
  return r.ok;
}
