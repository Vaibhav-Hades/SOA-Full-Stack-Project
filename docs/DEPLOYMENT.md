# Deploying Thaali (frontend + backend + database)

Everything runs from **one command** with Docker Compose: PostgreSQL, Eureka, API Gateway, Auth, Restaurant,
Order ×2, Payment and the website (nginx).

```
                    Internet / browser
                            │  :80 (HTTPS in front of it on a server)
                    ┌───────▼────────┐
                    │ frontend (nginx)│  serves the React app, proxies /api and Swagger
                    └───────┬────────┘
                            │ /api/*
                    ┌───────▼────────┐        ┌──────────┐
                    │  api-gateway    │◄──────►│  eureka   │   service discovery
                    │ (JWT validated) │        └────▲─────┘
                    └─┬──┬──┬──┬─────┘             │ register
        ┌─────────────┘  │  │  └──────────────┐    │
   ┌────▼───┐  ┌─────────▼┐ ┌▼────────┐  ┌─────▼──┐
   │  auth  │  │restaurant │ │ order ×2 │  │ payment │   ← NOT published to the host: only the gateway can reach them
   └────┬───┘  └────┬──────┘ └────┬─────┘  └────┬───┘
        └───────────┴─────────────┴─────────────┘
                         ▼
                   PostgreSQL  (4 databases: auth, restaurant, order, payment)
```

Only the website's port is public. The microservices and the database are on Docker's private network, so every
request must go through the gateway's JWT check. (Running locally from Eclipse, each service's own port is open.)

