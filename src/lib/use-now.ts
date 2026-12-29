import { useEffect, useEffectEvent, useState } from "react";

const TICK_MS = 60 * 1000;
const STALE_AFTER_MS = 5 * 60 * 1000;

/**
 * The current time, refreshed once a minute while the page is visible and on every return to it.
 * Starts at the server's time so hydration matches. `onStaleReturn` runs when the page comes back
 * after more than five minutes, so the caller can reload its data.
 */
export function useNow(initialNowMs: number, onStaleReturn: () => void): number {
  const [nowMs, setNowMs] = useState(initialNowMs);
  const handleStaleReturn = useEffectEvent(onStaleReturn);

  useEffect(() => {
    let hiddenAt: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    const tick = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      tick();
      if (hiddenAt !== null && Date.now() - hiddenAt > STALE_AFTER_MS) {
        handleStaleReturn();
      }
      hiddenAt = null;
    };

    const firstTick = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(firstTick);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  // A refreshed server render can be newer than the last tick.
  return Math.max(nowMs, initialNowMs);
}
