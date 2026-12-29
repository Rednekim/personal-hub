"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDeleteBanner } from "@/components/ui/confirm-delete-banner";
import type { ExpenseImportRecord } from "@/features/expenses/types";
import { formatUtcDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { undoImport } from "./undo-import";

interface RecentImportsListProps {
  imports: ExpenseImportRecord[];
  limit?: number;
  itemClassName?: string;
  onUndone?: (importId: string) => void;
}

/** Shared list of recent statement imports used in both the Analytics strip and Import Dialog. */
export function RecentImportsList({
  imports,
  limit = 6,
  itemClassName,
  onUndone,
}: RecentImportsListProps) {
  const { locale, t } = useLocale();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  function undoPrompt(expenseCount: number): string {
    if (expenseCount === 0) {
      return t.expenses.undoImportPromptNone;
    }
    const question =
      expenseCount === 1
        ? t.expenses.undoImportPromptOne
        : t.expenses.undoImportPrompt.replace("{count}", String(expenseCount));
    return `${question} ${t.expenses.undoImportNote}`;
  }

  /** The row is about to go, so focus needs a new home, unless the user has already moved on. */
  function focusAfterUndo() {
    const list = listRef.current;
    if (!list) {
      return;
    }
    const dialog = list.closest('[role="dialog"]');
    const active = document.activeElement;
    if (active && active !== document.body && active !== dialog && !list.contains(active)) {
      return;
    }
    // On the page, the whole strip goes with its last import.
    const target = imports.length > 1 || dialog ? list : document.getElementById("main-content");
    target?.focus();
  }

  async function handleUndo(importId: string) {
    setBusy(true);
    const undone = await undoImport(importId, t.expenses);
    setBusy(false);
    setConfirmingId(null);
    if (undone) {
      focusAfterUndo();
      onUndone?.(importId);
    }
  }

  return (
    <ul
      ref={listRef}
      tabIndex={-1}
      className="divide-y divide-border text-[13px] focus:outline-none"
    >
      {imports.slice(0, limit).map((item) => (
        <li
          key={item.id}
          className={cn("flex flex-wrap items-center justify-between gap-2 py-2.5", itemClassName)}
        >
          <span className="min-w-0 truncate font-medium text-foreground">
            {item.filename} ({item.fileType.toUpperCase()})
          </span>
          <span className="tabular-nums text-muted-foreground">
            +{item.insertedRows} {t.expenses.added}, {item.duplicateRows} {t.expenses.skipped} ·{" "}
            {formatUtcDate(item.createdAt, locale)}
          </span>
          <Button
            type="button"
            variant="link"
            size="inline"
            aria-label={`${t.expenses.undoImport} ${item.filename}`}
            disabled={busy}
            onClick={() => setConfirmingId(item.id)}
            className="min-h-11 shrink-0 text-foreground underline hover:text-muted-foreground sm:min-h-8"
          >
            {t.expenses.undoImport}
          </Button>
          {confirmingId === item.id ? (
            <ConfirmDeleteBanner
              className="basis-full"
              prompt={undoPrompt(item.currentExpenses)}
              cancelLabel={t.expenses.keepImport}
              confirmLabel={
                busy
                  ? t.expenses.undoingImport
                  : item.currentExpenses === 0
                    ? t.expenses.remove
                    : t.expenses.deleteExpense
              }
              ariaLabel={t.expenses.undoImport}
              busy={busy}
              onCancel={() => setConfirmingId(null)}
              onConfirm={() => handleUndo(item.id)}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}
