export const ACCOUNT_TABS = ["preferences", "security", "data"] as const;

export type AccountTab = (typeof ACCOUNT_TABS)[number];

/** Normalizes a raw `?tab=` query parameter to a supported Account tab. */
export function resolveAccountTab(raw?: string | null): AccountTab {
  if (raw === "security" || raw === "data" || raw === "preferences") {
    return raw;
  }
  return "preferences";
}
