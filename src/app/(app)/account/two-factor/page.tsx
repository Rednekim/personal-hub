import type { Metadata } from "next";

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

  return (
    <article className="mx-auto max-w-md space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t.twoFactor.title}</CardTitle>
          <CardDescription>{t.twoFactor.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <TwoFactorChallenge redirectTo={nextPath} />
        </CardContent>
      </Card>
    </article>
  );
}
