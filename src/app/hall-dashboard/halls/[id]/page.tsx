import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Circle, Clock } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatGregorian } from "@/lib/format";
import { HALL_STEPS } from "@/lib/halls/completeness";
import { isSensitiveField } from "@/lib/halls/edit-rules";
import { managerCanEdit } from "@/lib/halls/status";
import { loadManagerHallPage } from "@/server/halls/manager-page";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HallStatusBadge } from "@/components/halls/hall-status-badge";
import { SENSITIVE_FIELD_LABELS } from "@/components/halls/field-labels";
import { SubmitHallButton } from "@/components/hall-form/submit-panel";

export const metadata: Metadata = { title: t.dashboards.hallTitle };

export default async function ManagerHallPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { hall, settings, content, pending, missing } = await loadManagerHallPage(id);
  const editable = managerCanEdit(hall.status);
  const canSubmit = hall.status === "DRAFT" || hall.status === "NEEDS_CHANGES";
  const base = `/hall-dashboard/halls/${hall.id}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={hall.name}
        subtitle={hall.city ? `${hall.city}، ${hall.area}` : undefined}
        action={<HallStatusBadge status={hall.status} />}
      />

      <Card>
        <CardHeader>
          <CardTitle>{t.hallForm.statusTitle}</CardTitle>
          <p>{t.hallForm.statusHelp[hall.status]}</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {hall.status === "APPROVED" && (
              <Link
                href={`/halls/${hall.slug}`}
                className="text-primary text-sm underline-offset-4 hover:underline"
              >
                {t.hallForm.publicLink}
              </Link>
            )}
            {editable && (
              <Link
                href={`${base}/catalog`}
                className="text-primary text-sm underline-offset-4 hover:underline"
              >
                {t.hallDashboard.catalog.title}
              </Link>
            )}
            <Link
              href={`/hall-dashboard/calendar?hall=${hall.id}`}
              className="text-primary text-sm underline-offset-4 hover:underline"
            >
              {t.hallDashboard.overview.calendar}
            </Link>
          </div>
        </CardHeader>
        {hall.reviewNote && (
          <CardContent>
            <div className="bg-status-pending-soft text-status-pending flex gap-3 rounded-md p-4">
              <AlertTriangle className="size-5 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">{t.hallForm.adminNote}</p>
                <p className="whitespace-pre-line">{hall.reviewNote}</p>
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      {pending && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="text-status-pending size-5" aria-hidden />
              {t.hallForm.pendingTitle}
            </CardTitle>
            <p className="text-muted-foreground text-sm">{t.hallForm.pendingBody}</p>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-1">
              {Object.entries(pending.fields).map(([key, value]) =>
                isSensitiveField(key) ? (
                  <li key={key}>
                    <span className="font-medium">{SENSITIVE_FIELD_LABELS[key]}:</span>{" "}
                    <span className="text-muted-foreground line-through">
                      {String(content[key] ?? "—")}
                    </span>{" "}
                    ← {String(value ?? "—")}
                  </li>
                ) : null,
              )}
              {pending.documentIds.length > 0 && (
                <li>{fmt(t.hallForm.pendingDocuments, { n: pending.documentIds.length })}</li>
              )}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t.hallForm.stepsLabel}</CardTitle>
          {!editable && <p className="text-muted-foreground text-sm">{t.hallForm.lockedNotice}</p>}
        </CardHeader>
        <CardContent>
          <ol className="divide-border flex flex-col divide-y">
            {HALL_STEPS.map((step, i) => {
              const done = !missing.includes(step);
              return (
                <li key={step} className="flex items-center justify-between gap-3 py-3">
                  <span className="flex items-center gap-2">
                    {done ? (
                      <CheckCircle2 className="text-success size-5" aria-hidden />
                    ) : (
                      <Circle className="text-muted-foreground size-5" aria-hidden />
                    )}
                    <span>
                      {i + 1}. {t.hallForm.steps[step]}
                    </span>
                    <span
                      className={done ? "text-success text-sm" : "text-muted-foreground text-sm"}
                    >
                      (
                      {step === "facilities"
                        ? t.hallForm.optional
                        : done
                          ? t.hallForm.complete
                          : t.hallForm.incomplete}
                      )
                    </span>
                  </span>
                  {editable && (
                    <Link
                      href={`${base}/edit/${step}`}
                      className="text-primary text-sm font-medium underline-offset-4 hover:underline"
                    >
                      {t.hallForm.editStep}
                      <span className="sr-only"> {t.hallForm.steps[step]}</span>
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      {canSubmit && (
        <Card>
          <CardHeader>
            <CardTitle>
              {hall.status === "NEEDS_CHANGES" ? t.hallForm.resubmit : t.hallForm.submit}
            </CardTitle>
            <p className="text-muted-foreground text-sm">{t.hallForm.submitHint}</p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {missing.length > 0 && (
              <p className="text-danger text-sm">
                {t.hallForm.missing} {missing.map((s) => t.hallForm.steps[s]).join("، ")}
              </p>
            )}
            <SubmitHallButton
              hallId={hall.id}
              disabled={missing.length > 0}
              resubmit={hall.status === "NEEDS_CHANGES"}
            />
          </CardContent>
        </Card>
      )}

      {hall.submittedAt && (
        <p className="text-muted-foreground text-sm">
          {t.adminHalls.submittedAt}: {formatGregorian(hall.submittedAt, settings.digits)}
        </p>
      )}
    </div>
  );
}
