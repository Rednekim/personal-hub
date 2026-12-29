"use client";

import { FileUp, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-field";
import { type ImportOutcome, importStatementAction } from "@/features/expenses/actions";
import { MAX_STATEMENT_BYTES } from "@/features/expenses/constants";
import type { ExpenseImportRecord } from "@/features/expenses/types";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

import { RecentImportsList } from "./recent-imports-list";
import { undoImport } from "./undo-import";

interface ImportStatementPanelProps {
  recentImports: ExpenseImportRecord[];
  onImportDone?: (latestMonth: string | null) => void;
}

/** Dropzone and recent-import log for CSV/PDF bank statement ingestion. */
export function ImportStatementPanel({ recentImports, onImportDone }: ImportStatementPanelProps) {
  const { t } = useLocale();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [undoing, setUndoing] = useState(false);

  /** Clears the result box if it describes the import that was just undone. */
  function forgetOutcome(importId: string) {
    setOutcome((current) => (current?.importId === importId ? null : current));
  }

  async function handleUndo(importId: string) {
    setUndoing(true);
    if (await undoImport(importId, t.expenses)) {
      forgetOutcome(importId);
    }
    setUndoing(false);
  }

  async function processFile(file: File) {
    setError(null);
    setOutcome(null);

    if (file.size > MAX_STATEMENT_BYTES) {
      setError(`${file.name} ${t.expenses.fileTooLarge}`);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setBusy(true);

    try {
      const formData = new FormData();
      formData.set("file", file);

      const result = await importStatementAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      const { importId, insertedRows, duplicateRows, oversizedRows } = result.data;
      setOutcome(result.data);
      const counts = `${insertedRows} ${t.expenses.importedCount}, ${duplicateRows} ${t.expenses.duplicatesSkipped}`;
      toast.success(result.data.filename, {
        description:
          oversizedRows > 0 ? `${counts}. ${t.expenses.oversizedSkipped} ${oversizedRows}` : counts,
        duration: 8000,
        action:
          insertedRows > 0
            ? { label: t.expenses.undoImport, onClick: () => void handleUndo(importId) }
            : undefined,
      });
      onImportDone?.(result.data.latestMonth);
    } catch {
      setError(t.expenses.importError);
    } finally {
      setBusy(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      await processFile(file);
    }
  }

  async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      await processFile(file);
    }
  }

  return (
    <section aria-label={t.expenses.importPanelTitle} className="space-y-5">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-[var(--radius)] border border-dashed px-4 py-7 text-center transition-colors duration-150",
          dragActive ? "border-foreground bg-muted/80" : "border-input bg-background/70",
        )}
      >
        <Upload className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-[15px] font-medium text-foreground">
            {busy ? t.expenses.parsingStatement : t.expenses.chooseFile}
          </p>
          <p className="text-[13px] text-muted-foreground">{t.expenses.fileHelp}</p>
        </div>
        <input
          ref={fileInputRef}
          id="statement-upload-input"
          aria-label={t.expenses.chooseFile}
          tabIndex={-1}
          type="file"
          accept=".csv,.pdf,.txt,text/csv,application/pdf"
          disabled={busy}
          onChange={handleFileChange}
          className="sr-only"
        />
        <Button
          type="button"
          variant="secondary"
          touch
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
        >
          <FileUp className="h-4 w-4" aria-hidden="true" />
          <span>{t.expenses.browseFile}</span>
        </Button>
      </div>

      {outcome ? (
        <output className="block rounded-md border border-border bg-background px-4 py-3 text-[14px]">
          <span className="font-medium text-foreground">{outcome.filename}: </span>
          <span className="tabular-nums text-foreground">
            {outcome.insertedRows} {t.expenses.importedCount}, {outcome.duplicateRows}{" "}
            {t.expenses.duplicatesSkipped}
          </span>
          <span className="text-muted-foreground">
            {" "}
            ({t.expenses.parsedRowsPrefix} {outcome.totalRows} {t.expenses.parsedRowsSuffix}).
          </span>
          {outcome.oversizedRows > 0 ? (
            <span className="block text-destructive">
              {t.expenses.oversizedSkipped} {outcome.oversizedRows}
            </span>
          ) : null}
          {outcome.insertedRows > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              touch
              disabled={undoing}
              onClick={() => void handleUndo(outcome.importId)}
              className="mt-2 flex"
            >
              {undoing ? t.expenses.undoingImport : t.expenses.undoImport}
            </Button>
          ) : null}
        </output>
      ) : null}

      <FormError message={error} />

      {recentImports.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-4">
          <h3 className="text-[13px] font-medium text-muted-foreground">
            {t.expenses.recentImports}
          </h3>
          <RecentImportsList
            imports={recentImports}
            limit={4}
            itemClassName="py-2"
            onUndone={forgetOutcome}
          />
        </div>
      ) : null}
    </section>
  );
}
