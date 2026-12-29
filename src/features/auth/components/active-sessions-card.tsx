"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { SignOutButton } from "@/components/layout/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-field";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/features/auth/lib/auth-client";
import { authErrorMessage } from "@/features/auth/lib/auth-error";
import {
  formatSessionDate,
  formatSessionIp,
  parseSessionDevice,
} from "@/features/auth/lib/session-format";
import { useLocale } from "@/lib/i18n/context";

interface SessionItem {
  id: string;
  token: string;
  createdAt: Date | string;
  expiresAt: Date | string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

interface ActiveSessionsCardProps {
  initialSessionId: string;
  refreshKey: number;
}

/** Card listing active sessions with fresh-session detection and unified revocation controls. */
export function ActiveSessionsCard({ initialSessionId, refreshKey }: ActiveSessionsCardProps) {
  const { locale, t } = useLocale();
  const [currentSessionId, setCurrentSessionId] = useState(initialSessionId);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needReauth, setNeedReauth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localReloadKey, setLocalReloadKey] = useState(0);

  const effectiveRefreshKey = refreshKey + localReloadKey;

  function applySessionError(err: { code?: string | null }, fallbackMessage: string) {
    const needsFresh = err.code === "SESSION_NOT_FRESH";
    setNeedReauth(needsFresh);
    setError(
      needsFresh
        ? t.security.sessionsFreshRequired
        : authErrorMessage(err, t.errors, fallbackMessage),
    );
  }

  useEffect(() => {
    let active = true;

    async function fetchSessions() {
      setLoading(true);
      setError(null);
      setNeedReauth(false);

      try {
        const [sessionResult, listResult] =
          effectiveRefreshKey > 0
            ? await Promise.all([authClient.getSession(), authClient.listSessions()])
            : [null, await authClient.listSessions()];

        if (!active) {
          return;
        }

        if (sessionResult?.data?.session?.id) {
          setCurrentSessionId(sessionResult.data.session.id);
        }

        if (listResult.error) {
          const needsFresh = listResult.error.code === "SESSION_NOT_FRESH";
          setNeedReauth(needsFresh);
          setError(
            needsFresh
              ? t.security.sessionsFreshRequired
              : authErrorMessage(listResult.error, t.errors, t.security.sessionsLoadError),
          );
          return;
        }

        setSessions(Array.isArray(listResult.data) ? listResult.data : []);
      } catch {
        if (!active) {
          return;
        }
        setError(t.security.sessionsLoadError);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void fetchSessions();
    return () => {
      active = false;
    };
  }, [
    effectiveRefreshKey,
    t.errors,
    t.security.sessionsFreshRequired,
    t.security.sessionsLoadError,
  ]);

  async function runSessionRevocation(
    action: () => Promise<{ error?: { code?: string | null; status?: number } | null }>,
    successMessage: string,
  ) {
    setBusy(true);
    setError(null);
    setNeedReauth(false);
    try {
      const result = await action();
      if (result.error) {
        if (result.error.code === "SESSION_NOT_FRESH") {
          applySessionError(result.error, t.security.sessionsRevokeError);
        } else {
          toast.error(authErrorMessage(result.error, t.errors, t.security.sessionsRevokeError));
        }
        return;
      }
      toast.success(successMessage);
      setLocalReloadKey((prev) => prev + 1);
    } catch {
      toast.error(t.security.sessionsRevokeError);
    } finally {
      setBusy(false);
    }
  }

  const otherSessionCount = sessions.filter((item) => item.id !== currentSessionId).length;

  return (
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
              touch
              disabled={busy}
              onClick={() =>
                void runSessionRevocation(
                  () => authClient.revokeOtherSessions(),
                  t.security.otherSessionsRevoked,
                )
              }
            >
              {t.security.signOutOthers}
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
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
                      touch
                      disabled={busy}
                      onClick={() =>
                        void runSessionRevocation(
                          () => authClient.revokeSession({ token: item.token }),
                          t.security.sessionRevoked,
                        )
                      }
                      className="shrink-0"
                    >
                      {t.security.revokeSession}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {error ? (
          <div className="space-y-2">
            <FormError message={error} />
            {needReauth ? <SignOutButton /> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
