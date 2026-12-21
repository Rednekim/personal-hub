"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface SignOutButtonProps {
  variant?: "sidebar" | "outline";
  className?: string;
}

/** Signs the current user out via Better Auth and returns to the landing page. */
export function SignOutButton({ variant = "outline", className }: SignOutButtonProps) {
  const router = useRouter();
  const { t } = useLocale();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    if (signingOut) {
      return;
    }
    setError(null);
    setSigningOut(true);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        setError(t.nav.signOutError);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError(t.nav.signOutError);
    } finally {
      setSigningOut(false);
    }
  }

  if (variant === "sidebar") {
    return (
      <div className="space-y-1">
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className={cn(
            "inline-flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-[13px] font-medium text-[#D6CFC2] transition-colors duration-150 hover:bg-[#2C2C29] hover:text-primary-foreground disabled:opacity-50",
            className,
          )}
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{signingOut ? t.nav.signingOut : t.nav.signOut}</span>
        </button>
        {error ? (
          <p role="alert" className="px-2.5 text-xs text-red-300">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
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
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
