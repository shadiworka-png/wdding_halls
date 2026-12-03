# CLAUDE.md — Munasaba (مناسبة)

Read this file and `docs/SPEC.md` at the start of every session. `docs/DECISIONS.md` lists what is still undecided; treat those items as config values, never hard-code them.

## Product summary

Munasaba ("occasion") is an Arabic-language, right-to-left (RTL) web platform for booking wedding halls. Customers find, compare and book halls; hall managers run their venues; a central site admin vets halls and holds all deposits.

Three account types plus visitors:

- **Visitor**: browses halls, prices and calendars. Must sign up to book.
- **Customer**: browses and filters halls (capacity, price, city/area, date, period, hall type), sees a per-hall availability calendar, requests a booking, pays a deposit to the **platform** (not the hall), tracks status, cancels under policy, reviews halls after the event.
- **Hall Manager**: applies to list a hall (details, photos, documents) and waits for admin approval; is the **only** role that can edit hall data; manages pricing, packages, add-on services and the calendar (block dates); confirms or rejects bookings within 48h; tracks bookings and finances; can invite staff (`HALL_STAFF`) with limited rights (no finances).
- **Site Admin**: approves / rejects / requests changes on hall applications; can suspend or hide halls and users but **never edits hall content**; receives and holds all deposits; releases payouts (minus commission) and refunds; manages settings, disputes, review moderation, content and reports.
- **Notifications** for every role (in-app, email, SMS) on every booking, payment and approval event.

## Core business rules

These are the rules most likely to be broken by accident. Every one needs tests.

- **One confirmed booking per hall + date + period.** Periods: `MORNING`, `EVENING`, `FULL_DAY`. `FULL_DAY` conflicts with both `MORNING` and `EVENING` on the same date.
- **Slot states:** `AVAILABLE`, `PENDING`, `BOOKED`, `CLOSED`.
- **Booking statuses:** `AWAITING_PAYMENT` → `AWAITING_HALL_CONFIRMATION` → `CONFIRMED` → `COMPLETED`; or terminal `EXPIRED` / `REJECTED` / `CANCELLED`. No other transitions are allowed; implement as an explicit state machine.
- **Payment timeout:** an unpaid request holds the slot (`PENDING`) for 24h, then becomes `EXPIRED` and the slot is freed.
- **Confirmation timeout:** the hall must confirm within 48h of payment, otherwise the booking is auto-`REJECTED` with a full refund.
- **Rejection by hall:** full refund, and the customer is shown similar available halls.
- **Deposit** = admin-set % of the booking total (default 25%), paid to and held by the platform. The remaining balance is paid to the hall before the event.
- **Commission** = admin-set % (default 10%) of the **booking total**, deducted from the deposit before the hall's payout and capped at the retained deposit; on a customer cancellation it is the % of the retained deposit only (DECISIONS X-17).
- **Payout timing** = admin setting `ON_CONFIRMATION` or `AFTER_EVENT` (default `AFTER_EVENT`).
- **Cancellation by customer:** ≥30 days before the event → 100% of deposit; 15–29 days → 50%; <15 days → 0%. **Cancellation by hall or platform:** 100%. Show the refund amount before the customer confirms a cancellation.
- **Atomic booking:** two customers can never both succeed for the same slot. Use a DB transaction plus a unique constraint on the active slot, and re-check availability at payment time.
- **Money trail:** every money movement is a `Transaction` row (`DEPOSIT`, `REFUND`, `PAYOUT`, `COMMISSION`). Amounts are integers in minor units (halalas), never floats.
- **Audit:** every admin and financial action is written to an append-only `AuditLog` (no update, no delete).
- **Re-approval:** hall edits to sensitive fields (name, location, capacity, legal documents) go back to admin review; edits to photos, prices and descriptions go live at once but can be moderated.
- **Privacy:** a customer's phone number is shown to a hall only after the booking is confirmed.
- **Reviews:** only a customer with a `COMPLETED` booking can review, once per booking; the hall can reply once; admin can hide.

All percentages, timeouts and refund tiers live in the `Setting` table, not in code. The defaults above are the seed values.

## Tech stack (keep unless the owner says otherwise)

- Next.js 15 (App Router) + TypeScript (`strict`)
- Tailwind CSS with RTL, shadcn/ui
- PostgreSQL + Prisma; Docker Compose for local Postgres
- Auth.js (credentials: email + password, and phone + OTP)
- Zod for validation, React Hook Form for forms, TanStack Query where useful
- Vitest (unit), Playwright (E2E)
- Payment, SMS and email providers sit behind interfaces (`PaymentProvider`, `SmsProvider`, `EmailProvider`) with **mock** implementations for development. Real providers are plugged in later.
- Currency, country, payment gateway and SMS provider are config values. Default currency: `SAR`.

## UI rules

- `<html lang="ar" dir="rtl">`. Arabic UI text only, kept in a messages file (i18n-ready so English can be added later). No hard-coded UI strings in components.
- Font: IBM Plex Sans Arabic or Tajawal via `next/font`.
- Use logical CSS only (`ms-`/`me-`, `ps-`/`pe-`, `start`/`end`). Never `left`/`right` (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`).
- Professional, elegant, wedding-appropriate look: one primary accent colour, neutrals, generous whitespace, large photos, mobile-first.
- Status is never shown by colour alone: always a text label (for example متاح / قيد الانتظار / محجوز / مغلق).
- WCAG 2.1 AA: contrast, keyboard use, labelled inputs, visible focus.
- Dates show Gregorian with Hijri underneath where relevant (calendar, booking summary).
- Money is formatted with the configured currency (default ر.س).

## Engineering rules

- Role-based authorization is checked on the **server** for every action and route, not only in the UI. A hall manager can touch only their own halls.
- Validate every input with Zod on the server (server actions and route handlers).
- Write tests for business rules: booking state machine, refund calculation, availability and slot conflicts, deposit/commission maths, timeouts.
- Small, focused commits with clear messages (Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- Never commit secrets. Keep `.env.example` up to date; real values go in `.env` (git-ignored).
- The repository is **public**: no real personal data, keys or documents in seeds or fixtures.
- At the end of each phase: run lint, type-check and tests, fix failures, tick the phase below, then summarize what was built and how to try it.

## Phases

Tick a phase only when its code is merged, tested and summarized.

- [x] Phase 0 — Project context and spec (this file, `docs/SPEC.md`, `docs/DECISIONS.md`)
- [x] Phase 1 — Foundation & auth
- [x] Phase 2 — Hall onboarding & approval
- [x] Phase 3 — Hall pages, search & calendar
- [x] Phase 4 — Booking & deposit
- [x] Phase 5 — Hall manager dashboard
- [x] Phase 6 — Site admin dashboard
- [ ] Phase 7 — Notifications
- [ ] Phase 8 — Reviews, favourites & extras
- [ ] Phase 9 — Hardening & launch

## Key documents

- `docs/SPEC.md` — full requirements (roles, permissions, C-/H-/A- requirements, workflows, notifications, data model, non-functional).
- `docs/DECISIONS.md` — open and assumed decisions; update it when the owner decides something.