> **Status of this guide.** Docker is not installed on the machine this was prepared on, so the containers themselves
> were **not started**. What *was* verified is listed in [section 9](#9-what-was-and-was-not-verified).

---

## 1. Requirements

| | |
|---|---|
| Docker | Docker Desktop (Windows/macOS) or Docker Engine (Linux), **Compose v2.20+** (`docker compose version`) |
| RAM | about **4 GB free** for the whole stack (8 Java processes at ≤320 MB heap each, plus PostgreSQL) - estimate, not measured |
| Disk | ~3 GB for images |
| Ports | 80 (website). Optional, loopback only: 8080 gateway, 8761 Eureka, 5433 PostgreSQL |

Windows: install **Docker Desktop** with the WSL 2 backend (https://www.docker.com/products/docker-desktop/).

## 2. Run it on your own machine

```powershell
cd "D:\SOA Review - 1"
powershell -ExecutionPolicy Bypass -File scripts\init-env.ps1     # creates .env with random secrets (never overwrites)
docker compose up -d --build
```
The first build downloads Maven and npm dependencies (several minutes). Then wait about a minute for the services
to register with Eureka.

| What | Where |
|---|---|
| Website | http://localhost |
| Swagger UI | http://localhost/swagger-ui.html |
| Eureka (loopback only) | http://localhost:8761 |
| PostgreSQL (loopback only) | `localhost:5433`, user `postgres`, password from `.env` |

Useful commands:
```powershell
docker compose ps                      # state of every container
docker compose logs -f gateway         # follow one service's log
docker compose restart order-2         # restart one service
docker compose down                    # stop (data is kept)
docker compose down -v                 # stop AND delete database + uploaded photos
```
**Port 80 already in use?** Set `HTTP_PORT=8081` in `.env` and open http://localhost:8081.
**Local PostgreSQL also running?** No conflict: the container is published on 5433, not 5432.

### Updating after code changes
The Docker build reads `backend\`, a self-contained copy of the six services (the working sources live in Eclipse
folders outside git). After editing in Eclipse:
```powershell
powershell -ExecutionPolicy Bypass -File scripts\sync-backend.ps1     # refresh backend\ from the working sources
docker compose up -d --build order-1 order-2                           # rebuild only what changed
```

### The jury dashboard in Docker
`/admin/demo` relies on the **Demo Control Agent**, which starts and stops *processes on the presenter's PC*. It cannot
run in a container, so in the Docker deployment the dashboard shows "agent not running". For the **live failure
demonstration use the local setup** (Eclipse or `scripts\start-all.ps1` + `npm run dev`, see README). To kill a service
in the Docker deployment use `docker compose stop restaurant` / `docker compose start restaurant`.

## 3. Deploy to a server (so others can open it from the internet)

A single Linux VM is the simplest option (AWS EC2 `t3.medium`, Azure `B2s`, DigitalOcean 4 GB droplet, Oracle Cloud
free-tier ARM VM). Free tiers with 512 MB-1 GB RAM are too small.

```bash
# on a fresh Ubuntu 22.04/24.04 VM
curl -fsSL https://get.docker.com | sh
git clone <your-repo-url> thaali && cd thaali
cp .env.example .env
# put real secrets in .env:
#   POSTGRES_PASSWORD=$(openssl rand -base64 24)
#   JWT_SECRET=$(openssl rand -base64 42)          # 56 characters - must be 48-63
nano .env
docker compose up -d --build
```
1. **Firewall / security group:** allow inbound **22, 80, 443** only. Never open 5433, 8080 or 8761 (they are
   loopback-only in `docker-compose.yml`, so this is a second layer).
2. **HTTPS:** put a TLS proxy in front. With Caddy (automatic certificates): set `HTTP_PORT=8081` in `.env`, then
   in `/etc/caddy/Caddyfile`:
   ```
   thaali.example.com {
       reverse_proxy localhost:8081
   }
   ```
   and point your domain's DNS A record at the VM's IP.
3. Open `https://thaali.example.com`, register a user, place an order.

**Why the website and API share one address:** nginx forwards `/api` to the gateway, so the browser talks to a
single origin. That is why no CORS settings are needed.

## 4. Deploying the database

You have three choices. All four databases use the schema scripts in `deploy/db/schema/`.

### Option A - bundled PostgreSQL container (default, simplest)
Nothing to do. On the **first** start, `deploy/db/init/10-init-databases.sh` creates the four databases, applies the
schemas and loads 4 sample restaurants / 17 dishes (set `SEED_SAMPLE_DATA=false` to skip the sample data). Data lives
in the Docker volume `pgdata`, so it survives restarts and rebuilds.

| Database | Used by | Tables |
|---|---|---|
| `fooddelivery_auth_db` | Auth Service | `users` |
| `fooddelivery_restaurant_db` | Restaurant Service | `restaurants`, `menu_items` |
| `food_delivery_order` | Order Service (both instances) | `orders` |
| `food_delivery_payment` | Payment Service | `payments` |

The init script runs only when the volume is empty. To start over: `docker compose down -v`, then `up` again.

**Backup** (one file per database, written into `backups\`):
```powershell
New-Item -ItemType Directory -Force backups | Out-Null
foreach ($db in 'fooddelivery_auth_db','fooddelivery_restaurant_db','food_delivery_order','food_delivery_payment') {
  docker compose exec -T postgres pg_dump -U postgres -Fc -f /tmp/$db.dump $db
  docker compose cp postgres:/tmp/$db.dump backups\$db.dump
}
```
**Restore** one database from a dump:
```powershell
docker compose cp backups\fooddelivery_auth_db.dump postgres:/tmp/a.dump
docker compose exec -T postgres pg_restore -U postgres --clean --if-exists --no-owner -d fooddelivery_auth_db /tmp/a.dump
```

### Option B - managed PostgreSQL (recommended for a real deployment)
Use a hosted database (AWS RDS, Azure Database for PostgreSQL, Google Cloud SQL, Neon, Supabase, Aiven…). You get
backups, patching and monitoring for free.

1. Create a **PostgreSQL 16+** instance and note host, port, user, password.
2. Create the databases (run once, with `psql` from `D:\Postgres\bin` or any client):
   ```sql
   CREATE DATABASE fooddelivery_auth_db;
   CREATE DATABASE fooddelivery_restaurant_db;
   CREATE DATABASE food_delivery_order;
   CREATE DATABASE food_delivery_payment;
   ```
   *Provider allows only one database?* That works too: set all four `DB_*` names in `.env` to that one database. The
   five tables have different names, so they do not collide.
3. Apply the schemas:
   ```powershell
   $url = "postgresql://USER:PASSWORD@HOST:5432"          # add ?sslmode=require if the provider needs TLS
   & "D:\Postgres\bin\psql.exe" "$url/fooddelivery_auth_db?sslmode=require"       -f deploy\db\schema\auth.sql
   & "D:\Postgres\bin\psql.exe" "$url/fooddelivery_restaurant_db?sslmode=require" -f deploy\db\schema\restaurant.sql
   & "D:\Postgres\bin\psql.exe" "$url/food_delivery_order?sslmode=require"        -f deploy\db\schema\order.sql
   & "D:\Postgres\bin\psql.exe" "$url/food_delivery_payment?sslmode=require"      -f deploy\db\schema\payment.sql
   # optional sample data:
   & "D:\Postgres\bin\psql.exe" "$url/fooddelivery_restaurant_db?sslmode=require" -f deploy\db\seed\restaurants-sample.sql
   ```
4. In `.env`:
   ```
   COMPOSE_PROFILES=               # empty = do not start the bundled PostgreSQL container
   DB_HOST=your-db-host.example.com
   DB_PORT=5432
   DB_PARAMS=?sslmode=require
   POSTGRES_USER=your-db-user
   POSTGRES_PASSWORD=your-db-password
   ```
5. `docker compose up -d --build`. Allow the VM's IP in the database's firewall.

### Option C - move your existing local data into the deployed database
Your current data (users, orders, payments, restaurants) is in the local PostgreSQL at `D:\Postgres`.
```powershell
# 1. dump each local database (custom format)
foreach ($db in 'fooddelivery_auth_db','fooddelivery_restaurant_db','food_delivery_order','food_delivery_payment') {
  & "D:\Postgres\bin\pg_dump.exe" -h localhost -U postgres -Fc -f "backups\$db.dump" $db
}
# 2. restore into the container (Option A) with the pg_restore command above,
#    or into a managed database with:  pg_restore --no-owner --clean --if-exists -d "<url>/<db>" backups\<db>.dump
```
Uploaded photos live **outside** the database. Copy them too:
```powershell
docker compose cp ".kilo\worktrees\clumsy-leopon\restaurant-service\uploads\." restaurant:/app/uploads/
```
Run Option C **instead of** loading the sample data (`SEED_SAMPLE_DATA=false`), or you will get duplicates.

## 5. Configuration reference (`.env`)

| Variable | Purpose | Default |
|---|---|---|
| `POSTGRES_PASSWORD` | database password (**required**) | none |
| `JWT_SECRET` | signs and verifies login tokens; **48-63 characters** (**required**) | none |
| `COMPOSE_PROFILES` | `localdb` = start the bundled PostgreSQL; empty = external database | `localdb` |
| `SEED_SAMPLE_DATA` | load sample restaurants on first start | `true` |
| `HTTP_PORT` | public website port | `80` |
| `GATEWAY_PORT` / `EUREKA_PORT` / `POSTGRES_HOST_PORT` | loopback-only ports | `8080` / `8761` / `5433` |
| `DB_HOST`, `DB_PORT`, `DB_PARAMS`, `POSTGRES_USER` | external database connection | `postgres`, `5432`, empty, `postgres` |
| `DB_AUTH`, `DB_RESTAURANT`, `DB_ORDER`, `DB_PAYMENT` | database names | the local names above |

The services read these through Spring Boot environment variables (`SPRING_DATASOURCE_URL`,
`EUREKA_CLIENT_SERVICEURL_DEFAULTZONE`, `JWT_SECRET`, `APP_JWT_SECRET`), so **no `application.properties` file was
changed** and the same code still runs from Eclipse on localhost.

## 6. Security checklist before going public
- [ ] Real `POSTGRES_PASSWORD` and `JWT_SECRET` in `.env`; `.env` is git-ignored and never committed.
- [ ] Firewall allows only 22/80/443.
- [ ] HTTPS in front of the website (section 3).
- [ ] Changing `JWT_SECRET` signs everyone out - that is expected.
- [ ] The bundled passwords in the old `application.properties` files are only used on localhost; the containers
      override them.
- [ ] No user roles exist yet: any signed-in user can use the Partner portal.

## 7. Troubleshooting
| Symptom | Likely cause / fix |
|---|---|
| `POSTGRES_PASSWORD ... Run scripts/init-env.ps1` | `.env` is missing - run `scripts\init-env.ps1` |
| A service keeps restarting | `docker compose logs <service>`; usually the database is unreachable or the password is wrong |
| Website loads but login fails with 5xx | services not yet registered in Eureka - wait ~60 s |
| Every API call returns **401** | `JWT_SECRET` differs between auth and gateway (both read the same `.env` value) or is not 48-63 characters |
| Changed the secret, nothing changed | `docker compose up -d` again so the containers pick up the new `.env` |
| `bind: address already in use` | change `HTTP_PORT` (or stop whatever uses it) |
| Database init did not run | the volume already existed: `docker compose down -v` first |

## 8. Known limitations
- The Demo Control Agent / `/admin/demo` service controls work on the presenter's PC only (section 2).
- Swagger "Try it out" calls `http://localhost:8080/api` (hard-coded in each service's OpenAPI config); on a remote
  server use the website or an API client instead.
- Uploaded photos are stored on the Restaurant Service's volume - fine for one instance; use shared storage (S3, NFS)
  before running several Restaurant instances.
- Eureka's dashboard has no login. It is bound to loopback; keep it that way.

## 9. What was and was not verified
**Verified on this machine**
- All six services build with Maven from `backend\` (the same command the Dockerfile runs).
- `docker-compose.yml` parses; every build context, Dockerfile path, mounted file, volume and `depends_on` target exists;
  YAML anchors merge into each service's environment; required variables appear in `.env.example`.
- `deploy/db/init/10-init-databases.sh` against a scratch PostgreSQL: creates 4 databases with the right tables, loads
  the sample data, and the seed is safe to run twice.
- Environment-variable overrides on real jars: database URL/password, Eureka address, server port and the new
  `APP_JWT_SECRET` setting (including the length check).
- The frontend builds (`npm run build`) with the configurable links.
- `scripts\init-env.ps1` generates valid secrets and refuses to overwrite an existing `.env`.

**Not verified (needs Docker)**
- Building the three images and starting the containers.
- The nginx configuration (proxying, uploads, SPA fallback).
- Container health checks and start order; Compose `required: false` behaviour with an external database.
- Memory use of the full stack.
Run `docker compose up -d --build` and `docker compose ps`; if anything differs, `docker compose logs <service>`
will show why - send me that output and I will fix it.
