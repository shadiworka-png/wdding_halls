import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { HALL_STEPS, type HallStep } from "@/lib/halls/completeness";
import { hasBeenApproved, managerCanEdit } from "@/lib/halls/status";
import { loadManagerHallPage } from "@/server/halls/manager-page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HallStatusBadge } from "@/components/halls/hall-status-badge";
import { StepNav } from "@/components/hall-form/step-nav";
import { BasicsForm } from "@/components/hall-form/basics-form";
import { LocationForm } from "@/components/hall-form/location-form";
import { CapacityForm } from "@/components/hall-form/capacity-form";
import { PricesForm } from "@/components/hall-form/prices-form";
import { FacilitiesForm } from "@/components/hall-form/facilities-form";
import { PhotoManager } from "@/components/hall-form/photo-manager";
import { DocumentManager } from "@/components/hall-form/document-manager";

type Params = { id: string; step: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { step } = await params;
  const label = (t.hallForm.steps as Record<string, string>)[step];
  return { title: label ?? t.hallForm.newTitle };
}

export default async function EditHallStepPage({ params }: { params: Promise<Params> }) {
  const { id, step: rawStep } = await params;
  if (!(HALL_STEPS as readonly string[]).includes(rawStep)) notFound();
  const step = rawStep as HallStep;
  const { hall, settings, editView, missing } = await loadManagerHallPage(id);
  const overview = `/hall-dashboard/halls/${hall.id}`;
  if (!managerCanEdit(hall.status)) redirect(overview);

  const index = HALL_STEPS.indexOf(step);
  const nextStep = HALL_STEPS[index + 1];
  const next = nextStep ? `${overview}/edit/${nextStep}` : overview;
  const backHref = index > 0 ? `${overview}/edit/${HALL_STEPS[index - 1]}` : overview;
  const approved = hasBeenApproved(hall.status);

  let body: React.ReactNode;
  switch (step) {
    case "basics":
      body = (
        <BasicsForm
          hallId={hall.id}
          next={next}
          approved={approved}
          defaults={{
            name: editView.name,
            type: editView.type,
            description: editView.description,
            policies: editView.policies,
          }}
        />
      );
      break;
    case "location":
      body = (
        <LocationForm
          hallId={hall.id}
          cities={settings.cities}
          defaults={editView}
          next={next}
          backHref={backHref}
          approved={approved}
        />
      );
      break;
    case "capacity":
      body = (
        <CapacityForm
          hallId={hall.id}
          defaults={editView}
          next={next}
          backHref={backHref}
          approved={approved}
        />
      );
      break;
    case "prices":
      body = (
        <PricesForm
          hallId={hall.id}
          prices={hall.pricing}
          currencyLabel={settings.currency === "SAR" ? t.common.sar : settings.currency}
          next={next}
          backHref={backHref}
        />
      );
      break;
    case "facilities":
      body = (
        <FacilitiesForm
          hallId={hall.id}
          options={[...new Set([...settings.amenities, ...hall.amenities])]}
          selected={hall.amenities}
          next={next}
          backHref={backHref}
        />
      );
      break;
    case "photos":
      body = (
        <>
          <PhotoManager
            hallId={hall.id}
            hallName={hall.name}
            photos={hall.photos.map((p) => ({
              id: p.id,
              url: p.url,
              hidden: p.status === "HIDDEN",
            }))}
            min={settings.minHallPhotos}
            max={settings.maxHallPhotos}
            digits={settings.digits}
          />
          <ContinueLink href={next} />
        </>
      );
      break;
    case "documents":
      body = (
        <>
          <DocumentManager
            hallId={hall.id}
            canRemoveVerified={!approved}
            documents={hall.documents.map((d) => ({
              id: d.id,
              kind: d.kind,
              fileName: d.fileName,
              verified: d.verifiedAt !== null,
            }))}
          />
          <ContinueLink href={next} label={t.hallForm.backToHall} />
        </>
      );
      break;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={overview}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          <ArrowRight className="size-4" aria-hidden />
          {hall.name}
        </Link>
        <HallStatusBadge status={hall.status} />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[14rem_1fr]">
        <div className="min-w-0">
          <StepNav hallId={hall.id} current={step} missing={missing} />
        </div>
        <Card className="min-w-0">
          <CardHeader>
            <p className="text-muted-foreground text-sm">
              {fmt(t.hallForm.stepOf, { n: index + 1, total: HALL_STEPS.length })}
            </p>
            <CardTitle as="h1">{t.hallForm.steps[step]}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">{body}</CardContent>
        </Card>
      </div>
    </div>
  );
}

function ContinueLink({ href, label = t.hallForm.continue }: { href: string; label?: string }) {
  return (
    <div>
      <Link
        href={href}
        className="bg-primary text-primary-foreground hover:bg-primary-hover inline-flex h-11 items-center rounded-md px-5 font-medium"
      >
        {label}
      </Link>
    </div>
  );
}
