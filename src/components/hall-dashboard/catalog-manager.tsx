"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import {
  savePackageAction,
  saveServiceAction,
  setCatalogItemActiveAction,
} from "@/server/hall-dashboard/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { FormError } from "@/components/auth/form-error";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useDashboardAction } from "./use-dashboard-action";

export type PackageRow = {
  id: string;
  name: string;
  description: string;
  price: number;
  priceText: string;
  maxGuests: number | null;
  includedItems: string[];
  active: boolean;
  guestsText: string | null;
  usageText: string;
};

export type ServiceRow = {
  id: string;
  name: string;
  priceType: "FLAT" | "PER_GUEST";
  price: number;
  priceText: string;
  active: boolean;
};

const c = () => t.hallDashboard.catalog;
const toUnits = (minor: number) =>
  minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);

/** H-05: packages and add-on services of one hall. */
export function CatalogManager({
  hallId,
  currency,
  packages,
  services,
}: {
  hallId: string;
  currency: string;
  packages: PackageRow[];
  services: ServiceRow[];
}) {
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="packages-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="packages-title" className="text-xl font-semibold">
            {c().packages}
          </h2>
          <PackageDialog hallId={hallId} currency={currency} />
        </div>
        {packages.length === 0 ? (
          <p className="text-muted-foreground">{c().noPackages}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {packages.map((p) => (
              <li key={p.id}>
                <Card className="flex h-full flex-col gap-3 p-5" data-testid={`package-${p.name}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-lg font-semibold">{p.name}</span>
                    <Badge variant={p.active ? "success" : "closed"}>
                      {p.active ? c().active : c().inactive}
                    </Badge>
                  </div>
                  <p className="text-primary font-semibold">{p.priceText}</p>
                  {p.description && (
                    <p className="text-muted-foreground text-sm">{p.description}</p>
                  )}
                  {p.includedItems.length > 0 && (
                    <ul className="list-inside list-disc text-sm">
                      {p.includedItems.map((i) => (
                        <li key={i}>{i}</li>
                      ))}
                    </ul>
                  )}
                  <p className="text-muted-foreground text-xs">
                    {p.guestsText ? `${p.guestsText} · ` : ""}
                    {p.usageText}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2">
                    <PackageDialog hallId={hallId} currency={currency} item={p} />
                    <ActiveToggle
                      hallId={hallId}
                      id={p.id}
                      kind="package"
                      active={p.active}
                      name={p.name}
                    />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="services-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="services-title" className="text-xl font-semibold">
            {c().services}
          </h2>
          <ServiceDialog hallId={hallId} currency={currency} />
        </div>
        {services.length === 0 ? (
          <p className="text-muted-foreground">{c().noServices}</p>
        ) : (
          <ul className="divide-border border-border bg-surface flex flex-col divide-y rounded-lg border">
            {services.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
                data-testid={`service-${s.name}`}
              >
                <div className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {s.name}
                    <Badge variant={s.active ? "success" : "closed"}>
                      {s.active ? c().active : c().inactive}
                    </Badge>
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {s.priceText} · {c().priceTypes[s.priceType]}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <ServiceDialog hallId={hallId} currency={currency} item={s} />
                  <ActiveToggle
                    hallId={hallId}
                    id={s.id}
                    kind="service"
                    active={s.active}
                    name={s.name}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ActiveToggle({
  hallId,
  id,
  kind,
  active,
  name,
}: {
  hallId: string;
  id: string;
  kind: "package" | "service";
  active: boolean;
  name: string;
}) {
  const action = useDashboardAction();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        disabled={action.pending}
        onClick={() =>
          action.run(() => setCatalogItemActiveAction({ hallId, id, kind, active: !active }))
        }
      >
        {active ? c().deactivate : c().activate}
        <span className="sr-only"> {name}</span>
      </Button>
      <FormError message={action.formError} />
    </>
  );
}

function PackageDialog({
  hallId,
  currency,
  item,
}: {
  hallId: string;
  currency: string;
  item?: PackageRow;
}) {
  const [open, setOpen] = React.useState(false);
  const action = useDashboardAction();
  const empty = { name: "", description: "", price: "", maxGuests: "", includedItems: "" };
  const initial = item
    ? {
        name: item.name,
        description: item.description,
        price: toUnits(item.price),
        maxGuests: item.maxGuests ? String(item.maxGuests) : "",
        includedItems: item.includedItems.join("\n"),
      }
    : empty;
  const [v, setV] = React.useState(initial);
  const set =
    (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setV((old) => ({ ...old, [k]: e.target.value }));
  const id = item?.id ?? "new";
  const title = item ? c().editPackage : c().addPackage;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setV(initial);
          action.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant={item ? "outline" : "primary"}>
          {!item && <Plus aria-hidden />}
          {item ? c().edit : c().addPackage}
          {item && <span className="sr-only"> {item.name}</span>}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{c().subtitle}</DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            action.run(
              () => savePackageAction({ hallId, packageId: item?.id ?? null, ...v }),
              () => setOpen(false),
            );
          }}
        >
          <Field id={`pkg-name-${id}`} label={c().name} error={action.fieldErrors.name}>
            <Input value={v.name} onChange={set("name")} required />
          </Field>
          <Field
            id={`pkg-price-${id}`}
            label={fmt(c().price, { currency })}
            error={action.fieldErrors.price}
          >
            <Input value={v.price} onChange={set("price")} inputMode="decimal" dir="ltr" required />
          </Field>
          <Field id={`pkg-guests-${id}`} label={c().maxGuests} error={action.fieldErrors.maxGuests}>
            <Input value={v.maxGuests} onChange={set("maxGuests")} inputMode="numeric" dir="ltr" />
          </Field>
          <Field
            id={`pkg-desc-${id}`}
            label={c().description}
            error={action.fieldErrors.description}
          >
            <Textarea value={v.description} onChange={set("description")} rows={2} />
          </Field>
          <Field
            id={`pkg-items-${id}`}
            label={c().includedItems}
            error={action.fieldErrors.includedItems}
          >
            <Textarea value={v.includedItems} onChange={set("includedItems")} rows={4} />
          </Field>
          <FormError message={action.formError} />
          <div className="flex justify-end">
            <Button type="submit" disabled={action.pending}>
              {action.pending ? c().saving : c().save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ServiceDialog({
  hallId,
  currency,
  item,
}: {
  hallId: string;
  currency: string;
  item?: ServiceRow;
}) {
  const [open, setOpen] = React.useState(false);
  const action = useDashboardAction();
  const initial = item
    ? { name: item.name, priceType: item.priceType, price: toUnits(item.price) }
    : { name: "", priceType: "FLAT" as const, price: "" };
  const [v, setV] = React.useState<{
    name: string;
    priceType: "FLAT" | "PER_GUEST";
    price: string;
  }>(initial);
  const id = item?.id ?? "new";
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setV(initial);
          action.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant={item ? "outline" : "primary"}>
          {!item && <Plus aria-hidden />}
          {item ? c().edit : c().addService}
          {item && <span className="sr-only"> {item.name}</span>}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{item ? c().editService : c().addService}</DialogTitle>
        <DialogDescription>{c().subtitle}</DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            action.run(
              () => saveServiceAction({ hallId, serviceId: item?.id ?? null, ...v }),
              () => setOpen(false),
            );
          }}
        >
          <Field id={`svc-name-${id}`} label={c().name} error={action.fieldErrors.name}>
            <Input
              value={v.name}
              onChange={(e) => setV((o) => ({ ...o, name: e.target.value }))}
              required
            />
          </Field>
          <Field id={`svc-type-${id}`} label={c().priceType}>
            <NativeSelect
              value={v.priceType}
              onChange={(e) =>
                setV((o) => ({ ...o, priceType: e.target.value as "FLAT" | "PER_GUEST" }))
              }
            >
              <option value="FLAT">{c().priceTypes.FLAT}</option>
              <option value="PER_GUEST">{c().priceTypes.PER_GUEST}</option>
            </NativeSelect>
          </Field>
          <Field
            id={`svc-price-${id}`}
            label={fmt(c().price, { currency })}
            error={action.fieldErrors.price}
          >
            <Input
              value={v.price}
              onChange={(e) => setV((o) => ({ ...o, price: e.target.value }))}
              inputMode="decimal"
              dir="ltr"
              required
            />
          </Field>
          <FormError message={action.formError} />
          <div className="flex justify-end">
            <Button type="submit" disabled={action.pending}>
              {action.pending ? c().saving : c().save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
