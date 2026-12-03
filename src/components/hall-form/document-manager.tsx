"use client";

import * as React from "react";
import { FileText, Trash2, Upload } from "lucide-react";
import { t } from "@/lib/i18n";
import { DOCUMENT_KINDS } from "@/lib/validation/hall";
import { REQUIRED_DOCUMENT_KINDS } from "@/lib/halls/completeness";
import { removeHallDocumentAction, uploadHallDocumentAction } from "@/server/halls/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/auth/form-error";
import { useHallAction } from "./use-hall-action";
import { Notice } from "./notice";

type Doc = {
  id: string;
  kind: (typeof DOCUMENT_KINDS)[number];
  fileName: string;
  verified: boolean;
};

export function DocumentManager({
  hallId,
  documents,
  canRemoveVerified,
}: {
  hallId: string;
  documents: Doc[];
  canRemoveVerified: boolean;
}) {
  const { run, pending, formError, notice } = useHallAction();
  const required = REQUIRED_DOCUMENT_KINDS as readonly string[];

  function upload(kind: Doc["kind"], file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file, file.name);
    run(() => uploadHallDocumentAction(hallId, form));
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted-foreground text-sm">{t.hallForm.documentsIntro}</p>
      <ul className="flex flex-col gap-4">
        {DOCUMENT_KINDS.map((kind) => {
          const docs = documents.filter((d) => d.kind === kind);
          const inputId = `doc-${kind}`;
          return (
            <li key={kind} className="border-border bg-surface rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold">{t.hallForm.documentKind[kind]}</h3>
                  {required.includes(kind) && (
                    <Badge variant="neutral">{t.hallForm.required}</Badge>
                  )}
                </div>
                <div>
                  <input
                    id={inputId}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={pending}
                    onChange={(e) => {
                      upload(kind, e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <Button asChild variant="outline" size="sm">
                    <label htmlFor={inputId} className="cursor-pointer">
                      <Upload aria-hidden />
                      {t.hallForm.uploadDocument}
                      <span className="sr-only"> {t.hallForm.documentKind[kind]}</span>
                    </label>
                  </Button>
                </div>
              </div>
              {docs.length === 0 ? (
                <p className="text-muted-foreground mt-2 text-sm">{t.hallForm.noDocument}</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {docs.map((d) => (
                    <li
                      key={d.id}
                      className="bg-muted/50 flex flex-wrap items-center gap-3 rounded-md px-3 py-2"
                    >
                      <FileText className="text-muted-foreground size-4" aria-hidden />
                      <a
                        href={`/api/hall-documents/${d.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary min-w-0 flex-1 truncate underline-offset-4 hover:underline"
                        dir="auto"
                      >
                        {d.fileName || t.hallForm.viewDocument}
                      </a>
                      <Badge variant={d.verified ? "success" : "pending"}>
                        {d.verified ? t.hallForm.verified : t.hallForm.awaitingVerification}
                      </Badge>
                      {(!d.verified || canRemoveVerified) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-danger"
                          disabled={pending}
                          onClick={() => run(() => removeHallDocumentAction(hallId, d.id))}
                        >
                          <Trash2 aria-hidden />
                          {t.hallForm.removeDocument}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <FormError message={formError} />
      <Notice message={notice} />
    </div>
  );
}
