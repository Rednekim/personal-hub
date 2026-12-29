"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { TurnstileWidget } from "@/features/auth/components/turnstile-widget";
import { authClient } from "@/features/auth/lib/auth-client";
import { authErrorMessage } from "@/features/auth/lib/auth-error";
import { useLocale } from "@/lib/i18n/context";

interface AuthFormProps {
  googleEnabled?: boolean;
  redirectTo?: string;
  turnstileSiteKey?: string;
  initialError?: string;
}

export function AuthForm({
  googleEnabled = false,
  redirectTo = "/expenses",
  turnstileSiteKey,
  initialError,
}: AuthFormProps) {
  const router = useRouter();
  const { t } = useLocale();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [showRecoveryHelp, setShowRecoveryHelp] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [pending, setPending] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);

  const handleTurnstileToken = (token: string) => {
    setCaptchaToken(token);
  };

  const handleTurnstileExpire = () => {
    setCaptchaToken(null);
  };

  const handleTurnstileError = () => {
    setCaptchaToken(null);
    setError(t.auth.captchaError);
  };

  function resetCaptcha() {
    if (!turnstileSiteKey) {
      return;
    }
    setCaptchaToken(null);
    setTurnstileReset((current) => current + 1);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (turnstileSiteKey && !captchaToken) {
      setError(t.auth.captchaRequired);
      return;
    }

    const fetchOptions =
      turnstileSiteKey && captchaToken
        ? { headers: { "x-captcha-response": captchaToken } }
        : undefined;

    // Zod loads on the first submit. `pending` is set first, so a second submit cannot start.
    setPending(true);
    const schemas = await import("@/features/auth/schemas").catch(() => null);
    if (!schemas) {
      setPending(false);
      setError(mode === "sign-up" ? t.auth.couldNotCreate : t.auth.couldNotSignIn);
      return;
    }

    if (mode === "sign-up") {
      const parsed = schemas.signUpSchema.safeParse({ name, email, password });
      if (!parsed.success) {
        setPending(false);
        setError(t.auth.invalidSignUp);
        return;
      }

      const result = await authClient.signUp.email({
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
        fetchOptions,
      });
      setPending(false);
      resetCaptcha();

      if (result.error) {
        setError(authErrorMessage(result.error, t.errors, t.auth.couldNotCreate));
        return;
      }

      toast.success(t.auth.accountCreated);
      router.push(redirectTo);
      router.refresh();
      return;
    }

    const parsed = schemas.signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setPending(false);
      setError(t.auth.invalidCredentials);
      return;
    }

    const result = await authClient.signIn.email({
      email: parsed.data.email,
      password: parsed.data.password,
      fetchOptions,
    });
    setPending(false);
    resetCaptcha();

    if (result.error) {
      setError(authErrorMessage(result.error, t.errors, t.auth.couldNotSignIn));
      return;
    }

    // Navigate directly so the safe `next` destination is preserved across 2FA verification.
    if (result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect) {
      const target =
        redirectTo && redirectTo !== "/expenses"
          ? `/account/two-factor?next=${encodeURIComponent(redirectTo)}`
          : "/account/two-factor";
      router.push(target);
      return;
    }

    router.push(redirectTo);
    router.refresh();
  }

  async function handleGoogleSignIn() {
    setError(null);
    setPending(true);
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: redirectTo,
      errorCallbackURL: "/account",
    });
    if (result.error) {
      setPending(false);
      setError(authErrorMessage(result.error, t.errors, t.auth.couldNotGoogle));
    }
  }

  return (
    <>
      <CardHeader>
        <CardTitle as="h2">
          {mode === "sign-up" ? t.auth.signUpTitle : t.auth.signInTitle}
        </CardTitle>
        <CardDescription>
          {mode === "sign-up"
            ? t.auth.signUpDescription
            : googleEnabled
              ? t.auth.signInDescription
              : t.auth.signInDescriptionLocal}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {googleEnabled ? (
            <>
              <Button
                type="button"
                variant="outline"
                touch
                className="w-full"
                disabled={pending}
                onClick={handleGoogleSignIn}
              >
                {t.auth.continueWithGoogle}
              </Button>

              <div className="relative flex items-center py-1">
                <div className="grow border-t border-border" />
                <span className="px-3 text-[13px] text-muted-foreground">{t.auth.orEmail}</span>
                <div className="grow border-t border-border" />
              </div>
            </>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "sign-up" ? (
              <FormField id="auth-name" label={t.auth.nameLabel} className="space-y-1">
                <Input
                  id="auth-name"
                  type="text"
                  controlSize="lg"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  autoComplete="name"
                  className="w-full"
                />
              </FormField>
            ) : null}

            <FormField id="auth-email" label={t.auth.emailLabel} className="space-y-1">
              <Input
                id="auth-email"
                type="email"
                controlSize="lg"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoComplete="email"
                className="w-full"
              />
            </FormField>

            <FormField id="auth-password" label={t.auth.passwordLabel} className="space-y-1">
              <PasswordInput
                id="auth-password"
                controlSize="lg"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={8}
                showStrength={mode === "sign-up"}
                autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
              />
            </FormField>

            {turnstileSiteKey ? (
              <TurnstileWidget
                siteKey={turnstileSiteKey}
                resetSignal={turnstileReset}
                onToken={handleTurnstileToken}
                onExpire={handleTurnstileExpire}
                onError={handleTurnstileError}
              />
            ) : null}

            <FormError message={error} />

            <Button
              type="submit"
              className="h-11 w-full sm:h-10"
              disabled={pending || Boolean(turnstileSiteKey && !captchaToken)}
            >
              {pending ? t.auth.working : mode === "sign-up" ? t.auth.createAccount : t.auth.signIn}
            </Button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowRecoveryHelp(false);
                setMode((current) => (current === "sign-in" ? "sign-up" : "sign-in"));
              }}
              className="inline-flex min-h-11 items-center text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline sm:min-h-0"
            >
              {mode === "sign-in" ? t.auth.needAccount : t.auth.haveAccount}
            </button>

            {mode === "sign-in" ? (
              <button
                type="button"
                aria-expanded={showRecoveryHelp}
                aria-controls="auth-recovery-help"
                onClick={() => setShowRecoveryHelp((current) => !current)}
                className="inline-flex min-h-11 items-center text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline sm:min-h-0"
              >
                {t.auth.forgotPassword}
              </button>
            ) : null}
          </div>

          {mode === "sign-in" && showRecoveryHelp ? (
            <p
              id="auth-recovery-help"
              className="rounded-[var(--radius-sm)] border border-border bg-muted/50 px-3.5 py-2.5 text-[13px] text-muted-foreground"
            >
              {googleEnabled ? t.auth.recoveryHelpWithGoogle : t.auth.recoveryHelpLocal}
            </p>
          ) : null}
        </div>
      </CardContent>
    </>
  );
}
