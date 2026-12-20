import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AccountControls } from "@/features/account/components/account-controls";
import { AccountSummarySkeleton } from "@/features/account/components/account-summary-skeleton";
import { CurrencySwitcher } from "@/features/account/components/currency-switcher";
import { AuthForm } from "@/features/auth/components/auth-form";
import { normalizeCurrency } from "@/lib/currency";
import { type AppLocale, getDictionary } from "@/lib/i18n";
import { auth, isGoogleAuthConfigured } from "@/server/auth";
import { getServerLocale } from "@/server/i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return {
    title: t.nav.account,
    description: t.account.subtitle,
    alternates: {
      canonical: "/account",
    },
  };
}

function resolveSafeRedirect(rawNext: string | undefined): string {
  if (!rawNext || !rawNext.startsWith("/") || rawNext.startsWith("//")) {
    return "/expenses";
  }
  return rawNext;
}

async function AccountContent({ nextPath, locale }: { nextPath: string; locale: AppLocale }) {
  const t = getDictionary(locale);
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t.auth.signInTitle}</CardTitle>
          <CardDescription>{t.auth.signInDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm googleEnabled={isGoogleAuthConfigured} redirectTo={nextPath} />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{session.user.name}</CardTitle>
          <CardDescription>
            {t.account.signedInAs} {session.user.email}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/expenses">{t.account.openExpenses}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/reminders">{t.account.openReminders}</Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.account.languageTitle}</CardTitle>
          <CardDescription>{t.account.languageDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <LocaleSwitcher />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.account.currencyTitle}</CardTitle>
          <CardDescription>{t.account.currencyDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <CurrencySwitcher
            initialCurrency={normalizeCurrency(
              (session.user as { defaultCurrency?: string | null }).defaultCurrency,
            )}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.account.gdprTitle}</CardTitle>
          <CardDescription>{t.account.gdprDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <AccountControls />
        </CardContent>
      </Card>
    </div>
  );
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [params, locale] = await Promise.all([searchParams, getServerLocale()]);
  const t = getDictionary(locale);
  const nextPath = resolveSafeRedirect(params.next);

  return (
    <article className="mx-auto max-w-xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-[-0.03em]">{t.account.title}</h1>
        <p className="text-[15px] text-muted-foreground">{t.account.subtitle}</p>
      </header>

      <Suspense fallback={<AccountSummarySkeleton />}>
        <AccountContent nextPath={nextPath} locale={locale} />
      </Suspense>
    </article>
  );
}
