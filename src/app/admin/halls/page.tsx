import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatGregorian, formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import {
  ADMIN_HALL_FILTERS,
  adminHallCounts,
  listHallsForAdmin,
  type AdminHallFilter,
} from "@/server/halls/queries";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { HallStatusBadge } from "@/components/halls/hall-status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: t.adminHalls.title };

function filterLabel(f: AdminHallFilter) {
  if (f === "ALL") return t.adminHalls.all;
  if (f === "PENDING_CHANGES") return t.adminHalls.pendingChanges;
  return t.hallStatus[f];
}

export default async function AdminHallsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireRole(["ADMIN"]);
  const { status } = await searchParams;
  const filter: AdminHallFilter = (ADMIN_HALL_FILTERS as readonly string[]).includes(status ?? "")
    ? (status as AdminHallFilter)
    : "UNDER_REVIEW";
  const [settings, halls, counts] = await Promise.all([
    getSettings(),
    listHallsForAdmin(filter),
    adminHallCounts(),
  ]);

  return (
    <>
      <PageHeader title={t.adminHalls.title} subtitle={t.adminHalls.subtitle} />
      <nav aria-label={t.adminHalls.filterLabel} className="mb-6">
        <ul className="flex flex-wrap gap-2">
          {ADMIN_HALL_FILTERS.map((f) => {
            const count =
              f === "ALL"
                ? Object.entries(counts)
                    .filter(([k]) => k !== "PENDING_CHANGES")
                    .reduce((a, [, n]) => a + (n ?? 0), 0)
                : (counts[f] ?? 0);
            return (
              <li key={f}>
                <Link
                  href={`/admin/halls?status=${f}`}
                  aria-current={f === filter ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                    f === filter
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface hover:bg-muted",
                  )}
                >
                  {filterLabel(f)}
                  <span className="text-xs opacity-80">
                    ({formatNumber(count, settings.digits)})
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {halls.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck />}
          title={t.adminHalls.empty}
          description={t.adminHalls.emptyHint}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.dashboards.hallName}</TableHead>
              <TableHead>{t.adminHalls.manager}</TableHead>
              <TableHead>{t.home.city}</TableHead>
              <TableHead>{t.dashboards.hallStatus}</TableHead>
              <TableHead>
                {filter === "UNDER_REVIEW" ? t.adminHalls.submittedAt : t.adminHalls.updatedAt}
              </TableHead>
              <TableHead>
                <span className="sr-only">{t.adminHalls.open}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {halls.map((h) => {
              const date = filter === "UNDER_REVIEW" ? (h.submittedAt ?? h.updatedAt) : h.updatedAt;
              return (
                <TableRow key={h.id}>
                  <TableCell className="font-medium">{h.name}</TableCell>
                  <TableCell>{h.manager.name}</TableCell>
                  <TableCell>{h.city ? `${h.city}، ${h.area}` : "—"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <HallStatusBadge status={h.status} />
                      {h.pendingChanges !== null && (
                        <span className="text-status-pending text-xs">
                          {t.adminHalls.pendingChanges}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>{formatGregorian(date, settings.digits)}</TableCell>
                  <TableCell>
                    <Link
                      href={`/admin/halls/${h.id}`}
                      className="text-primary font-medium underline-offset-4 hover:underline"
                    >
                      {t.adminHalls.open}
                      <span className="sr-only"> {h.name}</span>
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </>
  );
}
