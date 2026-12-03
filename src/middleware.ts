import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/server/auth/auth.config";
import { checkAccess, requiredRolesForPath, type AppRole } from "@/server/auth/roles";

const { auth } = NextAuth(authConfig);

/**
 * First line of route protection. Pages and actions also call requireRole()
 * on the server, which re-reads the user from the DB (status, role).
 */
export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const required = requiredRolesForPath(pathname);
  if (!required) return NextResponse.next();

  const role = req.auth?.user?.role as AppRole | undefined;
  const result = checkAccess(role ? { role, status: "ACTIVE" } : null, required);
  if (result.ok) return NextResponse.next();

  if (result.reason === "UNAUTHENTICATED") {
    const url = new URL("/sign-in", req.nextUrl);
    url.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  return NextResponse.rewrite(new URL("/forbidden", req.nextUrl), { status: 403 });
});

export const config = {
  matcher: ["/admin/:path*", "/hall-dashboard/:path*", "/account/:path*", "/profile/:path*"],
};
