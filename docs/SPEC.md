# Munasaba (مناسبة) — Product Specification

Version 1.0 · 2026-12-02 · Source of truth for all build phases. Business rules summarized in `CLAUDE.md`; open items in `docs/DECISIONS.md`.

Items marked **[Added]** were proposed by Claude to make the product complete, not requested by the owner. They are in scope unless the owner drops them.

---

## 1. Overview

Munasaba is an Arabic-language, right-to-left web platform where customers find, compare and book wedding halls, hall owners manage their venues, bookings and earnings, and a central site administration vets halls and holds booking deposits.

**Problem.** Families book wedding halls by phone, word of mouth and site visits. Availability is unclear, prices are hard to compare, and deposits are paid with no guarantee. Hall owners track bookings in notebooks or spreadsheets, which leads to double bookings and disputes.

**Solution.** One trusted marketplace with verified halls, a live availability calendar per hall, transparent pricing, a deposit held by the platform, and a clear confirm-or-reject flow owned by the hall.

### 1.1 Goals

1. A customer finds an available hall that fits their date, guest count, budget and area in under 5 minutes.
2. No double bookings: one source of truth for each hall's calendar.
3. Both sides are protected financially: the platform holds the deposit until the hall confirms.
4. Hall managers get a simple dashboard for bookings, calendar and finances.
5. The site admin has full control over which halls are listed and how money flows.

### 1.2 Scope of version 1

- Responsive website (desktop, tablet, mobile), Arabic only, fully RTL, i18n-ready for English later.
- Account types: Customer, Hall Manager (plus Hall Staff), Site Admin; anonymous Visitors.
- Hall listing and approval, search and filters, availability calendar, booking requests, deposit payment, confirmation, cancellation and refunds, payouts, notifications, reviews, dashboards and reports.

### 1.3 Out of scope for v1

Native mobile apps, English UI, WhatsApp/push notifications, non-wedding venue types (chalets, gardens, hotel ballrooms), real payment gateway and SMS provider (mocks until decided, see `DECISIONS.md`).

---

## 2. Roles and permissions

Only the Hall Manager can edit a hall's data. The Site Admin can approve, suspend or hide a hall but never changes its content.

| Role | Code | Who | Main responsibilities |
|---|---|---|---|
| Visitor [Added] | — | Anyone not signed in | Browse halls, calendars and prices. Must sign up to book. |
| Customer | `CUSTOMER` | Couples, families, event planners | Search and filter halls, check availability, request a booking, pay the deposit, track and cancel bookings, review halls. |
| Hall Manager | `HALL_MANAGER` | Owner or manager of a hall | Apply to list a hall; manage profile, photos, prices, packages, services and calendar; confirm or reject bookings; follow payments and reports. |
| Hall Staff [Added] | `HALL_STAFF` | Receptionist etc., invited by a manager | View bookings and calendar of assigned halls; block dates if granted. No finances, no hall editing. |
| Site Admin | `ADMIN` | Munasaba operations team | Approve hall applications; hold deposits; release payouts and refunds; manage users, content, disputes, settings. |

### 2.1 Permissions matrix

| Action | Visitor | Customer | Hall Staff | Hall Manager | Site Admin |
|---|---|---|---|---|---|
| Browse approved halls, prices, calendars | Yes | Yes | Yes | Yes | Yes (incl. hidden) |
| Request a booking and pay deposit | No | Yes | No | No | No |
| Cancel a booking | No | Own | No | Own hall (100% refund) | Any (100% refund) |
| Create / edit hall data, photos, prices, packages | No | No | No | Own halls only | **No** (hide / suspend only) |
| Block / unblock dates | No | No | If granted, assigned halls | Own halls | No |
| Confirm or reject a booking | No | No | No | Own halls | Override in disputes [Added] |
| Approve / reject / request changes on a hall | No | No | No | No | Yes |
| Suspend / hide / reactivate halls and users | No | No | No | No | Yes |
| Receive deposits, release payouts, issue refunds | No | No | No | No | Yes |
| Record balance paid at hall | No | No | No | Own halls | Yes |
| Write a review | No | After a completed booking [Added] | No | Reply only [Added] | Moderate (hide) |
| View finances | No | Own payments | No | Own halls | Whole platform |
| View reports | No | Own bookings | No | Own halls | Whole platform |
| Manage users and settings | No | Own profile | Own profile | Own profile and staff [Added] | All |
| View audit log | No | No | No | No | Yes |

