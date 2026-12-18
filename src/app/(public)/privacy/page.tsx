import type { Metadata } from "next";
import Link from "next/link";

import { ManageCookiesButton } from "@/features/privacy/components/manage-cookies-button";
import { getDictionary } from "@/lib/i18n";
import { getServerLocale } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return {
    title: t.privacy.title,
    description: t.privacy.subtitle,
    alternates: {
      canonical: "/privacy",
    },
  };
}

export default async function PrivacyPage() {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return (
    <article className="max-w-2xl space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-[-0.03em]">{t.privacy.title}</h1>
        <p className="text-[15px] text-muted-foreground">{t.privacy.subtitle}</p>
      </header>

      <section className="space-y-2 border-t border-border pt-6">
        <h2 className="text-xl font-semibold">{t.privacy.section1Title}</h2>
        <p className="text-[15px] text-muted-foreground">{t.privacy.section1Body}</p>
      </section>

      <section className="space-y-2 border-t border-border pt-6">
        <h2 className="text-xl font-semibold">{t.privacy.section2Title}</h2>
        <p className="text-[15px] text-muted-foreground">{t.privacy.section2Body}</p>
      </section>

      <section className="space-y-3 border-t border-border pt-6">
        <h2 className="text-xl font-semibold">{t.privacy.section3Title}</h2>
        <p className="text-[15px] text-muted-foreground">{t.privacy.section3Body}</p>
        <ManageCookiesButton />
      </section>

      <section className="space-y-2 border-t border-border pt-6">
        <h2 className="text-xl font-semibold">{t.privacy.section4Title}</h2>
        <p className="text-[15px] text-muted-foreground">
          {t.privacy.section4Lead}{" "}
          <Link
            href="/account"
            className="font-medium text-foreground underline underline-offset-4"
          >
            {t.privacy.section4Link}
          </Link>
          .
        </p>
      </section>
    </article>
  );
}
