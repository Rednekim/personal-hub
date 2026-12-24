"use client";

import { Toaster as SonnerToaster } from "sonner";

/** App-wide toast container styled with PersonalHub warm paper and ink tokens. */
export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      mobileOffset={{ bottom: 80, left: 16, right: 16 }}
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
          actionButton:
            "!bg-primary !text-primary-foreground !font-medium !rounded-sm !px-2.5 !py-1",
          error: "!border-destructive/40 !text-destructive",
        },
      }}
    />
  );
}
