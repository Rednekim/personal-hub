"use client";

import { ArrowRight, BellRing, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createReminderAction } from "@/features/reminders/actions";
import { AT_DUE_TIME_ALERT } from "@/features/reminders/lib/alert-schedule";
import { getLocalIsoDateOffset, localDateTimeToUtcParts } from "@/lib/date";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { type ReminderDraftPreset, ReminderQuickTemplates } from "./reminder-quick-templates";

interface RemindersEmptyStateProps {
  onCreateBlank: () => void;
  onSelectPreset: (preset: ReminderDraftPreset) => void;
  onError: (message: string | null) => void;
}

/** Guided zero-state card with quick templates and a one-line tomorrow quick-add form. */
export function RemindersEmptyState({
  onCreateBlank,
  onSelectPreset,
  onError,
}: RemindersEmptyStateProps) {
  const { t } = useLocale();
  const [quickTitle, setQuickTitle] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleQuickAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = quickTitle.trim();
    if (trimmed.length < 2) {
      onCreateBlank();
      return;
    }

    onError(null);
    setBusy(true);
    try {
      const tomorrow = getLocalIsoDateOffset(1);
      const utcParts = localDateTimeToUtcParts(tomorrow, "09:00");
      const formData = new FormData();
      formData.set("title", trimmed);
      formData.set("notes", "");
      formData.set("kind", "one_off");
      formData.set("dueDate", utcParts.dueDate);
      formData.set("dueTime", utcParts.dueTime);
      formData.set("notifyEmail", "true");
      formData.set("notifyPush", "true");
      formData.set("alertsJson", JSON.stringify([AT_DUE_TIME_ALERT]));
      formData.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone);

      const result = await createReminderAction(formData);
      if (!result.ok) {
        onError(result.error);
        toast.error(result.error);
        return;
      }

      setQuickTitle("");
      toast.success(`${t.reminders.toastCreated}: ${trimmed}`);
    } catch {
      const message = t.reminders.saveReminderError;
      onError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section
        aria-label={t.reminders.emptyZeroTitle}
        className={cn(
          cardSurfaceClass,
          "flex flex-col items-center justify-center gap-4 px-6 py-10 text-center sm:py-12",
        )}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-foreground">
          <BellRing className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-[-0.02em]">{t.reminders.emptyZeroTitle}</h2>
          <p className="max-w-md text-[15px] text-muted-foreground">{t.reminders.emptyZeroBody}</p>
        </div>
        <Button type="button" touch onClick={onCreateBlank} className="px-5">
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.reminders.newReminder}</span>
        </Button>
        <ReminderQuickTemplates
          compact
          onSelectPreset={onSelectPreset}
          className="justify-center pt-1"
        />
      </section>

      <form onSubmit={handleQuickAdd} className={cn(cardSurfaceClass, "space-y-2.5 p-4")}>
        <label
          htmlFor="empty-quick-add-input"
          className="block text-[13px] font-medium text-muted-foreground"
        >
          {t.reminders.quickAddTomorrowHeading}
        </label>
        <div className="flex items-center gap-2">
          <Input
            id="empty-quick-add-input"
            type="text"
            shape="pill"
            controlSize="lg"
            value={quickTitle}
            onChange={(event) => setQuickTitle(event.target.value)}
            placeholder={t.reminders.quickAddTomorrowPlaceholder}
            className="min-w-0 flex-1 px-4"
          />
          <Button
            type="submit"
            size="icon"
            disabled={busy}
            aria-label={t.reminders.quickAddTomorrowSubmit}
            className="h-11 w-11 shrink-0"
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </form>
    </div>
  );
}