Every row is enforced on the server. UI hiding is a convenience, not a control.

---

## 3. Functional requirements

IDs trace each feature into design, code and tests. Phase = the build phase that delivers it (see `CLAUDE.md`).

### 3.1 Customer (C-xx)

| ID | Requirement | Phase |
|---|---|---|
| C-01 | Sign up and sign in with mobile number + OTP, or email + password. [Added] | 1 |
| C-02 | Browse approved halls as cards: cover photo, name, city/area, capacity, starting price, rating. | 3 |
| C-03 | Filter halls by capacity (guests), price range, city and area, date, period (morning, evening, full day), hall type (men, women, mixed, outdoor) [Added], services [Added] and rating [Added]. | 3 |
| C-04 | Sort results by price, rating, capacity or newest. [Added] | 3 |
| C-05 | Hall page: photo gallery, description, capacity, prices, packages, services, location map, policies, reviews and availability calendar. | 3 |
| C-06 | Monthly calendar per hall (week view on mobile) with each day and period marked Available, Pending, Booked or Closed, by label and colour. | 3 |
| C-07 | Request a booking: date, period, guest count, package and extra services, with an itemised price summary (total, deposit, remaining balance). | 4 |
| C-08 | Pay the deposit to Munasaba through the online payment provider, or upload a bank-transfer receipt for admin review. | 4 |
| C-09 | Track each booking's status: Awaiting payment, Awaiting hall confirmation, Confirmed, Rejected, Expired, Cancelled, Completed. | 4 |
| C-10 | Cancel a booking under the cancellation policy, seeing the refund amount before confirming. [Added] | 4 |
| C-11 | Save halls to favourites and compare up to 3 halls side by side. [Added] | 8 |
| C-12 | Rate and review a hall after the event (completed booking only). [Added] | 8 |
| C-13 | Download booking confirmation and payment receipt as PDF. [Added] | 8 |
| C-14 | Message the hall about a booking (in-platform chat). [Added] | 8 |
| C-15 | Request a one-time free reschedule ≥30 days ahead, subject to hall approval. [Added] | 8 |
| C-16 | Manage profile and notification channel preferences. [Added] | 7 |

### 3.2 Hall Manager (H-xx)

| ID | Requirement | Phase |
|---|---|---|
| H-01 | Submit a hall application: owner details, hall name, city/area, map location, capacity range, hall type, prices, photos, commercial registration and licence documents. | 2 |
| H-02 | See application status (Draft, Under review, Needs changes, Approved, Rejected) and fix and resubmit when changes are requested. [Added] | 2 |
| H-03 | Edit hall profile, photos, description, capacity, prices and policies. Only the Hall Manager can do this. Sensitive fields trigger re-approval (see 4.1). | 2 |
| H-04 | Define pricing per period and per day type (weekday, weekend, season/holiday). [Added] | 2 |
| H-05 | Create packages (e.g. Basic, Gold, Royal) and optional add-on services (catering per guest, decoration, photography, sound and lighting, extra hours, zaffa band). [Added] | 2 |
| H-06 | Manage the calendar: block / unblock dates and periods for maintenance or offline bookings. | 5 |
| H-07 | Receive booking requests and confirm or reject each within the deadline (default 48h), with a required reason for rejection. | 5 |
| H-08 | View bookings in list and calendar views, filtered by status and date. | 5 |
| H-09 | Track finances: deposits held by Munasaba, commission, payouts received, remaining balance due per booking. | 5 |
| H-10 | Record the remaining balance paid directly by the customer at the hall. [Added] | 5 |
| H-11 | Reply once publicly to each customer review. [Added] | 8 |
| H-12 | Reports: occupancy rate, revenue per month, top packages, cancellations; export to Excel or PDF. [Added] | 5 |
| H-13 | Manage more than one hall from a single account. [Added] | 2 |
| H-14 | Invite staff with limited rights (view bookings/calendar, optionally block dates; no finances). [Added] | 5 |
| H-15 | Cancel a confirmed booking (customer receives 100% refund; affects hall standing). [Added] | 5 |

