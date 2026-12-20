"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/features/auth/lib/auth-client";
import { changePasswordSchema, totpCodeSchema } from "@/features/auth/schemas";
import { useLocale } from "@/lib/i18n/context";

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
  initialTwoFactorEnabled: boolean;
  initialSessionId: string;
}

function extractTotpSecret(totpURI: string): string | null {
  try {
    return new URL(totpURI).searchParams.get("secret");
  } catch {
    return null;
  }
}

function formatDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toISOString().slice(0, 16).replace("T", " ");
}

export function SecurityControls({
  hasPassword,
  initialTwoFactorEnabled,
  initialSessionId,
}: SecurityControlsProps) {
  const { t } = useLocale();

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Two-factor state
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(initialTwoFactorEnabled);
  const [twoFactorPassword, setTwoFactorPassword] = useState("");
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [twoFactorStatus, setTwoFactorStatus] = useState<string | null>(null);
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);

  // Sessions state
  const [currentSessionId, setCurrentSessionId] = useState(initialSessionId);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionsBusy, setSessionsBusy] = useState(false);

  async function loadSessions() {
    setSessionsLoading(true);
    setSessionsError(null);
    const [sessionResult, listResult] = await Promise.all([
      authClient.getSession(),
      authClient.listSessions(),
    ]);
    setSessionsLoading(false);

    if (sessionResult.data?.session?.id) {
      setCurrentSessionId(sessionResult.data.session.id);
    }

    if (listResult.error) {
      const message =
        listResult.error.code === "SESSION_NOT_FRESH"
          ? t.security.sessionsFreshRequired
          : (listResult.error.message ?? t.security.sessionsLoadError);
      setSessionsError(message);
      return;
    }
    setSessions(Array.isArray(listResult.data) ? listResult.data : []);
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
          const message =
            result.error.code === "SESSION_NOT_FRESH"
              ? t.security.sessionsFreshRequired
              : (result.error.message ?? t.security.sessionsLoadError);
          setSessionsError(message);
          return;
        }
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

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordStatus(null);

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
    setPasswordStatus(t.security.passwordChanged);
    void loadSessions();
  }

  async function handleEnableTwoFactor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTwoFactorError(null);
    setTwoFactorStatus(null);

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

  async function handleVerifySetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTwoFactorError(null);
    setTwoFactorStatus(null);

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
    setTwoFactorStatus(t.security.twoFactorEnabled);
    void loadSessions();
  }

  async function handleRegenerateBackupCodes() {
    setTwoFactorError(null);
    setTwoFactorStatus(null);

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
      setTwoFactorStatus(t.security.backupCodesRegenerated);
    }
  }

  async function handleDisableTwoFactor() {
    setTwoFactorError(null);
    setTwoFactorStatus(null);

    if (!twoFactorPassword) {
      setTwoFactorError(t.security.twoFactorPasswordRequired);
      return;
    }

    setTwoFactorBusy(true);
    const result = await authClient.twoFactor.disable({ password: twoFactorPassword });
    setTwoFactorBusy(false);

    if (result.error) {
      setTwoFactorError(result.error.message ?? t.security.twoFactorError);
      return;
    }

    setTwoFactorPassword("");
    setTotpUri(null);
    setBackupCodes(null);
    setTwoFactorEnabled(false);
    setTwoFactorStatus(t.security.twoFactorDisabled);
    void loadSessions();
  }

  async function handleRevokeSession(token: string) {
    setSessionsBusy(true);
    setSessionsError(null);
    const result = await authClient.revokeSession({ token });
    setSessionsBusy(false);

    if (result.error) {
      setSessionsError(result.error.message ?? t.security.sessionsRevokeError);
      return;
    }
    void loadSessions();
  }

  async function handleRevokeOtherSessions() {
    setSessionsBusy(true);
    setSessionsError(null);
    const result = await authClient.revokeOtherSessions();
    setSessionsBusy(false);

    if (result.error) {
      setSessionsError(result.error.message ?? t.security.sessionsRevokeError);
      return;
    }
    void loadSessions();
  }

  const manualSecret = totpUri ? extractTotpSecret(totpUri) : null;
  const otherSessionCount = sessions.filter((item) => item.id !== currentSessionId).length;

  return (
    <div className="space-y-6">
      {/* Password section */}
      <div className="space-y-3">
        <h3 className="text-base font-semibold">{t.security.passwordTitle}</h3>
        {hasPassword ? (
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="sec-current-password" className="text-[13px] font-medium">
                {t.security.currentPassword}
              </label>
              <input
                id="sec-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="sec-new-password" className="text-[13px] font-medium">
                  {t.security.newPassword}
                </label>
                <input
                  id="sec-new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="sec-confirm-password" className="text-[13px] font-medium">
                  {t.security.confirmPassword}
                </label>
                <input
                  id="sec-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                />
              </div>
            </div>
            {passwordStatus ? <output className="block text-sm">{passwordStatus}</output> : null}
            {passwordError ? (
              <p role="alert" className="text-sm text-destructive">
                {passwordError}
              </p>
            ) : null}
            <Button type="submit" variant="outline" disabled={passwordBusy}>
              {passwordBusy ? t.auth.working : t.security.updatePassword}
            </Button>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">{t.security.googleManagedNote}</p>
        )}
      </div>

      {/* Two-factor section */}
      <div className="space-y-3 border-t border-border pt-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">{t.security.twoFactorTitle}</h3>
          <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
            {twoFactorEnabled ? t.security.enabledBadge : t.security.disabledBadge}
          </span>
        </div>

        {!hasPassword ? (
          <p className="text-sm text-muted-foreground">{t.security.twoFactorGoogleNote}</p>
        ) : totpUri ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t.security.scanQrHint}</p>
            <div className="inline-block rounded-lg border border-border bg-white p-3">
              <QRCodeSVG value={totpUri} size={180} />
            </div>
            {manualSecret ? (
              <p className="text-xs text-muted-foreground">
                {t.security.manualSecretLabel}:{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
                  {manualSecret}
                </code>
              </p>
            ) : null}
            <form onSubmit={handleVerifySetup} className="flex flex-col gap-3 sm:flex-row">
              <input
                aria-label={t.twoFactor.totpCodeLabel}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={verifyCode}
                onChange={(event) => setVerifyCode(event.target.value)}
                placeholder="123456"
                required
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 font-mono text-sm tracking-widest sm:max-w-[180px]"
              />
              <Button type="submit" disabled={twoFactorBusy}>
                {twoFactorBusy ? t.auth.working : t.security.verifyAndEnable}
              </Button>
            </form>
          </div>
        ) : twoFactorEnabled ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t.security.twoFactorManageHint}</p>
            <input
              aria-label={t.security.currentPassword}
              type="password"
              autoComplete="current-password"
              value={twoFactorPassword}
              onChange={(event) => setTwoFactorPassword(event.target.value)}
              placeholder={t.security.currentPassword}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm sm:max-w-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={twoFactorBusy}
                onClick={handleRegenerateBackupCodes}
              >
                {t.security.regenerateBackupCodes}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={twoFactorBusy}
                onClick={handleDisableTwoFactor}
              >
                {t.security.disableTwoFactor}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleEnableTwoFactor} className="space-y-3">
            <p className="text-sm text-muted-foreground">{t.security.twoFactorDescription}</p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                aria-label={t.security.currentPassword}
                type="password"
                autoComplete="current-password"
                value={twoFactorPassword}
                onChange={(event) => setTwoFactorPassword(event.target.value)}
                placeholder={t.security.currentPassword}
                required
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm sm:max-w-xs"
              />
              <Button type="submit" variant="outline" disabled={twoFactorBusy}>
                {twoFactorBusy ? t.auth.working : t.security.enableTwoFactor}
              </Button>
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

        {twoFactorStatus ? <output className="block text-sm">{twoFactorStatus}</output> : null}
        {twoFactorError ? (
          <p role="alert" className="text-sm text-destructive">
            {twoFactorError}
          </p>
        ) : null}
      </div>

      {/* Active sessions section */}
      <div className="space-y-3 border-t border-border pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold">{t.security.sessionsTitle}</h3>
          {otherSessionCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sessionsBusy}
              onClick={handleRevokeOtherSessions}
            >
              {t.security.signOutOthers}
            </Button>
          ) : null}
        </div>

        {sessionsLoading ? (
          <p className="text-sm text-muted-foreground">{t.auth.working}</p>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.security.noSessions}</p>
        ) : (
          <ul className="space-y-2">
            {sessions.map((item) => {
              const isCurrent = item.id === currentSessionId;
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border p-3 text-sm"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">
                        {item.userAgent ?? t.security.unknownDevice}
                      </span>
                      {isCurrent ? (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium">
                          {t.security.currentSessionBadge}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {item.ipAddress ? `${item.ipAddress} · ` : ""}
                      {t.security.createdLabel}: {formatDate(item.createdAt)} ·{" "}
                      {t.security.expiresLabel}: {formatDate(item.expiresAt)}
                    </p>
                  </div>
                  {!isCurrent ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={sessionsBusy}
                      onClick={() => handleRevokeSession(item.token)}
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
          <p role="alert" className="text-sm text-destructive">
            {sessionsError}
          </p>
        ) : null}
      </div>
    </div>
  );
}
