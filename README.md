# الشيخ بتاع برجر — site with a real order store

Customer ordering page at `/`, owner page at `/admin`.

Orders are stored in Postgres (table `el_sheikh_orders`) and are visible from any
browser. Set these environment variables:

- `DATABASE_URL` — Postgres connection string
- `ADMIN_CODE` — the owner code that unlocks the admin page and the orders API

`GET /api/orders` requires `?code=<ADMIN_CODE>`.
