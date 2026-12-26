import { RotateCw, WifiOff } from "lucide-react";
import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getDictionary } from "@/lib/i18n";
import { getServerLocale } from "@/server/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return {
    title: t.offline.metaTitle,
    robots: {
      index: false,
      follow: false,
    },
  };
}

/** Branded offline fallback page pre-cached by the service worker for navigation errors. */
export default async function OfflinePage() {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return (
    <section
      aria-labelledby="offline-heading"
      className="flex min-h-[50vh] items-center justify-center py-8"
    >
      <Card className="w-full max-w-md space-y-6 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-border bg-secondary text-foreground">
          <WifiOff className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1
            id="offline-heading"
            className="text-2xl font-bold tracking-[-0.03em] text-foreground"
          >
            {t.offline.heading}
          </h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            {t.offline.description}
          </p>
        </div>

        <div className="pt-1">
          <Button asChild size="lg" className="min-h-11 px-7">
            {/* oxlint-disable-next-line next/no-html-link-for-pages -- Full document navigation triggers a network-first reload through the service worker instead of an RSC fetch. */}
            <a href="/expenses">
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span>{t.offline.retry}</span>
            </a>
          </Button>
        </div>
      </Card>
    </section>
  );
}
