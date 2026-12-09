// 給客人上傳班機截圖用：一次發 1–10 個一次性上傳網址，路徑 tmp/<隨機>/<序號>.jpg
import { randomUUID } from 'node:crypto';
import { signUpload } from '../lib/supa.js';
import { body } from '../lib/http.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ message: '只接受 POST' });
  const n = Math.max(1, Math.min(10, Number(body(req).n) || 1));
  const id = randomUUID();
  try {
    const slots = [];
    for (let i = 0; i < n; i++) {
      const path = `tmp/${id}/${i + 1}.jpg`;
      slots.push({ path, url: await signUpload(path) });
    }
    return res.status(200).json({ slots });
  } catch (e) {
    return res.status(500).json({ message: '上傳通道暫時打不開，請稍後再試' });
  }
}
