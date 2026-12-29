import type { Metadata } from "next";
import Link from "next/link";

import { PublicShell } from "@/components/layout/public-shell";
import { Button } from "@/components/ui/button";
import { getDictionary } from "@/lib/i18n";
import { getServerLocale } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const t = getDictionary(await getServerLocale());
  return { title: t.notFound.title };
}

/** Shown for every address that matches no route. */
export default async function NotFound() {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return (
    <PublicShell locale={locale}>
      <article className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{t.notFound.title}</h1>
        <p className="text-[15px] text-muted-foreground">{t.notFound.description}</p>
        <Button asChild>
          <Link href="/">{t.notFound.home}</Link>
        </Button>
      </article>
    </PublicShell>
  );
}
