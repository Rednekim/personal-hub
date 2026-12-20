"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/features/auth/lib/auth-client";
import { backupCodeSchema, totpCodeSchema } from "@/features/auth/schemas";
import { useLocale } from "@/lib/i18n/context";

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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (useBackup) {
      const parsed = backupCodeSchema.safeParse(code);
      if (!parsed.success) {
        setError(t.twoFactor.invalidBackupCode);
        return;
      }

      setPending(true);
      const result = await authClient.twoFactor.verifyBackupCode({
        code: parsed.data,
        trustDevice,
      });
      setPending(false);

      if (result.error) {
        setError(result.error.message ?? t.twoFactor.verifyFailed);
        return;
      }

      router.push(redirectTo);
      router.refresh();
      return;
    }

    const parsed = totpCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(t.twoFactor.invalidTotpCode);
      return;
    }

    setPending(true);
    const result = await authClient.twoFactor.verifyTotp({
      code: parsed.data,
      trustDevice,
    });
    setPending(false);

    if (result.error) {
      setError(result.error.message ?? t.twoFactor.verifyFailed);
      return;
    }

    router.push(redirectTo);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="two-factor-code" className="text-[13px] font-medium">
          {useBackup ? t.twoFactor.backupCodeLabel : t.twoFactor.totpCodeLabel}
        </label>
        <input
          id="two-factor-code"
          type="text"
          inputMode={useBackup ? "text" : "numeric"}
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder={useBackup ? "xxxxxxxx" : "123456"}
          required
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-1.5 font-mono text-[15px] tracking-widest"
        />
      </div>

      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          checked={trustDevice}
          onChange={(event) => setTrustDevice(event.target.checked)}
          className="h-4 w-4 rounded border-input"
        />
        <span>{t.twoFactor.trustDevice}</span>
      </label>

      {error ? (
        <p role="alert" className="text-[13px] font-medium text-destructive">
          {error}
        </p>
      ) : null}

      <Button type="submit" className="h-10 w-full" disabled={pending}>
        {pending ? t.auth.working : t.twoFactor.verifyButton}
      </Button>

      <button
        type="button"
        onClick={() => {
          setError(null);
          setCode("");
          setUseBackup((current) => !current);
        }}
        className="text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {useBackup ? t.twoFactor.useTotpInstead : t.twoFactor.useBackupInstead}
      </button>
    </form>
  );
}
