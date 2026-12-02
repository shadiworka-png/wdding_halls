import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export function ForbiddenView() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20">
      <EmptyState
        icon={<ShieldAlert />}
        title={t.forbidden.title}
        description={t.forbidden.body}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/after-sign-in">{t.forbidden.goDashboard}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/">{t.forbidden.goHome}</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
