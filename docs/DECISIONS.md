# Decisions

Status of product and technical decisions for Munasaba. When the owner decides an open item, move it to "Decided", note the date, and update `Setting` seeds / config accordingly. Until then the **working assumption** is what the code uses, always as a config value, never hard-coded.

## Open decisions

| # | Decision | Options | Working assumption | Affects |
|---|---|---|---|---|
| D-01 | Launch country and currency | Saudi Arabia (SAR), UAE (AED), Jordan (JOD), Egypt (EGP), Palestine (ILS/JOD), other | Currency `SAR` for demo data; `country` and `currency` are settings | Payment gateway, SMS provider, legal/privacy rules, VAT, phone format |
| D-02 | Revenue model | Commission per booking; monthly hall subscription; both | Commission per booking, admin-set, default **10% of the booking total** (X-17) | Payout maths, hall onboarding terms |
| D-03 | Payout timing | `ON_CONFIRMATION` or `AFTER_EVENT` | `AFTER_EVENT` (admin setting) | Platform cash held, refund risk |
| D-04 | Real payment gateway | Moyasar, Tap, HyperPay, PayTabs, Stripe (where available), local bank | **Mock** provider behind `PaymentProvider` interface | Phase 4 integration, fees, refund API |
| D-05 | SMS provider | Unifonic, Taqnyat, Twilio, local carrier | **Mock** provider behind `SmsProvider` interface (logs the code) | OTP, notifications |
| D-06 | Deposit form | Percentage of total vs fixed amount | Percentage, admin-set, default **25%** | Booking summary, payment |
| D-07 | Remaining balance route | Paid directly at the hall vs through the platform | Directly at the hall, recorded by manager (H-10) | Finances, payouts |
| D-08 | Gateway fees on refunds | Deducted from 100% refund vs absorbed by platform | Absorbed (refund the full policy amount) until D-04 is decided | Refund maths |
| D-09 | Hall types | Men / women / mixed / outdoor sections — is this right for the launch market? | Use all four as filter values | Search filters, hall form |
| D-10 | Other venue types | Chalets, gardens, hotel ballrooms later? | Wedding halls only in v1 | Data model naming |
| D-11 | Email provider | Resend, SendGrid, Amazon SES, SMTP | **Mock** provider behind `EmailProvider` (logs to console) | Notifications |
| D-12 | File storage for photos and documents | S3-compatible (AWS S3, Cloudflare R2), local disk in dev | Local disk (`STORAGE_DIR`, default `.storage/`) behind a `StorageProvider` interface, implemented in Phase 2. Photos compressed in the browser (max edge 1600px, WebP). | Hall onboarding |
| D-13 | Hosting | Vercel + managed Postgres, a VPS, a local cloud for data residency | Not decided; keep the app Docker-friendly | Phase 9 |

## Decided

