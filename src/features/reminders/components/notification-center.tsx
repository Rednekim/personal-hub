"use client";

import { BellRing, Check, Mail, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { FormError } from "@/components/ui/form-field";
import {
  dispatchDueRemindersAction,
  savePushSubscriptionAction,
} from "@/features/reminders/actions";
import {
  buildPreviewPushEndpoint,
  getOrCreatePreviewDeviceId,
  getStoredPreviewDeviceId,
  isEndpointRegistered,
} from "@/features/reminders/lib/push-device";
import type { NotificationLogView } from "@/features/reminders/queries";
import { decodeBase64Url } from "@/lib/base64url";
import { formatLocalDateTime } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface NotificationCenterProps {
  logs: NotificationLogView[];
  pushSubscriptionCount: number;
  pushSubscriptionEndpoints: string[];
  capabilities: {
    emailLive: boolean;
    pushLive: boolean;
    vapidPublicKey: string | null;
  };
}

export function NotificationCenter({
  logs,
  pushSubscriptionCount,
  pushSubscriptionEndpoints,
  capabilities,
}: NotificationCenterProps) {
  const { locale, t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [currentDeviceRegistered, setCurrentDeviceRegistered] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deviceUnit =
    pushSubscriptionCount === 1 ? t.reminders.deviceSingular : t.reminders.devicePlural;

  useEffect(() => {
    let cancelled = false;

    async function checkCurrentDevice() {
      if (typeof window === "undefined") {
        return;
      }

      if ("serviceWorker" in navigator && "PushManager" in window && capabilities.vapidPublicKey) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          const existingSub = reg ? await reg.pushManager.getSubscription() : null;
          if (!cancelled) {
            setCurrentDeviceRegistered(
              isEndpointRegistered(existingSub?.endpoint, pushSubscriptionEndpoints),
            );
          }
        } catch {
          if (!cancelled) {
            setCurrentDeviceRegistered(false);
          }
        }
        return;
      }

      const previewDeviceId = getStoredPreviewDeviceId();
      const previewEndpoint = previewDeviceId ? buildPreviewPushEndpoint(previewDeviceId) : null;
      if (!cancelled) {
        setCurrentDeviceRegistered(
          isEndpointRegistered(previewEndpoint, pushSubscriptionEndpoints),
        );
      }
    }

    void checkCurrentDevice();
    return () => {
      cancelled = true;
    };
  }, [capabilities.vapidPublicKey, pushSubscriptionEndpoints]);

  async function persistPushSubscription(
    payload: {
      endpoint: string;
      p256dh: string;
      auth: string;
      userAgent: string;
    },
    savedMessage: string,
  ) {
    const result = await savePushSubscriptionAction(payload);
    if (!result.ok) {
      setError(result.error);
      toast.error(result.error);
      return;
    }
    setCurrentDeviceRegistered(true);
    const message = result.data.alreadyRegistered
      ? t.reminders.pushAlreadyRegistered
      : savedMessage;
    setFeedback(message);
    if (result.data.alreadyRegistered) {
      toast.info(message);
    } else {
      toast.success(message);
    }
  }

  async function handleEnablePush() {
    if (currentDeviceRegistered) {
      return;
    }

    setError(null);
    setFeedback(null);
    setBusy(true);

    try {
      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "default"
      ) {
        await Notification.requestPermission();
      }

      if (
        typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        capabilities.vapidPublicKey
      ) {
        const reg = await navigator.serviceWorker.ready;
        const appServerKey = decodeBase64Url(capabilities.vapidPublicKey);
        const existingSub = await reg.pushManager.getSubscription();
        const sub =
          existingSub ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey.buffer as ArrayBuffer,
          }));
        const json = sub.toJSON();
        await persistPushSubscription(
          {
            endpoint: sub.endpoint,
            p256dh: json.keys?.p256dh ?? "local-p256dh",
            auth: json.keys?.auth ?? "local-auth",
            userAgent: navigator.userAgent,
          },
          t.reminders.pushSaved,
        );
      } else {
        const deviceId = getOrCreatePreviewDeviceId();
        await persistPushSubscription(
          {
            endpoint: buildPreviewPushEndpoint(deviceId),
            p256dh: "local-preview-p256dh",
            auth: "local-preview-auth",
            userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "local-browser",
          },
          t.reminders.pushPreviewSaved,
        );
      }
    } catch {
      setError(t.reminders.pushFailed);
      toast.error(t.reminders.pushFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleRunDueAlerts() {
    setError(null);
    setFeedback(null);
    setBusy(true);

    try {
      const result = await dispatchDueRemindersAction();
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }

      const { processed, failed, emailCount, pushCount } = result.data;
      if (failed > 0) {
        const failedMessage = `${t.reminders.alertsNotDelivered}: ${failed}`;
        setError(failedMessage);
        toast.error(failedMessage);
      }
      if (processed > 0 || failed === 0) {
        const message =
          processed === 0
            ? t.reminders.noDuePending
            : `${t.reminders.dispatchedPrefix} ${processed} ${t.reminders.dueAlertsLabel} (${emailCount} email, ${pushCount} push).`;
        setFeedback(message);
        toast.success(message);
      }
    } catch {
      const message = t.reminders.dispatchAlertsError;
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label={t.reminders.deliveryTitle}
      className="space-y-4 border-t border-border bg-background/60 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-[16px] font-semibold tracking-[-0.02em]">
            {t.reminders.deliveryTitle}
          </h2>
          <p className="text-[13px] text-muted-foreground">
            Email: {capabilities.emailLive ? t.reminders.emailLive : t.reminders.emailPreview} ·
            Push: {capabilities.pushLive ? t.reminders.pushLive : t.reminders.pushPreview} ·{" "}
            <span className="tabular-nums">
              {pushSubscriptionCount} {deviceUnit}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            touch
            disabled={busy || currentDeviceRegistered}
            onClick={handleEnablePush}
          >
            {currentDeviceRegistered ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <BellRing className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {currentDeviceRegistered ? t.reminders.pushDeviceRegistered : t.reminders.enablePush}
            </span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            touch
            disabled={busy}
            onClick={handleRunDueAlerts}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>{t.reminders.runDueNow}</span>
          </Button>
        </div>
      </div>

      {feedback ? (
        <output className="block rounded-md border border-border bg-card px-4 py-2.5 text-[14px] text-foreground">
          {feedback}
        </output>
      ) : null}

      <FormError message={error} />

      <div className="space-y-2.5">
        <h3 className="text-[13px] font-medium text-muted-foreground">
          {t.reminders.recentLogHeading}
        </h3>
        {logs.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">{t.reminders.noLogsYet}</p>
        ) : (
          <ul className={cn(cardSurfaceClass, "divide-y divide-border overflow-hidden")}>
            {logs.map((entry) => {
              const localCreated = formatLocalDateTime(entry.createdAt, locale);
              return (
                <li key={entry.id} className="space-y-1 px-4 py-3 text-[14px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {entry.channel === "email" ? (
                        <Mail className="h-4 w-4 shrink-0 text-foreground" aria-hidden="true" />
                      ) : (
                        <BellRing className="h-4 w-4 shrink-0 text-accent-red" aria-hidden="true" />
                      )}
                      <span className="truncate font-medium text-foreground">{entry.subject}</span>
                    </div>
                    <span
                      suppressHydrationWarning
                      className="tabular-nums shrink-0 text-[13px] text-muted-foreground"
                    >
                      {entry.channel.toUpperCase()} · {entry.mode} ({entry.status}) ·{" "}
                      {localCreated.dateLabel} {localCreated.timeLabel}
                    </span>
                  </div>
                  <p className="text-[13px] text-muted-foreground">
                    {t.reminders.toRecipient} {entry.recipient}: {entry.bodyPreview}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
