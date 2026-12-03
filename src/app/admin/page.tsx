import type { Metadata } from "next";
import Link from "next/link";
import { Prisma } from "@prisma/client";
import { fmt, t } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { formatMoney, formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { platformMoneySummary } from "@/server/admin/finance";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";

export const metadata: Metadata = { title: t.dashboards.adminTitle };
export const dynamic = "force-dynamic";

/** A-10: what needs the admin today, and the platform's money at a glance. */
export default async function AdminPage() {
  await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const [
    halls,
    users,
    bookings,
    underReview,
    pendingChanges,
    openDisputes,
    money,
    accountRequests,
  ] = await Promise.all([
    prisma.hall.count({ where: { status: "APPROVED" } }),
    prisma.user.count(),
    prisma.booking.count(),
    prisma.hall.count({ where: { status: "UNDER_REVIEW" } }),
    prisma.hall.count({ where: { pendingChanges: { not: Prisma.DbNull } } }),
    prisma.dispute.count({ where: { status: "OPEN" } }),
    platformMoneySummary(settings),
    prisma.hall.count({ where: { pendingIban: { not: null } } }),
  ]);
  const { digits } = settings;
  const n = (x: number) => formatNumber(x, digits);
  const m = (x: number) => formatMoney(x, settings.currency, digits);
  const o = t.admin.overview;

  const todo = [
    { href: "/admin/halls?status=UNDER_REVIEW", label: o.underReview, count: underReview },
    { href: "/admin/halls?status=PENDING_CHANGES", label: o.pendingChanges, count: pendingChanges },
    {
      href: "/admin/payments",
      label: o.receipts,
      count: money.receiptsCount,
      amount: money.receiptsAmount,
    },
    {
      href: "/admin/payouts",
      label: o.payoutsDue,
      count: money.payoutsDueCount,
      amount: money.payoutsDue,
    },
    {
      href: "/admin/refunds",
      label: o.refundsToSend,
      count: money.refundsToSendCount,
      amount: money.refundsToSendAmount,
    },
    { href: "/admin/payouts", label: o.accountRequests, count: accountRequests },
    { href: "/admin/disputes", label: o.openDisputes, count: openDisputes },
  ];

  return (
    <>
      <PageHeader title={o.title} subtitle={o.subtitle} />

      <section aria-labelledby="todo-title" className="mb-10">
        <h2 id="todo-title" className="mb-4 text-xl font-semibold">
          {o.todo}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {todo.map((x) => (
            <Link
              key={x.href}
              href={x.href}
              className="focus-visible:outline-ring rounded-lg focus-visible:outline-2"
            >
              <StatCard
                label={x.label}
                value={
                  x.amount !== undefined && x.count > 0
                    ? fmt(o.countAmount, { n: n(x.count), amount: m(x.amount) })
                    : n(x.count)
                }
              />
            </Link>
          ))}
        </div>
        {todo.every((x) => x.count === 0) && (
          <p className="text-muted-foreground mt-4">{o.allClear}</p>
        )}
      </section>

      <section aria-labelledby="money-title" className="mb-10">
        <h2 id="money-title" className="mb-4 text-xl font-semibold">
          {o.money}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label={o.held} value={m(money.held)} />
          <StatCard label={o.commission} value={m(money.commissionEarned)} />
          <StatCard label={o.payoutsReleased} value={m(money.payoutsReleased)} />
        </div>
      </section>

      <section aria-labelledby="platform-title">
        <h2 id="platform-title" className="mb-4 text-xl font-semibold">
          {o.platform}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label={o.halls} value={n(halls)} />
          <StatCard label={o.users} value={n(users)} />
          <StatCard label={o.bookings} value={n(bookings)} />
        </div>
      </section>
    </>
  );
}
