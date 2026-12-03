import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquareText } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatNumber } from "@/lib/format";
import { reviewerDisplayName } from "@/lib/reviews/rules";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import {
  ADMIN_REVIEW_FILTERS,
  countFlaggedReviews,
  listAdminReviews,
  type AdminReviewFilter,
} from "@/server/reviews/queries";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { TabLinks } from "@/components/admin/tab-links";
import { Pager } from "@/components/admin/pager";
import { ReviewCard } from "@/components/reviews/review-card";
import { ReviewStatusBadge } from "@/components/reviews/review-status-badge";
import { AdminReviewActions } from "@/components/reviews/admin-review-actions";

export const metadata: Metadata = { title: t.reviews.adminTitle };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ filter?: string; page?: string }> };

/** A-08: review moderation. Reports first; the admin hides, restores or dismisses, never edits. */
export default async function AdminReviewsPage({ searchParams }: Props) {
  await requireRole(["ADMIN"]);
  const [sp, settings, flagged] = await Promise.all([
    searchParams,
    getSettings(),
    countFlaggedReviews(),
  ]);
  const filter: AdminReviewFilter = (ADMIN_REVIEW_FILTERS as readonly string[]).includes(
    sp.filter ?? "",
  )
    ? (sp.filter as AdminReviewFilter)
    : "flagged";
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await listAdminReviews(filter, page);
  const r = t.reviews;
  const { digits } = settings;

  return (
    <>
      <PageHeader title={r.adminTitle} subtitle={r.adminSubtitle} />
      <TabLinks
        label={r.adminTitle}
        items={ADMIN_REVIEW_FILTERS.map((f) => ({
          href: `/admin/reviews?filter=${f}`,
          label: r.adminFilters[f],
          count: f === "flagged" ? formatNumber(flagged, digits) : undefined,
          active: f === filter,
        }))}
      />
      {data.reviews.length === 0 ? (
        <EmptyState icon={<MessageSquareText />} title={r.empty} />
      ) : (
        <>
          <p className="text-muted-foreground mb-3 text-sm">
            {fmt(r.count, { n: formatNumber(data.total, digits) })}
          </p>
          <ul className="flex flex-col gap-4">
            {data.reviews.map((rv) => (
              <li key={rv.id}>
                <ReviewCard
                  review={{ ...rv, author: reviewerDisplayName(rv.customer.name) }}
                  digits={digits}
                  badge={
                    <>
                      <ReviewStatusBadge status={rv.status} />
                      <span className="text-muted-foreground text-sm">
                        <Link href={`/admin/halls/${rv.hall.id}`} className="hover:underline">
                          {rv.hall.name}
                        </Link>{" "}
                        ·{" "}
                        <Link
                          href={`/admin/bookings/${rv.booking.code}`}
                          className="hover:underline"
                        >
                          {rv.booking.code}
                        </Link>
                      </span>
                    </>
                  }
                >
                  {rv.flagReason && rv.status === "FLAGGED" && (
                    <p className="bg-status-pending-soft rounded-md px-3 py-2 text-sm">
                      <span className="font-semibold">{r.flagReasonLabel}: </span>
                      {rv.flagReason}
                    </p>
                  )}
                  {rv.status === "HIDDEN" && rv.hiddenReason && (
                    <p className="text-muted-foreground text-sm">
                      {r.hiddenReason}: {rv.hiddenReason}
                    </p>
                  )}
                  <AdminReviewActions reviewId={rv.id} status={rv.status} />
                </ReviewCard>
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            pages={data.pages}
            digits={digits}
            hrefFor={(p) => `/admin/reviews?filter=${filter}&page=${p}`}
          />
        </>
      )}
    </>
  );
}
