import { requireRole } from "@/server/auth/session";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["CUSTOMER"]);
  return <div className="mx-auto max-w-6xl px-4 py-10">{children}</div>;
}
