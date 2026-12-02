import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { dashboardPathFor } from "@/server/auth/roles";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (user && user.status === "ACTIVE") redirect(dashboardPathFor(user.role));
  return <div className="mx-auto flex w-full max-w-md flex-col px-4 py-12">{children}</div>;
}
