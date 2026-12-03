import Link from "next/link";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

export function FormActions({
  pending,
  backHref,
  label = t.hallForm.saveAndContinue,
}: {
  pending: boolean;
  backHref?: string;
  label?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 pt-2">
      <Button type="submit" disabled={pending}>
        {pending ? t.hallForm.saving : label}
      </Button>
      {backHref && (
        <Button asChild variant="ghost">
          <Link href={backHref}>{t.hallForm.back}</Link>
        </Button>
      )}
    </div>
  );
}

export function SensitiveHint({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="text-status-pending text-sm">{t.hallForm.sensitiveNote}</p>;
}
