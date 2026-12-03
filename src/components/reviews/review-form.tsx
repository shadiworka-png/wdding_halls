"use client";

import * as React from "react";
import { fmt, t } from "@/lib/i18n";
import { REVIEW_ASPECTS, type ReviewAspect } from "@/lib/reviews/rules";
import { compressPhoto } from "@/lib/image-compress";
import { submitReviewAction } from "@/server/engagement/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useEngagementAction } from "@/components/engagement/use-engagement-action";
import { StarInput } from "./star-input";

/** C-12: the customer rates a completed booking. */
export function ReviewForm({
  bookingId,
  maxPhotos,
  daysLeftText,
}: {
  bookingId: string;
  maxPhotos: number;
  daysLeftText: string;
}) {
  const [rating, setRating] = React.useState(0);
  const [subs, setSubs] = React.useState<Record<ReviewAspect, number>>({
    cleanliness: 0,
    service: 0,
    value: 0,
    location: 0,
  });
  const [comment, setComment] = React.useState("");
  const [files, setFiles] = React.useState<File[]>([]);
  const { run, pending, formError, fieldErrors, setFormError } = useEngagementAction();
  const r = t.reviews;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const form = new FormData();
          form.set("bookingId", bookingId);
          form.set("rating", String(rating));
          for (const a of REVIEW_ASPECTS) form.set(`sub_${a}`, String(subs[a]));
          form.set("comment", comment);
          for (const f of files) {
            const blob = await compressPhoto(f);
            form.append("photos", blob, blob === f ? f.name : "photo.webp");
          }
          return submitReviewAction(form);
        });
      }}
    >
      <p className="text-muted-foreground text-sm">
        {r.formHint} {daysLeftText}
      </p>
      <StarInput
        name="rating"
        legend={r.overall}
        value={rating}
        onChange={setRating}
        error={fieldErrors.rating}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {REVIEW_ASPECTS.map((a) => (
          <StarInput
            key={a}
            name={`sub-${a}`}
            legend={r.aspects[a]}
            value={subs[a]}
            onChange={(v) => setSubs((old) => ({ ...old, [a]: v }))}
            error={fieldErrors[`subRatings.${a}`]}
          />
        ))}
      </div>
      <Field id="review-comment" label={r.comment} hint={r.commentHint} error={fieldErrors.comment}>
        <Textarea
          rows={4}
          maxLength={2000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </Field>
      {maxPhotos > 0 && (
        <Field id="review-photos" label={fmt(r.addPhotos, { n: maxPhotos })} hint={r.photosHint}>
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="file:bg-muted file:text-foreground text-sm file:me-3 file:rounded-md file:border-0 file:px-3 file:py-2"
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              if (list.length > maxPhotos) {
                setFormError(t.errors.tooManyPhotos);
                e.target.value = "";
                setFiles([]);
                return;
              }
              setFormError(null);
              setFiles(list);
            }}
          />
        </Field>
      )}
      <FormError message={formError} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? r.submitting : r.submit}
        </Button>
      </div>
    </form>
  );
}
