import Link from "next/link";
import { Bell } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatNumber, type DigitStyle } from "@/lib/format";
import { unreadCount } from "@/server/notifications/inbox";

/** The bell in the header: links to /notifications with the unread count (text, not colour only). */
export async function NotificationBell({ userId, digits }: { userId: string; digits: DigitStyle }) {
  const count = await unreadCount(userId);
  const label =
    count > 0 ? fmt(t.inbox.bellUnread, { n: formatNumber(count, digits) }) : t.inbox.bell;
  return (
    <Link
      href="/notifications"
      title={label}
      data-testid="notification-bell"
      className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring relative inline-flex size-10 items-center justify-center rounded-md focus-visible:outline-2"
    >
      {/* Named by text rather than aria-label so the visible count never contradicts the name. */}
      <span className="sr-only">{label}</span>
      <Bell className="size-5" aria-hidden="true" />
      {count > 0 && (
        <span
          aria-hidden="true"
          className="bg-primary text-primary-foreground absolute -end-0.5 -top-0.5 min-w-5 rounded-full px-1 text-center text-xs leading-5 font-semibold"
        >
          {count > 99 ? "99+" : formatNumber(count, digits)}
        </span>
      )}
    </Link>
  );
}
