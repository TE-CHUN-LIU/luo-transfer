# luo-transfer：羅先生 機場接送・專車預約（家群作品集，免費案）

- 前台 `/`（index.html＋app.js）：送機／接機／包車、來回、班機截圖預設 3 格最多 10 格（Supabase Storage 私有 bucket `luo-flight`，一次性上傳網址）。
- 後台 `/admin/`：密碼（鑰匙圈 LUO_ADMIN_PASSWORD）或家群資訊系統單一登入（系統代號 `luo-transfer`，鑰匙圈 LUO_SSO_SECRET）。
- 行事曆是系統自己的（不串 Google API）：每筆可「加到 Google 日曆」連結或下載 .ics。
- 時間規則只改 `lib/plan.js` 的 RULES／AREA_MIN，前後台共用；改完跑 `npm test`。
- 資料：Supabase mmt-Project 表 `luo_bookings`（RLS 開、無 policy，只走 service role）。`is_sample=true` 是展示用範例。
- LINE：`/api/webhook`；env LINE_CHANNEL_ACCESS_TOKEN／LINE_CHANNEL_SECRET／OWNER_USER_ID／LIFF_ID 沒設就只當網頁用。圖文選單按鈕一律 postback `kw:xxx`、不送字。
- 上線：`npm run ship "訊息"`（不要自己跑 vercel --prod）。
