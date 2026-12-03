import type { Metadata } from "next";
import { Users } from "lucide-react";
import { t } from "@/lib/i18n";
import { requireRole } from "@/server/auth/session";
import { listDashboardHalls } from "@/server/hall-dashboard/access";
import { listStaff } from "@/server/hall-dashboard/staff";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StaffInviteForm, StaffLinkControls } from "@/components/hall-dashboard/staff-forms";

export const metadata: Metadata = { title: t.hallDashboard.staff.title };
export const dynamic = "force-dynamic";

/** H-14: the manager's staff, their halls and rights, and the invite form. */
export default async function HallStaffPage() {
  const user = await requireRole(["HALL_MANAGER"]);
  const [halls, people] = await Promise.all([listDashboardHalls(user), listStaff(user)]);
  const s = t.hallDashboard.staff;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={s.title} subtitle={s.subtitle} />

      <Card>
        <CardHeader>
          <CardTitle>{s.inviteTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {halls.length === 0 ? (
            <p className="text-muted-foreground">{s.noHalls}</p>
          ) : (
            <StaffInviteForm halls={halls.map((h) => ({ id: h.id, name: h.name }))} />
          )}
        </CardContent>
      </Card>

      {people.length === 0 ? (
        <EmptyState icon={<Users />} title={s.empty} description={s.emptyHint} />
      ) : (
        <ul className="flex flex-col gap-4">
          {people.map((p) => (
            <li key={p.user.id}>
              <Card className="flex flex-col gap-4 p-5" data-testid={`staff-${p.user.phone}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold">{p.user.name}</span>
                  <span className="text-muted-foreground text-sm" dir="ltr">
                    {p.user.phone}
                  </span>
                  {p.user.status === "SUSPENDED" ? (
                    <Badge variant="danger">{s.suspended}</Badge>
                  ) : (
                    !p.user.phoneVerifiedAt && <Badge variant="pending">{s.notSignedIn}</Badge>
                  )}
                </div>
                <ul className="divide-border flex flex-col divide-y">
                  {p.links.map((l) => (
                    <li
                      key={l.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2"
                    >
                      <span>
                        <span className="font-medium">{l.hall.name}</span>
                        <span className="text-muted-foreground ms-2 text-sm">
                          {s.viewOnly}
                          {l.canBlockDates && ` + ${s.blockRight}`}
                        </span>
                      </span>
                      <StaffLinkControls
                        staffId={l.id}
                        staffName={p.user.name}
                        hallName={l.hall.name}
                        canBlockDates={l.canBlockDates}
                      />
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
