# Security — Munasaba

How the platform meets SPEC §8 (Security, Privacy, Auditability), checked against the OWASP Top 10 (2021). Every item names the code or test that enforces it.

## OWASP Top 10

| # | Risk | What protects Munasaba | Proof |
|---|---|---|---|
| A01 | Broken access control | Middleware guards `/admin`, `/hall-dashboard`, `/account`, `/profile` by role (`src/server/auth/roles.ts`). Every page, server action and route handler calls `requireRole()` / `getCurrentUser()` again on the server, reading the user fresh from the DB (suspended or closed accounts are refused at once). Services re-check ownership: a manager touches only their own halls, staff only what their link allows, admins never edit hall content. Private files (documents, receipts, hidden review photos) answer 404 to anyone without rights. | `tests/db/authorization.test.ts` calls **every** server action and protected route as signed-out, customer, manager, staff, admin, suspended and closed users; a new action without a matrix row fails the suite. Ownership rules: `tests/db/*` per phase. |
| A02 | Cryptographic failures | Passwords hashed with bcrypt (cost 12). OTP codes stored as HMAC hashes. Sessions are signed JWT cookies (`AUTH_SECRET`). HTTPS enforced by the proxy, HSTS header for two years. Money is integers (halalas). No card data ever touches the platform (gateway-hosted checkout). | `src/server/auth/password.ts`, `src/server/auth/otp.ts`, `src/lib/security/headers.ts` |
| A03 | Injection | All DB access through Prisma (parameterised). The few raw SQL statements use tagged templates (parameters) or fixed text. Every input validated with Zod on the server. Email bodies are HTML-escaped. Chat hides phone numbers and links before confirmation. | `src/lib/validation/*`, `src/lib/notifications/render.test.ts` |
| A04 | Insecure design | Booking state machine with an explicit transition table; one active booking per slot enforced by a partial unique index and an exclusion constraint; payment re-checks availability; refunds computed by pure, tested functions. | `src/lib/bookings/*.test.ts`, `tests/db/booking-slot-constraint.test.ts` |
| A05 | Security misconfiguration | Security headers on every response: Content-Security-Policy (`object-src 'none'`, `frame-ancestors 'self'`, `form-action 'self'`, `base-uri 'self'`), HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (camera / microphone off), `X-Powered-By` removed. Production image runs as a non-root user. | `src/lib/security/headers.test.ts`, `tests/e2e/launch.spec.ts` |
| A06 | Vulnerable components | Locked dependencies (`package-lock.json`), `npm ci` in CI. Run `npm audit` before each release (launch checklist). | `.github/workflows/ci.yml` |
| A07 | Identification and authentication failures | Rate limits stored in the DB (shared by all instances): password sign-in 10 per email/phone and 50 per IP per 15 min; OTP 20 requests per IP per hour plus per-phone limits from Settings (resend wait, max per hour, max attempts, expiry); sign-up 10 per IP per hour. Limits apply inside Auth.js `authorize()` too, so the Auth.js callback URL cannot bypass them. Unknown users take the same time as wrong passwords. | `src/lib/security/rate-limits.ts`, `tests/db/hardening.test.ts` |
| A08 | Software and data integrity failures | `AuditLog` is append-only **in the database**: a trigger rejects UPDATE, DELETE and TRUNCATE. Each row records actor and IP. Transactions are never edited except their status. Payment webhooks are signature-checked by the provider. | `prisma/migrations/20261204090000_hardening`, `tests/db/hardening.test.ts` |
| A09 | Logging and monitoring failures | Structured JSON logs with secrets redacted (passwords, tokens, OTP, IBAN); every unhandled error goes through `onRequestError` to the log and to `ERROR_WEBHOOK_URL` if set; every scheduled job run is logged with its counts; `/api/health` for uptime checks. | `src/lib/observability/log-format.test.ts`, `src/instrumentation.ts` |
| A10 | Server-side request forgery | The server fetches only fixed URLs it is configured with (error webhook, providers). No user-supplied URL is fetched. Image optimisation is limited to the configured remote hosts. | `next.config.ts` |

## CSRF

- **Server actions** (all form submissions): Next.js accepts them only as `POST` with an `Origin` header that matches the host, and the action id cannot be forged cross-site.
- **Auth.js** routes use their own double-submit CSRF token.
- **Route handlers that change state** are not cookie-authenticated: the scheduled jobs need `Authorization: Bearer $CRON_SECRET`, and the payment webhook needs the gateway signature. All other route handlers are read-only `GET`s.
- Session cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` on HTTPS.

## File uploads

Hall photos, legal documents, bank receipts and review photos are checked **by content** (magic bytes), not by the browser's MIME type or file name, against an allow-list (JPEG, PNG, WebP; PDF for documents and receipts) and a per-kind size limit from Settings. Storage keys are generated by the server and validated against path traversal. Public photos are served with `nosniff` and immutable caching; private files with `no-store` and only after an access check. (`src/lib/files.ts`, `src/lib/files.test.ts`)

## Secrets

- No secret is read in client code: only `NEXT_PUBLIC_MAP_TILE_URL` is exposed to the browser, by design.
- `.env` is git-ignored; `.env.example` and `deploy/env.production.example` list every variable with placeholders.
- The seed and fixtures use fictional `.test` accounts only (the repository is public).
- `RATE_LIMITS_DISABLED=true` exists only for the automated E2E suite. Never set it on a public deployment.

## Privacy

- A customer's phone and email are shown to a hall only after the booking is confirmed; chat masks them before that.
- Every user can download their data as JSON (`/profile#privacy`, `GET /api/me/export`, 5 per hour).
- A customer can close their account (`/profile#privacy`). Personal data is removed; bookings, payments and reviews are kept without it for the money trail (DECISIONS X-42). The audit log records that it happened, not the removed data.
- Terms and privacy pages are linked on the sign-up page. Their text is managed by the admin under **المحتوى** and must be reviewed by a lawyer for the launch country (launch checklist).

## Database role (recommended)

The audit trigger stops the application from rewriting history. A database **owner** or superuser can still drop triggers, so in production run migrations with the owner role and the app with a separate role that has only `SELECT, INSERT, UPDATE, DELETE` on the tables (see docs/DEPLOYMENT.md).

## Reporting a vulnerability

Email the platform owner privately (address to be set before launch). Do not open a public issue.
