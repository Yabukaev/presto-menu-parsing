# mambl-santa-mvp

MVP «Тайный Санта» для MAMB Cookies:

- синхронизация меню из **Saby/SBIS Presto** в Postgres
- веб-конструктор (без сборщиков) на `/`
- создание заказа в БД + генерация **PROMO / PROMO_V2** + QR
- отправка заказа в Presto **как “delivery order”** (`POST /retail/order/create`)

## Важно про ключи
Я **не вшиваю** ключи/токены в код/архив. Впиши свои тестовые ключи в `.env`.

## Запуск одной командой (в LXC/сервере с Docker)
```bash
cd mambl-santa-mvp
bash ./deploy.sh
```

Открой:
- Web: `http://<host>:8080`
- API health: `http://<host>:8080/health`

## Первое меню
В вебе нажми **«Синхронизировать меню»**  
или:
```bash
curl -X POST http://localhost:8080/admin/sync-menu
```

## Категории (base/topping/decor)
Если названия в Presto не попадают под эвристику — добавь правила в `COMPONENT_RULES`:
```json
[
  {"type":"base","match":"пф|шайб|основ"},
  {"type":"topping","match":"топп|соус|нутел|начинк"},
  {"type":"decor","match":"украш|крошк|маршм|посып"}
]
```
