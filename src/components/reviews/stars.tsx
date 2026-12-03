import { Star } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatNumber, type DigitStyle } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Five stars with the rating as text (never shown by the icons alone). */
export function Stars({
  value,
  digits,
  size = "sm",
  showText = true,
}: {
  value: number;
  digits: DigitStyle;
  size?: "sm" | "md";
  showText?: boolean;
}) {
  const rounded = Math.round(value * 10) / 10;
  const text = fmt(t.reviews.stars, { n: formatNumber(rounded, digits) });
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            className={cn(
              size === "md" ? "size-5" : "size-4",
              i <= Math.round(value) ? "text-gold fill-current" : "text-border",
            )}
          />
        ))}
      </span>
      {showText ? (
        <span className="text-sm font-medium">{text}</span>
      ) : (
        <span className="sr-only">{text}</span>
      )}
    </span>
  );
}
