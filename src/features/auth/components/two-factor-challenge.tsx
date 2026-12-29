"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/features/auth/lib/auth-client";
import { authErrorMessage } from "@/features/auth/lib/auth-error";
import { useLocale } from "@/lib/i18n/context";

// Catch typos without loading Zod; Better Auth verifies the code on the server.
const TOTP_CODE = /^\d{6}$/;
const BACKUP_CODE = /^.{6,32}$/;

interface TwoFactorChallengeProps {
  redirectTo?: string;
}

export function TwoFactorChallenge({ redirectTo = "/expenses" }: TwoFactorChallengeProps) {
  const router = useRouter();
  const { t } = useLocale();
  const [useBackup, setUseBackup] = useState(false);
  const [code, setCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  // The page has one job, so the code field takes focus on arrival.
  useEffect(() => {
    codeRef.current?.focus();
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const submittedCode = code.trim();

    if (useBackup) {
      if (!BACKUP_CODE.test(submittedCode)) {
        setError(t.twoFactor.invalidBackupCode);
        return;
      }

      setPending(true);
      const result = await authClient.twoFactor.verifyBackupCode({
        code: submittedCode,
        trustDevice,
      });
      setPending(false);

      if (result.error) {
        setError(authErrorMessage(result.error, t.errors, t.twoFactor.verifyFailed));
        return;
      }

      router.push(redirectTo);
      router.refresh();
      return;
    }

    if (!TOTP_CODE.test(submittedCode)) {
      setError(t.twoFactor.invalidTotpCode);
      return;
    }

    setPending(true);
    const result = await authClient.twoFactor.verifyTotp({
      code: submittedCode,
      trustDevice,
    });
    setPending(false);

    if (result.error) {
      setError(authErrorMessage(result.error, t.errors, t.twoFactor.verifyFailed));
      return;
    }

    router.push(redirectTo);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <FormField
        id="two-factor-code"
        label={useBackup ? t.twoFactor.backupCodeLabel : t.twoFactor.totpCodeLabel}
        className="space-y-1"
      >
        <Input
          ref={codeRef}
          id="two-factor-code"
          type="text"
          controlSize="lg"
          inputMode={useBackup ? "text" : "numeric"}
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder={useBackup ? "xxxxxxxx" : "123456"}
          required
          className="w-full font-mono tracking-widest"
        />
      </FormField>

      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          checked={trustDevice}
          onChange={(event) => setTrustDevice(event.target.checked)}
          className="h-4 w-4 rounded border-input"
        />
        <span>{t.twoFactor.trustDevice}</span>
      </label>

      <FormError message={error} />

      <Button type="submit" className="h-10 w-full" disabled={pending}>
        {pending ? t.auth.working : t.twoFactor.verifyButton}
      </Button>

      <button
        type="button"
        onClick={() => {
          setError(null);
          setCode("");
          setUseBackup((current) => !current);
          codeRef.current?.focus();
        }}
        className="text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {useBackup ? t.twoFactor.useTotpInstead : t.twoFactor.useBackupInstead}
      </button>
    </form>
  );
}
