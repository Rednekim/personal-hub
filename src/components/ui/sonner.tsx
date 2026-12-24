"use client";

import { AlertCircle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/** Styled Sonner toast viewport aligned with the Warm Ivory palette and mobile nav clearance. */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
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
        classNames: {
          toast:
            "!rounded-md !border !border-border !bg-card !text-foreground !font-sans !text-[14px] !shadow-sm",
          title: "!font-medium !text-foreground",
          description: "!text-[13px] !text-muted-foreground",
          closeButton:
            "!border-border !bg-card !text-muted-foreground hover:!bg-muted hover:!text-foreground",
          error: "!border-destructive/40",
        },
      }}
      {...props}
    />
  );
}
