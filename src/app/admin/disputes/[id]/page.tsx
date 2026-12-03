import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { getDispute } from "@/server/admin/disputes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingWhen, formatDateTime } from "@/components/hall-dashboard/booking-when";
import { ResolveDisputeForm } from "@/components/admin/resolve-dispute-form";

export const metadata: Metadata = { title: t.admin.disputes.title };
export const dynamic = "force-dynamic";

export default async function AdminDisputePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole(["ADMIN"]);
  const [{ id }, settings] = await Promise.all([params, getSettings()]);
  const first = await getDispute(user, id, settings);
  if (!first) notFound();
  await runBookingTimeouts(settings, new Date(), { bookingId: first.dispute.bookingId });
  const { dispute: x, finance, actions } = (await getDispute(user, id, settings))!;
  const { digits, timezone } = settings;
  const b = x.booking;
  const money = (m: number) => formatMoney(m, b.currency, digits);
  const d = t.admin.disputes;
  const c = t.admin.common;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/disputes"
        className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1 text-sm"
      >
        <ChevronRight className="size-4" aria-hidden />
        {d.title}
      </Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{fmt(d.detail, { code: b.code })}</h1>
        <Badge variant={x.status === "OPEN" ? "danger" : "neutral"}>{d.status[x.status]}</Badge>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{d.reason}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="whitespace-pre-line">{x.reason}</p>
            <p className="text-muted-foreground text-sm">
              {d.openedBy}: {x.openedBy.name} ({t.roles[x.openedBy.role]}) ·{" "}
              {formatDateTime(x.createdAt, digits, timezone)}
            </p>
            <dl className="border-border grid gap-3 border-t pt-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">{c.booking}</dt>
                <dd className="flex flex-col items-start gap-1">
                  <Link
                    href={`/admin/bookings/${b.code}`}
                    className="text-primary font-mono font-semibold hover:underline"
                    dir="ltr"
                  >
                    {b.code}
                  </Link>
                  <BookingStatusBadge status={b.status} />
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">
                  {c.customer} · {c.hall}
                </dt>
                <dd>
                  {b.customer.name}
                  <span className="text-muted-foreground block">{b.hall.name}</span>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{c.when}</dt>
                <dd>
                  <BookingWhen date={b.date} period={b.period} digits={digits} />
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{d.held}</dt>
                <dd className="font-semibold">{money(finance.heldByPlatform)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{d.resolve}</CardTitle>
          </CardHeader>
          <CardContent>
            {x.status === "OPEN" ? (
              <ResolveDisputeForm
                disputeId={x.id}
                actions={actions}
                maxRefund={money(finance.heldByPlatform)}
              />
            ) : (
              <dl className="flex flex-col gap-3">
                <div>
                  <dt className="text-muted-foreground text-sm">{d.action}</dt>
                  <dd>
                    {x.action ? d.actions[x.action] : c.none}
                    {x.refundAmount ? ` · ${money(x.refundAmount)}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-sm">{d.resolution}</dt>
                  <dd className="whitespace-pre-line">{x.resolution}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground text-sm">{d.resolvedBy}</dt>
                  <dd>
                    {x.resolvedBy?.name}
                    {x.resolvedAt && ` · ${formatDateTime(x.resolvedAt, digits, timezone)}`}
                  </dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
