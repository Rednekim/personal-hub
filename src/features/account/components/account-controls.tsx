"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { deleteAccount, exportUserData } from "@/features/account/actions";
import { useLocale } from "@/lib/i18n/context";

/** Renders separated Data export and Danger zone cards on the Account Data tab. */
export function AccountControls() {
  const router = useRouter();
  const { t } = useLocale();
  const [confirmation, setConfirmation] = useState("");
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);

  async function handleExport() {
    if (busy !== null) {
      return;
    }
    setExportError(null);
    setExportStatus(null);
    setBusy("export");

    try {
      const result = await exportUserData();
      if (!result.ok) {
        setExportError(result.error);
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
      setExportStatus(t.account.exportSuccess);
    } catch {
      setExportError(t.account.exportError);
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy !== null) {
      return;
    }
    setDeleteError(null);

    if (confirmation !== "DELETE") {
      setDeleteError(t.account.deleteErrorConfirm);
      return;
    }

    setBusy("delete");
    try {
      const result = await deleteAccount({ confirmation: "DELETE" });
      if (!result.ok) {
        setDeleteError(result.error);
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setDeleteError(t.account.deleteError);
    } finally {
      setBusy(null);
    }
  }

  const canDelete = confirmation === "DELETE" && busy === null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle as="h2">{t.account.exportTitle}</CardTitle>
          <CardDescription>{t.account.exportDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            type="button"
            variant="outline"
            onClick={handleExport}
            disabled={busy !== null}
            className="min-h-11 sm:min-h-9"
          >
            {busy === "export" ? t.account.exportingButton : t.account.exportButton}
          </Button>
          {exportStatus ? (
            <output className="block text-sm text-foreground">{exportStatus}</output>
          ) : null}
          {exportError ? (
            <p role="alert" className="text-sm text-destructive">
              {exportError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card className="border-destructive/40 bg-destructive/[0.04]">
        <CardHeader>
          <CardTitle as="h2" className="text-destructive">
            {t.account.dangerZoneTitle}
          </CardTitle>
          <CardDescription>
            {t.account.deleteDescriptionPrefix}{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs text-foreground">DELETE</code>{" "}
            {t.account.deleteDescriptionSuffix}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleDelete} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="delete-account-confirm" className="text-[13px] font-medium">
                {t.account.deleteConfirmLabel}
              </label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  id="delete-account-confirm"
                  type="text"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  placeholder="DELETE"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-1 text-sm sm:h-9 sm:max-w-xs"
                />
                <Button
                  type="submit"
                  variant="destructive"
                  disabled={!canDelete}
                  className="min-h-11 sm:min-h-9"
                >
                  {busy === "delete" ? t.account.deletingButton : t.account.deleteButton}
                </Button>
              </div>
            </div>
            {deleteError ? (
              <p role="alert" className="text-sm text-destructive">
                {deleteError}
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
