"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/features/auth/lib/auth-client";
import { authErrorMessage } from "@/features/auth/lib/auth-error";
import { totpCodeSchema } from "@/features/auth/schemas";
import { useLocale } from "@/lib/i18n/context";

const TotpQrCode = dynamic(() => import("./totp-qr-code").then((mod) => mod.TotpQrCode), {
  ssr: false,
  loading: () => <Skeleton className="h-[180px] w-[180px]" />,
});

function extractTotpSecret(totpURI: string): string | null {
  try {
    return new URL(totpURI).searchParams.get("secret");
  } catch {
    return null;
  }
}

interface TwoFactorCardProps {
  hasPassword: boolean;
  initialTwoFactorEnabled: boolean;
  onSessionsChanged: () => void;
}

/** Card for enabling, verifying, rotating backup codes, and disabling TOTP two-factor auth. */
export function TwoFactorCard({
  hasPassword,
  initialTwoFactorEnabled,
  onSessionsChanged,
}: TwoFactorCardProps) {
  const { t } = useLocale();
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(initialTwoFactorEnabled);
  const [twoFactorPassword, setTwoFactorPassword] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleEnable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!twoFactorPassword) {
      setError(t.security.twoFactorPasswordRequired);
      return;
    }

    setBusy(true);
    const result = await authClient.twoFactor.enable({ password: twoFactorPassword });
    setBusy(false);

    if (result.error) {
      setError(authErrorMessage(result.error, t.errors, t.security.twoFactorError));
      return;
    }

    setTwoFactorPassword("");
    if (result.data && "totpURI" in result.data && typeof result.data.totpURI === "string") {
      setTotpUri(result.data.totpURI);
    }
    if (result.data && "backupCodes" in result.data && Array.isArray(result.data.backupCodes)) {
      setBackupCodes(result.data.backupCodes);
    }
  }

  function handleCancelSetup() {
    setTotpUri(null);
    setVerifyCode("");
    setBackupCodes(null);
    setError(null);
  }

  async function handleVerifySetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = totpCodeSchema.safeParse(verifyCode);
    if (!parsed.success) {
      setError(t.twoFactor.invalidTotpCode);
      return;
    }

    setBusy(true);
    const result = await authClient.twoFactor.verifyTotp({ code: parsed.data });
    setBusy(false);

    if (result.error) {
      setError(authErrorMessage(result.error, t.errors, t.twoFactor.verifyFailed));
      return;
    }

    setVerifyCode("");
    setTotpUri(null);
    setTwoFactorEnabled(true);
    toast.success(t.security.twoFactorEnabled);
    onSessionsChanged();
  }

  async function handleRegenerateBackupCodes(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!twoFactorPassword) {
      setError(t.security.twoFactorPasswordRequired);
      return;
    }

    setBusy(true);
    const result = await authClient.twoFactor.generateBackupCodes({ password: twoFactorPassword });
    setBusy(false);

    if (result.error) {
      setError(authErrorMessage(result.error, t.errors, t.security.twoFactorError));
      return;
    }

    setTwoFactorPassword("");
    if (result.data && Array.isArray(result.data.backupCodes)) {
      setBackupCodes(result.data.backupCodes);
      toast.success(t.security.backupCodesRegenerated);
    }
  }

  async function handleDisable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!disablePassword) {
      setError(t.security.twoFactorPasswordRequired);
      return;
    }

    setBusy(true);
    const result = await authClient.twoFactor.disable({ password: disablePassword });
    setBusy(false);

    if (result.error) {
      setError(authErrorMessage(result.error, t.errors, t.security.twoFactorError));
      return;
    }

    setTwoFactorPassword("");
    setDisablePassword("");
    setShowDisableForm(false);
    setTotpUri(null);
    setBackupCodes(null);
    setTwoFactorEnabled(false);
    toast.success(t.security.twoFactorDisabled);
    onSessionsChanged();
  }

  const manualSecret = totpUri ? extractTotpSecret(totpUri) : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle as="h2">{t.security.twoFactorTitle}</CardTitle>
          <Badge variant={twoFactorEnabled ? "default" : "muted"} size="sm">
            {twoFactorEnabled ? t.security.enabledBadge : t.security.disabledBadge}
          </Badge>
        </div>
        <CardDescription>{t.security.twoFactorDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!hasPassword ? (
          <p className="text-sm text-muted-foreground">{t.security.twoFactorGoogleNote}</p>
        ) : totpUri ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t.security.scanQrHint}</p>
            <div className="inline-block rounded-lg border border-border bg-white p-3">
              <TotpQrCode value={totpUri} size={180} />
            </div>
            {manualSecret ? (
              <p className="text-xs text-muted-foreground">
                {t.security.manualSecretLabel}:{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
                  {manualSecret}
                </code>
              </p>
            ) : null}
            <form onSubmit={handleVerifySetup} className="space-y-3">
              <FormField id="sec-totp-verify" label={t.twoFactor.totpCodeLabel}>
                <Input
                  id="sec-totp-verify"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={verifyCode}
                  onChange={(event) => setVerifyCode(event.target.value)}
                  placeholder="123456"
                  required
                  className="h-10 w-full font-mono tracking-widest sm:h-9 sm:max-w-[180px]"
                />
              </FormField>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" touch disabled={busy}>
                  {busy ? t.auth.working : t.security.verifyAndEnable}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  touch
                  disabled={busy}
                  onClick={handleCancelSetup}
                >
                  {t.security.cancelSetup}
                </Button>
              </div>
            </form>
          </div>
        ) : twoFactorEnabled ? (
          <div className="space-y-5">
            <form onSubmit={handleRegenerateBackupCodes} className="space-y-3">
              <p className="text-sm text-muted-foreground">{t.security.twoFactorManageHint}</p>
              <FormField id="sec-twofactor-regen-password" label={t.security.currentPassword}>
                <PasswordInput
                  id="sec-twofactor-regen-password"
                  autoComplete="current-password"
                  value={twoFactorPassword}
                  onChange={(event) => setTwoFactorPassword(event.target.value)}
                  required
                  wrapperClassName="sm:max-w-xs"
                  className="h-10 sm:h-9"
                />
              </FormField>
              <Button type="submit" variant="outline" touch disabled={busy}>
                {t.security.regenerateBackupCodes}
              </Button>
            </form>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-destructive">
                  {t.security.disableTwoFactorTitle}
                </h3>
                <p className="text-sm text-muted-foreground">{t.security.disableTwoFactorHint}</p>
              </div>

              {showDisableForm ? (
                <form onSubmit={handleDisable} className="space-y-3">
                  <FormField id="sec-twofactor-disable-password" label={t.security.currentPassword}>
                    <PasswordInput
                      id="sec-twofactor-disable-password"
                      autoComplete="current-password"
                      value={disablePassword}
                      onChange={(event) => setDisablePassword(event.target.value)}
                      required
                      wrapperClassName="sm:max-w-xs"
                      className="h-10 sm:h-9"
                    />
                  </FormField>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" variant="destructive" touch disabled={busy}>
                      {t.security.confirmDisableTwoFactor}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      touch
                      disabled={busy}
                      onClick={() => {
                        setShowDisableForm(false);
                        setDisablePassword("");
                        setError(null);
                      }}
                    >
                      {t.security.cancelSetup}
                    </Button>
                  </div>
                </form>
              ) : (
                <Button
                  type="button"
                  variant="destructiveOutline"
                  touch
                  disabled={busy}
                  onClick={() => setShowDisableForm(true)}
                >
                  {t.security.disableTwoFactor}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleEnable} className="space-y-3">
            <FormField id="sec-twofactor-enable-password" label={t.security.currentPassword}>
              <div className="flex flex-col gap-3 sm:flex-row">
                <PasswordInput
                  id="sec-twofactor-enable-password"
                  autoComplete="current-password"
                  value={twoFactorPassword}
                  onChange={(event) => setTwoFactorPassword(event.target.value)}
                  required
                  wrapperClassName="w-full sm:max-w-xs"
                  className="h-10 sm:h-9"
                />
                <Button type="submit" variant="outline" touch disabled={busy}>
                  {busy ? t.auth.working : t.security.enableTwoFactor}
                </Button>
              </div>
            </FormField>
          </form>
        )}

        {backupCodes && backupCodes.length > 0 ? (
          <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3">
            <p className="text-xs font-medium">{t.security.backupCodesHint}</p>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-xs sm:grid-cols-3">
              {backupCodes.map((code) => (
                <code key={code} className="rounded bg-background px-2 py-1 text-center">
                  {code}
                </code>
              ))}
            </div>
          </div>
        ) : null}

        <FormError message={error} />
      </CardContent>
    </Card>
  );
}
