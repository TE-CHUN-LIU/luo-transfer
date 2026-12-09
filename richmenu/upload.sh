#!/usr/bin/env bash
# 用法：LINE_TOKEN=... bash richmenu/upload.sh   建立六格選單、上傳圖、設成預設（按鈕不在聊天室送字）
set -euo pipefail
cd "$(dirname "$0")"
SITE=${SITE:-https://luo-transfer.vercel.app/}
PHONE=${PHONE:-0906800735}
W=833; H=843
body=$(python3 - "$SITE" "$PHONE" <<'PY'
import json,sys
site,phone=sys.argv[1:]
cw=[(0,833),(833,834),(1667,833)]
acts=[{"type":"uri","label":"線上預約","uri":site},{"type":"postback","label":"我的預約","data":"kw:我的預約"},{"type":"uri","label":"直接來電","uri":"tel:"+phone},
      {"type":"postback","label":"車型介紹","data":"kw:車型"},{"type":"postback","label":"車資說明","data":"kw:價目"},{"type":"postback","label":"接送須知","data":"kw:須知"}]
areas=[{"bounds":{"x":cw[i%3][0],"y":(i//3)*843,"width":cw[i%3][1],"height":843},"action":a} for i,a in enumerate(acts)]
print(json.dumps({"size":{"width":2500,"height":1686},"selected":True,"name":"luo-v1","chatBarText":"預約・查詢","areas":areas},ensure_ascii=False))
PY
)
id=$(curl -s -X POST https://api.line.me/v2/bot/richmenu -H "Authorization: Bearer $LINE_TOKEN" -H 'Content-Type: application/json' -d "$body" | python3 -c 'import sys,json;print(json.load(sys.stdin)["richMenuId"])')
curl -s -X POST "https://api-data.line.me/v2/bot/richmenu/$id/content" -H "Authorization: Bearer $LINE_TOKEN" -H 'Content-Type: image/jpeg' --data-binary @richmenu.jpg >/dev/null
curl -s -X POST "https://api.line.me/v2/bot/user/all/richmenu/$id" -H "Authorization: Bearer $LINE_TOKEN" -H "Content-Length: 0" >/dev/null
echo "預設選單：$id"
curl -s https://api.line.me/v2/bot/user/all/richmenu -H "Authorization: Bearer $LINE_TOKEN"; echo
