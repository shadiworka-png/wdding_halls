import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, FileText, Info } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatGregorian, formatMoney, formatNumber } from "@/lib/format";
import { isSensitiveField, parsePending } from "@/lib/halls/edit-rules";
import { adminActionsFor } from "@/lib/halls/status";
import { DAY_TYPES, PERIODS } from "@/lib/validation/hall";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { getHallForAdmin } from "@/server/halls/queries";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { HallStatusBadge } from "@/components/halls/hall-status-badge";
import { SENSITIVE_FIELD_LABELS } from "@/components/halls/field-labels";
import { HallDecisionPanel, PendingChangesPanel } from "@/components/admin/hall-decision-panel";
import { PhotoModerationButton } from "@/components/reviews/admin-review-actions";

export const metadata: Metadata = { title: t.adminHalls.title };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-border grid gap-1 border-b py-3 last:border-0 sm:grid-cols-[10rem_1fr]">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default async function AdminHallPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["ADMIN"]);
  const { id } = await params;
  const [data, settings] = await Promise.all([getHallForAdmin(id), getSettings()]);
  if (!data) notFound();
  const { hall, audit } = data;
  const pending = parsePending(hall.pendingChanges);
  const d = settings.digits;
  const money = (n: number) => formatMoney(n, settings.currency, d);
  const priceOf = (period: string, dayType: string) =>
    hall.pricing.find((p) => p.period === period && p.dayType === dayType)?.price;
  const pendingDocIds = new Set(pending?.documentIds ?? []);

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/halls"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowRight className="size-4" aria-hidden />
        {t.adminHalls.title}
      </Link>
      <PageHeader title={hall.name} action={<HallStatusBadge status={hall.status} />} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {pending && (
            <Card className="border-status-pending">
              <CardHeader>
                <CardTitle>{t.adminHalls.pendingChanges}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {Object.keys(pending.fields).length > 0 && (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-muted-foreground">
                        <th scope="col" className="py-2 text-start font-medium">
                          {t.adminHalls.field}
                        </th>
                        <th scope="col" className="py-2 text-start font-medium">
                          {t.adminHalls.current}
                        </th>
                        <th scope="col" className="py-2 text-start font-medium">
                          {t.adminHalls.requested}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(pending.fields).map(([key, value]) =>
                        isSensitiveField(key) ? (
                          <tr key={key} className="border-border border-t">
                            <th scope="row" className="py-2 text-start font-medium">
                              {SENSITIVE_FIELD_LABELS[key]}
                            </th>
                            <td className="py-2">{String(hall[key] ?? "—")}</td>
                            <td className="py-2 font-semibold">{String(value ?? "—")}</td>
                          </tr>
                        ) : null,
                      )}
                    </tbody>
                  </table>
                )}
                <PendingChangesPanel hallId={hall.id} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>{t.adminHalls.details}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl>
                <Row label={t.adminHalls.type}>{t.hallType[hall.type]}</Row>
                <Row label={t.adminHalls.location}>
                  {hall.city ? `${hall.city}، ${hall.area}` : "—"}
                </Row>
                <Row label={t.adminHalls.coordinates}>
                  {hall.lat !== null && hall.lng !== null ? (
                    <a
                      dir="ltr"
                      className="text-primary underline-offset-4 hover:underline"
                      href={`https://www.openstreetmap.org/?mlat=${hall.lat}&mlon=${hall.lng}#map=17/${hall.lat}/${hall.lng}`}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      {hall.lat}, {hall.lng}
                    </a>
                  ) : (
                    "—"
                  )}
                </Row>
                <Row label={t.adminHalls.capacity}>
                  {formatNumber(hall.capacityMin, d)} – {formatNumber(hall.capacityMax, d)}
                </Row>
                <Row label={t.adminHalls.description}>
                  <p className="whitespace-pre-line">{hall.description}</p>
                </Row>
                <Row label={t.adminHalls.policies}>
                  <p className="whitespace-pre-line">{hall.policies || t.adminHalls.none}</p>
                </Row>
                <Row label={t.adminHalls.facilities}>
                  {hall.amenities.length ? (
                    <ul className="flex flex-wrap gap-2">
                      {hall.amenities.map((a) => (
                        <li key={a}>
                          <Badge>{a}</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    t.adminHalls.none
                  )}
                </Row>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t.adminHalls.prices}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground">
                    <td />
                    {DAY_TYPES.map((dt) => (
                      <th key={dt} scope="col" className="py-2 text-start font-medium">
                        {t.hallForm.dayType[dt]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERIODS.map((p) => (
                    <tr key={p} className="border-border border-t">
                      <th scope="row" className="py-2 text-start font-medium">
                        {t.period[p]}
                      </th>
                      {DAY_TYPES.map((dt) => {
                        const price = priceOf(p, dt);
                        return (
                          <td key={dt} className="py-2">
                            {price !== undefined ? money(price) : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                {t.adminHalls.photos} ({formatNumber(hall.photos.length, d)})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {hall.photos.length === 0 ? (
                <p className="text-muted-foreground">{t.adminHalls.none}</p>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {hall.photos.map((p, i) => (
                    <li key={p.id} className="flex flex-col gap-2">
                      <div className="bg-muted relative aspect-[4/3] overflow-hidden rounded-md">
                        <Image
                          src={p.url}
                          alt={`${t.adminHalls.photos} ${i + 1}`}
                          fill
                          sizes="(min-width: 640px) 33vw, 50vw"
                          className={
                            p.status === "HIDDEN" ? "object-cover opacity-50" : "object-cover"
                          }
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={p.status === "HIDDEN" ? "danger" : "success"}>
                          {t.adminHalls.photoStatus[p.status]}
                        </Badge>
                        <PhotoModerationButton
                          photoId={p.id}
                          status={p.status}
                          hideLabel={t.adminHalls.hidePhoto}
                          showLabel={t.adminHalls.showPhoto}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t.adminHalls.documents}</CardTitle>
            </CardHeader>
            <CardContent>
              {hall.documents.length === 0 ? (
                <p className="text-muted-foreground">{t.adminHalls.none}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {hall.documents.map((doc) => (
                    <li
                      key={doc.id}
                      className="bg-muted/50 flex flex-wrap items-center gap-3 rounded-md px-3 py-2"
                    >
                      <FileText className="text-muted-foreground size-4" aria-hidden />
                      <span className="font-medium">{t.hallForm.documentKind[doc.kind]}</span>
                      <a
                        href={`/api/hall-documents/${doc.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary min-w-0 flex-1 truncate underline-offset-4 hover:underline"
                        dir="auto"
                      >
                        {doc.fileName || t.hallForm.viewDocument}
                      </a>
                      {pendingDocIds.has(doc.id) ? (
                        <Badge variant="pending">{t.adminHalls.newDocument}</Badge>
                      ) : (
                        <Badge variant={doc.verifiedAt ? "success" : "neutral"}>
                          {doc.verifiedAt ? t.hallForm.verified : t.hallForm.awaitingVerification}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t.adminHalls.actionsTitle}</CardTitle>
              <p className="text-muted-foreground flex gap-2 text-sm">
                <Info className="size-4 shrink-0" aria-hidden />
                {t.adminHalls.noEditNotice}
              </p>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {hall.reviewNote && (
                <div className="bg-muted rounded-md p-3 text-sm">
                  <p className="font-semibold">{t.hallForm.adminNote}</p>
                  <p className="whitespace-pre-line">{hall.reviewNote}</p>
                </div>
              )}
              <HallDecisionPanel hallId={hall.id} actions={adminActionsFor(hall.status)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t.adminHalls.owner}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="text-sm">
                <Row label={t.auth.name}>{hall.manager.name}</Row>
                <Row label={t.auth.email}>
                  <span dir="ltr" className="break-all">
                    {hall.manager.email ?? "—"}
                  </span>
                </Row>
                <Row label={t.auth.phone}>
                  <span dir="ltr">{hall.manager.phone ?? "—"}</span>
                </Row>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t.adminHalls.history}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-3 text-sm">
                {audit.map((a) => (
                  <li key={a.id} className="border-border border-s-2 ps-3">
                    <p className="font-medium">
                      {(t.adminHalls.auditActions as Record<string, string>)[a.action] ?? a.action}
                    </p>
                    <p className="text-muted-foreground">
                      {a.actor?.name ?? "—"} · {formatGregorian(a.createdAt, d)}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
