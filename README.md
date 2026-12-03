# مناسبة (Munasaba)

Arabic, right-to-left platform for booking wedding halls. Product rules: [`CLAUDE.md`](CLAUDE.md), full spec: [`docs/SPEC.md`](docs/SPEC.md), open decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Stack

Next.js 15 (App Router) · TypeScript strict · Tailwind CSS 4 (RTL, logical properties) · shadcn-style UI on Radix · PostgreSQL + Prisma · Auth.js v5 (email/phone + password, phone + OTP) · Zod · React Hook Form · Vitest · Playwright.

## Run locally

Requirements: Node 20+ and Docker.

```bash
cp .env.example .env          # then set AUTH_SECRET (npx auth secret)
npm install
docker compose up -d db       # PostgreSQL on localhost:5432
npx prisma migrate dev        # creates the schema
npm run db:seed               # demo data (all fictional)
npm run dev                   # http://localhost:3000
```

### Demo accounts

All seeded accounts use the password `Munasaba@123` (override with `SEED_PASSWORD`).

| Role                  | Sign in with                                          | Lands on          |
| --------------------- | ----------------------------------------------------- | ----------------- |
| Site admin            | `admin@munasaba.test`                                 | `/admin`          |
| Hall manager          | `manager1@munasaba.test` … `manager3@munasaba.test`   | `/hall-dashboard` |
| Customer              | `customer1@munasaba.test` … `customer3@munasaba.test` | `/account`        |
| Customer (phone only) | `+966500000204`, `+966500000205` via OTP              | `/account`        |

Phone OTP uses a **mock SMS provider**: the 6-digit code is printed in the terminal running `npm run dev` (`[mock-sms] …`).

Admins exist only through the seed; sign-up offers Customer (phone + OTP or email + password) and Hall owner.

The seed also puts one fictional application ("قاعة النخيل الملكية", by `manager3`) in the admin review queue, with sample PDF documents.

## Try hall onboarding (Phase 2)

1. Sign up as a hall owner (`/sign-up?type=hall`) or sign in as `manager1@munasaba.test`, then **أضف قاعة** on `/hall-dashboard`.
2. Fill the 7 steps (basics, location, capacity, prices, facilities, photos, documents). Each step saves a draft. Submit from the hall page.
3. Sign in as `admin@munasaba.test` → `/admin/halls`: open the application, view photos and the private documents, then approve, reject (reason required) or request changes (note required). Approved halls appear on `/halls`.
4. Back as the manager, edit the hall name or capacity: the change waits under "تعديلات بانتظار الموافقة" while the approved version stays public. Description, photos, prices and facilities go live at once.

Uploaded files go to `.storage/` (git-ignored) through the `StorageProvider` interface: `public/…` photos are served at `/files/…`; `private/…` legal documents only through `/api/hall-documents/:id` to the hall's manager and admins.

## Try booking and the deposit (Phase 4)

1. Sign in as `customer1@munasaba.test`, open any hall, pick a day on the calendar and press **احجز** next to a free period (or open `/account/book/<hall-slug>`).
2. Enter guests, an optional package and services; the summary shows total, deposit (25%) and balance. **أرسل الطلب** holds the slot as _قيد الانتظار_ for 24h.
3. On the booking page press **ادفع العربون**. The **mock gateway** (`/account/mock-checkout/…`) lets you simulate success or failure; no card data is ever entered.
4. Sign in as the hall's manager (`manager1@munasaba.test` for قاعة اللؤلؤة / قصر الياسمين) → **الحجوزات** (`/hall-dashboard/bookings`): confirm, or reject with a reason (full refund, the customer is shown similar free halls). The customer's phone appears only after confirmation.
5. As the customer, **إلغاء الحجز** shows the refund before you confirm (≥30 days 100%, 15–29 days 50%, <15 days 0%; before the hall confirms 100%). The hall can cancel a confirmed booking (100% refund).
6. As `admin@munasaba.test`, `/admin/transactions` lists every deposit and refund with its booking.

