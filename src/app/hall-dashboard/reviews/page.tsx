import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquareText } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listDashboardHalls } from "@/server/hall-dashboard/access";
import {
  MANAGER_REVIEW_FILTERS,
  listManagerReviews,
  type ManagerReviewFilter,
} from "@/server/reviews/queries";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { TabLinks } from "@/components/admin/tab-links";
import { ReviewCard } from "@/components/reviews/review-card";
import { ReviewStatusBadge } from "@/components/reviews/review-status-badge";
import { HallReviewActions } from "@/components/reviews/hall-review-actions";

export const metadata: Metadata = { title: t.reviews.hallTitle };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ filter?: string; hall?: string }> };

/** H-11: reviews of the manager's halls; reply once, or report one to the admin. */
export default async function HallReviewsPage({ searchParams }: Props) {
  const user = await requireRole(["HALL_MANAGER"]);
  const [sp, settings, halls] = await Promise.all([
    searchParams,
    getSettings(),
    listDashboardHalls(user),
  ]);
  const filter: ManagerReviewFilter = (MANAGER_REVIEW_FILTERS as readonly string[]).includes(
    sp.filter ?? "",
  )
    ? (sp.filter as ManagerReviewFilter)
    : "all";
  const hallId = halls.some((h) => h.id === sp.hall) ? sp.hall : undefined;
  const reviews = await listManagerReviews(user.id, filter, hallId);
  const r = t.reviews;
  const href = (f: string, h = hallId) =>
    `/hall-dashboard/reviews?filter=${f}${h ? `&hall=${encodeURIComponent(h)}` : ""}`;

  return (
    <>
      <PageHeader title={r.hallTitle} subtitle={r.hallSubtitle} />
      <TabLinks
        label={r.hallTitle}
        items={MANAGER_REVIEW_FILTERS.map((f) => ({
          href: href(f),
          label: r.filters[f],
          active: f === filter,
        }))}
      />
      {halls.length > 1 && (
        <nav aria-label={r.allHalls} className="mb-6 flex flex-wrap gap-3 text-sm">
          <Link
            href={href(filter, "")}
            aria-current={!hallId ? "page" : undefined}
            className={
              !hallId ? "text-primary font-semibold" : "text-muted-foreground hover:underline"
            }
          >
            {r.allHalls}
          </Link>
          {halls.map((h) => (
            <Link
              key={h.id}
              href={href(filter, h.id)}
              aria-current={hallId === h.id ? "page" : undefined}
              className={
                hallId === h.id
                  ? "text-primary font-semibold"
                  : "text-muted-foreground hover:underline"
              }
            >
              {h.name}
            </Link>
          ))}
        </nav>
      )}
      {reviews.length === 0 ? (
        <EmptyState icon={<MessageSquareText />} title={r.empty} />
      ) : (
        <ul className="flex flex-col gap-4">
          {reviews.map((rv) => (
            <li key={rv.id}>
              <ReviewCard
                review={rv}
                digits={settings.digits}
                badge={
                  <>
                    <ReviewStatusBadge status={rv.status} />
                    <span className="text-muted-foreground text-sm">
                      {rv.hall.name} ·{" "}
                      <Link
                        href={`/hall-dashboard/bookings/${rv.booking.code}`}
                        className="hover:underline"
                      >
                        {fmt(r.booking, { code: rv.booking.code })}
                      </Link>
                    </span>
                  </>
                }
              >
                {rv.status === "FLAGGED" && rv.flagReason && (
                  <p className="text-muted-foreground text-sm">
                    {fmt(r.flagged, { reason: rv.flagReason })}
                  </p>
                )}
                <HallReviewActions
                  reviewId={rv.id}
                  canReply={!rv.hallReply && rv.status !== "HIDDEN"}
                  canFlag={rv.status === "VISIBLE"}
                />
              </ReviewCard>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
