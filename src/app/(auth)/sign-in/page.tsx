import type { Metadata } from "next";
import Link from "next/link";
import { t } from "@/lib/i18n";
import { safeCallbackUrl } from "@/server/auth/roles";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { PasswordSignInForm } from "@/components/auth/password-sign-in-form";
import { OtpForm } from "@/components/auth/otp-form";

export const metadata: Metadata = { title: t.auth.signInTitle };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const callbackUrl = safeCallbackUrl((await searchParams).callbackUrl) ?? undefined;
  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle as="h1" className="text-2xl">
          {t.auth.signInTitle}
        </CardTitle>
        <CardDescription>{t.auth.signInSubtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs
          label={t.auth.signInTitle}
          tabs={[
            {
              id: "password",
              label: t.auth.withPassword,
              content: <PasswordSignInForm callbackUrl={callbackUrl} />,
            },
            {
              id: "otp",
              label: t.auth.withOtp,
              content: <OtpForm mode="signin" callbackUrl={callbackUrl} />,
            },
          ]}
        />
        <p className="text-muted-foreground mt-6 text-center text-sm">
          {t.auth.noAccount}{" "}
          <Link href="/sign-up" className="text-primary font-medium hover:underline">
            {t.nav.signUp}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