Timeouts (24h to pay, 48h for the hall to confirm, completion after the event) run in `runBookingTimeouts()`: on demand whenever a booking, hall calendar or hall bookings list is opened, and from a scheduled job that should call `POST /api/cron/bookings` with `Authorization: Bearer $CRON_SECRET` every few minutes. Real gateways report results to `POST /api/payments/webhook` (signature checked by the provider). All rules live in `src/server/bookings/service.ts`; percentages, timeouts and refund tiers come from `Setting`.

## Try the hall manager dashboard (Phase 5)

Sign in as `manager1@munasaba.test`; the dashboard (`/hall-dashboard`) has tabs for every section:

1. **نظرة عامة**: paid requests waiting for you with a countdown, the next 7 days, this month's booking value, deposits held by the platform and balances still owed by customers.
2. **الحجوزات**: filter by status, hall and event dates; open a booking for its full details, price lines and money trail; confirm, reject or cancel.
3. **التقويم**: month view of one hall with every period, who holds it, and **إغلاق / إعادة فتح** for free periods (maintenance, offline bookings). A period with a booking can never be closed; closed periods disappear from the public calendar at once.
4. **المالية**: per booking, deposit held, refunds, commission (10% of the booking total by default, taken from the deposit and capped at it; on a cancellation, 10% of the retained deposit), the hall's share and whether it is held, due or paid out; **تسجيل استلام المتبقي** records the balance paid at the hall (audited, once). CSV export.
5. **التقارير**: occupancy, booking value per month, top packages and cancellations for a year; export to Excel (CSV) or print / save as PDF.
6. **الموظفون**: invite a receptionist by mobile number to some halls, optionally allowed to close dates. Staff sign in with phone + OTP (seeded example: `staff1@munasaba.test`, view only) and see bookings and the calendar only.
7. From a hall's page, **الباقات والخدمات** (`/hall-dashboard/halls/<id>/catalog`) adds, edits and switches off packages and add-on services; changes go live at once and never change existing bookings.

All rules are in `src/lib/hall-dashboard/` (pure, unit-tested) and `src/server/hall-dashboard/` (every action re-checks role, hall ownership and staff rights on the server).

## Try the site admin dashboard (Phase 6)

Sign in as `admin@munasaba.test`; `/admin` has a section for every admin task:

1. **نظرة عامة**: money held by the platform, receipts and payouts waiting, open disputes and halls waiting for review.
2. **الإيصالات**: as a customer, use **أو ادفع بتحويل بنكي** on an unpaid booking and upload a receipt (the hold is frozen while it waits). The admin views the receipt and accepts it (the booking moves on as if paid) or rejects it with a reason.
3. **التحويلات للقاعات**: bookings whose hall share is due (per the payout timing setting), blocked (pending refund or open dispute) or upcoming. **حوّل للقاعة** records the commission and payout once, with a bank reference. Managers request the hall's IBAN in **المالية**; it is used only after the admin approves it on this page (the old account stays in use until then).
4. **الاستردادات**: refunds of bank-transfer deposits wait here until the admin marks them sent; extra refunds come from a booking's page.
5. **الحجوزات** and **الحركات المالية**: every booking and money movement; a booking page lets the admin cancel (100% refund) or refund from held money.
6. **النزاعات**: customers and managers open a dispute from a paid booking; the admin resolves it with no action, a refund, a cancellation or a confirmation on the hall's behalf. An open dispute holds the payout.
7. **المستخدمون**: search, suspend (with a reason) and reactivate accounts.
8. **التقارير**: platform bookings, value and commission per month, top halls and areas; CSV export.
9. **الإعدادات**: deposit %, commission %, payout timing, timeouts, refund tiers, weekend days, seasons, platform bank account, cities and areas.
10. **المحتوى**: home banner, FAQ, terms and privacy pages (`/faq`, `/terms`, `/privacy`) and featured halls. **سجل التدقيق** shows the append-only audit log.

Every admin service starts with a server-side admin check (`src/server/admin/`); the pure rules are in `src/lib/admin/` (unit-tested).

## Try notifications (Phase 7)

Every event in the SPEC §5.3 matrix notifies the right people in-app (the bell in the header, `/notifications`), by email and, for urgent events, by SMS. Email and SMS go through `EmailProvider` / `SmsProvider`; in development the **mock** providers print them in the server console (set `MOCK_EMAIL_OUTBOX` / `MOCK_SMS_OUTBOX` to also append them to a file).

