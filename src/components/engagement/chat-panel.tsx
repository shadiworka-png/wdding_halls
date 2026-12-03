"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { fmt, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { sendMessageAction } from "@/server/engagement/actions";
import { MESSAGE_MAX } from "@/lib/validation/engagement";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useEngagementAction } from "./use-engagement-action";

export type ChatMessageView = {
  id: string;
  side: "CUSTOMER" | "HALL";
  body: string;
  createdAt: string;
  readAt: string | null;
  mine: boolean;
};

const REFRESH_MS = 15_000;

/**
 * C-14: the booking chat. Messages come from the server page; while the tab
 * is visible the page refreshes every 15 s to pick up replies.
 */
export function ChatPanel({
  bookingId,
  role,
  state,
  masked,
  hallName,
  customerName,
  messages,
  timeZone,
  digits,
}: {
  bookingId: string;
  role: "CUSTOMER" | "HALL" | "ADMIN";
  state: "open" | "readOnly";
  masked: boolean;
  hallName: string;
  customerName: string;
  messages: ChatMessageView[];
  timeZone: string;
  digits: "latn" | "arab";
}) {
  const router = useRouter();
  const [body, setBody] = React.useState("");
  const { run, pending, formError, fieldErrors } = useEngagementAction();
  const listRef = React.useRef<HTMLOListElement>(null);
  const c = t.chat;

  React.useEffect(() => {
    if (state !== "open") return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [router, state]);

  React.useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const time = (iso: string) =>
    new Intl.DateTimeFormat(`ar-u-nu-${digits}`, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(new Date(iso));
  const author = (m: ChatMessageView) =>
    m.mine ? c.you : m.side === "HALL" ? hallName : fmt(c.customer, { name: customerName });
  const title = role === "CUSTOMER" ? c.title : role === "HALL" ? c.titleHall : c.titleAdmin;

  return (
    <section
      id="chat"
      aria-labelledby="chat-title"
      className="border-border bg-surface flex scroll-mt-24 flex-col gap-4 rounded-lg border p-6"
    >
      <div>
        <h2 id="chat-title" className="text-xl font-semibold">
          {title}
        </h2>
        {role === "CUSTOMER" && <p className="text-muted-foreground text-sm">{c.hint}</p>}
        {masked && <p className="text-muted-foreground text-sm">{c.maskedNote}</p>}
      </div>

      {messages.length === 0 ? (
        <p className="text-muted-foreground text-sm">{c.empty}</p>
      ) : (
        <ol
          ref={listRef}
          className="flex max-h-96 flex-col gap-3 overflow-y-auto"
          aria-live="polite"
          aria-relevant="additions"
        >
          {messages.map((m) => (
            <li
              key={m.id}
              data-testid="chat-message"
              className={cn(
                "flex max-w-[85%] flex-col gap-1 rounded-lg px-4 py-2.5",
                m.mine ? "bg-primary-soft self-start" : "bg-muted self-end",
              )}
            >
              <span className="text-xs font-semibold">{author(m)}</span>
              <p className="break-words whitespace-pre-line">{m.body}</p>
              <span className="text-muted-foreground text-xs">
                {time(m.createdAt)}
                {m.mine && role !== "ADMIN" && ` · ${m.readAt ? c.read : c.sent}`}
              </span>
            </li>
          ))}
        </ol>
      )}

      {role === "ADMIN" ? (
        <p className="text-muted-foreground text-sm">{c.adminReadOnly}</p>
      ) : state === "open" ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!body.trim()) return;
            run(
              () => sendMessageAction({ bookingId, body }),
              () => setBody(""),
            );
          }}
        >
          <label htmlFor="chat-body" className="sr-only">
            {c.label}
          </label>
          <Textarea
            id="chat-body"
            rows={3}
            maxLength={MESSAGE_MAX}
            placeholder={c.placeholder}
            value={body}
            aria-invalid={fieldErrors.body ? true : undefined}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey))
                e.currentTarget.form?.requestSubmit();
            }}
          />
          <FormError message={fieldErrors.body ?? formError} />
          <div>
            <Button type="submit" size="sm" disabled={pending || !body.trim()}>
              {pending ? c.sending : c.send}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-muted-foreground text-sm">{c.closed}</p>
      )}
    </section>
  );
}
