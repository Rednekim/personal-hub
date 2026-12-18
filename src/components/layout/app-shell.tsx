"use client";

import { BellRing, LogOut, Receipt, UserCircle2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { BrandMark } from "./brand-mark";
import { LocaleSwitcher } from "./locale-switcher";

interface AppShellProps {
  userName: string;
  userEmail: string;
  children: React.ReactNode;
}

/** Authenticated workspace shell with an Ink Black desktop sidebar and mobile bottom bar. */
export function AppShell({ userName, userEmail, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLocale();
  const [signingOut, setSigningOut] = useState(false);

  const navItems = [
    { href: "/expenses", label: t.nav.expenses, icon: Receipt },
    { href: "/reminders", label: t.nav.reminders, icon: BellRing },
    { href: "/account", label: t.nav.account, icon: UserCircle2 },
  ] as const;

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
    } finally {
      setSigningOut(false);
      router.push("/");
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-[#33332F] lg:bg-primary lg:text-primary-foreground">
        <div className="flex h-16 items-center px-6">
          <BrandMark href="/expenses" inverted />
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
                  "relative flex h-11 items-center gap-3 rounded-md px-3.5 text-[15px] font-medium transition-colors duration-150",
                  active
                    ? "bg-[#2C2C29] text-primary-foreground"
                    : "text-[#B8B2A6] hover:bg-[#2A2A27] hover:text-primary-foreground",
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-accent-red"
                  />
                ) : null}
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-[#33332F] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-[#B8B2A6]">{t.nav.language}</span>
            <LocaleSwitcher inverted />
          </div>

          <div className="min-w-0 pt-1">
            <p className="truncate text-[14px] font-medium text-primary-foreground">{userName}</p>
            <p className="truncate text-[13px] text-[#B8B2A6]">{userEmail}</p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-[13px] font-medium text-[#D6CFC2] transition-colors duration-150 hover:bg-[#2C2C29] hover:text-primary-foreground disabled:opacity-50"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{signingOut ? t.nav.signingOut : t.nav.signOut}</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-8 lg:py-10">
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
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#33332F] bg-primary pb-[env(safe-area-inset-bottom)] text-primary-foreground lg:hidden"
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
                  active
                    ? "text-primary-foreground"
                    : "text-[#B8B2A6] hover:text-primary-foreground",
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-6 h-[3px] rounded-b bg-accent-red"
                  />
                ) : null}
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