1. As `admin@munasaba.test`, **التعميمات** (`/admin/announcements`) sends an announcement to all users, customers, or halls (in-app always, email / SMS if ticked), lists past announcements and shows the email / SMS outbox health (pending, sent, failed and the latest errors).
2. As `customer3@munasaba.test`, the bell shows the unread count; `/notifications` lists everything, opening an item marks it read and goes to its page; **تعليم الكل كمقروء** clears the count.
3. **الملف الشخصي → تفضيلات الإشعارات** (`/profile#notifications`): in-app is always on; email and SMS can each be switched off.
4. Book, pay, confirm or cancel (see Phase 4) and watch the bell and the server console of each party. Hall staff get new requests, expiries, cancellations (without amounts) and event reminders, never money events.
5. Reminders (payment deadline 6h before, hall confirmation 24h and 6h before, event 7 and 1 days before for the customer and 1 day before for the hall, unpaid balance 3 days before) are admin settings (**الإعدادات → مواعيد التذكير**) and are sent once each by the scheduled job.

**How delivery works.** `notify()` (`src/server/notifications/notify.ts`) runs inside the same DB transaction as the event: it writes the in-app row and one outbox row per email / SMS. After the request finishes, the outbox is sent (`dispatch.ts`); a failed send is retried after 1, 5, 15 and 60 minutes and then marked failed. Concurrent senders claim rows with `FOR UPDATE SKIP LOCKED`, so nothing is sent twice. A scheduled job must call `POST /api/cron/notifications` (`Authorization: Bearer $CRON_SECRET`) every 5–15 minutes: it queues due reminders and sends anything still pending (retries, and outbox rows written outside a web request, such as by the bookings job).

## Try reviews, favourites, compare, chat and date changes (Phase 8)

The seed adds past, settled demo bookings with reviews (some with a hall reply), so hall ratings come from real reviews. `DEMO-0003` (customer1, completed) is left unreviewed so you can try it.

1. **Favourites and compare**: as a customer, press the heart on a hall card or page (`/account/favourites` lists them). Anyone can press **قارن** on up to 3 halls; the bar at the bottom opens `/compare?halls=…`.
2. **Review**: as `customer1@munasaba.test`, open booking `DEMO-0003` and rate it (stars, four aspects, comment, photos). It appears on the hall page with the rating summary.
3. **Hall reply and report**: as `manager1@munasaba.test`, **التقييمات** (`/hall-dashboard/reviews`) replies once, or reports a review to the admin.
4. **Moderation**: as `admin@munasaba.test`, **التقييمات** (`/admin/reviews`) hides, restores or dismisses reports; hall photos can be hidden from the hall review page (`/admin/halls/<id>`).
5. **Chat**: on booking `DEMO-0001`, the customer and the hall (manager or staff) message each other; the admin can read it. Phone numbers and emails are masked until a booking is confirmed.
6. **Date change**: on a confirmed booking at least 30 days ahead, the customer asks for another date; the new slot is held until the manager approves or declines on the booking page.
7. **Confirmation and receipt**: **تأكيد الحجز والإيصال (PDF)** on a booking opens a printable page; save it as PDF from the print dialog.
8. **Map**: the hall form's location step has a map; click to place the pin.

Limits (review window, photos, chat, date changes) are admin settings (**الإعدادات → التقييمات وتغيير المواعيد والمحادثة**). Assumptions: `docs/DECISIONS.md` X-35 to X-41.

## Hardening and launch (Phase 9)

