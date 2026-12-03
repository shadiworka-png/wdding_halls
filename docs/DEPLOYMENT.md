# Deploying Munasaba

Nothing here has been deployed. This guide prepares a production install; the owner chooses the host and provides the accounts listed in [`LAUNCH_CHECKLIST.md`](LAUNCH_CHECKLIST.md).

## What runs in production

| Part | What it is | Where it comes from |
|---|---|---|
| Web app | Next.js standalone server, port 3000 | `Dockerfile` (target `runner`) |
| Database | PostgreSQL 16 with `btree_gist` (in the standard image) | `deploy/docker-compose.prod.yml` or a managed PostgreSQL |
| Migrations | `prisma migrate deploy`, once per release, before the app starts | `Dockerfile` (target `migrate`) |
| Scheduled jobs | `POST /api/cron/bookings` every **5 min** (24h payment timeout, 48h confirmation timeout, completion after the event) and `POST /api/cron/notifications` every **5–15 min** (reminders, email / SMS outbox and retries), both with `Authorization: Bearer $CRON_SECRET` | `deploy/cron.sh` (compose service `cron`) |
| File storage | Hall photos, legal documents, receipts, review photos | A persistent disk (`STORAGE_DIR`, volume `storage`) |
| Backups | Daily `pg_dump`, kept 30 days | `deploy/backup.sh` (compose service `backup`) |
| HTTPS | Reverse proxy with a certificate | `deploy/Caddyfile` |

> **Why a server with a disk.** Uploaded files are stored on local disk (`StorageProvider` "local", DECISIONS D-12). Serverless hosts (for example Vercel) have no persistent disk, so they need an S3-compatible storage provider first. Until that is added, use option A.

## Option A (recommended): one VPS with Docker Compose

Any Linux VPS with 2 vCPU, 4 GB RAM and 40 GB disk is enough to launch (for data residency, pick a region in the launch country).

