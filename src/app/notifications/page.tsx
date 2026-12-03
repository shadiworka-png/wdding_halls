import type { Metadata } from "next";
import Link from "next/link";
import { Bell } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatDateTime } from "@/components/hall-dashboard/booking-when";
import { requireUser } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listInbox } from "@/server/notifications/inbox";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Pager, query } from "@/components/admin/pager";
import { TabLinks } from "@/components/admin/tab-links";
import { MarkAllReadButton } from "@/components/notifications/mark-all-read-button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: t.inbox.title };
export const dynamic = "force-dynamic";

/** The bell's full list (every role). Opening an item marks it read. */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; filter?: string }>;
}) {
  const user = await requireUser();
  const { digits, timezone } = await getSettings();
  const sp = await searchParams;
  const unreadOnly = sp.filter === "unread";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const inbox = await listInbox(user.id, page, unreadOnly);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title={t.inbox.title}
        subtitle={t.inbox.subtitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/profile#notifications"
              className="text-primary text-sm font-medium hover:underline"
            >
              {t.inbox.settingsLink}
            </Link>
            <MarkAllReadButton />
          </div>
        }
      />
      <TabLinks
        label={t.inbox.filterLabel}
        items={[
          { href: "/notifications", label: t.inbox.filterAll, active: !unreadOnly },
          { href: "/notifications?filter=unread", label: t.inbox.filterUnread, active: unreadOnly },
        ]}
      />
      {inbox.items.length === 0 ? (
        <EmptyState icon={<Bell />} title={unreadOnly ? t.inbox.emptyUnread : t.inbox.empty} />
      ) : (
        <ul
          className="divide-border border-border bg-surface divide-y rounded-lg border"
          data-testid="inbox"
        >
          {inbox.items.map((n) => (
            <li key={n.id}>
              <Link
                href={`/notifications/open/${n.id}`}
                prefetch={false}
                className={cn(
                  "hover:bg-muted focus-visible:outline-ring flex flex-col gap-1 px-4 py-4 focus-visible:outline-2",
                  !n.readAt && "bg-primary-soft/40",
                )}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className={cn("font-medium", !n.readAt && "font-semibold")}>{n.title}</span>
                  <Badge variant={n.readAt ? "neutral" : "primary"} className="shrink-0">
                    {n.readAt ? t.inbox.read : t.inbox.unread}
                  </Badge>
                </span>
                <span className="text-muted-foreground text-sm">{n.body}</span>
                <span className="text-muted-foreground text-xs">
                  {formatDateTime(n.createdAt, digits, timezone)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager
        page={page}
        pages={inbox.pages}
        digits={digits}
        hrefFor={(p) =>
          `/notifications${query({ filter: unreadOnly ? "unread" : undefined, page: p })}`
        }
      />
    </div>
  );
}
