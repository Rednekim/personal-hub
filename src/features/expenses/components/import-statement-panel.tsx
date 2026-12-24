"use client";

import { FileUp, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cardSurfaceClass } from "@/components/ui/card";
import {
  type ImportOutcome,
  importStatementAction,
  loadSampleStatementAction,
} from "@/features/expenses/actions";
import type { ExpenseImportRecord } from "@/features/expenses/service";
import { formatUtcDate } from "@/lib/format";
import { useLocale } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

interface ImportStatementPanelProps {
  recentImports: ExpenseImportRecord[];
  embedded?: boolean;
  onImportDone?: () => void;
}

export function ImportStatementPanel({
  recentImports,
  embedded = false,
  onImportDone,
}: ImportStatementPanelProps) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  async function processFile(file: File) {
    setError(null);
    setOutcome(null);
    setBusy(true);

    try {
      const formData = new FormData();
      formData.set("file", file);

      const result = await importStatementAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setOutcome(result.data);
      toast.success(result.data.filename, {
        description: `${result.data.insertedRows} ${t.expenses.importedCount}, ${result.data.duplicateRows} ${t.expenses.duplicatesSkipped}`,
      });
      router.refresh();
      onImportDone?.();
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

  async function handleSample(mode: "initial" | "overlap" | "pdf") {
    setError(null);
    setOutcome(null);
    setBusy(true);

    try {
      const result = await loadSampleStatementAction(mode);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setOutcome(result.data);
      toast.success(result.data.filename, {
        description: `${result.data.insertedRows} ${t.expenses.importedCount}, ${result.data.duplicateRows} ${t.expenses.duplicatesSkipped}`,
      });
      router.refresh();
      onImportDone?.();
    } catch {
      setError(t.expenses.importError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label={t.expenses.importPanelTitle}
      className={embedded ? "space-y-5" : cn(cardSurfaceClass, "space-y-5 p-5 sm:p-6")}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        {!embedded ? (
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-[-0.02em]">
              {t.expenses.importPanelTitle}
            </h2>
            <p className="text-[15px] text-muted-foreground">{t.expenses.importPanelDesc}</p>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => handleSample("initial")}
          >
            {t.expenses.loadSampleCsv}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => handleSample("overlap")}
          >
            {t.expenses.testOverlapCsv}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => handleSample("pdf")}
          >
            {t.expenses.loadSamplePdf}
          </Button>
        </div>
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center gap-3 rounded-[var(--radius)] border border-dashed px-4 py-7 text-center transition-colors duration-150 ${
          dragActive ? "border-foreground bg-muted/80" : "border-input bg-background/70"
        }`}
      >
        <Upload className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-1">
          <label
            htmlFor="statement-upload-input"
            className="cursor-pointer text-[15px] font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
          >
            {busy ? t.expenses.parsingStatement : t.expenses.chooseFile}
          </label>
          <p className="text-[13px] text-muted-foreground">{t.expenses.fileHelp}</p>
        </div>
        <input
          ref={fileInputRef}
          id="statement-upload-input"
          type="file"
          accept=".csv,.pdf,.txt,text/csv,application/pdf"
          disabled={busy}
          onChange={handleFileChange}
          className="sr-only"
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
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
        </output>
      ) : null}

      {error ? (
        <p role="alert" className="text-[14px] font-medium text-destructive">
          {error}
        </p>
      ) : null}

      {recentImports.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-4">
          <h3 className="text-[13px] font-medium text-muted-foreground">
            {t.expenses.recentImports}
          </h3>
          <ul className="divide-y divide-border text-[13px]">
            {recentImports.slice(0, 4).map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 truncate font-medium text-foreground">
                  {item.filename} ({item.fileType.toUpperCase()})
                </span>
                <span className="tabular-nums text-muted-foreground">
                  +{item.insertedRows} {t.expenses.added}, {item.duplicateRows} {t.expenses.skipped}{" "}
                  · {formatUtcDate(item.createdAt, locale)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
