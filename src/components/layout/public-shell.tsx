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
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-8">
          <BrandMark href="/" />
          <nav
            aria-label="Public navigation"
            className="flex shrink-0 items-center gap-1 text-[14px] sm:gap-4 sm:text-[15px] md:gap-5"
          >
            <Link
              href="/account"
              className="inline-flex min-h-11 items-center whitespace-nowrap px-0.5 font-medium text-foreground transition-colors duration-150 hover:text-muted-foreground sm:px-2 md:min-h-9"
            >
              {t.nav.openHub}
            </Link>
            <ThemeToggle compact className="min-h-11 min-w-11 md:min-h-9 md:min-w-9" />
            <LocaleSwitcher />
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
