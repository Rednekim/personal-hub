"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { SignOutButton } from "@/components/layout/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import { setPasswordAction } from "@/features/auth/actions";
import { authClient } from "@/features/auth/lib/auth-client";
import {
  formatSessionDate,
  formatSessionIp,
  parseSessionDevice,
} from "@/features/auth/lib/session-format";
import { changePasswordSchema, setPasswordSchema, totpCodeSchema } from "@/features/auth/schemas";
import { useLocale } from "@/lib/i18n/context";

const TotpQrCode = dynamic(() => import("./totp-qr-code").then((mod) => mod.TotpQrCode), {
  ssr: false,
  loading: () => <Skeleton className="h-[180px] w-[180px]" />,
});

interface SessionItem {
  id: string;
  token: string;
  createdAt: Date | string;
  expiresAt: Date | string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

interface SecurityControlsProps {
  hasPassword: boolean;
  hasGoogle: boolean;
  googleEnabled: boolean;
  initialTwoFactorEnabled: boolean;
  initialSessionId: string;
  oauthError?: string;
}

function extractTotpSecret(totpURI: string): string | null {
  try {
    return new URL(totpURI).searchParams.get("secret");
  } catch {
    return null;
  }
}

export function SecurityControls({
  hasPassword,
  hasGoogle,
  googleEnabled,
  initialTwoFactorEnabled,
  initialSessionId,
  oauthError,
}: SecurityControlsProps) {
  const router = useRouter();
  const { locale, t } = useLocale();

  // Linked providers state
  const [localHasPassword, setLocalHasPassword] = useState(hasPassword);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(oauthError ?? null);

  // Password change / set state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Two-factor state
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(initialTwoFactorEnabled);
  const [twoFactorPassword, setTwoFactorPassword] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);