1. **Server.** Create the VPS (Ubuntu 24.04), add your SSH key, open ports 80 and 443 only. Install Docker Engine with the Compose plugin and [Caddy](https://caddyserver.com/docs/install).
2. **Domain.** Point an `A` record (and `AAAA` if you have IPv6) for your domain to the server.
3. **Code.** `git clone https://github.com/shadiworka-png/wdding_halls.git munasaba && cd munasaba`
4. **Settings.** `cp deploy/env.production.example .env.production`, then fill it in:
   - `APP_URL` = `https://your-domain`
   - `POSTGRES_PASSWORD`, `AUTH_SECRET`, `CRON_SECRET`, `PAYMENT_WEBHOOK_SECRET`: each `openssl rand -base64 32`
   - leave providers on `mock` until the real ones are added (they are not safe for real customers: see the launch checklist)
   - `chmod 600 .env.production`
5. **Start.** `docker compose -f deploy/docker-compose.prod.yml --env-file .env.production up -d --build`
   This builds the image, starts PostgreSQL, runs the migrations, then starts the app, the scheduler and the backups.
6. **HTTPS.** Copy `deploy/Caddyfile` to `/etc/caddy/Caddyfile`, replace `munasaba.example.com` with your domain, `sudo systemctl reload caddy`. Caddy gets the certificate and forwards the real client IP (the rate limits need it).
7. **First admin.** The seed creates demo data and must **not** run in production. Create the real admin once:
   ```bash
   docker compose -f deploy/docker-compose.prod.yml --env-file .env.production exec db \
     psql -U munasaba -d munasaba
   ```
   then insert the admin with a bcrypt hash made on your machine (`node -e "require('bcryptjs').hash(process.argv[1],12).then(console.log)" 'a-strong-password'`):
   ```sql
   INSERT INTO "User" (id, name, email, "passwordHash", role, status, "notificationPrefs", "updatedAt")
   VALUES ('admin-1', 'مدير المنصة', 'you@your-domain', '<hash>', 'ADMIN', 'ACTIVE', '{}', now());
   ```
   Settings (deposit %, commission %, timeouts, cities…) use their defaults until the admin changes them in **الإعدادات**. Then add the platform bank account, terms, privacy and FAQ in **المحتوى**.
8. **Check.** `curl https://your-domain/api/health` answers `{"status":"ok","db":"ok"}`. `docker compose … logs cron` shows a JSON line per job run every 5 minutes.

### Updating

```bash
git pull
docker compose -f deploy/docker-compose.prod.yml --env-file .env.production up -d --build
```

Migrations run before the new app starts. To roll back, check out the previous tag and run the same command (migrations are forward-only; restore a backup if a migration must be undone).

### Backups and restore

- `backup` writes `/backups/munasaba-YYYYMMDD-HHMM.dump` every 24h and deletes files older than 30 days. **Copy them off the server** too (for example a nightly `rclone copy` of the `backups` volume to object storage), and back up the `storage` volume (uploaded files) the same way.
- Restore into an empty database:
  ```bash
  docker compose … exec -T db pg_restore -U munasaba -d munasaba --clean --if-exists < munasaba-YYYYMMDD-HHMM.dump
  ```
- Test a restore before launch and every quarter.

### Database role (hardening)

The compose file runs the app as the database owner, which is simplest. For stronger protection of the append-only audit log, create a second role for the app:

```sql
CREATE ROLE munasaba_app LOGIN PASSWORD '<another strong password>';
GRANT CONNECT ON DATABASE munasaba TO munasaba_app;
GRANT USAGE ON SCHEMA public TO munasaba_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO munasaba_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO munasaba_app;
```

Then give the `app` service a `DATABASE_URL` with `munasaba_app`, and keep the owner for `migrate` only.

## Option B: managed services

Possible once file storage moves to an S3-compatible bucket (not built yet):

- **App:** a container platform that runs the `Dockerfile` (Render, Railway, Fly.io, DigitalOcean App Platform, AWS App Runner…), or Vercel.
- **Database:** managed PostgreSQL 16 with daily backups kept 30 days (Neon, Supabase, RDS, DigitalOcean…). Run `npx prisma migrate deploy` against it on every release (a release command or CI step).
- **Scheduled jobs:** both endpoints accept `GET` as well as `POST`, so any scheduler works:
  - Vercel Cron sends `GET` with `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is set; add to `vercel.json`:
    ```json
    { "crons": [
      { "path": "/api/cron/bookings", "schedule": "*/5 * * * *" },
      { "path": "/api/cron/notifications", "schedule": "*/10 * * * *" }
    ] }
    ```
    (minute-level schedules need a paid Vercel plan.)
  - Or any external cron service / a small server: `curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/notifications`
- The proxy in front must set `X-Forwarded-For` to the client IP (managed platforms do).

## Environment variables

Every variable is listed with a placeholder in `.env.example` (development) and `deploy/env.production.example` (production).

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string (the compose file builds it) |
| `AUTH_SECRET` | yes | Signs sessions and OTP hashes. Changing it signs everyone out |
| `AUTH_TRUST_HOST` | yes | `true` behind a proxy |
| `APP_URL` | yes | Public HTTPS address; used in emails, SMS, sitemap and Open Graph |
| `CRON_SECRET` | yes | Bearer token for the two scheduled jobs |
| `PAYMENT_WEBHOOK_SECRET` | yes | Verifies payment gateway callbacks |
| `PAYMENT_PROVIDER`, `SMS_PROVIDER`, `EMAIL_PROVIDER` | yes | `mock` today; real providers to be added |
| `STORAGE_PROVIDER`, `STORAGE_DIR` | yes | `local` and the persistent folder |
| `LOG_LEVEL` | no | `debug`, `info` (default), `warn`, `error` |
| `ERROR_WEBHOOK_URL` | no | Unhandled errors are POSTed here as JSON |
| `APP_ENV` | no | Label sent with error reports (`production`, `staging`) |
| `NEXT_PUBLIC_MAP_TILE_URL` | no | Map tiles (build-time). Respect the OpenStreetMap tile policy or use a paid tile service |
| `NOTIFICATIONS_DISPATCH_AFTER_REQUEST` | no | `false` to send email / SMS only from the scheduled job |
| `RATE_LIMITS_DISABLED` | **never in production** | Test-only switch for the E2E suite |

## Monitoring

- **Uptime:** point a monitor (UptimeRobot, Better Stack…) at `https://your-domain/api/health` every minute. 503 means the database is unreachable.
- **Logs:** `docker compose … logs -f app cron` — one JSON object per line (`level`, `msg`, fields). Watch for `"level":"error"` and `notification send failed`.
- **Errors:** set `ERROR_WEBHOOK_URL` (for example a Slack incoming webhook) to get every unhandled error with its route and digest. The 500 page shows the same digest as a reference number.
- **Jobs:** each run logs `cron job done` with counts; no line for 15 minutes means the scheduler stopped.
- **Outbox:** the admin's **التعميمات** page shows pending and failed emails / SMS.

## Performance notes

- Hall search was measured at 10,000 approved halls: 130–480 ms per search, under the 1 s target (`npm run test:perf` against an empty scratch database).
- Public photos are served with one-year immutable caching; `next/image` serves AVIF / WebP.
- For heavier traffic, put a CDN in front of `/_next/static` and `/files/public`.
