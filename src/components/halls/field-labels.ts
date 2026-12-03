import { t } from "@/lib/i18n";
import type { SensitiveField } from "@/lib/halls/edit-rules";

export const SENSITIVE_FIELD_LABELS: Record<SensitiveField, string> = {
  name: t.hallForm.name,
  city: t.hallForm.city,
  area: t.hallForm.area,
  lat: t.hallForm.lat,
  lng: t.hallForm.lng,
  capacityMin: t.hallForm.capacityMin,
  capacityMax: t.hallForm.capacityMax,
};
