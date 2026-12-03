import { t } from "@/lib/i18n";
import { Badge } from "@/components/ui/badge";

/** Review status as a text label (never colour alone). */
export function ReviewStatusBadge({ status }: { status: "VISIBLE" | "FLAGGED" | "HIDDEN" }) {
  const variant = status === "VISIBLE" ? "success" : status === "FLAGGED" ? "pending" : "danger";
  return <Badge variant={variant}>{t.reviews.status[status]}</Badge>;
}
