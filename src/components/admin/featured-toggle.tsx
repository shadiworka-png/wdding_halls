"use client";

import { t } from "@/lib/i18n";
import { setHallFeaturedAction } from "@/server/admin/actions";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/auth/form-error";
import { useAdminAction } from "./use-admin-action";

/** A-09: feature or un-feature an approved hall on the home page. */
export function FeaturedToggle({
  hallId,
  name,
  featured,
}: {
  hallId: string;
  name: string;
  featured: boolean;
}) {
  const act = useAdminAction();
  const c = t.admin.content;
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant={featured ? "outline" : "secondary"}
        disabled={act.pending}
        aria-pressed={featured}
        onClick={() => act.run(() => setHallFeaturedAction({ hallId, featured: !featured }))}
      >
        {featured ? c.unfeature : c.feature}
        <span className="sr-only"> {name}</span>
      </Button>
      <FormError message={act.formError} />
    </div>
  );
}
