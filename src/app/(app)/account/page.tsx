import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { SignOutButton } from "@/components/layout/sign-out-button";
import { ThemeSelector } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AccountControls } from "@/features/account/components/account-controls";
import { AccountSummarySkeleton } from "@/features/account/components/account-summary-skeleton";
import { AccountTabs } from "@/features/account/components/account-tabs";
import { CurrencySwitcher } from "@/features/account/components/currency-switcher";
import { AuthForm } from "@/features/auth/components/auth-form";
import { SecurityControlsLazy } from "@/features/auth/components/security-controls-lazy";
import { resolveSignedOutSubtitle } from "@/features/auth/lib/redirect-context";
import { normalizeCurrency } from "@/lib/currency";
import { env } from "@/lib/env";
import { type AppLocale, getDictionary } from "@/lib/i18n";
import { resolveSafeRedirect } from "@/lib/redirect";
import {
  auth,
  getServerSession,
  isGoogleAuthConfigured,
  isTurnstileConfigured,
} from "@/server/auth";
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

function resolveOAuthErrorMessage(
  errorCode: string | undefined,
  t: ReturnType<typeof getDictionary>,
): string | undefined {
  if (!errorCode) {
    return undefined;
  }
  switch (errorCode.toLowerCase()) {
    case "account_not_linked":
      return t.auth.oauthAccountNotLinked;
    case "email_doesn't_match":
      return t.auth.oauthEmailMismatch;
    case "account_already_linked_to_different_user":
      return t.auth.oauthAlreadyLinked;
    default:
      return t.auth.oauthGenericError;
  }
}

async function AccountContent({
  nextPath,
  requestedNext,
  errorCode,
  locale,
}: {
  nextPath: string;
  requestedNext?: string;
  errorCode?: string;
  locale: AppLocale;
}) {
  const t = getDictionary(locale);
  const oauthError = resolveOAuthErrorMessage(errorCode, t);
  const session = await getServerSession();

  if (!session) {
    return (
      <article className="mx-auto max-w-md space-y-6">
        <header className="space-y-2">
          <h1 className="text-2xl font-bold tracking-[-0.03em]">{t.auth.signedOutPageTitle}</h1>
          <p className="text-[15px] text-muted-foreground">
            {resolveSignedOutSubtitle(requestedNext, t)}
          </p>
        </header>

        <Card>
          <AuthForm
            googleEnabled={isGoogleAuthConfigured}
            redirectTo={nextPath}
            initialError={oauthError}
            turnstileSiteKey={
              isTurnstileConfigured ? env.NEXT_PUBLIC_TURNSTILE_SITE_KEY : undefined
            }
          />
        </Card>
      </article>
    );
  }

  const requestHeaders = await headers();
  const accounts = await auth.api.listUserAccounts({ headers: requestHeaders });
  const hasPassword = accounts.some((acc) => acc.providerId === "credential");
  const hasGoogle = accounts.some((acc) => acc.providerId === "google");
  const twoFactorEnabled = Boolean(
    (session.user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled,
  );
  const signInMethods = [
    ...(hasPassword ? [t.account.signInMethodPassword] : []),
    ...(hasGoogle ? [t.account.signInMethodGoogle] : []),
  ];

  const preferencesPanel = (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle as="h2">{t.account.profileTitle}</CardTitle>
          <CardDescription>
            <span>{t.account.signedInAs}</span>{" "}
            <span className="font-medium text-foreground">{session.user.email}</span>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div className="space-y-0.5">
              <dt className="text-xs text-muted-foreground">{t.account.displayNameLabel}</dt>
              <dd className="font-medium">{session.user.name}</dd>
            </div>
            <div className="space-y-0.5">
              <dt className="text-xs text-muted-foreground">{t.account.emailLabel}</dt>
              <dd className="truncate font-medium">{session.user.email}</dd>
            </div>
            <div className="space-y-0.5">
              <dt className="text-xs text-muted-foreground">{t.account.signInMethodLabel}</dt>
              <dd className="flex flex-wrap gap-1.5">
                {signInMethods.map((method) => (
                  <Badge key={method} variant="neutral" size="sm">
                    {method}
                  </Badge>
                ))}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <div className="grid gap-6 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle as="h2">{t.account.themeTitle}</CardTitle>
            <CardDescription>{t.account.themeDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <ThemeSelector />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2">{t.account.currencyTitle}</CardTitle>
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

        <Card className="sm:col-span-2 lg:hidden">
          <CardHeader>
            <CardTitle as="h2">{t.account.languageTitle}</CardTitle>
            <CardDescription>{t.account.languageDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <LocaleSwitcher />
          </CardContent>
        </Card>
      </div>
    </div>
  );

  const securityPanel = (
    <SecurityControlsLazy
      hasPassword={hasPassword}
      hasGoogle={hasGoogle}
      googleEnabled={isGoogleAuthConfigured}
      initialTwoFactorEnabled={twoFactorEnabled}
      initialSessionId={session.session.id}
      oauthError={oauthError}
    />
  );

  const dataPanel = <AccountControls />;

  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-[-0.03em]">{t.account.title}</h1>
          <p className="text-[15px] text-muted-foreground">
            <span>{session.user.name}</span>
            {" · "}
            <span>{session.user.email}</span>
          </p>
        </div>
        <SignOutButton />
      </header>

      <AccountTabs preferences={preferencesPanel} security={securityPanel} data={dataPanel} />

      {/* Mobile-only legal links; the AppShell footer is desktop-only. */}
      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4 text-[13px] text-muted-foreground lg:hidden">
        <span>PersonalHub</span>
        <Link
          href="/privacy"
          className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
        >
          {t.nav.privacyPolicy}
        </Link>
      </footer>
    </article>
  );
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const [params, locale] = await Promise.all([searchParams, getServerLocale()]);
  const requestedNext = params.next ? resolveSafeRedirect(params.next, "") || undefined : undefined;
  const nextPath = requestedNext ?? "/expenses";

  return (
    <Suspense fallback={<AccountSummarySkeleton />}>
      <AccountContent
        nextPath={nextPath}
        requestedNext={requestedNext}
        errorCode={params.error}
        locale={locale}
      />
    </Suspense>
  );
}
