"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { deleteAccount, exportUserData } from "@/features/account/actions";
import { useLocale } from "@/lib/i18n/context";

export function AccountControls() {
  const router = useRouter();
  const { t } = useLocale();
  const [confirmation, setConfirmation] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);

  async function handleExport() {
    setError(null);
    setStatus(null);
    setBusy("export");

    const result = await exportUserData();
    setBusy(null);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    const blob = new Blob([JSON.stringify(result.data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `account-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus(t.account.exportSuccess);
  }

  async function handleDelete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStatus(null);

    if (confirmation !== "DELETE") {
      setError(t.account.deleteErrorConfirm);
      return;
    }

    setBusy("delete");
    const result = await deleteAccount({ confirmation: "DELETE" });
    setBusy(null);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h3 className="text-base font-semibold">{t.account.exportTitle}</h3>
        <p className="text-sm text-muted-foreground">{t.account.exportDescription}</p>
        <Button type="button" variant="outline" onClick={handleExport} disabled={busy !== null}>
          {busy === "export" ? t.account.exportingButton : t.account.exportButton}
        </Button>
      </div>

      <form onSubmit={handleDelete} className="space-y-3 border-t border-border pt-6">
        <h3 className="text-base font-semibold text-destructive">{t.account.deleteTitle}</h3>
        <p className="text-sm text-muted-foreground">
          {t.account.deleteDescriptionPrefix}{" "}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">DELETE</code>{" "}
          {t.account.deleteDescriptionSuffix}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            aria-label={t.account.deleteAriaLabel}
            type="text"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            placeholder="DELETE"
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm sm:max-w-xs"
          />
          <Button type="submit" variant="destructive" disabled={busy !== null}>
            {busy === "delete" ? t.account.deletingButton : t.account.deleteButton}
          </Button>
        </div>
      </form>

      {status ? <output className="block text-sm text-foreground">{status}</output> : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
