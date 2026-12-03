"use client";

import * as React from "react";
import { fmt, t } from "@/lib/i18n";
import { ANNOUNCEMENT_AUDIENCES } from "@/lib/validation/notifications";
import { sendAnnouncementAction } from "@/server/admin/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { Notice } from "@/components/hall-form/notice";
import { useAdminAction } from "./use-admin-action";

const a = t.admin.announcements;

/** A-11: compose and send an announcement. */
export function AnnouncementForm() {
  const act = useAdminAction();
  const [audience, setAudience] = React.useState<string>("ALL");
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [email, setEmail] = React.useState(false);
  const [sms, setSms] = React.useState(false);
  const [sent, setSent] = React.useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-4"
      data-testid="announcement-form"
      onSubmit={(e) => {
        e.preventDefault();
        setSent(null);
        act.run(async () => {
          const result = await sendAnnouncementAction({ audience, title, body, email, sms });
          if (result.ok) {
            setSent(fmt(a.sent, { n: result.message ?? "0" }));
            setTitle("");
            setBody("");
          }
          return result;
        });
      }}
    >
      <Field id="ann-audience" label={a.audience} error={act.fieldErrors.audience}>
        <NativeSelect value={audience} onChange={(e) => setAudience(e.target.value)}>
          {ANNOUNCEMENT_AUDIENCES.map((x) => (
            <option key={x} value={x}>
              {a.audiences[x]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field id="ann-title" label={a.titleField} error={act.fieldErrors.title}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </Field>
      <Field id="ann-body" label={a.body} error={act.fieldErrors.body}>
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          maxLength={1000}
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{a.channelsLegend}</legend>
        <label className="text-muted-foreground flex items-center gap-2">
          <input type="checkbox" className="accent-primary size-4" checked disabled />
          {a.inAppAlways}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-primary size-4"
            checked={email}
            onChange={(e) => setEmail(e.target.checked)}
          />
          {a.email}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-primary size-4"
            checked={sms}
            onChange={(e) => setSms(e.target.checked)}
          />
          {a.sms}
        </label>
        <p className="text-muted-foreground text-sm">{a.channelsHint}</p>
      </fieldset>
      <FormError message={act.formError} />
      <Notice message={sent} />
      <Button type="submit" disabled={act.pending} className="self-start">
        {act.pending ? a.sending : a.send}
      </Button>
    </form>
  );
}
