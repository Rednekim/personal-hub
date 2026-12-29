"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface SignOutButtonProps {
  variant?: "sidebar" | "outline";
  className?: string;
  /** Where to go once signed out. */
  redirectTo?: string;
}

/** Signs the current user out via Better Auth and navigates to `redirectTo`, by default the landing page. */
export function SignOutButton({
  variant = "outline",
  className,
  redirectTo = "/",
}: SignOutButtonProps) {
  const router = useRouter();
  const { t } = useLocale();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        toast.error(t.nav.signOutError);
        return;
      }
      router.push(redirectTo);
      router.refresh();
    } catch {
      toast.error(t.nav.signOutError);
    } finally {
      setSigningOut(false);
    }
  }

  if (variant === "sidebar") {
    return (
      <button
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
        className={cn(
          "inline-flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-sidebar-foreground transition-colors duration-150 hover:bg-sidebar-active hover:text-foreground disabled:opacity-50",
          className,
        )}
      >
        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{signingOut ? t.nav.signingOut : t.nav.signOut}</span>
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={handleSignOut}
      disabled={signingOut}
      className={cn("min-h-11 sm:min-h-8", className)}
    >
      <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{signingOut ? t.nav.signingOut : t.nav.signOut}</span>
    </Button>
  );
}
