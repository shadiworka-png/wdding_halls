import { requireRole } from "@/server/auth/session";

export default async function HallDashboardLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  return <div className="mx-auto max-w-6xl px-4 py-10">{children}</div>;
}