### 3.3 Site Admin (A-xx)

| ID | Requirement | Phase |
|---|---|---|
| A-01 | Review hall applications and documents; approve, reject or request changes with a note. | 2 |
| A-02 | Suspend, hide or reactivate any hall or user account. Cannot edit hall content. | 2 / 6 |
| A-03 | Receive all deposits into the platform account; see each deposit's booking and status. Verify bank-transfer receipts. | 4 / 6 |
| A-04 | Release payouts to halls (on confirmation or after the event, per settings) minus commission. [Added] | 6 |
| A-05 | Issue full or partial refunds per the cancellation policy. [Added] | 6 |
| A-06 | Platform settings: commission %, deposit %, payment and confirmation timeouts, cancellation tiers, payout timing, currency, cities and areas list. [Added] | 6 |
| A-07 | Handle disputes between customers and halls, including overriding a booking decision. [Added] | 6 |
| A-08 | Moderate reviews and hall photos. [Added] | 8 |
| A-09 | Manage site content: home banners, featured halls, FAQ, terms and privacy pages. [Added] | 6 |
| A-10 | Platform dashboard and reports: bookings, revenue, commission, refunds, top halls and areas, new users, open disputes. | 6 |
| A-11 | Send announcements to all users or one group. [Added] | 7 |
| A-12 | View the append-only audit log of every admin and financial action. [Added] | 6 |

### 3.4 Platform / system (S-xx) [Added]

| ID | Requirement | Phase |
|---|---|---|
| S-01 | Scheduled job: expire unpaid bookings after the payment timeout and free the slot. | 4 |
| S-02 | Scheduled job: auto-reject bookings not confirmed within the confirmation timeout and refund in full. | 4 |
| S-03 | Scheduled job: mark confirmed bookings `COMPLETED` after the event date; trigger after-event payouts and review requests. | 4 / 8 |
| S-04 | Scheduled job: send deadline and event reminders (see notifications matrix). | 7 |
| S-05 | Every money movement creates a `Transaction`; every admin/financial action creates an `AuditLog` row. | 4 / 6 |

---

## 4. Key workflows

### 4.1 Hall onboarding and approval

A hall appears to customers only after admin approval.

1. Hall Manager signs up and fills in the hall application (H-01); it may be saved as `DRAFT`.
2. On submit the hall becomes `UNDER_REVIEW`; the admin is notified.
3. Admin reviews documents and details; may contact the owner or schedule a site visit [Added].
4. Admin approves, rejects with a reason, or sets `NEEDS_CHANGES` with a note. Manager is notified.
5. On `NEEDS_CHANGES` the manager edits and resubmits → back to `UNDER_REVIEW`.
6. On approval the hall is `APPROVED`, its calendar opens, and it appears in search.

Hall status machine: `DRAFT → UNDER_REVIEW → APPROVED | REJECTED | NEEDS_CHANGES`; `NEEDS_CHANGES → UNDER_REVIEW`; `APPROVED ↔ SUSPENDED` (admin); `APPROVED ↔ HIDDEN` (admin). Only `APPROVED` halls are public.

[Added] Later edits to sensitive fields (name, location, capacity, legal documents) create a pending change for admin re-approval while the current approved version stays live. Edits to photos, prices and descriptions go live at once and can be moderated.

