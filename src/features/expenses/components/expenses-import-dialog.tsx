"use client";

import { X } from "lucide-react";
import dynamic from "next/dynamic";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { ExpenseImportRecord } from "@/features/expenses/types";
import { useLocale } from "@/lib/i18n/context";

const ImportStatementPanel = dynamic(
  () => import("./import-statement-panel").then((m) => m.ImportStatementPanel),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    ),
  },
);

interface ExpensesImportDialogProps {
  open: boolean;
  recentImports: ExpenseImportRecord[];
  onOpenChange: (open: boolean) => void;
  onImportDone: (latestMonth: string | null) => void;
}

/** Accessible Dialog that lazily loads ImportStatementPanel when opened. */
export function ExpensesImportDialog({
  open,
  recentImports,
  onOpenChange,
  onImportDone,
}: ExpensesImportDialogProps) {
  const { t } = useLocale();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0">
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div className="space-y-1">
            <DialogTitle className="font-display text-xl font-semibold tracking-[-0.02em]">
              {t.expenses.importPanelTitle}
            </DialogTitle>
            <DialogDescription className="text-[14px] text-muted-foreground">
              {t.expenses.importPanelDesc}
            </DialogDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t.expenses.closeImportModal}
            onClick={() => onOpenChange(false)}
            className="shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="p-5 sm:p-6">
          {open ? (
            <ImportStatementPanel
              recentImports={recentImports}
              embedded
              onImportDone={onImportDone}
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
