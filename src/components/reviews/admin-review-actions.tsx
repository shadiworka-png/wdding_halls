"use client";

import * as React from "react";
import { t } from "@/lib/i18n";
import { moderatePhotoAction, moderateReviewAction } from "@/server/engagement/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useEngagementAction } from "@/components/engagement/use-engagement-action";

/** A-08: hide (with a reason), restore, or dismiss a report. */
export function AdminReviewActions({
  reviewId,
  status,
}: {
  reviewId: string;
  status: "VISIBLE" | "FLAGGED" | "HIDDEN";
}) {
  const { run, pending, formError } = useEngagementAction();
  const r = t.reviews;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {status !== "HIDDEN" && <HideDialog reviewId={reviewId} />}
        {status === "FLAGGED" && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => run(() => moderateReviewAction({ reviewId, action: "dismissFlag" }))}
          >
            {r.dismiss}
          </Button>
        )}
        {status === "HIDDEN" && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => run(() => moderateReviewAction({ reviewId, action: "restore" }))}
          >
            {r.restore}
          </Button>
        )}
      </div>
      <FormError message={formError} />
    </div>
  );
}

function HideDialog({ reviewId }: { reviewId: string }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const { run, pending, formError, fieldErrors } = useEngagementAction();
  const r = t.reviews;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="danger">
          {r.hide}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{r.hideTitle}</DialogTitle>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => moderateReviewAction({ reviewId, action: "hide", reason }),
              () => setOpen(false),
            );
          }}
        >
          <Field id={`hide-${reviewId}`} label={r.hideReason} error={fieldErrors.reason}>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <FormError message={formError} />
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {r.cancel}
              </Button>
            </DialogClose>
            <Button type="submit" variant="danger" disabled={pending}>
              {r.hide}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A-08: hide or show one hall photo. */
export function PhotoModerationButton({
  photoId,
  status,
  hideLabel,
  showLabel,
}: {
  photoId: string;
  status: "VISIBLE" | "HIDDEN";
  hideLabel: string;
  showLabel: string;
}) {
  const { run, pending, formError } = useEngagementAction();
  const next = status === "VISIBLE" ? "HIDDEN" : "VISIBLE";
  return (
    <div className="flex flex-col gap-1">
      <Button
        size="sm"
        variant={status === "VISIBLE" ? "outline" : "secondary"}
        disabled={pending}
        onClick={() => run(() => moderatePhotoAction({ photoId, status: next }))}
      >
        {status === "VISIBLE" ? hideLabel : showLabel}
      </Button>
      <FormError message={formError} />
    </div>
  );
}
