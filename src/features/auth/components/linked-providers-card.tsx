"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-field";
import { authClient } from "@/features/auth/lib/auth-client";
import { authErrorMessage } from "@/features/auth/lib/auth-error";
import { useLocale } from "@/lib/i18n/context";

interface LinkedProvidersCardProps {
  hasGoogle: boolean;
  googleEnabled: boolean;
  initialError?: string;
}

/** Card showing linked OAuth providers and initiating Google account linking. */
export function LinkedProvidersCard({
  hasGoogle,
  googleEnabled,
  initialError,
}: LinkedProvidersCardProps) {
  const { t } = useLocale();
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(initialError ?? null);

  async function handleLinkGoogle() {
    setLinkError(null);
    setLinkBusy(true);
    const result = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/account?tab=security",
      errorCallbackURL: "/account?tab=security",
    });
    if (result.error) {
      setLinkBusy(false);
      setLinkError(authErrorMessage(result.error, t.errors, t.security.linkGoogleError));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">{t.security.connectedAccountsTitle}</CardTitle>
        <CardDescription>{t.security.connectedAccountsDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-background p-3 text-sm">
          <div className="flex items-center gap-2.5">
            <span className="font-medium">{t.security.googleProviderLabel}</span>
            <Badge variant={hasGoogle ? "default" : "muted"} size="sm">
              {hasGoogle ? t.security.connectedBadge : t.security.notConnectedBadge}
            </Badge>
          </div>
          {!hasGoogle && googleEnabled ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              touch
              disabled={linkBusy}
              onClick={handleLinkGoogle}
            >
              {linkBusy ? t.auth.working : t.security.linkGoogleButton}
            </Button>
          ) : null}
        </div>
        <FormError message={linkError} />
      </CardContent>
    </Card>
  );
}
