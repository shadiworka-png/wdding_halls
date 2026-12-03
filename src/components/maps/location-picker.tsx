"use client";

import * as React from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { t } from "@/lib/i18n";

/**
 * Interactive map to place the hall (H-01, deferred from Phase 3). Click the
 * map or drag the pin; the latitude / longitude inputs stay the source of
 * truth (and the keyboard way to set the location). OpenStreetMap tiles by
 * default; NEXT_PUBLIC_MAP_TILE_URL can point at another tile server.
 */
const TILE_URL =
  process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
// Fallback centre when no location is set yet (Riyadh).
const DEFAULT_CENTER: [number, number] = [24.7136, 46.6753];

const PIN = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="42" viewBox="0 0 32 42" aria-hidden="true"><path d="M16 0C7.2 0 0 7.2 0 16c0 12 16 26 16 26s16-14 16-26C32 7.2 24.8 0 16 0z" fill="#7b2d4f"/><circle cx="16" cy="16" r="6" fill="#fff"/></svg>`;

export function LocationPicker({
  lat,
  lng,
  onChange,
}: {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number, lng: number) => void;
}) {
  const el = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<LeafletMap | null>(null);
  const marker = React.useRef<Marker | null>(null);
  const placeRef = React.useRef<((ll: { lat: number; lng: number }) => void) | null>(null);
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const [status, setStatus] = React.useState<"loading" | "ready" | "failed">("loading");
  const initial = React.useRef({ lat, lng });

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const L = (await import("leaflet")).default;
        if (cancelled || !el.current) return;
        const icon = L.divIcon({
          html: PIN,
          className: "",
          iconSize: [32, 42],
          iconAnchor: [16, 42],
        });
        const start = initial.current;
        const has = start.lat !== null && start.lng !== null;
        const m = L.map(el.current, {
          center: has ? [start.lat!, start.lng!] : DEFAULT_CENTER,
          zoom: has ? 16 : 11,
        });
        L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
        const place = (latlng: { lat: number; lng: number }) => {
          if (!marker.current) {
            marker.current = L.marker(latlng, { icon, draggable: true, keyboard: false }).addTo(m);
            marker.current.on("dragend", () => {
              const p = marker.current!.getLatLng();
              onChangeRef.current(round(p.lat), round(p.lng));
            });
          } else marker.current.setLatLng(latlng);
        };
        placeRef.current = place;
        if (has) place({ lat: start.lat!, lng: start.lng! });
        m.on("click", (e) => {
          place(e.latlng);
          onChangeRef.current(round(e.latlng.lat), round(e.latlng.lng));
        });
        map.current = m;
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("failed");
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
      placeRef.current = null;
    };
  }, []);

  // Follow coordinates typed into the inputs (or set by "use my location").
  React.useEffect(() => {
    const m = map.current;
    if (!m || lat === null || lng === null) return;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    const ll = { lat, lng };
    placeRef.current?.(ll);
    m.panTo(ll);
  }, [lat, lng]);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-sm">{t.map.pickerHint}</p>
      <div
        ref={el}
        dir="ltr"
        role="application"
        aria-label={t.map.pickerLabel}
        className="border-border bg-muted relative z-0 aspect-[16/10] w-full overflow-hidden rounded-lg border"
      >
        {status !== "ready" && (
          <p className="text-muted-foreground absolute inset-0 flex items-center justify-center text-sm">
            {status === "loading" ? t.map.loading : t.map.failed}
          </p>
        )}
      </div>
    </div>
  );
}

function round(n: number) {
  return Math.round(n * 1e6) / 1e6;
}
