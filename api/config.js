// 前台公開設定（不含任何密鑰）
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.status(200).json({
    liffId: process.env.LIFF_ID || '',
    ownerPhone: process.env.OWNER_PHONE || '0906800735',
    lineUrl: process.env.LINE_URL || 'https://lin.ee/WhIHjBQ',
    lineBasicId: process.env.LINE_BASIC_ID || '',
  });
}
