"use client";

import { useEffect } from "react";

/** Registers the PWA service worker when supported by the browser. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Service worker registration failure should not disrupt app usage.
    });
  }, []);

  return null;
}
