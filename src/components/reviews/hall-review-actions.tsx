"use client";

import * as React from "react";
import { t } from "@/lib/i18n";
import { flagReviewAction, replyToReviewAction } from "@/server/engagement/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useEngagementAction } from "@/components/engagement/use-engagement-action";

/** H-11: one public reply per review; A-08: report a review to the admin. */
export function HallReviewActions({
  reviewId,
  canReply,
  canFlag,
}: {
  reviewId: string;
  canReply: boolean;
  canFlag: boolean;
}) {
  const [replying, setReplying] = React.useState(false);
  const [reply, setReply] = React.useState("");
  const { run, pending, formError, fieldErrors } = useEngagementAction();
  const r = t.reviews;
  if (!canReply && !canFlag) return null;
  return (
    <div className="flex flex-col gap-3">
      {replying ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => replyToReviewAction({ reviewId, reply }),
              () => setReplying(false),
            );
          }}
        >
          <Field id={`reply-${reviewId}`} label={r.replyLabel} error={fieldErrors.reply}>
            <Textarea
              rows={3}
              maxLength={1000}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
          </Field>
          <FormError message={formError} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? r.sending : r.sendReply}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setReplying(false)}>
              {r.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canReply && (
            <Button size="sm" variant="outline" onClick={() => setReplying(true)}>
              {r.reply}
            </Button>
          )}
          {canFlag && <FlagDialog reviewId={reviewId} />}
        </div>
      )}
    </div>
  );
}

function FlagDialog({ reviewId }: { reviewId: string }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const { run, pending, formError, fieldErrors } = useEngagementAction();
  const r = t.reviews;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          {r.flag}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{r.flagTitle}</DialogTitle>
        <DialogDescription>{r.flagHint}</DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => flagReviewAction({ reviewId, reason }),
              () => setOpen(false),
            );
          }}
        >
          <Field id={`flag-${reviewId}`} label={r.flagReason} error={fieldErrors.reason}>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <FormError message={formError} />
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {r.cancel}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? r.sending : r.sendFlag}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
