#!/bin/sh
# Выкладка игры на https://dala-kz.vercel.app (проект Vercel «dala-kz»).
# Сайт отдаёт только файлы игры, а мультиплеер Vercel проксирует на сервер: /api/* → http://46.247.42.112:3100/api/*.
# Сервер и сайт должны быть одной версии: сначала обнови сервер (cd ~/dala && git pull && sudo systemctl restart dala), потом запусти этот скрипт.
# Запуск из папки игры: sh tools/deploy-kz.sh   (нужен vercel CLI с входом в аккаунт проекта)
set -e
cd "$(dirname "$0")/.."
OUT=$(mktemp -d)
git archive HEAD | tar -x -C "$OUT"
cd "$OUT"
# сайту нужны только файлы игры
rm -rf prototypes docs tools server.js start.bat package.json *.md
cat > vercel.json <<'JSON'
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "http://46.247.42.112:3100/api/:path*" }
  ],
  "headers": [
    { "source": "/music/(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=86400" }] },
    { "source": "/vendor/(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=604800" }] }
  ]
}
JSON
mkdir -p .vercel
echo '{"projectId":"prj_fFRDBqkyXvSZyZGosl2gS0ZfKH1t","orgId":"team_7oNUV56PQScvdjqBDpRkIEPA"}' > .vercel/project.json
echo "Версия: $(cd - >/dev/null; git log --oneline -1)"
vercel deploy --prod --yes
rm -rf "$OUT"