- **Security** ([`docs/SECURITY.md`](docs/SECURITY.md), OWASP Top 10): every server action and protected route is called as every role in `tests/db/authorization.test.ts`; rate limits on sign-in, OTP and sign-up (stored in the DB, shared by all instances); CSP, HSTS and other headers on every response; the audit log is append-only in the database (a trigger rejects UPDATE / DELETE / TRUNCATE) and records the caller's IP.
- **Privacy**: `/profile#privacy` downloads all your data as JSON and lets a customer close their account (type «احذف حسابي»; personal data removed, bookings and payments kept). Terms and privacy are linked on the sign-up page.
- **Observability**: JSON log lines with secrets redacted, `ERROR_WEBHOOK_URL` for unhandled errors, `GET /api/health`, friendly 500 pages with a reference number. Each scheduled job run is logged.
- **Performance**: hall search loads prices with a sub-query and cover photos for the shown page only; `npm run test:perf` fills an empty scratch DB with 10,000 halls and checks every search stays under 1 s (measured 130–480 ms).
- **Accessibility**: `tests/e2e/launch.spec.ts` runs axe (WCAG 2.1 A/AA) on 11 key pages and fails on any serious issue.
- **SEO**: `sitemap.xml`, `robots.txt`, Open Graph image and per-hall Open Graph tags.
- **Deployment** ([`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)): production `Dockerfile`, `deploy/docker-compose.prod.yml` (PostgreSQL, migrations, app, the scheduler that calls both cron jobs, daily backups kept 30 days), `deploy/Caddyfile` for HTTPS, and CI in `.github/workflows/ci.yml`. What is still needed before launch: [`docs/LAUNCH_CHECKLIST.md`](docs/LAUNCH_CHECKLIST.md).

## Scripts

| Command                           | What it does                                                                                                          |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `npm run dev` / `build` / `start` | Next.js                                                                                                               |
| `npm run lint`                    | ESLint (also bans physical `ml-`/`mr-`/`left-`/`text-right`… classes)                                                 |
| `npm run typecheck`               | `tsc --noEmit`                                                                                                        |
| `npm test`                        | Unit tests (Vitest)                                                                                                   |
| `npm run test:db`                 | Unit + DB integration tests (needs the database)                                                                      |
| `npm run test:coverage`           | Same, with coverage; fails if `src/server` drops under 80% of lines                                                   |
| `npm run test:perf`               | Search at 10,000 halls (point `DATABASE_URL` at an EMPTY scratch database)                                            |
| `npm run test:e2e`                | Playwright against a production build (`npm run build` first, DB seeded). Run `npx playwright install chromium` once. |
| `npm run db:seed` / `db:reset`    | Seed / reset the database                                                                                             |

## Project layout

```
prisma/              schema, migrations (incl. hand-written slot constraints), seed
src/app/             routes: /, /halls, /sign-in, /sign-up, /profile, /account, /hall-dashboard, /admin
src/components/ui/   design system (Button, Input, Select, Card, Badge, Dialog, Toast, Table, EmptyState, Skeleton, Tabs)
src/messages/ar.ts   every UI string (i18n-ready)
src/server/auth/     Auth.js config, requireRole(), OTP service, server actions
src/server/providers SmsProvider / EmailProvider / PaymentProvider interfaces + mocks
src/server/settings  Setting defaults (seed values) and getSettings()
src/lib/halls/       hall status machine, re-approval rule, completeness (pure, unit-tested)
src/server/halls/    hall service (all onboarding rules), server actions, queries
src/lib/bookings/    booking state machine, deposit/refund/commission maths (pure, unit-tested)
src/server/bookings/ booking service (request, pay, confirm/reject, cancel, timeouts), actions, queries
src/server/storage   StorageProvider interface + local disk implementation
src/server/audit     append-only AuditLog writer
src/lib/notifications/    channel rules, reminder thresholds, email / SMS rendering (pure, unit-tested)
src/server/notifications  notify() + outbox dispatcher, reminders job, bell, preferences, announcements
src/server/security  DB-backed rate limits
src/server/privacy   data export and account closing
src/server/observability  JSON logger and error reporting hook (src/instrumentation.ts)
deploy/              production Compose stack, scheduler, backups, Caddy
src/middleware.ts    route protection by role
```

## Booking integrity

The init migration adds, beyond the Prisma schema:

- a partial unique index: one active booking (`AWAITING_PAYMENT`, `AWAITING_HALL_CONFIRMATION`, `CONFIRMED`) per hall + date + period;
- an exclusion constraint (`btree_gist`) so a `FULL_DAY` booking conflicts with `MORNING` and `EVENING` on the same date;
- CHECK constraints on amounts and capacity (a `DRAFT` hall may have 0/0 capacity until that step is saved).

`tests/db/booking-slot-constraint.test.ts` proves them, including concurrent inserts.
