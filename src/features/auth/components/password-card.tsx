"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { setPasswordAction } from "@/features/auth/actions";
import { authClient } from "@/features/auth/lib/auth-client";
import { authErrorMessage } from "@/features/auth/lib/auth-error";
import { changePasswordSchema, setPasswordSchema } from "@/features/auth/schemas";
import { useLocale } from "@/lib/i18n/context";

interface PasswordCardProps {
  hasPassword: boolean;
  onPasswordSet: () => void;
  onSessionsChanged: () => void;
}

/** Unified Set Password / Change Password security card sharing one confirmation grid. */
export function PasswordCard({ hasPassword, onPasswordSet, onSessionsChanged }: PasswordCardProps) {
  const { t } = useLocale();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!hasPassword) {
      const parsed = setPasswordSchema.safeParse({ newPassword, confirmPassword });
      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.path[0] === "confirmPassword"
            ? t.errors.passwordMismatch
            : t.security.passwordInvalid,
        );
        return;
      }

      setBusy(true);
      const result = await setPasswordAction(parsed.data);
      setBusy(false);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setNewPassword("");
      setConfirmPassword("");
      onPasswordSet();
      toast.success(t.security.passwordSet);
      return;
    }

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.path[0] === "confirmPassword"
          ? t.errors.passwordMismatch
          : t.security.passwordInvalid,
      );
      return;
    }

    setBusy(true);
    const result = await authClient.changePassword({
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      revokeOtherSessions: true,
    });
    setBusy(false);

    if (result.error) {
      setError(authErrorMessage(result.error, t.errors, t.security.passwordChangeError));
      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    toast.success(t.security.passwordChanged);
    onSessionsChanged();
  }

  const newPasswordId = hasPassword ? "sec-new-password" : "sec-set-new-password";
  const confirmPasswordId = hasPassword ? "sec-confirm-password" : "sec-set-confirm-password";

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">
          {hasPassword ? t.security.passwordTitle : t.security.setPasswordTitle}
        </CardTitle>
        <CardDescription>
          {hasPassword ? t.security.description : t.security.setPasswordDescription}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {hasPassword ? (
            <FormField id="sec-current-password" label={t.security.currentPassword}>
              <PasswordInput
                id="sec-current-password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                className="h-10 sm:h-9"
              />
            </FormField>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id={newPasswordId} label={t.security.newPassword}>
              <PasswordInput
                id={newPasswordId}
                autoComplete="new-password"
                minLength={8}
                showStrength
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                className="h-10 sm:h-9"
              />
            </FormField>
            <FormField id={confirmPasswordId} label={t.security.confirmPassword}>
              <PasswordInput
                id={confirmPasswordId}
                autoComplete="new-password"
                minLength={8}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                className="h-10 sm:h-9"
              />
            </FormField>
          </div>

          <FormError message={error} />

          <Button type="submit" touch disabled={busy}>
            {busy
              ? t.auth.working
              : hasPassword
                ? t.security.updatePassword
                : t.security.setPasswordButton}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
