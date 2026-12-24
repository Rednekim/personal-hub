"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef } from "react";

import { ACCOUNT_TABS, type AccountTab, resolveAccountTab } from "@/features/account/lib/tabs";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface AccountTabsProps {
  preferences: React.ReactNode;
  security: React.ReactNode;
  data: React.ReactNode;
}

/** Underline tab switcher for /account synced to the `?tab=` URL query parameter. */
export function AccountTabs({ preferences, security, data }: AccountTabsProps) {
  const { t } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabRefs = useRef<Partial<Record<AccountTab, HTMLButtonElement | null>>>({});

  const activeTab = resolveAccountTab(searchParams.get("tab"));

  const tabItems: ReadonlyArray<{ id: AccountTab; label: string }> = [
    { id: "preferences", label: t.account.tabPreferences },
    { id: "security", label: t.account.tabSecurity },
    { id: "data", label: t.account.tabData },
  ];

  function selectTab(nextTab: AccountTab) {
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === "preferences") {
      params.delete("tab");
    } else {
      params.set("tab", nextTab);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % ACCOUNT_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + ACCOUNT_TABS.length) % ACCOUNT_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = ACCOUNT_TABS.length - 1;
    }

    if (nextIndex !== null) {
      const targetTab = ACCOUNT_TABS[nextIndex];
      if (!targetTab) {
        return;
      }
      event.preventDefault();
      selectTab(targetTab);
      tabRefs.current[targetTab]?.focus();
    }
  }

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label={t.account.tabsAriaLabel}
        className="flex gap-6 overflow-x-auto border-b border-border"
      >
        {tabItems.map((tab, index) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`account-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`account-panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => selectTab(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                "relative min-h-11 shrink-0 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border-foreground font-semibold text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id="account-panel-preferences"
        role="tabpanel"
        aria-labelledby="account-tab-preferences"
        tabIndex={0}
        hidden={activeTab !== "preferences"}
        className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {preferences}
      </div>

      <div
        id="account-panel-security"
        role="tabpanel"
        aria-labelledby="account-tab-security"
        tabIndex={0}
        hidden={activeTab !== "security"}
        className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {security}
      </div>

      <div
        id="account-panel-data"
        role="tabpanel"
        aria-labelledby="account-tab-data"
        tabIndex={0}
        hidden={activeTab !== "data"}
        className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {data}
      </div>
    </div>
  );
}
