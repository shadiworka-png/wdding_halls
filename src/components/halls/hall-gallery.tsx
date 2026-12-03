"use client";

import * as React from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { t, fmt } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Large main photo with a row of thumbnails. */
export function HallGallery({ photos }: { photos: { id: string; url: string; alt: string }[] }) {
  const [index, setIndex] = React.useState(0);
  const current = photos[index];

  if (!current) {
    return (
      <div className="bg-muted text-muted-foreground flex aspect-[16/9] flex-col items-center justify-center gap-2 rounded-lg">
        <ImageOff className="size-8" aria-hidden />
        <p>{t.hallPage.noPhotos}</p>
      </div>
    );
  }

  return (
    <section aria-label={t.hallPage.gallery} className="flex flex-col gap-3">
      <div className="bg-muted relative aspect-[16/9] overflow-hidden rounded-lg">
        <Image
          src={current.url}
          alt={current.alt}
          fill
          priority
          sizes="(min-width: 1024px) 66vw, 100vw"
          className="object-cover"
        />
      </div>
      {photos.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((p, i) => (
            <li key={p.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={fmt(t.hallPage.showPhoto, { n: i + 1 })}
                aria-pressed={i === index}
                className={cn(
                  "bg-muted relative block h-16 w-24 overflow-hidden rounded-md border-2 sm:h-20 sm:w-28",
                  i === index
                    ? "border-primary"
                    : "border-transparent opacity-80 hover:opacity-100",
                )}
              >
                <Image src={p.url} alt="" fill sizes="112px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
