import type { Metadata } from "next";
import { fmt, t } from "@/lib/i18n";
import { HALL_STEPS } from "@/lib/halls/completeness";
import { requireRole } from "@/server/auth/session";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BasicsForm } from "@/components/hall-form/basics-form";

export const metadata: Metadata = { title: t.hallForm.newTitle };

export default async function NewHallPage() {
  await requireRole(["HALL_MANAGER"]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.hallForm.newTitle} subtitle={t.hallForm.newSubtitle} />
      <Card>
        <CardHeader>
          <p className="text-muted-foreground text-sm">
            {fmt(t.hallForm.stepOf, { n: 1, total: HALL_STEPS.length })}
          </p>
          <CardTitle>{t.hallForm.steps.basics}</CardTitle>
        </CardHeader>
        <CardContent>
          <BasicsForm />
        </CardContent>
      </Card>
    </div>
  );
}
