# Launch checklist — Munasaba

What is ready in the code, and what is still needed before real customers use the site. Items marked **Owner** need a decision, an account or a document from the owner.

## Ready (Phases 0–9)

- [x] All customer, hall manager, staff and admin features in `docs/SPEC.md`, with mock payment, SMS and email providers.
- [x] Server-side authorization on every action and route, tested for every role (`tests/db/authorization.test.ts`).
- [x] Rate limits on sign-in, OTP and sign-up; security headers (CSP, HSTS…); upload checks by content.
- [x] Append-only audit log enforced by the database.
- [x] Personal data export and account closing; terms and privacy linked at sign-up.
- [x] Structured logs, error hook, health check, 404 and 500 pages, Open Graph image, sitemap and robots.txt.
- [x] Search under 0.5 s at 10,000 halls; axe accessibility scan of 11 key pages with no serious issues.
- [x] Tests: 520+ unit and database tests (server code coverage ≥ 80%), 50+ end-to-end tests including the three main journeys (customer books and pays, manager confirms, admin approves a hall and releases a payout).
- [x] Production Docker image, Compose stack (database, migrations, scheduler, daily backups), HTTPS proxy config, CI on GitHub Actions.

## Needed before launch

### Decisions (Owner, see `docs/DECISIONS.md`)

- [ ] **D-01 Launch country and currency.** Drives the gateway, SMS provider, VAT and the privacy law to follow.
- [ ] **D-13 Hosting.** Default proposal: one VPS with Docker Compose (`docs/DEPLOYMENT.md`, option A).
- [ ] Approve or change the Phase 9 assumptions X-42 to X-46 (account closing, data export, rate limits, hosting, error tracking).

### Accounts and services the owner must provide

| What | Why | Examples |
|---|---|---|
| Hosting server or platform | Runs the app | Any VPS (Hetzner, DigitalOcean, AWS Lightsail, a local cloud for data residency) |
| PostgreSQL 16 | Data | Included in the Compose stack, or a managed database |
| Domain name and DNS | Public address and HTTPS | Any registrar |
| **Payment gateway merchant account (D-04)** | Real deposits and refunds | Moyasar, Tap, HyperPay, PayTabs |
| **SMS provider account and approved sender name (D-05)** | OTP and urgent notifications | Unifonic, Taqnyat, Twilio |
| **Email provider and a verified sending domain (D-11)** | Notifications | Amazon SES, Resend, SendGrid, SMTP |
| Platform bank account (IBAN) | Bank-transfer deposits | Entered by the admin in **الإعدادات** |
| Off-site backup storage | Copies of daily backups and uploaded files | Any S3-compatible bucket |
| Error / uptime alerts (optional) | Know about failures | Slack webhook, UptimeRobot, Sentry |
| Commercial registration and legal pages | Terms, privacy and refund policy reviewed by a lawyer for the launch country | Entered by the admin in **المحتوى** |

### Code still to write once the providers are chosen

- [ ] **Real `PaymentProvider`** (`src/server/providers/payment.ts`): create payment, verify webhook signature, refund. Test with the gateway's sandbox, including failed and duplicate webhooks. Until then `PAYMENT_PROVIDER=mock` lets anyone "pay" without money: **do not open bookings to the public with the mock.**
- [ ] **Real `SmsProvider`** (`src/server/providers/sms.ts`). With the mock, OTP codes only appear in the server log, so phone sign-up cannot work for real users.
- [ ] **Real `EmailProvider`** (`src/server/providers/email.ts`).
- [ ] Optional: **S3-compatible `StorageProvider`** (`src/server/storage/index.ts`) to allow serverless hosting and easier backups.
- [ ] Optional: Sentry (or another SDK) in `src/server/observability/errors.ts`.
- [ ] Check VAT on commission and deposits for the launch country (D-01).

### Before opening the doors

- [ ] Deploy following `docs/DEPLOYMENT.md`; `/api/health` is green; the `cron` log shows both jobs running.
- [ ] Create the real admin account; do **not** run the demo seed in production.
- [ ] Admin fills **الإعدادات** (deposit %, commission %, payout timing, timeouts, refund tiers, cities and areas, bank account) and **المحتوى** (terms, privacy, FAQ, home banner).
- [ ] Do one real booking end to end with a small amount on the live gateway, then refund it.
- [ ] Restore a backup into a scratch database once.
- [ ] Run `npm audit` and update anything with a known high or critical issue.
- [ ] Set a security contact email in `docs/SECURITY.md`.
- [ ] Onboard the first halls (managers apply, admin reviews their documents).
