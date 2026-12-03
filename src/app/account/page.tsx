import type { Metadata } from "next";
import Link from "next/link";
import { CalendarHeart } from "lucide-react";
import { t } from "@/lib/i18n";
import { requireRole } from "@/server/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: t.dashboards.accountTitle };

export default async function AccountPage() {
  const user = await requireRole(["CUSTOMER"]);
  return (
    <>
      <PageHeader
        title={`${t.dashboards.accountTitle}: ${user.name}`}
        subtitle={t.dashboards.accountSubtitle}
      />
      <EmptyState
        icon={<CalendarHeart />}
        title={t.dashboards.accountEmpty}
        description={t.dashboards.accountEmptyHint}
        action={
          <Button asChild>
            <Link href="/halls">{t.dashboards.browseHalls}</Link>
          </Button>
        }
      />
    </>
  );
}
