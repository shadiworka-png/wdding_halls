import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Heart } from "lucide-react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { OtpForm } from "@/components/auth/otp-form";
import { CustomerEmailSignUpForm } from "@/components/auth/customer-email-sign-up-form";
import { HallManagerSignUpForm } from "@/components/auth/hall-manager-sign-up-form";

export const metadata: Metadata = { title: t.auth.signUpTitle };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const type = (await searchParams).type === "hall" ? "hall" : "customer";
  const options = [
    {
      value: "customer",
      href: "/sign-up",
      icon: Heart,
      title: t.auth.customer,
      desc: t.auth.customerDesc,
    },
    {
      value: "hall",
      href: "/sign-up?type=hall",
      icon: Building2,
      title: t.auth.hallOwner,
      desc: t.auth.hallOwnerDesc,
    },
  ] as const;

  return (
    <Card>
      <CardHeader className="text-center">
        <CardTitle as="h1" className="text-2xl">
          {t.auth.signUpTitle}
        </CardTitle>
        <CardDescription>{t.auth.signUpSubtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        <nav aria-label={t.auth.signUpSubtitle} className="mb-6 grid grid-cols-2 gap-3">
          {options.map(({ value, href, icon: Icon, title, desc }) => (
            <Link
              key={value}
              href={href}
              aria-current={type === value ? "page" : undefined}
              className={cn(
                "flex flex-col items-center gap-1 rounded-md border-2 p-4 text-center transition-colors",
                type === value
                  ? "border-primary bg-primary-soft"
                  : "border-border hover:border-input",
              )}
            >
              <Icon
                className={cn("size-6", type === value ? "text-primary" : "text-muted-foreground")}
                aria-hidden
              />
              <span className="font-semibold">{title}</span>
              <span className="text-muted-foreground text-xs">{desc}</span>
            </Link>
          ))}
        </nav>

        {type === "customer" ? (
          <Tabs
            label={t.auth.customer}
            tabs={[
              { id: "phone", label: t.auth.customerViaPhone, content: <OtpForm mode="signup" /> },
              { id: "email", label: t.auth.customerViaEmail, content: <CustomerEmailSignUpForm /> },
            ]}
          />
        ) : (
          <HallManagerSignUpForm />
        )}

        <p className="text-muted-foreground mt-6 text-center text-sm" data-testid="sign-up-legal">
          {t.auth.legalBefore}{" "}
          <Link href="/terms" className="text-primary font-medium hover:underline">
            {t.auth.legalTerms}
          </Link>{" "}
          {t.auth.legalAnd}
          <Link href="/privacy" className="text-primary font-medium hover:underline">
            {t.auth.legalPrivacy}
          </Link>
          .
        </p>

        <p className="text-muted-foreground mt-3 text-center text-sm">
          {t.auth.haveAccount}{" "}
          <Link href="/sign-in" className="text-primary font-medium hover:underline">
            {t.nav.signIn}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
