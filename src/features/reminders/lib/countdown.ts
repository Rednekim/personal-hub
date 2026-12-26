import { badgeVariants } from "@/components/ui/badge";

/** Returns the semantic text color class for a reminder countdown based on urgency. */
export function getCountdownToneClass(
  dueAtIso: string,
  status: "active" | "completed",
  nowMs: number,
): string {
  if (status === "completed") {
    return "text-muted-foreground font-normal";
  }
  const diffDays = Math.ceil((new Date(dueAtIso).getTime() - nowMs) / (1000 * 60 * 60 * 24));
  if (diffDays <= 3) {
    return "text-destructive font-semibold";
  }
  if (diffDays <= 14) {
    return "text-foreground font-medium";
  }
  return "text-muted-foreground font-normal";
}

/** Returns pill chip classes for reminder countdown badges in the triage list. */
export function getCountdownBadgeClass(
  dueAtIso: string,
  status: "active" | "completed",
  nowMs: number,
): string {
  if (status === "completed") {
    return badgeVariants({ variant: "muted", size: "md" });
  }
  const dueMs = new Date(dueAtIso).getTime();
  if (dueMs < nowMs) {
    return badgeVariants({ variant: "danger", size: "md" });
  }
  const diffDays = Math.ceil((dueMs - nowMs) / (1000 * 60 * 60 * 24));
  if (diffDays <= 3) {
    return badgeVariants({ variant: "danger", size: "md" });
  }
  if (diffDays <= 14) {
    return badgeVariants({ variant: "neutral", size: "md" });
  }
  return badgeVariants({ variant: "muted", size: "md" });
}
