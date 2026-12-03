import type { Metadata } from "next";
import Link from "next/link";
import { Scale } from "lucide-react";
import { t } from "@/lib/i18n";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listDisputes } from "@/server/admin/disputes";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { formatDateTime } from "@/components/hall-dashboard/booking-when";
import { TabLinks } from "@/components/admin/tab-links";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.admin.disputes.title };
export const dynamic = "force-dynamic";

/** A-07: disputes between customers and halls. */
export default async function AdminDisputesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const status = (await searchParams).status === "RESOLVED" ? "RESOLVED" : "OPEN";
  const rows = await listDisputes(user, status);
  const d = t.admin.disputes;
  const c = t.admin.common;

  return (
    <>
      <PageHeader title={d.title} subtitle={d.subtitle} />
      <TabLinks
        label={c.filter}
        items={(["OPEN", "RESOLVED"] as const).map((s) => ({
          href: `/admin/disputes?status=${s}`,
          label: d.tabs[s],
          active: s === status,
        }))}
      />
      {rows.length === 0 ? (
        <EmptyState icon={<Scale />} title={d.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{c.booking}</TableHead>
              <TableHead>{d.openedBy}</TableHead>
              <TableHead>{d.reason}</TableHead>
              <TableHead>{d.openedAt}</TableHead>
              <TableHead>
                <span className="sr-only">{c.open}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((x) => (
              <TableRow key={x.id}>
                <TableCell>
                  <div className="flex flex-col items-start gap-1">
                    <span className="font-mono text-sm font-semibold" dir="ltr">
                      {x.booking.code}
                    </span>
                    <span className="text-xs">{x.booking.hall.name}</span>
                    <BookingStatusBadge status={x.booking.status} />
                  </div>
                </TableCell>
                <TableCell className="text-sm">
                  {x.openedBy.name}
                  <span className="text-muted-foreground block text-xs">
                    {t.roles[x.openedBy.role]}
                  </span>
                </TableCell>
                <TableCell className="max-w-md text-sm">{x.reason}</TableCell>
                <TableCell className="text-sm">
                  {formatDateTime(x.createdAt, settings.digits, settings.timezone)}
                </TableCell>
                <TableCell>
                  <Link
                    href={`/admin/disputes/${x.id}`}
                    className="text-primary text-sm font-medium hover:underline"
                  >
                    {c.open}
                    <span className="sr-only"> {x.booking.code}</span>
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