### 4.2 Booking and deposit

```
Customer requests slot ──► AWAITING_PAYMENT (slot PENDING, expires in 24h)
        │ pays deposit                          │ 24h, unpaid
        ▼                                       ▼
AWAITING_HALL_CONFIRMATION (48h)             EXPIRED (slot AVAILABLE)
   │ hall confirms     │ hall rejects / 48h no answer
   ▼                   ▼
CONFIRMED          REJECTED (100% refund, slot AVAILABLE, similar halls suggested)
(slot BOOKED)
   │ event date passes            │ cancelled (customer / hall / platform)
   ▼                              ▼
COMPLETED (payout if AFTER_EVENT) CANCELLED (refund per policy, slot AVAILABLE)
```

Allowed transitions (anything else is rejected by the server):

| From | To | Trigger |
|---|---|---|
| — | `AWAITING_PAYMENT` | Customer creates request (slot must be free) |
| `AWAITING_PAYMENT` | `AWAITING_HALL_CONFIRMATION` | Deposit paid (or bank receipt verified by admin) |
| `AWAITING_PAYMENT` | `EXPIRED` | Payment timeout (24h) |
| `AWAITING_PAYMENT` | `CANCELLED` | Customer cancels before paying (no money moved) |
| `AWAITING_HALL_CONFIRMATION` | `CONFIRMED` | Hall confirms |
| `AWAITING_HALL_CONFIRMATION` | `REJECTED` | Hall rejects with reason, or confirmation timeout (48h) |
| `AWAITING_HALL_CONFIRMATION` | `CANCELLED` | Customer cancels (100% refund: not yet confirmed) |
| `CONFIRMED` | `CANCELLED` | Customer (policy tiers), hall or platform (100%) |
| `CONFIRMED` | `COMPLETED` | Event date has passed |

Business rules:

- A hall + date + period holds at most one **active** booking (active = `AWAITING_PAYMENT`, `AWAITING_HALL_CONFIRMATION`, `CONFIRMED`). `FULL_DAY` conflicts with `MORNING` and `EVENING` on the same date. Enforced by a DB transaction + unique constraint on the slot, and re-checked at payment.
- Deposit = `round(total × deposit%)`, default 25%. Amounts in integer minor units.
- Remaining balance is paid to the hall before the event, directly (recorded by the manager, H-10) or later through the platform.
- On confirmation the slot is locked `BOOKED`. Admin releases deposit minus commission (commission % of the booking total, capped at the deposit; DECISIONS X-17) to the hall per payout-timing setting.
- Customer phone number becomes visible to the hall only on `CONFIRMED`.

### 4.3 Cancellation and refund policy [Added]

Defaults, editable by admin in settings. A hall may show a stricter policy before payment (later).

| Who cancels | When (days before event) | Refund of deposit |
|---|---|---|
| Customer | ≥ 30 | 100% (minus gateway fees, if the decision says so) |
| Customer | 15 – 29 | 50% |
| Customer | < 15 | 0% |
| Customer | Before hall confirmed | 100% |
| Hall (after confirming) | Any time | 100%; hall standing affected |
| Platform (suspension, force majeure) | Any time | 100% |

Retained deposit on customer cancellation is split between hall and platform as the payout rule says (commission = commission % of the retained amount, since the event did not take place; DECISIONS X-17). Days are counted in the platform time zone (config) from cancellation date to event date.

Rescheduling [Added]: one free move to another free date at the same hall, requested ≥30 days ahead, if the hall agrees.

### 4.4 Payouts and refunds

1. Deposit paid → `Transaction(DEPOSIT, PENDING→SUCCEEDED)`; platform holds funds.
2. Payout due (on confirmation or after event, per setting) → admin releases: `Transaction(COMMISSION)` for platform share and `Transaction(PAYOUT)` for hall share = retained deposit − commission, where commission = commission % × booking total, capped at the retained deposit (DECISIONS X-17).
3. Refund → `Transaction(REFUND)` for the policy amount; any remainder follows step 2.
4. Every step writes an `AuditLog` row with actor, action, before/after.

