import type { Metadata } from "next";
import { ScrollText } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { AUDIT_ENTITY_TYPES, listAuditLog } from "@/server/admin/audit";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { formatDateTime } from "@/components/hall-dashboard/booking-when";
import { auditActionLabel, auditJson } from "@/components/admin/audit-label";
import { Pager, query } from "@/components/admin/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.admin.audit.title };
export const dynamic = "force-dynamic";

/** A-12: the append-only audit log (read-only). */
export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; action?: string; id?: string; page?: string }>;
}) {
  const user = await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const sp = await searchParams;
  const entityType = (AUDIT_ENTITY_TYPES as readonly string[]).includes(sp.entity ?? "")
    ? sp.entity
    : undefined;
  const action = /^[A-Z_]{1,60}$/.test(sp.action ?? "") ? sp.action : undefined;
  const entityId = /^[a-z0-9]{1,40}$/.test(sp.id ?? "") ? sp.id : undefined;
  const { rows, total, page, pages, actions } = await listAuditLog(user, {
    entityType,
    action,
    entityId,
    page: Number(sp.page) || 1,
  });
  const { digits } = settings;
  const a = t.admin.audit;
  const c = t.admin.common;

  return (
    <>
      <PageHeader title={a.title} subtitle={a.subtitle} />
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <Field id="au-entity" label={a.entity} className="min-w-40">
          <NativeSelect name="entity" defaultValue={entityType ?? ""}>
            <option value="">{a.allEntities}</option>
            {AUDIT_ENTITY_TYPES.map((e) => (
              <option key={e} value={e}>
                {a.entities[e]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="au-action" label={a.action} className="min-w-56">
          <NativeSelect name="action" defaultValue={action ?? ""}>
            <option value="">{a.allActions}</option>
            {actions.map((x) => (
              <option key={x} value={x}>
                {auditActionLabel(x)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button type="submit" variant="outline">
          {c.apply}
        </Button>
      </form>
      <p className="text-muted-foreground mb-3 text-sm">
        {fmt(c.count, { n: formatNumber(total, digits) })}
      </p>
      {rows.length === 0 ? (
        <EmptyState icon={<ScrollText />} title={a.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{a.at}</TableHead>
              <TableHead>{a.action}</TableHead>
              <TableHead>{a.entity}</TableHead>
              <TableHead>{a.actor}</TableHead>
              <TableHead>{a.changes}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="text-sm whitespace-nowrap">
                  {formatDateTime(r.createdAt, digits, settings.timezone)}
                </TableCell>
                <TableCell className="font-medium">{auditActionLabel(r.action)}</TableCell>
                <TableCell className="text-sm">
                  {(a.entities as Record<string, string>)[r.entityType] ?? r.entityType}
                  <span className="text-muted-foreground block font-mono text-xs" dir="ltr">
                    {r.entityId}
                  </span>
                </TableCell>
                <TableCell className="text-sm">
                  {r.actor ? `${r.actor.name} (${t.roles[r.actor.role]})` : a.system}
                </TableCell>
                <TableCell className="max-w-md">
                  {r.before !== null && (
                    <code className="text-muted-foreground block truncate text-xs" dir="ltr">
                      {a.before}: {auditJson(r.before)}
                    </code>
                  )}
                  {r.after !== null && (
                    <code className="block truncate text-xs" dir="ltr">
                      {a.after}: {auditJson(r.after)}
                    </code>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Pager
        page={page}
        pages={pages}
        digits={digits}
        hrefFor={(p) =>
          `/admin/audit${query({ entity: entityType, action, id: entityId, page: p })}`
        }
      />
    </>
  );
}
