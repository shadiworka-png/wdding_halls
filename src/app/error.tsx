"use client";

import { AlertTriangle } from "lucide-react";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/** 500 page for errors inside the site layout. The server already logged and reported it. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-xl px-4 py-20" role="alert">
      <EmptyState
        icon={<AlertTriangle />}
        title={t.serverError.title}
        description={t.serverError.body}
        action={
          <div className="flex flex-col items-center gap-3">
            <Button onClick={reset}>{t.serverError.retry}</Button>
            {error.digest && (
              <p className="text-muted-foreground text-xs">
                {t.serverError.reference}: <bdi dir="ltr">{error.digest}</bdi>
              </p>
            )}
          </div>
        }
      />
    </div>
  );
}
