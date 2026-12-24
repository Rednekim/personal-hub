"use client";

import { BellRing, Receipt, UserCircle2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { BrandMark } from "./brand-mark";
import { LocaleSwitcher } from "./locale-switcher";
import { SignOutButton } from "./sign-out-button";

interface AppShellProps {
  userName: string;
  userEmail: string;
  overdueRemindersCount?: number;
  children: React.ReactNode;
}

/** Authenticated workspace shell with a recessed sidebar and mobile bottom navigation bar. */
export function AppShell({
  userName,
  userEmail,
  overdueRemindersCount = 0,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const { t } = useLocale();

  const navItems = [
    { href: "/expenses", label: t.nav.expenses, icon: Receipt, badgeCount: 0 },
    {
      href: "/reminders",
      label: t.nav.reminders,
      icon: BellRing,
      badgeCount: overdueRemindersCount,
    },
    { href: "/account", label: t.nav.account, icon: UserCircle2, badgeCount: 0 },
  ] as const;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-sidebar-border lg:bg-sidebar lg:text-sidebar-foreground">
        <div className="flex h-16 items-center px-6">
          <BrandMark href="/expenses" />
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-lg px-3.5 text-[14.5px] font-medium transition-colors duration-150",
                  active
                    ? "bg-sidebar-active text-foreground shadow-xs"
                    : "text-sidebar-foreground hover:bg-sidebar-active/70 hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
                {item.badgeCount > 0 ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="tabular-nums ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-danger-soft px-1.5 py-0.5 text-[12px] font-semibold text-destructive"
                    >
                      {item.badgeCount}
                    </span>
                    <span className="sr-only">
                      {` (${item.badgeCount} ${t.reminders.overdueSummary})`}
                    </span>
                  </>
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
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-8 lg:py-8">
          {children}
        </main>
        <footer className="border-t border-border py-5 pb-24 text-[13px] text-muted-foreground lg:pb-5">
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
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-sidebar-border bg-sidebar/95 pb-[env(safe-area-inset-bottom)] text-sidebar-foreground backdrop-blur-sm lg:hidden"
      >
        <div className="grid h-16 grid-cols-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[44px] flex-col items-center justify-center gap-1 text-[13px] font-medium transition-colors duration-150",
                  active ? "text-foreground" : "text-sidebar-foreground hover:text-foreground",
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-8 top-0 h-[2.5px] rounded-b bg-foreground"
                  />
                ) : null}
                <span className="relative">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {item.badgeCount > 0 ? (
                    <span
                      aria-hidden="true"
                      className="absolute -right-2 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-soft px-1 text-[10px] font-semibold text-destructive"
                    >
                      {item.badgeCount}
                    </span>
                  ) : null}
                </span>
                <span>
                  {item.label}
                  {item.badgeCount > 0 ? (
                    <span className="sr-only">
                      {` (${item.badgeCount} ${t.reminders.overdueSummary})`}
                    </span>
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
