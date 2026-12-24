"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { DEFAULT_LOCALE } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang={DEFAULT_LOCALE}>
      <body className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <main className={cn(cardSurfaceClass, "w-full max-w-md space-y-4 p-6")}>
          <h1 className="text-xl font-semibold">Something went wrong</h1>
          <p className="text-sm text-muted-foreground">
            An unexpected error occurred. The incident has been recorded if error reporting is
            enabled.
          </p>
          <Button type="button" onClick={reset}>
            Try again
          </Button>
        </main>
      </body>
    </html>
  );
}