| # | Decision | Choice | Date | By |
|---|---|---|---|---|
| X-01 | Product language | Arabic only, RTL, i18n-ready for English later | 2026-12-02 | Owner |
| X-02 | Who holds deposits | The platform (Site Admin), not the hall | 2026-12-02 | Owner |
| X-03 | Who edits hall data | Hall Manager only; admin can approve, suspend or hide | 2026-12-02 | Owner |
| X-04 | Tech stack | Next.js 15 + TypeScript, Tailwind + shadcn/ui, PostgreSQL + Prisma, Auth.js, Zod, Vitest + Playwright | 2026-12-02 | Assumed in build prompts; owner may change before Phase 1 |
| X-05 | Timeouts | 24h to pay the deposit, 48h for the hall to confirm (admin settings) | 2026-12-02 | Assumed in build prompts |
| X-06 | Cancellation tiers | Customer: ≥30 days 100%, 15–29 days 50%, <15 days 0%. Hall or platform: 100% (admin settings) | 2026-12-02 | Assumed in build prompts |
| X-07 | Notification channels v1 | In-app + email first; SMS behind an interface (mock in development) | 2026-12-02 | Assumed in build prompts |
| X-08 | Sensitive edits after approval | The hall stays `APPROVED` and public with its current values; the edit is stored as `pendingChanges` until the admin approves or rejects it (SPEC 4.1), rather than sending the whole hall back to `UNDER_REVIEW` | 2026-12-03 | Owner |
| X-09 | Onboarding limits | 3–20 photos per hall, photo ≤ 5 MB, document ≤ 10 MB (PDF, JPEG, PNG, WebP); commercial registration and licence required; cities, areas and facilities are admin-managed lists in `Setting` | 2026-12-03 | Owner (required documents) |
| X-10 | Nights priced as "weekend" | Thursday and Friday (`weekendDays` setting, admin can change) | 2026-12-03 | Owner |
| X-11 | Season dates | None by default; the admin adds date ranges in the `seasons` setting (settings UI in Phase 6) | 2026-12-03 | Owner |
| X-12 | Missing day-type prices | SEASON falls back to WEEKEND then WEEKDAY; WEEKEND falls back to WEEKDAY; a weekday with no price is not offered | 2026-12-03 | Owner |
| X-13 | Package price | Added on top of the hall price: total = hall price for the period + package + services, itemised in the summary | 2026-12-03 | Owner |
| X-14 | Bank-transfer deposits (C-08) | Gateway only in Phase 4; receipt upload + admin verification come with the admin finance screens (Phase 6) | 2026-12-03 | Owner |
| X-15 | Unpaid holds per customer | At most 3 open requests awaiting payment (`maxUnpaidHoldsPerCustomer` setting) | 2026-12-03 | Owner |
| X-16 | Earliest bookable date | Today onwards (up to `calendarMonthsAhead`), no minimum lead time | 2026-12-03 | Owner |
| X-17 | Commission base | Commission % (default 10%) of the **booking total**, taken out of the deposit the platform holds; hall payout = retained deposit − commission. Capped at the retained deposit (only reached if the deposit % is set below the commission %). On a customer cancellation the event does not happen, so commission = % of the retained deposit only. Full refunds (rejection, expiry, hall/platform cancellation) carry no commission | 2026-12-03 | Owner (base = total); cap and cancellation rule assumed |
| X-18 | Balance paid at the hall (H-10) | Record only: `balancePaidAt` + AuditLog `BALANCE_RECORDED`; no `Transaction`, because the money never passes through the platform. Recorded once, no undo in the dashboard | 2026-12-03 | Owner |
| X-19 | Staff accounts (H-14) | Invited by mobile number, sign in with OTP. A number that already belongs to a customer/manager/admin is refused (one role per account) | 2026-12-03 | Owner |
| X-20 | Report definitions (H-12) | Occupancy = days with a confirmed/completed booking ÷ calendar days, per hall; value = total of confirmed/completed bookings by event month. Excel export as CSV (UTF-8), PDF via the browser's print dialog | 2026-12-03 | Owner |
| X-21 | Packages and services | Switched off, never deleted (past bookings point at them); edits go live at once like prices | 2026-12-03 | Owner |
| X-22 | Bank-transfer receipts | While a receipt waits for review the hold is frozen (no expiry, no gateway payment, no cancellation). A rejected receipt keeps the original payment deadline | 2026-12-03 | Owner |
| X-23 | Refunds of bank deposits | Queued as pending and sent by hand by the admin (bank reference in the audit log). The hall payout waits until they are sent | 2026-12-03 | Owner |
| X-24 | Payout release | One commission + payout release per booking. A refund after an `ON_CONFIRMATION` payout is absorbed by the platform and shown as overpaid | 2026-12-03 | Owner |
| X-25 | Hall bank account (IBAN) | Set by the hall manager but used only after the site admin approves it. Until then the previously approved account stays in use (or payouts are held if there is none). Every request, approval, rejection and withdrawal is audited (IBAN masked), and admins are notified of each request | 2026-12-03 | Owner |
| X-26 | Disputes | Opened by the customer or the manager on paid bookings, one open per booking; admin resolves with no action, refund from held money, cancellation (100%) or confirmation for the hall | 2026-12-03 | Owner |
| X-27 | Suspensions | Admins cannot suspend other admins or themselves; a suspended user's halls and bookings are untouched | 2026-12-03 | Owner |
| X-28 | Currency and places | Currency choices limited to 2-decimal currencies, changing it does not convert prices; a city or area used by a hall cannot be removed | 2026-12-03 | Owner |
| X-29 | Content (A-09) | Simple version: home banner text, FAQ, terms, privacy and featured halls | 2026-12-03 | Owner |
| X-30 | Notification channels and preferences (C-16) | In-app always on. Email and SMS each a per-user on/off switch (both on by default), no per-event choice. Email for every event; SMS only for urgent events (booking created/confirmed/rejected/expired/cancelled, deadline and event reminders, balance due, refunds to the customer, payouts, hall decisions, staff invitation, account suspension) to keep SMS costs down | 2026-12-03 | Owner |
| X-31 | Reminder timing (S-04) | Matrix defaults as admin settings: payment 6h before the deadline; hall confirmation 24h and 6h before; event 7 and 1 days before (customer) and 1 day before (hall); unpaid balance 3 days before the event (customer and manager). One reminder per threshold; if the job runs late only the nearest one is sent | 2026-12-03 | Owner |
| X-32 | Hall staff notifications | Staff of a hall get new requests, expiries, cancellations (without amounts) and event reminders; never deposits, payouts, balances or confirmation requests (confirming is the manager's) | 2026-12-03 | Owner |
| X-33 | Announcements (A-11) | Audiences: everyone, customers, or halls (managers + staff); active accounts only. In-app always; email / SMS only if the admin ticks them and the user allows them. Audited; no scheduling or editing after sending | 2026-12-03 | Owner |
| X-34 | Delivery | Outbox in the same DB transaction as the event, sent right after the request and by a cron job; 4 retries (1, 5, 15, 60 min) then marked failed and shown to the admin. Suspended users still receive notifications about their account and bookings | 2026-12-03 | Owner |
| X-35 | Reviews (C-12, H-11, A-08) | One review per completed booking, within 90 days of the event (`reviewWindowDays`), with stars overall plus cleanliness, service, value and location; optional comment and up to 4 photos (`reviewMaxPhotos`). No edits after sending. Shown with the reviewer's first name only. The hall replies once; the hall can report a review, which stays visible until the admin hides it, restores it or dismisses the report (audited). Hall rating = average of public reviews | 2026-12-03 | Owner |
| X-36 | Review photos and hall photos | Review photos are private files served through an authorised route (public while the review is public). The admin can hide or show a hall photo (audited, manager notified); the manager sees it marked "hidden by admin" | 2026-12-03 | Owner |
| X-37 | Booking chat (C-14) | One thread per booking between the customer and the hall (manager and staff with booking access); the admin can read but not write. Open from the request until 30 days after the event (`chatDaysAfterEvent`), at most 30 messages per hour per user (`chatMaxMessagesPerHour`). Phone numbers and emails are masked until the booking is confirmed (privacy rule) | 2026-12-03 | Owner |
| X-38 | Date change (C-15) | Customer asks at least 30 days before the event (`rescheduleMinDaysBefore`), once per booking (`rescheduleMaxPerBooking`), same hall, same price and deposit. The new slot is held until the hall answers within 48h (`rescheduleResponseHours`), otherwise the request expires. A declined or withdrawn request does not use up the free change | 2026-12-03 | Owner |
| X-39 | Booking confirmation and receipt (C-13) | A printable page; the PDF is produced with the browser's "Save as PDF", like the reports (X-20) | 2026-12-03 | Owner |
| X-40 | Map | Leaflet with OpenStreetMap tiles (`NEXT_PUBLIC_MAP_TILE_URL` to change provider); the manager places the pin by clicking or typing coordinates | 2026-12-03 | Owner |
| X-41 | Compare (C-11) | Up to 3 halls, chosen from any hall card and kept in the browser and the link (`/compare?halls=…`), open to visitors; favourites need a customer account | 2026-12-03 | Owner |
| X-42 | Closing an account (Phase 9) | Customers close their own account from the profile after typing «احذف حسابي». Allowed only with no running booking or open dispute. Name, email, phone, password, preferences, favourites and notifications are removed; bookings, payments, reviews (shown as «حساب محذوف») and the audit trail are kept for the money trail. Hall managers and staff are closed by support | 2026-12-03 | Assumed (Phase 9), awaiting owner |
| X-43 | Personal data export (Phase 9) | Any active user downloads one JSON file of their own data from the profile (5 per hour) | 2026-12-03 | Assumed (Phase 9), awaiting owner |
| X-44 | Rate limits (Phase 9) | Per 15 min: 10 password sign-ins per email / phone, 50 sign-ins per IP; per hour: 20 OTP requests and 10 sign-ups per IP (OTP per phone stays in Settings). Kept in code (`src/lib/security/rate-limits.ts`), not in Settings, as abuse controls rather than business rules | 2026-12-03 | Assumed (Phase 9), awaiting owner |
| X-45 | Hosting (D-13, default only) | Documented default: one VPS with Docker Compose (app, PostgreSQL, scheduler, daily backups) behind Caddy for HTTPS, because uploaded files live on local disk until an S3-compatible storage provider is added (D-12). Managed hosting is documented as an option. Nothing is deployed until the owner chooses | 2026-12-03 | Assumed (Phase 9), awaiting owner |
| X-46 | Error tracking (Phase 9) | Structured JSON logs; unhandled errors are also POSTed to `ERROR_WEBHOOK_URL` when set. A full SDK (for example Sentry) can be added later in `src/server/observability/errors.ts` | 2026-12-03 | Assumed (Phase 9), awaiting owner |
