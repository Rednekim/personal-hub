"use client";

import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { Toaster as SonnerToaster } from "sonner";

import { useTheme } from "@/components/theme/theme-provider";

/** App-wide toast container styled with PersonalHub unified light and dark tokens. */
export function Toaster() {
  const { resolvedTheme } = useTheme();

  return (
    <SonnerToaster
      theme={resolvedTheme}
      position="bottom-right"
      visibleToasts={3}
      duration={4000}
      closeButton
      offset="1.5rem"
      mobileOffset={{
        bottom: "calc(5rem + env(safe-area-inset-bottom))",
        left: "1rem",
        right: "1rem",
      }}
      className="max-lg:!bottom-[calc(5rem+env(safe-area-inset-bottom))]"
      icons={{
        success: <CheckCircle2 className="h-4 w-4 text-foreground" aria-hidden="true" />,
        info: <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />,
        error: <AlertCircle className="h-4 w-4 text-destructive" aria-hidden="true" />,
        loading: (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
        ),
      }}
      toastOptions={{
        style: {
          background: "var(--card)",
          color: "var(--foreground)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          fontFamily: "var(--font-sans)",
          fontSize: "14px",
        },
        classNames: {
          title: "!font-medium !text-foreground",
          description: "!text-[13px] !text-muted-foreground",
          actionButton:
            "!bg-primary !text-primary-foreground !font-medium !rounded-sm !px-2.5 !py-1",
          closeButton:
            "!border-border !bg-card !text-muted-foreground hover:!bg-muted hover:!text-foreground",
          error: "!border-destructive/40 !text-destructive",
        },
      }}
    />
  );
}
