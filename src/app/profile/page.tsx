import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { formatGregorian, formatHijri } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ProfileNameForm } from "@/components/auth/profile-name-form";
import { NotificationPrefsForm } from "@/components/notifications/notification-prefs-form";
import { parsePrefs } from "@/lib/notifications/channels";
import { prisma } from "@/lib/prisma";
import { DeleteAccountForm } from "@/components/privacy/delete-account-form";

export const metadata: Metadata = { title: t.profile.title };

export default async function ProfilePage() {
  const user = await requireUser();
  const { digits } = await getSettings();
  const prefs = parsePrefs(
    (await prisma.user.findUnique({ where: { id: user.id }, select: { notificationPrefs: true } }))
      ?.notificationPrefs,
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader title={t.profile.title} />
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t.profile.editName}</CardTitle>
          </CardHeader>
          <CardContent>
            <ProfileNameForm defaultName={user.name} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t.profile.contact}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4">
              <div>
                <dt className="text-muted-foreground text-sm">{t.profile.role}</dt>
                <dd>
                  <Badge variant="primary">{t.roles[user.role]}</Badge>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">{t.auth.email}</dt>
                <dd dir="ltr" className="text-end">
                  {user.email ?? t.profile.notSet}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">{t.auth.phone}</dt>
                <dd className="flex items-center justify-between gap-2">
                  <bdi dir="ltr">{user.phone ?? t.profile.notSet}</bdi>
                  {user.phone && (
                    <Badge variant={user.phoneVerifiedAt ? "success" : "neutral"}>
                      {user.phoneVerifiedAt ? t.profile.verified : t.profile.notVerified}
                    </Badge>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">{t.profile.memberSince}</dt>
                <dd>
                  {formatGregorian(user.createdAt, digits)}
                  <span className="text-muted-foreground block text-sm">
                    {formatHijri(user.createdAt, digits)}
                  </span>
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card id="notifications" className="scroll-mt-24 md:col-span-2">
          <CardHeader>
            <CardTitle>{t.notificationPrefs.title}</CardTitle>
          </CardHeader>
          <CardContent>
            <NotificationPrefsForm
              email={prefs.email}
              sms={prefs.sms}
              hasEmail={!!user.email}
              hasPhone={!!user.phone}
            />
          </CardContent>
        </Card>
        <Card id="privacy" className="scroll-mt-24 md:col-span-2">
          <CardHeader>
            <CardTitle>{t.privacyCenter.title}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-8 md:grid-cols-2">
            <section aria-labelledby="export-title" className="flex flex-col gap-3">
              <h3 id="export-title" className="font-semibold">
                {t.privacyCenter.exportTitle}
              </h3>
              <p className="text-muted-foreground text-sm">{t.privacyCenter.exportHint}</p>
              <a
                href="/api/me/export"
                download
                className={buttonVariants({ variant: "outline", className: "self-start" })}
              >
                {t.privacyCenter.exportButton}
              </a>
            </section>
            <section aria-labelledby="delete-title" className="flex flex-col gap-3">
              <h3 id="delete-title" className="font-semibold">
                {t.privacyCenter.deleteTitle}
              </h3>
              {user.role === "CUSTOMER" ? (
                <>
                  <p className="text-muted-foreground text-sm">{t.privacyCenter.deleteHint}</p>
                  <DeleteAccountForm />
                </>
              ) : (
                <p className="text-muted-foreground text-sm">{t.privacyCenter.deleteHallHint}</p>
              )}
            </section>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
