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

| Role | Sign in with | Lands on |
|---|---|---|
| Site admin | `admin@munasaba.test` | `/admin` |
| Hall manager | `manager1@munasaba.test` … `manager3@munasaba.test` | `/hall-dashboard` |
| Customer | `customer1@munasaba.test` … `customer3@munasaba.test` | `/account` |
| Customer (phone only) | `+966500000204`, `+966500000205` via OTP | `/account` |

Phone OTP uses a **mock SMS provider**: the 6-digit code is printed in the terminal running `npm run dev` (`[mock-sms] …`).

Admins exist only through the seed; sign-up offers Customer (phone + OTP or email + password) and Hall owner.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint (also bans physical `ml-`/`mr-`/`left-`/`text-right`… classes) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:db` | Unit + DB integration tests (needs the database) |
| `npm run test:e2e` | Playwright against a production build (`npm run build` first, DB seeded). Run `npx playwright install chromium` once. |
| `npm run db:seed` / `db:reset` | Seed / reset the database |

## Project layout

```
prisma/              schema, migrations (incl. hand-written slot constraints), seed
src/app/             routes: /, /halls, /sign-in, /sign-up, /profile, /account, /hall-dashboard, /admin
src/components/ui/   design system (Button, Input, Select, Card, Badge, Dialog, Toast, Table, EmptyState, Skeleton, Tabs)
src/messages/ar.ts   every UI string (i18n-ready)
src/server/auth/     Auth.js config, requireRole(), OTP service, server actions
src/server/providers SmsProvider / EmailProvider / PaymentProvider interfaces + mocks
src/server/settings  Setting defaults (seed values) and getSettings()
src/middleware.ts    route protection by role
```

## Booking integrity

The init migration adds, beyond the Prisma schema:

- a partial unique index: one active booking (`AWAITING_PAYMENT`, `AWAITING_HALL_CONFIRMATION`, `CONFIRMED`) per hall + date + period;
- an exclusion constraint (`btree_gist`) so a `FULL_DAY` booking conflicts with `MORNING` and `EVENING` on the same date;
- CHECK constraints on amounts and capacity.

`tests/db/booking-slot-constraint.test.ts` proves them, including concurrent inserts.
