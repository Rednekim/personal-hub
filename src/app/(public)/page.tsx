import Link from "next/link";

import { Button } from "@/components/ui/button";
import { getDictionary } from "@/lib/i18n";
import { getServerLocale } from "@/server/i18n";

export default async function HomePage() {
  const locale = await getServerLocale();
  const t = getDictionary(locale);

  return (
    <article className="space-y-16">
      <section className="space-y-6 pt-2 sm:pt-6">
        <h1 className="max-w-4xl text-[clamp(2.5rem,6vw,4.5rem)] font-bold leading-[0.98] tracking-[-0.04em] text-foreground">
          {t.home.heroTitle}
        </h1>
        <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted-foreground">
          {t.home.heroSubtitle}
        </p>
        <div className="pt-1">
          <Button asChild size="lg" className="h-11 px-6 text-[15px]">
            <Link href="/account">{t.home.heroCta}</Link>
          </Button>
        </div>
      </section>

      <section
        aria-label="Workspace preview"
        className="grid gap-6 border-t border-border pt-10 md:grid-cols-2"
      >
        <div className="space-y-4 rounded-[var(--radius)] border border-border bg-card p-6">
          <div className="flex items-baseline justify-between gap-4 border-b border-border pb-4">
            <h2 className="text-xl font-semibold tracking-[-0.02em]">{t.home.expensesTitle}</h2>
            <span className="tabular-nums text-[15px] font-semibold text-foreground">
              CHF 2&apos;480.90
            </span>
          </div>
          <p className="text-[15px] text-muted-foreground">{t.home.expensesDesc}</p>
          <div className="space-y-2.5 pt-2 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-foreground">{t.home.housingLabel}</span>
              <span className="tabular-nums text-muted-foreground">CHF 1&apos;650.00 · 66%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-1.5 w-2/3 rounded-full bg-accent-red" />
            </div>
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="font-medium text-foreground">{t.home.groceriesLabel}</span>
              <span className="tabular-nums text-muted-foreground">CHF 492.40 · 20%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-1.5 w-1/5 rounded-full bg-primary" />
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-[var(--radius)] border border-border bg-card p-6">
          <div className="flex items-baseline justify-between gap-4 border-b border-border pb-4">
            <h2 className="text-xl font-semibold tracking-[-0.02em]">{t.home.remindersTitle}</h2>
            <span className="tabular-nums rounded-full bg-danger-soft px-2.5 py-0.5 text-[12.5px] font-semibold text-destructive">
              {t.home.remindersArmed}
            </span>
          </div>
          <p className="text-[15px] text-muted-foreground">{t.home.remindersDesc}</p>
          <ul className="divide-y divide-border pt-1 text-[15px]">
            <li className="flex items-center justify-between gap-4 py-2.5">
              <span className="font-medium text-foreground">{t.home.samplePassportTitle}</span>
              <span className="tabular-nums text-[13px] text-muted-foreground">
                {t.home.samplePassportMeta}
              </span>
            </li>
            <li className="flex items-center justify-between gap-4 py-2.5">
              <span className="font-medium text-foreground">{t.home.sampleBillTitle}</span>
              <span className="tabular-nums text-[13px] text-muted-foreground">
                {t.home.sampleBillMeta}
              </span>
            </li>
          </ul>
        </div>
      </section>
    </article>
  );
}