  // Sessions state
  const [currentSessionId, setCurrentSessionId] = useState(initialSessionId);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionsNeedReauth, setSessionsNeedReauth] = useState(false);
  const [sessionsBusy, setSessionsBusy] = useState(false);

  function applySessionsError(
    error: { code?: string | null; message?: string | null },
    fallbackMessage: string,
  ) {
    const needsFresh = error.code === "SESSION_NOT_FRESH";
    setSessionsNeedReauth(needsFresh);
    setSessionsError(
      needsFresh ? t.security.sessionsFreshRequired : (error.message ?? fallbackMessage),
    );
  }

  async function loadSessions() {
    setSessionsLoading(true);
    setSessionsError(null);
    setSessionsNeedReauth(false);
    try {
      const [sessionResult, listResult] = await Promise.all([
        authClient.getSession(),
        authClient.listSessions(),
      ]);

      if (sessionResult.data?.session?.id) {
        setCurrentSessionId(sessionResult.data.session.id);
      }

      if (listResult.error) {
        applySessionsError(listResult.error, t.security.sessionsLoadError);
        return;
      }
      setSessions(Array.isArray(listResult.data) ? listResult.data : []);
    } catch {
      setSessionsError(t.security.sessionsLoadError);
    } finally {
      setSessionsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    authClient
      .listSessions()
      .then((result) => {
        if (!active) {
          return;
        }
        setSessionsLoading(false);
        if (result.error) {
          const needsFresh = result.error.code === "SESSION_NOT_FRESH";
          setSessionsNeedReauth(needsFresh);
          setSessionsError(
            needsFresh
              ? t.security.sessionsFreshRequired
              : (result.error.message ?? t.security.sessionsLoadError),
          );
          return;
        }
        setSessionsError(null);
        setSessionsNeedReauth(false);
        setSessions(Array.isArray(result.data) ? result.data : []);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setSessionsLoading(false);
        setSessionsError(t.security.sessionsLoadError);
      });
    return () => {
      active = false;
    };
  }, [t.security.sessionsFreshRequired, t.security.sessionsLoadError]);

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
      setLinkError(result.error.message ?? t.security.linkGoogleError);
    }
  }

  async function handleSetPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);

    const parsed = setPasswordSchema.safeParse({
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setPasswordError(parsed.error.issues[0]?.message ?? t.security.passwordInvalid);
      return;
    }

    setPasswordBusy(true);
    const result = await setPasswordAction(parsed.data);
    setPasswordBusy(false);

    if (!result.ok) {
      setPasswordError(
        result.code === "PASSWORD_COMPROMISED"
          ? t.security.passwordCompromised
          : (result.error ?? t.security.passwordSetError),
      );
      return;
    }

    setNewPassword("");
    setConfirmPassword("");
    setLocalHasPassword(true);
    toast.success(t.security.passwordSet);
    router.refresh();
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setPasswordError(parsed.error.issues[0]?.message ?? t.security.passwordInvalid);
      return;
    }

    setPasswordBusy(true);
    const result = await authClient.changePassword({
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      revokeOtherSessions: true,
    });
    setPasswordBusy(false);

    if (result.error) {
      setPasswordError(result.error.message ?? t.security.passwordChangeError);
      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    toast.success(t.security.passwordChanged);
    void loadSessions();
  }

  async function handleEnableTwoFactor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTwoFactorError(null);

    if (!twoFactorPassword) {
      setTwoFactorError(t.security.twoFactorPasswordRequired);
      return;
    }

    setTwoFactorBusy(true);
    const result = await authClient.twoFactor.enable({ password: twoFactorPassword });
    setTwoFactorBusy(false);

    if (result.error) {
      setTwoFactorError(result.error.message ?? t.security.twoFactorError);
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
    setTwoFactorError(null);
  }

  async function handleVerifySetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTwoFactorError(null);

    const parsed = totpCodeSchema.safeParse(verifyCode);
    if (!parsed.success) {
      setTwoFactorError(t.twoFactor.invalidTotpCode);
      return;
    }

    setTwoFactorBusy(true);
    const result = await authClient.twoFactor.verifyTotp({ code: parsed.data });
    setTwoFactorBusy(false);

    if (result.error) {
      setTwoFactorError(result.error.message ?? t.twoFactor.verifyFailed);
      return;
    }

    setVerifyCode("");
    setTotpUri(null);
    setTwoFactorEnabled(true);
    toast.success(t.security.twoFactorEnabled);
    void loadSessions();
  }

  async function handleRegenerateBackupCodes(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTwoFactorError(null);

    if (!twoFactorPassword) {
      setTwoFactorError(t.security.twoFactorPasswordRequired);
      return;
    }

    setTwoFactorBusy(true);
    const result = await authClient.twoFactor.generateBackupCodes({ password: twoFactorPassword });
    setTwoFactorBusy(false);

    if (result.error) {
      setTwoFactorError(result.error.message ?? t.security.twoFactorError);
      return;
    }

    setTwoFactorPassword("");
    if (result.data && Array.isArray(result.data.backupCodes)) {
      setBackupCodes(result.data.backupCodes);
      toast.success(t.security.backupCodesRegenerated);
    }
  }

  async function handleDisableTwoFactor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTwoFactorError(null);

    if (!disablePassword) {
      setTwoFactorError(t.security.twoFactorPasswordRequired);
      return;
    }

    setTwoFactorBusy(true);
    const result = await authClient.twoFactor.disable({ password: disablePassword });
    setTwoFactorBusy(false);

    if (result.error) {
      setTwoFactorError(result.error.message ?? t.security.twoFactorError);
      return;
    }

    setTwoFactorPassword("");
    setDisablePassword("");
    setShowDisableForm(false);
    setTotpUri(null);
    setBackupCodes(null);
    setTwoFactorEnabled(false);
    toast.success(t.security.twoFactorDisabled);
    void loadSessions();
  }

  async function handleRevokeSession(token: string) {
    setSessionsBusy(true);
    setSessionsError(null);
    setSessionsNeedReauth(false);
    try {
      const result = await authClient.revokeSession({ token });
      if (result.error) {
        if (result.error.code === "SESSION_NOT_FRESH") {
          applySessionsError(result.error, t.security.sessionsRevokeError);
        } else {
          toast.error(result.error.message ?? t.security.sessionsRevokeError);
        }
        return;
      }
      toast.success(t.security.sessionRevoked);
      void loadSessions();
    } catch {
      toast.error(t.security.sessionsRevokeError);
    } finally {
      setSessionsBusy(false);
    }
  }

  async function handleRevokeOtherSessions() {
    setSessionsBusy(true);
    setSessionsError(null);
    setSessionsNeedReauth(false);
    try {
      const result = await authClient.revokeOtherSessions();
      if (result.error) {
        if (result.error.code === "SESSION_NOT_FRESH") {
          applySessionsError(result.error, t.security.sessionsRevokeError);
        } else {
          toast.error(result.error.message ?? t.security.sessionsRevokeError);
        }
        return;
      }
      toast.success(t.security.otherSessionsRevoked);
      void loadSessions();
    } catch {
      toast.error(t.security.sessionsRevokeError);
    } finally {
      setSessionsBusy(false);
    }
  }

  const manualSecret = totpUri ? extractTotpSecret(totpUri) : null;
  const otherSessionCount = sessions.filter((item) => item.id !== currentSessionId).length;

  return (
    <div className="space-y-6">
      {/* Connected sign-in methods card */}
      {googleEnabled || hasGoogle ? (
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
                  disabled={linkBusy}
                  onClick={handleLinkGoogle}
                  className="min-h-11 sm:min-h-8"
                >
                  {linkBusy ? t.auth.working : t.security.linkGoogleButton}
                </Button>
              ) : null}
            </div>
            {linkError ? (
              <p role="alert" className="text-sm text-destructive">
                {linkError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Password card */}
      <Card>
        <CardHeader>
          <CardTitle as="h2">
            {localHasPassword ? t.security.passwordTitle : t.security.setPasswordTitle}
          </CardTitle>
          <CardDescription>
            {localHasPassword ? t.security.description : t.security.setPasswordDescription}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {localHasPassword ? (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="sec-current-password" className="block text-[13px] font-medium">
                  {t.security.currentPassword}
                </label>
                <PasswordInput
                  id="sec-current-password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                  className="h-10 sm:h-9"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="sec-new-password" className="block text-[13px] font-medium">
                    {t.security.newPassword}
                  </label>
                  <PasswordInput
                    id="sec-new-password"
                    autoComplete="new-password"
                    minLength={8}
                    showStrength
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                    className="h-10 sm:h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="sec-confirm-password" className="block text-[13px] font-medium">
                    {t.security.confirmPassword}
                  </label>
                  <PasswordInput
                    id="sec-confirm-password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                    className="h-10 sm:h-9"
                  />
                </div>
              </div>
              {passwordError ? (
                <p role="alert" className="text-sm text-destructive">
                  {passwordError}
                </p>
              ) : null}
              <Button type="submit" disabled={passwordBusy} className="min-h-11 sm:min-h-9">
                {passwordBusy ? t.auth.working : t.security.updatePassword}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSetPassword} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="sec-set-new-password" className="block text-[13px] font-medium">
                    {t.security.newPassword}
                  </label>
                  <PasswordInput
                    id="sec-set-new-password"
                    autoComplete="new-password"
                    minLength={8}
                    showStrength
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                    className="h-10 sm:h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="sec-set-confirm-password"
                    className="block text-[13px] font-medium"
                  >
                    {t.security.confirmPassword}
                  </label>
                  <PasswordInput
                    id="sec-set-confirm-password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                    className="h-10 sm:h-9"
                  />
                </div>
              </div>
              {passwordError ? (
                <p role="alert" className="text-sm text-destructive">
                  {passwordError}
                </p>
              ) : null}
              <Button type="submit" disabled={passwordBusy} className="min-h-11 sm:min-h-9">
                {passwordBusy ? t.auth.working : t.security.setPasswordButton}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Two-factor authentication card */}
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
          {!localHasPassword ? (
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
                <div className="space-y-1.5">
                  <label htmlFor="sec-totp-verify" className="block text-[13px] font-medium">
                    {t.twoFactor.totpCodeLabel}
                  </label>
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
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={twoFactorBusy} className="min-h-11 sm:min-h-9">
                    {twoFactorBusy ? t.auth.working : t.security.verifyAndEnable}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={twoFactorBusy}
                    onClick={handleCancelSetup}
                    className="min-h-11 sm:min-h-9"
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
                <div className="space-y-1.5">
                  <label
                    htmlFor="sec-twofactor-regen-password"
                    className="block text-[13px] font-medium"
                  >
                    {t.security.currentPassword}
                  </label>
                  <PasswordInput
                    id="sec-twofactor-regen-password"
                    autoComplete="current-password"
                    value={twoFactorPassword}
                    onChange={(event) => setTwoFactorPassword(event.target.value)}
                    required
                    wrapperClassName="sm:max-w-xs"
                    className="h-10 sm:h-9"
                  />
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={twoFactorBusy}
                  className="min-h-11 sm:min-h-9"
                >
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
                  <form onSubmit={handleDisableTwoFactor} className="space-y-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="sec-twofactor-disable-password"
                        className="block text-[13px] font-medium"
                      >
                        {t.security.currentPassword}
                      </label>
                      <PasswordInput
                        id="sec-twofactor-disable-password"
                        autoComplete="current-password"
                        value={disablePassword}
                        onChange={(event) => setDisablePassword(event.target.value)}
                        required
                        wrapperClassName="sm:max-w-xs"
                        className="h-10 sm:h-9"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="submit"
                        variant="destructive"
                        disabled={twoFactorBusy}
                        className="min-h-11 sm:min-h-9"
                      >
                        {t.security.confirmDisableTwoFactor}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={twoFactorBusy}
                        onClick={() => {
                          setShowDisableForm(false);
                          setDisablePassword("");
                          setTwoFactorError(null);
                        }}
                        className="min-h-11 sm:min-h-9"
                      >
                        {t.security.cancelSetup}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={twoFactorBusy}
                    onClick={() => setShowDisableForm(true)}
                    className="min-h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive sm:min-h-9"
                  >
                    {t.security.disableTwoFactor}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleEnableTwoFactor} className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="sec-twofactor-enable-password"
                  className="block text-[13px] font-medium"
                >
                  {t.security.currentPassword}
                </label>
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
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={twoFactorBusy}
                    className="min-h-11 sm:min-h-9"
                  >
                    {twoFactorBusy ? t.auth.working : t.security.enableTwoFactor}
                  </Button>
                </div>
              </div>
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

          {twoFactorError ? (
            <p role="alert" className="text-sm text-destructive">
              {twoFactorError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Active sessions card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <CardTitle as="h2">{t.security.sessionsTitle}</CardTitle>
              <CardDescription>{t.security.sessionsDescription}</CardDescription>
            </div>
            {otherSessionCount > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={sessionsBusy}
                onClick={handleRevokeOtherSessions}
                className="min-h-11 sm:min-h-8"
              >
                {t.security.signOutOthers}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {sessionsLoading ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-16 w-full rounded-md" />
              <Skeleton className="h-16 w-full rounded-md" />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.security.noSessions}</p>
          ) : (
            <ul className="space-y-2">
              {sessions.map((item) => {
                const isCurrent = item.id === currentSessionId;
                const deviceLabel = parseSessionDevice(item.userAgent, t.security.unknownDevice);
                const ipLabel = formatSessionIp(item.ipAddress, t.security.localhostLabel);
                return (
                  <li
                    key={item.id}
                    className="flex flex-col gap-3 rounded-md border border-border bg-background p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{deviceLabel}</span>
                        {isCurrent ? (
                          <Badge variant="neutral" size="xs">
                            {t.security.currentSessionBadge}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {ipLabel ? `${ipLabel} · ` : ""}
                        {t.security.createdLabel}: {formatSessionDate(item.createdAt, locale)} ·{" "}
                        {t.security.expiresLabel}: {formatSessionDate(item.expiresAt, locale)}
                      </p>
                    </div>
                    {!isCurrent ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={sessionsBusy}
                        onClick={() => handleRevokeSession(item.token)}
                        className="min-h-11 shrink-0 sm:min-h-8"
                      >
                        {t.security.revokeSession}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {sessionsError ? (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-destructive">
                {sessionsError}
              </p>
              {sessionsNeedReauth ? <SignOutButton /> : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