---

## 5. Core features in detail

### 5.1 Availability calendar

- Monthly view on every hall page; week view on mobile [Added].
- Each day shows its periods. Text label plus colour: متاح Available (green), قيد الانتظار Pending (amber), محجوز Booked (red), مغلق Closed by hall (grey).
- Hijri date under each Gregorian date [Added].
- Clicking an available slot starts a booking with date and period pre-filled.
- Server re-checks availability on request and at payment.

### 5.2 Search and filters

| Filter | Control |
|---|---|
| City and area | Dropdown (admin-managed list); "near me" later [Added] |
| Event date and period | Date picker + period; shows only halls free on that slot |
| Guest capacity | Number; matches `capacityMin ≤ n ≤ capacityMax` |
| Price | Range slider |
| Hall type | Men, women, mixed, outdoor [Added] |
| Services | Catering, parking, decoration, photography, bridal room [Added] |
| Rating | 3+ / 4+ stars [Added] |

Results: grid (map view later [Added]), match count, removable filter chips, sort (C-04), pagination. Filters live in the URL so results are shareable.

### 5.3 Notifications

Channels: in-app (bell), email, SMS. WhatsApp and push are later [Added]. Users choose channels in settings; in-app is always on. SMS and email go through provider interfaces (mock in development). Which events also go by SMS, reminder timing, staff recipients and announcements: `DECISIONS.md` X-30 to X-34. Review requests, new reviews, replies, flags, hidden reviews and photos, chat messages and date changes were added in Phase 8 (X-35 to X-41).

| Event | Customer | Hall Manager | Site Admin |
|---|---|---|---|
| New hall application | — | Received | New item to review |
| Application approved / rejected / needs changes | — | Yes | — |
| Booking request created | Awaiting payment | New request | — |
| Payment deadline near [Added] | Reminder at 6h left | — | — |
| Booking expired | Yes | Yes | — |
| Deposit paid | Receipt | Please confirm | Deposit received |
| Confirmation deadline near [Added] | — | Reminder at 24h and 6h left | — |
| Booking confirmed / rejected | Yes | — | Yes |
| Event reminder [Added] | 7 days and 1 day before | 1 day before | — |
| Balance payment due [Added] | Yes | Yes | — |
| Cancellation and refund | Yes | Yes | Yes |
| Payout released [Added] | — | Yes | — |
| Review request / new review / flagged review [Added] | Request to rate after event | New review | Flagged review |
| Announcement [Added] | If targeted | If targeted | — |

### 5.4 Packages and services [Added]

A package bundles the hall with services: name, price, max guests, included items. Optional services: per-booking or per-guest price. The booking summary itemises hall price, package, services, total, deposit and remaining balance.

### 5.5 Reviews and ratings [Added]

Only customers with a `COMPLETED` booking, once per booking. 1–5 stars overall, sub-ratings (cleanliness, service, value, location), comment, optional photos. Hall replies once publicly. Admin can hide abusive reviews. Hall rating = average of visible reviews.

### 5.6 Dashboards and reports

- **Customer:** upcoming bookings, payment status, favourites, past events.
- **Hall Manager:** today's and this week's bookings, requests awaiting response with countdown, occupancy calendar, monthly revenue, deposits held vs paid out, balances due, exports.
- **Site Admin:** pending applications, bookings and revenue by day/month, commission earned, refunds, payouts due, top halls and areas, user growth, open disputes.

### 5.7 Payments [Added]

- `PaymentProvider` interface: `createPayment`, `verifyWebhook`, `refund`. Mock provider in development; a local gateway (e.g. Moyasar, Tap, HyperPay) later, decided in `DECISIONS.md`.
- Bank transfer with receipt upload, verified by admin.
- Card details are never stored by Munasaba.
- Every money movement is a `Transaction`; each has a receipt/invoice number.

