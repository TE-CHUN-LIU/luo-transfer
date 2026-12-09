#!/usr/bin/env bash
# 用法：LINE_TOKEN=... bash richmenu/upload.sh   建立七格選單（上 3 下 4）、上傳圖、設成預設（按鈕不在聊天室送字）
set -euo pipefail
cd "$(dirname "$0")"
SITE=${SITE:-https://luo-transfer.vercel.app/}
PHONE=${PHONE:-0906800735}
W=833; H=843
body=$(python3 - "$SITE" "$PHONE" <<'PY'
import json,sys
site,phone=sys.argv[1:]
basic=__import__('os').environ.get('BASIC','@424gsewf')
B=[(0,0,833,843),(833,0,834,843),(1667,0,833,843),(0,843,625,843),(625,843,625,843),(1250,843,625,843),(1875,843,625,843)]
acts=[{"type":"uri","label":"線上預約","uri":site},{"type":"postback","label":"我的預約","data":"kw:我的預約"},{"type":"postback","label":"打給司機","data":"kw:聯絡"},
      {"type":"postback","label":"車型介紹","data":"kw:車型"},{"type":"postback","label":"車資說明","data":"kw:價目"},{"type":"postback","label":"接送須知","data":"kw:須知"},
      {"type":"uri","label":"分享好友","uri":"https://line.me/R/nv/recommendOA/"+basic}]
areas=[{"bounds":{"x":b[0],"y":b[1],"width":b[2],"height":b[3]},"action":a} for b,a in zip(B,acts)]
print(json.dumps({"size":{"width":2500,"height":1686},"selected":True,"name":"luo-v2","chatBarText":"預約・查詢","areas":areas},ensure_ascii=False))
PY
)
id=$(curl -s -X POST https://api.line.me/v2/bot/richmenu -H "Authorization: Bearer $LINE_TOKEN" -H 'Content-Type: application/json' -d "$body" | python3 -c 'import sys,json;print(json.load(sys.stdin)["richMenuId"])')
curl -s -X POST "https://api-data.line.me/v2/bot/richmenu/$id/content" -H "Authorization: Bearer $LINE_TOKEN" -H 'Content-Type: image/jpeg' --data-binary @richmenu.jpg >/dev/null
curl -s -X POST "https://api.line.me/v2/bot/user/all/richmenu/$id" -H "Authorization: Bearer $LINE_TOKEN" -H "Content-Length: 0" >/dev/null
echo "預設選單：$id"
curl -s https://api.line.me/v2/bot/user/all/richmenu -H "Authorization: Bearer $LINE_TOKEN"; echo
