# Decisions

Status of product and technical decisions for Munasaba. When the owner decides an open item, move it to "Decided", note the date, and update `Setting` seeds / config accordingly. Until then the **working assumption** is what the code uses, always as a config value, never hard-coded.

## Open decisions

| # | Decision | Options | Working assumption | Affects |
|---|---|---|---|---|
| D-01 | Launch country and currency | Saudi Arabia (SAR), UAE (AED), Jordan (JOD), Egypt (EGP), Palestine (ILS/JOD), other | Currency `SAR` for demo data; `country` and `currency` are settings | Payment gateway, SMS provider, legal/privacy rules, VAT, phone format |
| D-02 | Revenue model | Commission per booking; monthly hall subscription; both | Commission per booking, admin-set, default **10%** | Payout maths, hall onboarding terms |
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
| D-14 | Package price | Added on top of the hall price vs replaces it (package includes the hall) | **Added on top**: total = hall price for the period + package + services. The summary itemises each line | Booking total, deposit |
| D-15 | Bank-transfer deposits (C-08) | Offer in v1 vs gateway only | **Gateway only in Phase 4**; receipt upload + admin verification lands with the admin finance screens (Phase 6) | Payment options |
| D-16 | Unpaid holds per customer | Unlimited vs a cap | Cap of **3** open requests awaiting payment (`maxUnpaidHoldsPerCustomer`), so one account cannot block many dates | Abuse protection |
| D-17 | Earliest bookable date | Today vs a minimum lead time | **Today** onwards (up to `calendarMonthsAhead`); the 48h confirmation window may run past a very near event date | Booking form |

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
