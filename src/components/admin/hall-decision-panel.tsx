"use client";

import * as React from "react";
import { t } from "@/lib/i18n";
import { NOTE_REQUIRED, type AdminHallAction } from "@/lib/halls/status";
import { decideHallAction, decidePendingChangesAction } from "@/server/halls/actions";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useHallAction } from "@/components/hall-form/use-hall-action";
import { Notice } from "@/components/hall-form/notice";

const VARIANT: Record<AdminHallAction, ButtonProps["variant"]> = {
  APPROVE: "primary",
  REACTIVATE: "primary",
  REQUEST_CHANGES: "outline",
  HIDE: "outline",
  REJECT: "danger",
  SUSPEND: "danger",
};

function useNote() {
  const [note, setNote] = React.useState("");
  const [noteError, setNoteError] = React.useState<string | null>(null);
  return { note, setNote, noteError, setNoteError };
}

/** Admin review decision: status only. There is no way to edit hall content here. */
export function HallDecisionPanel({
  hallId,
  actions,
}: {
  hallId: string;
  actions: AdminHallAction[];
}) {
  const { note, setNote, noteError, setNoteError } = useNote();
  const { run, pending, formError, notice } = useHallAction();

  if (actions.length === 0)
    return <p className="text-muted-foreground">{t.adminHalls.noActions}</p>;

  function act(action: AdminHallAction) {
    setNoteError(null);
    if (NOTE_REQUIRED.has(action) && note.trim().length < 5) {
      setNoteError(t.errors.noteRequired);
      document.getElementById("decision-note")?.focus();
      return;
    }
    run(() => decideHallAction({ hallId, action, note }), { onOk: () => setNote("") });
  }

  return (
    <div className="flex flex-col gap-4">
      <Field
        id="decision-note"
        label={t.adminHalls.noteLabel}
        hint={t.adminHalls.noteHint}
        error={noteError ?? undefined}
      >
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-3">
        {actions.map((a) => (
          <Button
            key={a}
            type="button"
            variant={VARIANT[a]}
            disabled={pending}
            onClick={() => act(a)}
          >
            {t.adminHalls.actions[a]}
          </Button>
        ))}
      </div>
      <FormError message={formError} />
      <Notice message={notice ? t.adminHalls.done : null} />
    </div>
  );
}

export function PendingChangesPanel({ hallId }: { hallId: string }) {
  const { note, setNote, noteError, setNoteError } = useNote();
  const { run, pending, formError } = useHallAction();

  function decide(approve: boolean) {
    setNoteError(null);
    if (!approve && note.trim().length < 5) {
      setNoteError(t.errors.noteRequired);
      document.getElementById("changes-note")?.focus();
      return;
    }
    run(() => decidePendingChangesAction({ hallId, approve, note }));
  }

  return (
    <div className="flex flex-col gap-4">
      <Field id="changes-note" label={t.adminHalls.noteLabel} error={noteError ?? undefined}>
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button type="button" disabled={pending} onClick={() => decide(true)}>
          {t.adminHalls.approveChanges}
        </Button>
        <Button type="button" variant="danger" disabled={pending} onClick={() => decide(false)}>
          {t.adminHalls.rejectChanges}
        </Button>
      </div>
      <FormError message={formError} />
    </div>
  );
}
