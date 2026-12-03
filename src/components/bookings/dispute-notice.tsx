import { fmt, t } from "@/lib/i18n";

/** Shows the booking's latest dispute to the customer or the hall. */
export function DisputeNotice({
  latest,
}: {
  latest: { status: "OPEN" | "RESOLVED"; resolution: string | null } | null;
}) {
  if (!latest) return null;
  return (
    <p role="status" className="bg-muted rounded-md px-3 py-2 text-sm" data-testid="dispute-notice">
      {latest.status === "OPEN"
        ? t.dispute.openNotice
        : fmt(t.dispute.resolvedNotice, { resolution: latest.resolution ?? "" })}
    </p>
  );
}
