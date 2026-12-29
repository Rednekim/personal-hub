import Link from "next/link";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { type AppLocale, getDictionary } from "@/lib/i18n";

import { BrandMark } from "./brand-mark";
import { LocaleSwitcher } from "./locale-switcher";

interface PublicShellProps {
  locale: AppLocale;
  children: React.ReactNode;
}

/** Single-header public layout shell for landing, privacy, and signed-out auth screens. */
export function PublicShell({ locale, children }: PublicShellProps) {
  const t = getDictionary(locale);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-[14px] focus:font-medium focus:text-primary-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {t.nav.skipToContent}
      </a>

      <header className="border-b border-border bg-background/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-8">
          <BrandMark href="/" />
          <nav
            aria-label={t.nav.publicNavLabel}
            className="flex shrink-0 items-center gap-2.5 text-[14px] sm:gap-5 sm:text-[15px]"
          >
            <Link
              href="/account"
              className="hidden min-h-9 items-center whitespace-nowrap px-2 font-medium text-foreground transition-colors duration-150 hover:text-muted-foreground sm:inline-flex"
            >
              {t.nav.openHub}
            </Link>
            <ThemeToggle
              compact
              className="relative h-9 w-9 before:absolute before:-inset-1 before:content-[''] sm:h-9 sm:w-9 sm:before:hidden"
            />
            <LocaleSwitcher
              compact
              className="overflow-visible [&>button]:relative [&>button]:before:absolute [&>button]:before:-inset-y-2 [&>button]:before:inset-x-0 [&>button]:before:content-[''] [&>button]:first:before:-left-1.5 [&>button]:last:before:-right-1.5 sm:[&>button]:before:hidden"
            />
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 focus:outline-none sm:px-8 sm:py-14"
      >
        {children}
      </main>

      <footer className="border-t border-border py-6 text-[13px] text-muted-foreground">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 sm:px-8">
          <span>PersonalHub</span>
          <div className="flex flex-wrap items-center gap-5">
            <Link
              href="/privacy"
              className="inline-flex min-h-11 items-center transition-colors hover:text-foreground sm:min-h-0"
            >
              {t.nav.privacyPolicy}
            </Link>
            <Link
              href="/account"
              className="inline-flex min-h-11 items-center transition-colors hover:text-foreground sm:min-h-0"
            >
              {t.nav.accountAndExport}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
