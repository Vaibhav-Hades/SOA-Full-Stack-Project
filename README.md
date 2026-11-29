# Thaali — Online Food Delivery (Spring Boot microservices + React + live jury dashboard)

| Part | Where | Port |
|---|---|---:|
| Customer website + jury dashboard (Vite + React + TypeScript) | `frontend/` | 5173 |
| Demo Control Agent (Node, local only) | `demo-agent/` | 127.0.0.1:7070 |
| Eureka Server | `D:\SOA Review - 1\eureka-server` | 8761 |
| API Gateway | `D:\SOA Review - 1\api-gateway` | 8080 |
| Auth Service | `C:\Users\yelem\eclipse-workspace\auth-service` | 8084 |
| Restaurant Service | `D:\SOA Review - 1\.kilo\worktrees\clumsy-leopon\restaurant-service` | 8081 |
| Order Service ×2 | `D:\SOA Review - 1\.kilo\worktrees\clumsy-leopon\order-service` | 8092, 8093 |
| Payment Service | `D:\SOA Review - 1\.kilo\worktrees\clumsy-leopon\payment-service` | 8083 |
| PostgreSQL 18 | `D:\Postgres` | 5432 |

> **Important — where the real backend lives.** The `order-service`, `payment-service` and `restaurant-service`
> folders at the top of this repo are early stubs (they only return "X Service is running"). The JPA/PostgreSQL
> versions that Eclipse actually runs are under `.kilo\worktrees\clumsy-leopon\`, and the Auth Service only exists in
> `C:\Users\yelem\eclipse-workspace\auth-service`. All paths are configured in `demo-agent\services.json`.
> Consolidating them into one repository is recommended before submission.

## Databases (actual names)

| Dashboard label | PostgreSQL database | Tables |
|---|---|---|
| auth_db | `fooddelivery_auth_db` | `users` |
| restaurant_db | `fooddelivery_restaurant_db` | `restaurants`, `menu_items`, `users` (unused) |
| order_db | `food_delivery_order` | `orders` (shared by both Order instances) |
| payment_db | `food_delivery_payment` | `payments` |

`pg_hba.conf` uses `trust` for localhost, so no password is needed locally.

## API reference (all via `http://localhost:8080/api`, JWT required unless noted)

| Method & path | Service | Notes |
|---|---|---|
| `POST /auth/register` (public) | Auth | body `{username,password,email,fullName}` → User |
| `POST /auth/login` (public) | Auth | body `{username,password}` → **raw JWT string** (HS384, 1 h) |
| `GET /auth/me` | Auth | **added** → `{id,username,email,fullName}` |
| `GET/POST /restaurants`, `GET/PUT/DELETE /restaurants/{id}` | Restaurant | |
| `GET/POST /restaurants/{id}/menu` | Restaurant | |
| `GET/POST /orders`, `GET/PUT/DELETE /orders/{id}` | Order | Order = `{orderId,userId,restaurantId,totalAmount,orderStatus}` |
| `GET /orders/{id}/status` | Order | text `Order Status: PLACED` |
| `GET /orders/instance` | Order | text `Order Service instance running on port: 8092` |
| `GET/POST /payments`, `GET/PUT/DELETE /payments/{id}` | Payment | Payment = `{paymentId,orderId,amount,status}` |

## Backend changes made (minimal, all necessary)

1. **Order entity compile error** – `.kilo\...\order-service\...\model\Order.java` contained a stray controller method
   (`@GetMapping` + `orderRepository`) inside the entity; Eclipse ran it with an "Unresolved compilation" stub but
   Maven could not build it. Removed the stray method.
2. **Gateway public auth routes** – `api-gateway\...\SecurityConfig.java` permitted `/auth/**`, but requests arrive as
   `/api/auth/**`, so login/register through the gateway returned 401. Added `permitAll` for
   `/api/auth/login` and `/api/auth/register` only.
3. **`GET /auth/me`** – login only returns a token (subject = username), but orders need the numeric `userId`.
   Added `JwtService.extractUsername()` and `AuthController.me()`.
4. **Password hash no longer returned** – `User.password` is now `@JsonProperty(WRITE_ONLY)`; register used to return
   the BCrypt hash to the browser.

