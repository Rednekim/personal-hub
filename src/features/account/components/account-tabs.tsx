"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type * as React from "react";

import { type UnderlineTabItem, UnderlineTabs } from "@/components/ui/underline-tabs";
import { ACCOUNT_TABS, type AccountTab, resolveAccountTab } from "@/features/account/lib/tabs";
import { useLocale } from "@/lib/i18n/context";

type AccountTabsProps = Record<AccountTab, React.ReactNode>;

/** Underline tab switcher for /account synced to `?tab=`, mounting only the active tab panel. */
export function AccountTabs(panels: AccountTabsProps) {
  const { t } = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const activeTab = resolveAccountTab(searchParams.get("tab"));

  const tabItems: ReadonlyArray<UnderlineTabItem<AccountTab>> = [
    { id: "preferences", label: t.account.tabPreferences },
    { id: "security", label: t.account.tabSecurity },
    { id: "data", label: t.account.tabData },
  ];

  /** Every panel is already rendered, so the tab only goes into the URL and history. */
  function selectTab(nextTab: AccountTab) {
    if (nextTab === activeTab) {
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === "preferences") {
      params.delete("tab");
    } else {
      params.set("tab", nextTab);
    }
    const query = params.toString();
    window.history.pushState(null, "", query ? `${pathname}?${query}` : pathname);
  }

  return (
    <div className="space-y-6">
      <UnderlineTabs
        idPrefix="account"
        ariaLabel={t.account.tabsAriaLabel}
        activeTab={activeTab}
        items={tabItems}
        onSelect={selectTab}
      />

      {ACCOUNT_TABS.map((tab) => (
        <div
          key={tab}
          id={`account-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`account-tab-${tab}`}
          tabIndex={0}
          hidden={activeTab !== tab}
          className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {activeTab === tab ? panels[tab] : null}
        </div>
      ))}
    </div>
  );
}
