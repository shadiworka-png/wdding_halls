import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { t } from "@/lib/i18n";
import { HALL_STEPS, type HallStep } from "@/lib/halls/completeness";
import { cn } from "@/lib/utils";

/** Stepper for the hall application. Completion is shown with an icon AND a text label. */
export function StepNav({
  hallId,
  current,
  missing,
}: {
  hallId: string;
  current?: HallStep;
  missing: HallStep[];
}) {
  return (
    <nav aria-label={t.hallForm.stepsLabel}>
      <ol className="relative flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
        {HALL_STEPS.map((step, i) => {
          const done = !missing.includes(step);
          const active = step === current;
          return (
            <li key={step} className="shrink-0">
              <Link
                href={`/hall-dashboard/halls/${hallId}/edit/${step}`}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
                  active ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                )}
              >
                {done ? (
                  <CheckCircle2 className={cn("size-4", !active && "text-success")} aria-hidden />
                ) : (
                  <Circle className="size-4 opacity-60" aria-hidden />
                )}
                <span>
                  {i + 1}. {t.hallForm.steps[step]}
                </span>
                <span className="sr-only">
                  ({done ? t.hallForm.complete : t.hallForm.incomplete})
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