No other backend code, configuration or data was changed. The dev proxy removes the browser's `Origin` header for
`/api` (the site is same-origin with Vite; otherwise auth-service's own CORS policy rejects it with 403).

---

## 1. One-time installation (PowerShell)

```powershell
cd "D:\SOA Review - 1\frontend"; npm install
```
```powershell
cd "D:\SOA Review - 1\demo-agent"; npm install
```
```powershell
cd "D:\SOA Review - 1"; powershell -ExecutionPolicy Bypass -File scripts\build-backend.ps1
```
The build creates `target\*.jar` for all six Spring Boot projects (first run downloads Maven dependencies).
Optional demo data (adds restaurants + menus **through the real API**, idempotent, never edits existing rows;
uses test account `demo_customer` / `Demo@12345`):
```powershell
cd "D:\SOA Review - 1"; powershell -ExecutionPolicy Bypass -File scripts\seed-demo-data.ps1
```

## 2. Startup (four steps)

**a. PostgreSQL** — if the Windows service is stopped (starting it needs an admin shell):
```powershell
Start-Service postgresql-x64-18
```
or, without admin rights:
```powershell
& "D:\Postgres\bin\pg_ctl.exe" start -D "D:\Postgres\data" -w
```

**b. Demo Control Agent** — in its own PowerShell window; it prints the access token:
```powershell
cd "D:\SOA Review - 1\demo-agent"; npm start
```
The token changes on every start (also saved in `demo-agent\.agent-token`). For a fixed token during a presentation:
```powershell
cd "D:\SOA Review - 1\demo-agent"; $env:DEMO_AGENT_TOKEN = 'choose-a-long-random-token'; npm start
```

**c. All microservices** (Eureka first, then services, then gateway; waits until RUNNING):
```powershell
cd "D:\SOA Review - 1"; powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1
```
Services are launched detached, so closing the agent window does **not** stop them; a restarted agent re-discovers
them. Services you start from Eclipse instead are detected too (verified by main class) and can be stopped from the
dashboard.

**d. Website**
```powershell
cd "D:\SOA Review - 1\frontend"; npm run dev
```

- Customer website: <http://localhost:5173>
- Jury dashboard: <http://localhost:5173/admin/demo> (paste the agent token once per tab)
- Eureka: <http://localhost:8761> · Swagger: <http://localhost:8080/swagger-ui.html>

## 3. Shutdown

```powershell
cd "D:\SOA Review - 1"; powershell -ExecutionPolicy Bypass -File scripts\stop-all.ps1
```
Then press **Ctrl+C** in the agent window and in the `npm run dev` window. Stop PostgreSQL if desired:
```powershell
& "D:\Postgres\bin\pg_ctl.exe" stop -D "D:\Postgres\data"
```

## 4. Live demonstration sequence

The same checklist is on the dashboard ("Live demonstration script").

1. **All green** – dashboard shows 7/7 RUNNING; open Eureka to show 6 registered instances.
2. **Register & sign in** on the customer site (second browser tab). Dashboard → Databases → `auth_db.users` shows the new row.
3. **Browse & order** – open a restaurant, add dishes, place the order → confirmation page; `order_db.orders` shows the new row (newest first, highlighted).
4. **Record payment** – "Pay" on the order page → `payment_db.payments` row appears, order becomes CONFIRMED. Press Refresh / reload to prove persistence.
5. **Load balancing** – "Send 10 Requests": responses alternate 8092 / 8093 (verified 5 / 5).
6. **Stop Restaurant Service** (confirmation dialog) → card STOPPED, Eureka drops RESTAURANT-SERVICE, the restaurant probe fails, customer site shows *"Restaurant Service unavailable"*, while Orders still work.
7. **Start Restaurant Service** → RUNNING, Eureka UP; the gateway serves restaurants again after ~30 s (measured: 31 s).
8. **Stop Order 8092** → requests the gateway still routes to 8092 fail for ~30 s (its load-balancer cache), then 8093 answers 10/10. **Stop 8093 too** → all order operations fail. Start both.
9. Repeat for **Payment** (payments fail, ordering works), **Auth** (login/register fail; existing JWTs still work because the gateway validates tokens itself), **Gateway** (site shows *"API Gateway unavailable"*), **Eureka** (existing routes keep working from cache; restarted services cannot register).
10. **Security** – the "no token" probe shows the gateway answering 401.

### Why recovery is not instant (explain to the jury)
Eureka clients heartbeat every 30 s and the gateway refreshes its instance list on a similar interval. A hard
process kill skips Spring's shutdown hook, so the agent sends the same Eureka `DELETE` deregistration the service
would have sent itself; the gateway still uses its cached list until the next refresh. These timings come from
the default Eureka / Spring Cloud LoadBalancer configuration, not from the UI.

---

## 5. Demo Control Agent security

- Binds to `127.0.0.1` only; rejects any `Host` other than `localhost:7070`/`127.0.0.1:7070` (DNS rebinding) and any
  `Origin` other than the local site.
- Every endpoint except `/health` needs the `X-Demo-Token` header (random per start, constant-time comparison);
  the dashboard keeps it in `sessionStorage` only.
- Fixed allowlist (`services.json`). Endpoints accept only a service/database **id** — never a command, path, PID,
  port or SQL. Start runs exactly `java -jar <configured jar> <configured args>` without a shell.
- Stop requires `{"confirm": true}`, finds the PID listening on the configured port, and refuses unless it is a
  `java.exe` whose command line contains the service's jar name or main class (tested: a non-Java process on
  8083 was refused with HTTP 423). It then verifies the port is released.
- Database access: credentials are read server-side from each service's `application.properties`; never returned.
  Only `information_schema`-validated table names, `READ ONLY` transactions, max 200 rows, `password` columns hidden.
- Actions are logged to `demo-agent\logs\agent-actions.log`; service output to `demo-agent\logs\<id>.log`.

## 6. Implemented features

