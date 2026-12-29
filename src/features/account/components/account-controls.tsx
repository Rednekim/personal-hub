"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { SignOutButton } from "@/components/layout/sign-out-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { deleteAccount, exportUserData } from "@/features/account/actions";
import { useLocale } from "@/lib/i18n/context";

/** Renders separated Data export and Danger zone cards on the Account Data tab. */
export function AccountControls() {
  const router = useRouter();
  const { t } = useLocale();
  const [confirmation, setConfirmation] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);

  async function handleExport() {
    if (busy !== null) {
      return;
    }
    setBusy("export");

    try {
      const result = await exportUserData();
      if (!result.ok) {
        toast.error(result.error);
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
      toast.success(t.account.exportSuccess);
    } catch {
      toast.error(t.account.exportError);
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
    setNeedsSignIn(false);

    if (confirmation !== "DELETE") {
      setDeleteError(t.account.deleteErrorConfirm);
      return;
    }

    setBusy("delete");
    try {
      const result = await deleteAccount({ confirmation: "DELETE" });
      if (!result.ok) {
        if (result.code === "SESSION_NOT_FRESH") {
          setNeedsSignIn(true);
          setDeleteError(t.account.deleteNeedsSignIn);
        } else {
          setDeleteError(result.error);
        }
        return;
      }

      toast.success(t.account.accountDeleted);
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
            touch
            onClick={handleExport}
            disabled={busy !== null}
          >
            {busy === "export" ? t.account.exportingButton : t.account.exportButton}
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40 bg-danger-soft">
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
            <FormField id="delete-account-confirm" label={t.account.deleteConfirmLabel}>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Input
                  id="delete-account-confirm"
                  type="text"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  placeholder="DELETE"
                  className="h-10 w-full sm:h-9 sm:max-w-xs"
                />
                <Button type="submit" variant="destructive" touch disabled={!canDelete}>
                  {busy === "delete" ? t.account.deletingButton : t.account.deleteButton}
                </Button>
              </div>
            </FormField>
            <FormError message={deleteError} />
            {needsSignIn ? (
              <SignOutButton
                redirectTo={`/account?next=${encodeURIComponent("/account?tab=data")}`}
              />
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
