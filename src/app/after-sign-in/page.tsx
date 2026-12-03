import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { dashboardPathFor } from "@/server/auth/roles";

/** Sends a freshly signed-in user to their role's dashboard. */
export default async function AfterSignInPage() {
  const user = await getCurrentUser();
  redirect(user ? dashboardPathFor(user.role) : "/sign-in");
}
