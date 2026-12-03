"use client";

import * as React from "react";
import Image from "next/image";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatNumber, type DigitStyle } from "@/lib/format";
import {
  moveHallPhotoAction,
  removeHallPhotoAction,
  uploadHallPhotoAction,
} from "@/server/halls/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/auth/form-error";
import { useHallAction } from "./use-hall-action";

const MAX_EDGE = 1600;

/** Resizes and re-encodes a photo in the browser before upload (falls back to the original). */
async function compress(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", 0.82));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export function PhotoManager({
  hallId,
  hallName,
  photos,
  min,
  max,
  digits,
}: {
  hallId: string;
  hallName: string;
  photos: { id: string; url: string }[];
  min: number;
  max: number;
  digits: DigitStyle;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState<{ id: string; preview: string }[]>([]);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const { run, pending, formError } = useHallAction();
  const remaining = max - photos.length;

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploadError(null);
    const list = Array.from(files).slice(0, Math.max(0, remaining));
    if (files.length > list.length) setUploadError(t.errors.tooManyPhotos);
    const queue = list.map((f, i) => ({
      id: `${Date.now()}-${i}`,
      file: f,
      preview: URL.createObjectURL(f),
    }));
    setUploading(queue.map(({ id, preview }) => ({ id, preview })));
    for (const item of queue) {
      const blob = await compress(item.file);
      const form = new FormData();
      form.append("file", blob, blob === item.file ? item.file.name : "photo.webp");
      try {
        const result = await uploadHallPhotoAction(hallId, form);
        if (!result.ok) setUploadError(t.errors[result.error] ?? t.errors.generic);
      } catch {
        setUploadError(t.errors.generic);
      }
      URL.revokeObjectURL(item.preview);
      setUploading((u) => u.filter((x) => x.id !== item.id));
    }
    if (inputRef.current) inputRef.current.value = "";
    run(async () => ({ ok: true }));
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted-foreground text-sm">
        {fmt(t.hallForm.photosIntro, {
          min: formatNumber(min, digits),
          max: formatNumber(max, digits),
        })}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          id="photo-input"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          onChange={(e) => onFiles(e.target.files)}
          disabled={remaining <= 0 || uploading.length > 0}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          disabled={remaining <= 0 || uploading.length > 0}
        >
          <ImagePlus aria-hidden />
          {uploading.length > 0 ? t.hallForm.uploading : t.hallForm.addPhotos}
        </Button>
        <span className="text-muted-foreground text-sm" aria-live="polite">
          {fmt(t.hallForm.photosCount, {
            n: formatNumber(photos.length, digits),
            max: formatNumber(max, digits),
          })}
        </span>
      </div>
      <FormError message={uploadError ?? formError} />
      {photos.length === 0 && uploading.length === 0 ? (
        <p className="text-muted-foreground border-border rounded-lg border border-dashed p-8 text-center">
          {t.hallForm.noPhotos}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((p, i) => (
            <li key={p.id} className="border-border bg-surface overflow-hidden rounded-lg border">
              <div className="bg-muted relative aspect-[4/3]">
                <Image
                  src={p.url}
                  alt={fmt(t.hallForm.photoAlt, { n: i + 1, hall: hallName })}
                  fill
                  sizes="(min-width: 1024px) 25vw, 50vw"
                  className="object-cover"
                />
                {i === 0 && (
                  <Badge className="absolute start-2 top-2" variant="primary">
                    {t.hallForm.cover}
                  </Badge>
                )}
              </div>
              <div className="flex items-center justify-between gap-1 p-1">
                <div className="flex">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`${t.hallForm.moveUp} ${i + 1}`}
                    disabled={pending || i === 0}
                    onClick={() =>
                      run(() => moveHallPhotoAction({ hallId, photoId: p.id, direction: "up" }))
                    }
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`${t.hallForm.moveDown} ${i + 1}`}
                    disabled={pending || i === photos.length - 1}
                    onClick={() =>
                      run(() => moveHallPhotoAction({ hallId, photoId: p.id, direction: "down" }))
                    }
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="text-danger"
                  aria-label={`${t.hallForm.removePhoto} ${i + 1}`}
                  disabled={pending}
                  onClick={() => run(() => removeHallPhotoAction(hallId, p.id))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          ))}
          {uploading.map((u) => (
            <li key={u.id} className="border-border overflow-hidden rounded-lg border opacity-60">
              <div className="bg-muted relative aspect-[4/3]">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
                <img src={u.preview} alt="" className="size-full object-cover" />
              </div>
              <p className="p-2 text-center text-sm">{t.hallForm.uploading}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
