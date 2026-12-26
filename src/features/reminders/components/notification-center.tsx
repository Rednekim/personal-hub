"use client";

import { BellRing, Check, Mail, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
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
  embedded?: boolean;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationCenter({
  logs,
  pushSubscriptionCount,
  pushSubscriptionEndpoints,
  capabilities,
  embedded = false,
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
        const appServerKey = urlBase64ToUint8Array(capabilities.vapidPublicKey);
        const existingSub = await reg.pushManager.getSubscription();
        const sub =
          existingSub ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey.buffer as ArrayBuffer,
          }));
        const json = sub.toJSON();
        const result = await savePushSubscriptionAction({
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh ?? "local-p256dh",
          auth: json.keys?.auth ?? "local-auth",
          userAgent: navigator.userAgent,
        });
        if (!result.ok) {
          setError(result.error);
          toast.error(result.error);
          return;
        }
        setCurrentDeviceRegistered(true);
        const message = result.data.alreadyRegistered
          ? t.reminders.pushAlreadyRegistered
          : t.reminders.pushSaved;
        setFeedback(message);
        if (result.data.alreadyRegistered) {
          toast.info(message);
        } else {
          toast.success(message);
        }
      } else {
        const deviceId = getOrCreatePreviewDeviceId();
        const result = await savePushSubscriptionAction({
          endpoint: buildPreviewPushEndpoint(deviceId),
          p256dh: "local-preview-p256dh",
          auth: "local-preview-auth",
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "local-browser",
        });
        if (!result.ok) {
          setError(result.error);
          toast.error(result.error);
          return;
        }
        setCurrentDeviceRegistered(true);
        const message = result.data.alreadyRegistered
          ? t.reminders.pushAlreadyRegistered
          : t.reminders.pushPreviewSaved;
        setFeedback(message);
        if (result.data.alreadyRegistered) {
          toast.info(message);
        } else {
          toast.success(message);
        }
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

      const message =
        result.data.processed === 0
          ? t.reminders.noDuePending
          : `${t.reminders.dispatchedPrefix} ${result.data.processed} ${t.reminders.dueAlertsLabel} (${result.data.emailCount} email, ${result.data.pushCount} push).`;
      setFeedback(message);
      toast.success(message);
    } catch {
      const message = "Could not dispatch due alerts. Please try again.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label={t.reminders.deliveryTitle}
      className={
        embedded
          ? "space-y-4 border-t border-border bg-background/60 p-4 sm:p-5"
          : cn(cardSurfaceClass, "space-y-5 p-5 sm:p-6")
      }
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
            disabled={busy || currentDeviceRegistered}
            onClick={handleEnablePush}
            className="min-h-11 sm:min-h-8"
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
            disabled={busy}
            onClick={handleRunDueAlerts}
            className="min-h-11 sm:min-h-8"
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

      {error ? (
        <p role="alert" className="text-[14px] font-medium text-destructive">
          {error}
        </p>
      ) : null}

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