---

## 6. User stories

**Customer**
- As a customer, I want to filter halls by date, guest count, price and area, so that I only see halls that fit my wedding. (C-03)
- As a customer, I want to see a hall's calendar before I call anyone, so that I know at once whether my date is free. (C-06)
- As a customer, I want to pay the deposit to Munasaba rather than to the hall, so that my money is safe if the hall rejects. (C-08)
- As a customer, I want to be notified the moment the hall confirms, so that I can start planning. (C-09)
- As a customer, I want to know my refund before I cancel, so that I can decide with confidence. (C-10)
- As a customer, I want to read reviews from real guests, so that I can trust the hall's photos and claims. (C-12)

**Hall Manager**
- As a hall manager, I want to apply to list my hall online, so that I can reach more customers. (H-01)
- As a hall manager, I want to block dates I booked by phone, so that customers never request a taken date. (H-06)
- As a hall manager, I want to confirm or reject requests from my phone, so that I answer within the deadline. (H-07)
- As a hall manager, I want to see deposits held, payouts and balances in one place, so that I know what I am owed. (H-09)
- As a hall manager, I want to sell packages and add-ons, so that I raise the value of each booking. (H-05)

**Site Admin**
- As a site admin, I want a queue of hall applications with their documents, so that I only list legitimate halls. (A-01)
- As a site admin, I want every deposit tied to a booking and status, so that I always know whose money we hold. (A-03)
- As a site admin, I want to release payouts and refunds with one action, so that settlements are fast and recorded. (A-04, A-05)
- As a site admin, I want to set commission, deposit and cancellation rules, so that I can change business terms without a developer. (A-06)

---

## 7. Data model

Prisma models (Phase 1 creates all of them). IDs are `cuid`. All tables have `createdAt` / `updatedAt` unless noted. Money is `Int` in minor units.

