"use client";

import dynamic from "next/dynamic";

import { Sheet, SheetBodySkeleton, SheetContent, SheetHeader } from "@/components/ui/sheet";
import type { ReminderView } from "@/features/reminders/queries";
import { useLocale } from "@/lib/i18n/context";

import type { ReminderDraftPreset } from "./reminder-quick-templates";

const ReminderForm = dynamic(() => import("./reminder-form").then((m) => m.ReminderForm), {
  ssr: false,
  loading: () => <SheetBodySkeleton />,
});

const ReminderDetailPanel = dynamic(
  () => import("./reminder-detail-panel").then((m) => m.ReminderDetailPanel),
  {
    ssr: false,
    loading: () => <SheetBodySkeleton />,
  },
);

export type RemindersSheetState =
  | { kind: "closed" }
  | { kind: "detail"; reminderId: string }
  | { kind: "create"; draft?: Partial<ReminderDraftPreset> }
  | { kind: "edit"; reminderId: string };

interface RemindersSheetProps {
  sheet: RemindersSheetState;
  activeReminder: ReminderView | null;
  deliveryCapabilities: {
    emailLive: boolean;
    pushLive: boolean;
  };
  pushSubscriptionCount: number;
  onSheetChange: (next: RemindersSheetState) => void;
  onStatusChanged: (item: ReminderView, nextStatus: "active" | "completed") => void;
}

/** Accessible slide-over Sheet that lazily loads ReminderForm and ReminderDetailPanel on demand. */
export function RemindersSheet({
  sheet,
  activeReminder,
  deliveryCapabilities,
  pushSubscriptionCount,
  onSheetChange,
  onStatusChanged,
}: RemindersSheetProps) {
  const { t } = useLocale();

  const sheetTitle =
    sheet.kind === "create"
      ? t.reminders.createTitle
      : sheet.kind === "edit"
        ? t.reminders.editTitle
        : t.reminders.detailTitle;
  const sheetDescription =
    sheet.kind === "create"
      ? t.reminders.createDescription
      : sheet.kind === "edit"
        ? (activeReminder?.title ?? t.reminders.editDescription)
        : activeReminder
          ? `${activeReminder.title} (${
              activeReminder.kind === "deadline" ? t.reminders.kindDeadline : t.reminders.kindOneOff
            })`
          : t.reminders.detailDescription;

  return (
    <Sheet
      open={sheet.kind !== "closed"}
      onOpenChange={(open) => {
        if (!open) {
          onSheetChange({ kind: "closed" });
        }
      }}
    >
      <SheetContent
        onOpenAutoFocus={(event) => {
          if (sheet.kind === "create") {
            const titleInput = document.getElementById("sheet-reminder-title");
            if (titleInput) {
              event.preventDefault();
              titleInput.focus();
            }
          }
        }}
      >
        <SheetHeader
          title={sheetTitle}
          description={sheetDescription}
          descriptionSrOnly
          backLabel={t.reminders.backToReminders}
          closeLabel={t.reminders.closeForm}
          onClose={() => onSheetChange({ kind: "closed" })}
          titleFocusKey={
            sheet.kind === "detail" || sheet.kind === "edit"
              ? `${sheet.kind}-${sheet.reminderId}`
              : undefined
          }
        />

        {sheet.kind === "detail" && activeReminder ? (
          <ReminderDetailPanel
            key={activeReminder.id}
            reminder={activeReminder}
            onEdit={() => onSheetChange({ kind: "edit", reminderId: activeReminder.id })}
            onDeleted={() => onSheetChange({ kind: "closed" })}
            onStatusChanged={onStatusChanged}
          />
        ) : null}

        {sheet.kind === "create" ? (
          <ReminderForm
            key={`create-${sheet.draft?.templateId ?? "blank"}`}
            mode="create"
            initialDraft={sheet.draft}
            deliveryCapabilities={deliveryCapabilities}
            pushSubscriptionCount={pushSubscriptionCount}
            onSuccess={(createdId) => {
              onSheetChange({ kind: "detail", reminderId: createdId });
            }}
            onCancel={() => onSheetChange({ kind: "closed" })}
          />
        ) : null}

        {sheet.kind === "edit" && activeReminder ? (
          <ReminderForm
            key={`edit-${activeReminder.id}`}
            mode="edit"
            initialReminder={activeReminder}
            deliveryCapabilities={deliveryCapabilities}
            pushSubscriptionCount={pushSubscriptionCount}
            onSuccess={(updatedId) => {
              onSheetChange({ kind: "detail", reminderId: updatedId });
            }}
            onCancel={() => onSheetChange({ kind: "detail", reminderId: activeReminder.id })}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
