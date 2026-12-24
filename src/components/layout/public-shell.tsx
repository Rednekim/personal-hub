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
      <header className="border-b border-border bg-background/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-8">
          <BrandMark href="/" />
          <nav
            aria-label="Public navigation"
            className="flex items-center gap-3 text-[15px] sm:gap-5"
          >
            <Link
              href="/account"
              className="font-medium text-foreground transition-colors duration-150 hover:text-muted-foreground"
            >
              {t.nav.openHub}
            </Link>
            <div className="hidden items-center gap-3 lg:flex">
              <ThemeToggle compact />
              <LocaleSwitcher compact />
            </div>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-8 sm:py-14">
        {children}
      </main>

      <footer className="border-t border-border py-6 text-[13px] text-muted-foreground">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 sm:px-8">
          <span>PersonalHub</span>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/privacy" className="transition-colors hover:text-foreground">
              {t.nav.privacyPolicy}
            </Link>
            <Link href="/account" className="transition-colors hover:text-foreground">
              {t.nav.accountAndExport}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
