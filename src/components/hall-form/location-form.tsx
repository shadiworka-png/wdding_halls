"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MapPin, LocateFixed } from "lucide-react";
import type { z } from "zod";
import { t } from "@/lib/i18n";
import { locationSchema } from "@/lib/validation/hall";
import { updateHallStepAction } from "@/server/halls/actions";
import type { CityConfig } from "@/server/settings/defaults";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { FormError } from "@/components/auth/form-error";
import { errorText } from "@/components/auth/use-action-form";
import { FormActions, SensitiveHint } from "./form-actions";
import { useHallAction } from "./use-hall-action";
import { Notice } from "./notice";
import { LocationPicker } from "@/components/maps/location-picker";

type Values = z.input<typeof locationSchema>;

export function LocationForm({
  hallId,
  cities,
  defaults,
  next,
  backHref,
  approved,
}: {
  hallId: string;
  cities: CityConfig[];
  defaults: { city: string; area: string; lat: number | null; lng: number | null };
  next: string;
  backHref: string;
  approved: boolean;
}) {
  const { register, handleSubmit, setError, setValue, watch, formState } = useForm<Values>({
    resolver: zodResolver(locationSchema, undefined, { raw: true }),
    defaultValues: {
      city: defaults.city,
      area: defaults.area,
      lat: defaults.lat === null ? "" : String(defaults.lat),
      lng: defaults.lng === null ? "" : String(defaults.lng),
    },
  });
  const { run, pending, formError, notice } = useHallAction(setError);
  const [locating, setLocating] = React.useState(false);
  const [geoError, setGeoError] = React.useState<string | null>(null);
  const e = formState.errors;
  const city = watch("city");
  const lat = watch("lat");
  const lng = watch("lng");
  const areas = cities.find((c) => c.name === city)?.areas ?? [];

  function useMyLocation() {
    setGeoError(null);
    if (!("geolocation" in navigator)) return setGeoError(t.hallForm.locationFailed);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue("lat", pos.coords.latitude.toFixed(6), { shouldValidate: true });
        setValue("lng", pos.coords.longitude.toFixed(6), { shouldValidate: true });
        setLocating(false);
      },
      () => {
        setGeoError(t.hallForm.locationFailed);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  const latN = Number(lat);
  const lngN = Number(lng);
  const hasCoords = lat !== "" && lng !== "" && Number.isFinite(latN) && Number.isFinite(lngN);

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={handleSubmit((v) =>
        run(() => updateHallStepAction(hallId, "location", v), { next }),
      )}
    >
      <SensitiveHint show={approved} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="h-city" label={t.hallForm.city} error={errorText(e.city?.message)}>
          <NativeSelect {...register("city", { onChange: () => setValue("area", "") })}>
            <option value="">{t.hallForm.chooseCity}</option>
            {cities.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="h-area" label={t.hallForm.area} error={errorText(e.area?.message)}>
          <NativeSelect {...register("area")} disabled={!city}>
            <option value="">{city ? t.hallForm.chooseArea : t.hallForm.chooseCityFirst}</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <LocationPicker
        lat={hasCoords ? latN : null}
        lng={hasCoords ? lngN : null}
        onChange={(la, ln) => {
          setValue("lat", la.toFixed(6), { shouldValidate: true, shouldDirty: true });
          setValue("lng", ln.toFixed(6), { shouldValidate: true, shouldDirty: true });
        }}
      />
      <p className="text-muted-foreground text-sm">{t.hallForm.coordsHint}</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="h-lat" label={t.hallForm.lat} error={errorText(e.lat?.message)}>
          <Input
            inputMode="decimal"
            dir="ltr"
            className="text-end"
            placeholder="24.7136"
            {...register("lat")}
          />
        </Field>
        <Field id="h-lng" label={t.hallForm.lng} error={errorText(e.lng?.message)}>
          <Input
            inputMode="decimal"
            dir="ltr"
            className="text-end"
            placeholder="46.6753"
            {...register("lng")}
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={useMyLocation}
          disabled={locating}
        >
          <LocateFixed aria-hidden />
          {locating ? t.hallForm.locating : t.hallForm.useMyLocation}
        </Button>
        {hasCoords && (
          <a
            className="text-primary inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
            href={`https://www.openstreetmap.org/?mlat=${latN}&mlon=${lngN}#map=17/${latN}/${lngN}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            <MapPin className="size-4" aria-hidden />
            {t.hallForm.previewOnMap}
          </a>
        )}
      </div>
      <FormError message={geoError} />
      <FormError message={formError} />
      <Notice message={notice} />
      <FormActions pending={pending} backHref={backHref} />
    </form>
  );
}
