"use client";

import { BellRing, Receipt, UserCircle2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use, useState } from "react";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { BrandMark } from "./brand-mark";
import { LocaleSwitcher } from "./locale-switcher";
import { RouteTransition } from "./route-transition";
import { SignOutButton } from "./sign-out-button";

interface AppShellProps {
  userName: string;
  userEmail: string;
  overdueCountPromise: Promise<number>;
  children: React.ReactNode;
}

function OverdueNavBadge({
  countPromise,
  variant,
}: {
  countPromise: Promise<number>;
  variant: "sidebar" | "mobile-badge" | "mobile-sr";
}) {
  const count = use(countPromise);
  const { t } = useLocale();
  if (count <= 0) {
    return null;
  }

  if (variant === "mobile-sr") {
    return <span className="sr-only">{` (${count} ${t.reminders.overdueSummary})`}</span>;
  }

  if (variant === "mobile-badge") {
    return (
      <Badge
        variant="danger"
        size="xs"
        aria-hidden="true"
        className="absolute -right-2 -top-1.5 h-4 px-1 text-[10px]"
      >
        {count}
      </Badge>
    );
  }

  return (
    <>
      <Badge variant="danger" size="sm" aria-hidden="true" className="ml-auto min-w-5 px-1.5">
        {count}
      </Badge>
      <span className="sr-only">{` (${count} ${t.reminders.overdueSummary})`}</span>
    </>
  );
}

/** True on the nav item's own route and on any route below it. */
function isRouteActive(current: string, href: string): boolean {
  return current === href || current.startsWith(`${href}/`);
}

/** Authenticated workspace shell with a recessed sidebar and mobile bottom navigation bar. */
export function AppShell({ userName, userEmail, overdueCountPromise, children }: AppShellProps) {
  const pathname = usePathname();
  const { t } = useLocale();
  const [navState, setNavState] = useState<{
    pathname: string;
    hasNavigated: boolean;
    pendingTo: string | null;
  }>({
    pathname,
    hasNavigated: false,
    pendingTo: null,
  });

  if (navState.pathname !== pathname) {
    setNavState({ pathname, hasNavigated: true, pendingTo: null });
  }

  const navItems = [
    { href: "/expenses", label: t.nav.expenses, icon: Receipt, showOverdueBadge: false },
    {
      href: "/reminders",
      label: t.nav.reminders,
      icon: BellRing,
      showOverdueBadge: true,
    },
    { href: "/account", label: t.nav.account, icon: UserCircle2, showOverdueBadge: false },
  ] as const;

  const visualHref = navState.pendingTo ?? pathname;
  const hasNavigated = navState.hasNavigated;
  const activeMobileIndex = navItems.findIndex((item) => isRouteActive(visualHref, item.href));

  /** Marks the clicked item at once, before the new page arrives. */
  function handleNavClick(event: React.MouseEvent<HTMLAnchorElement>, href: string) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    if (!isRouteActive(visualHref, href)) {
      setNavState({ pathname, hasNavigated: true, pendingTo: href });
    }
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-[14px] focus:font-medium focus:text-primary-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {t.nav.skipToContent}
      </a>

      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-sidebar-border lg:bg-sidebar lg:text-sidebar-foreground">
        <div className="flex h-16 items-center px-6">
          <BrandMark href="/expenses" />
        </div>

        <nav aria-label={t.nav.workspaceNavLabel} className="flex-1 space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(visualHref, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isRouteActive(pathname, item.href) ? "page" : undefined}
                onClick={(event) => handleNavClick(event, item.href)}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-lg px-3.5 text-[14.5px] font-medium transition-colors duration-150",
                  active
                    ? "bg-sidebar-active text-foreground shadow-xs"
                    : "text-sidebar-foreground hover:bg-sidebar-active/70 hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
                {item.showOverdueBadge ? (
                  <Suspense fallback={null}>
                    <OverdueNavBadge countPromise={overdueCountPromise} variant="sidebar" />
                  </Suspense>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-sidebar-border p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-sidebar-foreground">{t.nav.theme}</span>
            <ThemeToggle compact />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-sidebar-foreground">{t.nav.language}</span>
            <LocaleSwitcher compact />
          </div>

          <div className="min-w-0 border-t border-sidebar-border pt-3">
            <p className="truncate text-[14px] font-medium text-foreground">{userName}</p>
            <p className="truncate text-[13px] text-sidebar-foreground">{userEmail}</p>
          </div>

          <SignOutButton variant="sidebar" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] focus:outline-none sm:px-8 lg:py-8"
        >
          <RouteTransition>{children}</RouteTransition>
        </main>
        {/* Desktop-only footer; on mobile the privacy link lives on /account so floating action buttons never cover it. */}
        <footer className="hidden border-t border-border py-5 text-[13px] text-muted-foreground lg:block">
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 sm:px-8">
            <span>PersonalHub</span>
            <div className="flex flex-wrap items-center gap-5">
              <Link href="/privacy" className="transition-colors hover:text-foreground">
                {t.nav.privacyPolicy}
              </Link>
            </div>
          </div>
        </footer>
      </div>

      <nav
        aria-label={t.nav.mobileNavLabel}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-sidebar-border bg-sidebar/95 pb-[env(safe-area-inset-bottom)] text-sidebar-foreground backdrop-blur-sm lg:hidden"
      >
        <div className="relative grid h-16 grid-cols-3">
          {activeMobileIndex >= 0 ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 flex w-1/3 justify-center transition-transform duration-300 ease-[cubic-bezier(0.34,1.45,0.64,1)] motion-reduce:transition-none"
              style={{ transform: `translateX(${activeMobileIndex * 100}%)` }}
            >
              <span className="h-[2.5px] w-11 rounded-b bg-foreground" />
            </span>
          ) : null}

          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(visualHref, item.href);
            const shouldBounce = active && hasNavigated;

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isRouteActive(pathname, item.href) ? "page" : undefined}
                onClick={(event) => handleNavClick(event, item.href)}
                className={cn(
                  "relative flex min-h-[44px] flex-col items-center justify-center gap-1 text-[13px] font-medium transition-[color,transform] duration-150 active:scale-[0.94] motion-reduce:active:scale-100",
                  active ? "text-foreground" : "text-sidebar-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "relative inline-flex items-center justify-center",
                    shouldBounce &&
                      "animate-[nav-icon-spring_300ms_cubic-bezier(0.34,1.56,0.64,1)]",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {item.showOverdueBadge ? (
                    <Suspense fallback={null}>
                      <OverdueNavBadge countPromise={overdueCountPromise} variant="mobile-badge" />
                    </Suspense>
                  ) : null}
                </span>
                <span>
                  {item.label}
                  {item.showOverdueBadge ? (
                    <Suspense fallback={null}>
                      <OverdueNavBadge countPromise={overdueCountPromise} variant="mobile-sr" />
                    </Suspense>
                  ) : null}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
