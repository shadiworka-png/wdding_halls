import type { Metadata } from "next";
import { fmt, t } from "@/lib/i18n";
import { formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { deliveryStatus, listAnnouncements } from "@/server/notifications/announcements";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AnnouncementForm } from "@/components/admin/announcement-form";
import { formatDateTime } from "@/components/hall-dashboard/booking-when";

export const metadata: Metadata = { title: t.admin.announcements.title };
export const dynamic = "force-dynamic";

/** A-11 announcements, and the health of the email / SMS outbox. */
export default async function AdminAnnouncementsPage() {
  const user = await requireRole(["ADMIN"]);
  const { digits, timezone } = await getSettings();
  const [history, status] = await Promise.all([listAnnouncements(user), deliveryStatus(user)]);
  const a = t.admin.announcements;
  const n = (v: number) => formatNumber(v, digits);

  return (
    <>
      <PageHeader title={a.title} subtitle={a.subtitle} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{a.formTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <AnnouncementForm />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{a.historyTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-muted-foreground">{a.historyEmpty}</p>
            ) : (
              <ul
                className="divide-border flex flex-col divide-y"
                data-testid="announcement-history"
              >
                {history.map((h) => (
                  <li key={h.id} className="flex flex-col gap-1 py-3">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{h.title}</span>
                      <Badge>{a.audiences[h.audience] ?? h.audience}</Badge>
                    </span>
                    <span className="text-muted-foreground line-clamp-2 text-sm">{h.body}</span>
                    <span className="text-muted-foreground text-xs">
                      {formatDateTime(h.createdAt, digits, timezone)} ·{" "}
                      {fmt(a.recipients, { n: n(h.recipients) })} · {fmt(a.by, { name: h.by })}
                      {h.email && ` · ${a.channel.EMAIL}`}
                      {h.sms && ` · ${a.channel.SMS}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <h2 className="mt-10 mb-4 text-xl font-semibold">{a.deliveryTitle}</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={a.pending} value={n(status.pending)} />
        <StatCard label={a.sentCount} value={n(status.sent)} />
        <StatCard label={a.failed} value={n(status.failed)} />
      </div>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>{a.failuresTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {status.latestFailures.length === 0 ? (
            <p className="text-muted-foreground">{a.noFailures}</p>
          ) : (
            <ul className="divide-border flex flex-col divide-y">
              {status.latestFailures.map((f) => (
                <li key={f.id} className="flex flex-col gap-1 py-3 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge variant="danger">{a.channel[f.channel]}</Badge>
                    <span className="font-medium">{f.title}</span>
                    <span className="text-muted-foreground">· {f.user.name}</span>
                  </span>
                  <span className="text-muted-foreground" dir="auto">
                    {f.lastError} · {fmt(a.attempts, { n: n(f.attempts) })}
                    {f.failedAt && ` · ${formatDateTime(f.failedAt, digits, timezone)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
