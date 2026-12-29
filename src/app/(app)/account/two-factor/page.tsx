import type { Metadata } from "next";
import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TwoFactorChallenge } from "@/features/auth/components/two-factor-challenge";
import { getDictionary } from "@/lib/i18n";
import { resolveSafeRedirect } from "@/lib/redirect";
import { getServerLocale } from "@/server/i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return {
    title: t.twoFactor.title,
    description: t.twoFactor.description,
    alternates: {
      canonical: "/account/two-factor",
    },
  };
}

export default async function TwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [params, locale] = await Promise.all([searchParams, getServerLocale()]);
  const t = getDictionary(locale);
  const nextPath = resolveSafeRedirect(params.next);
  const signInPath = params.next ? `/account?next=${encodeURIComponent(nextPath)}` : "/account";

  return (
    <article className="mx-auto max-w-md space-y-6">
      <Card>
        <CardHeader>
          <CardTitle as="h1">{t.twoFactor.title}</CardTitle>
          <CardDescription>{t.twoFactor.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <TwoFactorChallenge redirectTo={nextPath} />
          <Link
            href={signInPath}
            className="mt-4 block text-center text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {t.twoFactor.backToSignIn}
          </Link>
        </CardContent>
      </Card>
    </article>
  );
}
