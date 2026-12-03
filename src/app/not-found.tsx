import Link from "next/link";
import { SearchX } from "lucide-react";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20">
      <EmptyState
        icon={<SearchX />}
        title={t.notFound.title}
        description={t.notFound.body}
        action={
          <Button asChild>
            <Link href="/">{t.forbidden.goHome}</Link>
          </Button>
        }
      />
    </div>
  );
}
