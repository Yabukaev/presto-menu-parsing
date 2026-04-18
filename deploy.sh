#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Создал .env из .env.example — впиши ключи Presto и проверь POINT_ID/PRICE_LIST_ID."
fi

docker compose up -d
echo
echo "Готово."
echo "Web:  http://localhost:8080"
echo "API:  http://localhost:8080/health"
echo
echo "Если меню пустое — нажми в вебе «Синхронизировать меню»."