| Model | Key fields | Notes |
|---|---|---|
| **User** | id, name, phone (unique, nullable), email (unique, nullable), passwordHash?, role (`CUSTOMER`, `HALL_MANAGER`, `HALL_STAFF`, `ADMIN`), status (`ACTIVE`, `SUSPENDED`), phoneVerifiedAt?, notificationPrefs (JSON) | At least one of phone / email. Admin only via seed. |
| **HallStaff** | id, hallId, userId, canBlockDates | Links staff users to halls. |
| **Hall** | id, managerId, name, slug (unique), city, area, lat, lng, capacityMin, capacityMax, type (`MEN`, `WOMEN`, `MIXED`, `OUTDOOR`), description, policies, amenities (string[]), status (`DRAFT`, `UNDER_REVIEW`, `NEEDS_CHANGES`, `APPROVED`, `REJECTED`, `SUSPENDED`, `HIDDEN`), reviewNote?, ratingAvg, ratingCount, pendingChanges (JSON?) | Only `APPROVED` is public. |
| **HallDocument** | id, hallId, kind (`COMMERCIAL_REGISTRATION`, `LICENCE`, `OTHER`), fileUrl, verifiedById?, verifiedAt? | Private files. |
| **HallPhoto** | id, hallId, url, alt, order, status (`VISIBLE`, `HIDDEN`) | |
| **Pricing** | id, hallId, period (`MORNING`, `EVENING`, `FULL_DAY`), dayType (`WEEKDAY`, `WEEKEND`, `SEASON`), price | Unique (hallId, period, dayType). |
| **Package** | id, hallId, name, description, price, maxGuests, includedItems (string[]), active | |
| **Service** | id, hallId, name, priceType (`FLAT`, `PER_GUEST`), price, active | Add-ons. |
| **CalendarSlot** | id, hallId, date (date only), period, state (`AVAILABLE`, `PENDING`, `BOOKED`, `CLOSED`), bookingId?, reason? | Unique (hallId, date, period). Missing row = available. |
| **Booking** | id, code (human-readable, unique), customerId, hallId, date, period, guests, packageId?, hallPrice, servicesTotal, total, depositAmount, balanceAmount, balancePaidAt?, status (see 4.2), expiresAt?, confirmDeadline?, rejectionReason?, cancelledBy? (`CUSTOMER`, `HALL`, `PLATFORM`), cancelledAt?, refundAmount? | Settings snapshot (deposit %, commission %) stored on the booking. Partial unique index on (hallId, date, period) where status is active. |
| **BookingService** | id, bookingId, serviceId, quantity, unitPrice, lineTotal | Price snapshot. |
| **Transaction** | id, bookingId?, hallId?, type (`DEPOSIT`, `REFUND`, `PAYOUT`, `COMMISSION`), amount, currency, method (`GATEWAY`, `BANK_TRANSFER`, `CASH_AT_HALL`), status (`PENDING`, `SUCCEEDED`, `FAILED`), gatewayRef?, receiptUrl?, createdById? | Never updated except status. |
| **Review** | id, bookingId (unique), hallId, customerId, rating, subRatings (JSON), comment, photos (string[]), hallReply?, hallRepliedAt?, status (`VISIBLE`, `HIDDEN`, `FLAGGED`) | |
| **Favourite** | userId, hallId | Composite PK. |
| **Notification** | id, userId, type, channel (`IN_APP`, `EMAIL`, `SMS`), title, body, payload (JSON), sentAt?, readAt? | |
| **Setting** | key (PK), value (JSON) | e.g. `depositPercent`, `commissionPercent`, `paymentTimeoutHours`, `confirmTimeoutHours`, `cancellationTiers`, `payoutTiming`, `currency`, `timezone`, `cities`. |
| **AuditLog** | id, actorId?, action, entityType, entityId, before (JSON?), after (JSON?), ip?, createdAt | Append-only: no update or delete in code, and a DB trigger rejects UPDATE, DELETE and TRUNCATE (Phase 9). |
| **Dispute** [Added] | id, bookingId, openedById, reason, status (`OPEN`, `RESOLVED`), resolution? | Phase 6. |
| **OtpCode** | id, phone, codeHash, expiresAt, attempts | Phase 1. |

---

## 8. Non-functional requirements [Added]

| Area | Requirement |
|---|---|
| Language and layout | Arabic only in v1, full RTL, Arabic font (IBM Plex Sans Arabic or Tajawal), i18n structure for English later. Arabic-Indic vs Western digits as a setting. |
| Design | Elegant, wedding-appropriate identity; one primary accent; large photos; mobile-first. |
| Performance | Pages < 2.5s on 4G; search < 1s for 10,000 halls; images optimised and lazy-loaded (`next/image`). |
| Availability | 99.5% monthly uptime; daily backups kept 30 days. |
| Security | HTTPS; hashed passwords (bcrypt/argon2); OTP for phone with rate limits; server-side RBAC on every request; Zod validation; rate limiting; CSRF protection; OWASP Top 10; card data only at a PCI-DSS gateway; private file storage for documents. |
| Privacy | Comply with the launch country's data protection law; customer phone shown to hall only after confirmation. |
| Concurrency | Booking a slot is atomic; two concurrent requests for one slot cannot both succeed (tested). |
| Accessibility | WCAG 2.1 AA: contrast, keyboard, labels, focus; statuses never colour-only. |
| SEO | Indexable hall pages with Arabic titles, descriptions, clean slugs; sitemap; Open Graph. |
| Auditability | Every financial and admin action logged and not editable. |
| Testing | Unit tests for business rules; E2E for main journeys (sign up, apply hall, approve, search, book, pay, confirm, cancel). |
| Observability | Structured server logs; error tracking hook (provider decided later). |

---

## 9. Open questions

See `docs/DECISIONS.md`. Defaults used until decided: SAR, commission 10%, deposit 25%, payout after event, mock payment and SMS providers.
