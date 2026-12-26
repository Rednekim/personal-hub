"use client";

import { useState } from "react";

import { ActiveSessionsCard } from "./active-sessions-card";
import { LinkedProvidersCard } from "./linked-providers-card";
import { PasswordCard } from "./password-card";
import { TwoFactorCard } from "./two-factor-card";

interface SecurityControlsProps {
  hasPassword: boolean;
  hasGoogle: boolean;
  googleEnabled: boolean;
  initialTwoFactorEnabled: boolean;
  initialSessionId: string;
  oauthError?: string;
}

/** Security settings tab composing linked providers, password, two-factor auth, and active sessions. */
export function SecurityControls({
  hasPassword,
  hasGoogle,
  googleEnabled,
  initialTwoFactorEnabled,
  initialSessionId,
  oauthError,
}: SecurityControlsProps) {
  const [localHasPassword, setLocalHasPassword] = useState(hasPassword);
  const [sessionsRefreshKey, setSessionsRefreshKey] = useState(0);

  function notifySessionsChanged() {
    setSessionsRefreshKey((prev) => prev + 1);
  }

  return (
    <div className="space-y-6">
      {googleEnabled || hasGoogle ? (
        <LinkedProvidersCard
          hasGoogle={hasGoogle}
          googleEnabled={googleEnabled}
          initialError={oauthError}
        />
      ) : null}

      <PasswordCard
        hasPassword={localHasPassword}
        onPasswordSet={() => setLocalHasPassword(true)}
        onSessionsChanged={notifySessionsChanged}
      />

      <TwoFactorCard
        hasPassword={localHasPassword}
        initialTwoFactorEnabled={initialTwoFactorEnabled}
        onSessionsChanged={notifySessionsChanged}
      />

      <ActiveSessionsCard initialSessionId={initialSessionId} refreshKey={sessionsRefreshKey} />
    </div>
  );
}
