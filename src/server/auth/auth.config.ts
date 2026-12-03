import type { NextAuthConfig } from "next-auth";
import type { AppRole } from "./roles";

/**
 * Edge-safe Auth.js config (no Prisma, no bcrypt) shared by middleware and
 * the full server config. Sessions are JWTs that carry the user's id and role.
 */
export const authConfig = {
  pages: { signIn: "/sign-in" },
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      if (token.uid) session.user.id = token.uid;
      if (token.role) session.user.role = token.role as AppRole;
      return session;
    },
  },
} satisfies NextAuthConfig;