Customer site: landing page (hero, search, categories, top-rated restaurants, dishes), register/login/logout with
JWT, token expiry auto-logout, invalid-token handling, protected routes, restaurant list with search / rating
filter / sort, restaurant detail with menu, per-user persistent cart (single restaurant, quantities, totals),
order placement, confirmation, order history, live status polling, payment recording and history, toasts,
skeletons, empty states, error boundary, and classified errors (offline / gateway down / service unavailable /
401 / 403 / 404).

Jury dashboard: agent-token gate, 7 live service cards (state, port, PID, response time, last check, Eureka
registration, ownership), real start/stop with confirmation and logs, architecture diagram coloured by live state,
derived impact panel, live gateway probes (incl. 401 check), load-balancing test, 4-database monitor with table
viewer and row-count deltas, demo script checklist.

## 7. Limitations (honest list)

- **No real payments.** Payments are records in the Payment Service; no gateway, no card data.
- **Order line items are not stored by the backend** (Order has only `totalAmount`). The item list shown for an
  order is a snapshot kept in the browser that placed it.
- **No per-user order filter in the backend**: `/api/orders` returns all orders; the site filters by `userId`
  client-side. Likewise `/api/payments`.
- **Login failures return 403** (auth-service throws a RuntimeException), duplicate registration returns 403;
  the UI maps these to friendly messages.
- **Order status** only changes via `PUT /orders/{id}`; the site sets PLACED → CONFIRMED (after payment).
  "Preparing/Delivered" steps only light up if a status is set by other means (e.g. Swagger).
- **Browsing requires sign-in** because the gateway protects `/api/restaurants/**`.
- Food photos are decorative (Unsplash, keyword-matched to real names; gradient fallback when offline). The
  backend has no image field.
- Stopping is a hard terminate (no actuator shutdown endpoint exists); Eureka deregistration is sent by the agent.
- The JWT lives in `localStorage` (so the dashboard tab can reuse it). HttpOnly cookies would need backend changes.
- Auth Service's `application.properties` still contains the placeholder `YOUR_POSTGRES_PASSWORD`; it works only
  because PostgreSQL trusts localhost connections.

---

## 8. Partner portal & stored images (`/partner`)

Restaurants and menus are managed on the website at **http://localhost:5173/partner** (sign in first).

**One-time database migration** (adds two nullable `image_url` columns; no existing rows change):
```powershell
& "D:\Postgres\bin\psql.exe" -h localhost -U postgres -d fooddelivery_restaurant_db -f "D:\SOA Review - 1\scripts\sql\001_add_image_url.sql"
```
Restart the Restaurant Service afterwards (Eclipse, or `scripts\build-backend.ps1 -Only restaurant` then Start on the dashboard).

New Restaurant Service endpoints (all via the gateway, JWT required):

| Method & path | Purpose |
|---|---|
| `PUT /restaurants/{id}/menu/{itemId}` | edit a dish (name, description, price, availability, photo) |
| `PATCH /restaurants/{id}/menu/{itemId}/availability` | body `{"available": true\|false}` - in/out of stock |
| `DELETE /restaurants/{id}/menu/{itemId}` | remove a dish |
| `POST /restaurants/images` | multipart `file` (JPEG/PNG/WebP, max 3 MB) -> `{"imageUrl": "/api/restaurants/images/<name>"}` |
| `GET /restaurants/images/{name}` | the stored image |

**Where images live:** files are written to `restaurant-service\uploads\` (random names; the type is checked from the
file's own bytes, not its name), and the path is saved in `restaurants.image_url` / `menu_items.image_url`. The browser
loads them with the JWT (they are not public). Restaurants without an uploaded photo fall back to a decorative stock
photo chosen by keyword, then to a coloured tile when offline.

Limits: no user roles yet (any signed-in user can edit); files live on the service's local disk (not shared between
multiple Restaurant instances).

---

## 9. Deployment (Docker)

The whole stack (PostgreSQL, Eureka, gateway, all services, website) starts with one command:
```powershell
powershell -ExecutionPolicy Bypass -File scripts\init-env.ps1     # one time: creates .env with random secrets
docker compose up -d --build                                      # website on http://localhost
```
- `backend\` is a self-contained copy of the six services that Docker builds from; refresh it with
  `scripts\sync-backend.ps1` after editing in Eclipse.
- `deploy\db\` holds the database schemas, the first-start init script and optional sample data.
- **Full guide (server deployment, HTTPS, bundled / managed / migrated database, backups, troubleshooting):
  [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).**

---

## 10. Troubleshooting: every call hangs ~20 s, then returns 500

**Cause:** the laptop's IP address changed (different Wi-Fi, hotspot, sleep/wake) *after* the services registered with
Eureka. Eureka keeps the old address, so the gateway keeps routing there and times out. Each service still answers
fine when called directly.

**Fix:** restart the services so they register again (`scripts\stop-all.ps1`, then `scripts\start-all.ps1`).
Services started by the Demo Control Agent now register as `localhost`, which never goes stale, so this cannot happen
to them. Services started from Eclipse still register the machine IP; to make them immune too, add
`-Deureka.instance.hostname=localhost` to the run configuration's VM arguments.
**Before the jury demo: start everything on the network you will present on.**
