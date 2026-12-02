import "server-only";
import { cache } from "react";
import { forbidden, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "./index";
import { checkAccess, type AppRole } from "./roles";

/**
 * The signed-in user, loaded fresh from the DB so a suspension or role change
 * takes effect at once (the JWT alone could be stale).
 */
export const getCurrentUser = cache(async () => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  return prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      status: true,
      phoneVerifiedAt: true,
      createdAt: true,
    },
  });
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/**
 * Server-side guard for pages, layouts, server actions and route handlers.
 * Not signed in -> redirect to sign-in. Wrong role or suspended -> 403.
 */
export async function requireRole(allowed: readonly AppRole[] | "ANY"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  const result = checkAccess(user, allowed);
  if (result.ok) return user!;
  if (result.reason === "UNAUTHENTICATED") redirect("/sign-in");
  forbidden();
}

export function requireUser(): Promise<CurrentUser> {
  return requireRole("ANY");
}
