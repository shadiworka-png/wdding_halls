import type { Metadata } from "next";
import { Users } from "lucide-react";
import type { Role, UserStatus } from "@prisma/client";
import { fmt, t } from "@/lib/i18n";
import { formatNumber } from "@/lib/format";
import { ROLES } from "@/server/auth/roles";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listUsers } from "@/server/admin/users";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/components/hall-dashboard/booking-when";
import { AdminActionDialog } from "@/components/admin/action-dialog";
import { Pager, query } from "@/components/admin/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.admin.users.title };
export const dynamic = "force-dynamic";

/** A-02: every account; suspend or reactivate (never an admin, never yourself). */
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string }>;
}) {
  const me = await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const sp = await searchParams;
  const role = (ROLES as readonly string[]).includes(sp.role ?? "") ? (sp.role as Role) : undefined;
  const status =
    sp.status === "ACTIVE" || sp.status === "SUSPENDED" ? (sp.status as UserStatus) : undefined;
  const q = (sp.q ?? "").slice(0, 100);
  const { users, total, page, pages } = await listUsers(me, {
    q,
    role,
    status,
    page: Number(sp.page) || 1,
  });
  const { digits } = settings;
  const u = t.admin.users;
  const c = t.admin.common;

  return (
    <>
      <PageHeader title={u.title} subtitle={u.subtitle} />
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <Field id="u-q" label={u.searchLabel} className="min-w-64 flex-1">
          <Input name="q" defaultValue={q} />
        </Field>
        <Field id="u-role" label={u.role} className="min-w-40">
          <NativeSelect name="role" defaultValue={role ?? ""}>
            <option value="">{u.allRoles}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t.roles[r]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="u-status" label={u.status} className="min-w-40">
          <NativeSelect name="status" defaultValue={status ?? ""}>
            <option value="">{u.allStatuses}</option>
            <option value="ACTIVE">{u.statuses.ACTIVE}</option>
            <option value="SUSPENDED">{u.statuses.SUSPENDED}</option>
          </NativeSelect>
        </Field>
        <Button type="submit" variant="outline">
          {c.search}
        </Button>
      </form>
      <p className="text-muted-foreground mb-3 text-sm">
        {fmt(c.count, { n: formatNumber(total, digits) })}
      </p>
      {users.length === 0 ? (
        <EmptyState icon={<Users />} title={u.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.auth.name}</TableHead>
              <TableHead>{u.contact}</TableHead>
              <TableHead>{u.role}</TableHead>
              <TableHead>{u.activity}</TableHead>
              <TableHead>{u.joined}</TableHead>
              <TableHead>{u.status}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((x) => (
              <TableRow key={x.id} data-testid={`user-${x.email ?? x.phone}`}>
                <TableCell className="font-medium">
                  {x.name}
                  {x.id === me.id && <span className="text-muted-foreground"> ({u.you})</span>}
                </TableCell>
                <TableCell className="text-sm" dir="ltr">
                  {[x.email, x.phone].filter(Boolean).join(" · ")}
                </TableCell>
                <TableCell>{t.roles[x.role]}</TableCell>
                <TableCell className="text-sm">
                  {x.role === "CUSTOMER" &&
                    fmt(u.bookingsCount, { n: formatNumber(x._count.bookings, digits) })}
                  {x.role === "HALL_MANAGER" &&
                    fmt(u.hallsCount, { n: formatNumber(x._count.managedHalls, digits) })}
                </TableCell>
                <TableCell className="text-sm">
                  {formatDateTime(x.createdAt, digits, settings.timezone)}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-2">
                    <Badge
                      variant={
                        x.status === "ACTIVE"
                          ? "success"
                          : x.status === "DELETED"
                            ? "neutral"
                            : "danger"
                      }
                    >
                      {u.statuses[x.status]}
                    </Badge>
                    {x.role !== "ADMIN" &&
                      x.id !== me.id &&
                      x.status !== "DELETED" &&
                      (x.status === "ACTIVE" ? (
                        <AdminActionDialog
                          action="setUserStatus"
                          base={{ userId: x.id, status: "SUSPENDED" }}
                          trigger={u.suspend}
                          triggerSrLabel={x.name}
                          title={fmt(u.suspendTitle, { name: x.name })}
                          description={u.suspendHint}
                          fields={[
                            { name: "note", label: u.noteLabel, kind: "textarea", required: true },
                          ]}
                          confirm={u.suspend}
                          confirmVariant="danger"
                        />
                      ) : (
                        <AdminActionDialog
                          action="setUserStatus"
                          base={{ userId: x.id, status: "ACTIVE" }}
                          trigger={u.reactivate}
                          triggerSrLabel={x.name}
                          title={fmt(u.reactivateTitle, { name: x.name })}
                          description={u.reactivateHint}
                          confirm={u.reactivate}
                        />
                      ))}
                  </div>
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
        hrefFor={(p) => `/admin/users${query({ q, role, status, page: p })}`}
      />
    </>
  );
}
