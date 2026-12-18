"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { authClient } from "@/features/auth/lib/auth-client";
import { signInSchema, signUpSchema } from "@/features/auth/schemas";
import { useLocale } from "@/lib/i18n/context";

interface AuthFormProps {
  googleEnabled?: boolean;
  redirectTo?: string;
}

export function AuthForm({ googleEnabled = false, redirectTo = "/expenses" }: AuthFormProps) {
  const router = useRouter();
  const { t } = useLocale();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (mode === "sign-up") {
      const parsed = signUpSchema.safeParse({ name, email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? t.auth.invalidSignUp);
        return;
      }

      setPending(true);
      const result = await authClient.signUp.email({
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
      });
      setPending(false);

      if (result.error) {
        setError(result.error.message ?? t.auth.couldNotCreate);
        return;
      }

      router.push(redirectTo);
      router.refresh();
      return;
    }

    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t.auth.invalidCredentials);
      return;
    }

    setPending(true);
    const result = await authClient.signIn.email({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    setPending(false);

    if (result.error) {
      setError(result.error.message ?? t.auth.couldNotSignIn);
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
    });
    if (result.error) {
      setPending(false);
      setError(result.error.message ?? t.auth.couldNotGoogle);
    }
  }

  return (
    <div className="space-y-4">
      {googleEnabled ? (
        <>
          <Button
            type="button"
            variant="outline"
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
          <div className="space-y-1">
            <label htmlFor="auth-name" className="text-[13px] font-medium">
              {t.auth.nameLabel}
            </label>
            <input
              id="auth-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoComplete="name"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-1.5 text-[15px]"
            />
          </div>
        ) : null}

        <div className="space-y-1">
          <label htmlFor="auth-email" className="text-[13px] font-medium">
            {t.auth.emailLabel}
          </label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="email"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-1.5 text-[15px]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="auth-password" className="text-[13px] font-medium">
            {t.auth.passwordLabel}
          </label>
          <input
            id="auth-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={8}
            autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-1.5 text-[15px]"
          />
        </div>

        {error ? (
          <p role="alert" className="text-[13px] font-medium text-destructive">
            {error}
          </p>
        ) : null}

        <Button type="submit" className="h-10 w-full" disabled={pending}>
          {pending ? t.auth.working : mode === "sign-up" ? t.auth.createAccount : t.auth.signIn}
        </Button>
      </form>

      <button
        type="button"
        onClick={() => {
          setError(null);
          setMode((current) => (current === "sign-in" ? "sign-up" : "sign-in"));
        }}
        className="text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {mode === "sign-in" ? t.auth.needAccount : t.auth.haveAccount}
      </button>
    </div>
  );
}
