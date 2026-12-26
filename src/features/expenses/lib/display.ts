import type { Dictionary } from "@/lib/i18n";

export const CHART_TONAL_VARS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

/** Resolves a localized expense category label without unsafe dictionary casts. */
export function getCategoryLabel(category: string, labels: Dictionary["categories"]): string {
  if (Object.hasOwn(labels, category)) {
    return labels[category as keyof Dictionary["categories"]];
  }
  return category;
}
