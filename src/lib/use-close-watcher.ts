"use client";

import { useEffect, useEffectEvent } from "react";

/**
 * Runs `onClose` for a close request from the platform, such as Android Back, while the caller is
 * mounted. The newest watcher gets the request. `onCancel` comes first and may call
 * `preventDefault()` to keep things open; Chrome skips that on a second Back in a row, so
 * `onClose` must close without asking. Browsers without `CloseWatcher` keep their behaviour.
 */
export function useCloseWatcher(onClose: () => void, onCancel?: (event: Event) => void) {
  const handleClose = useEffectEvent(() => onClose());
  const handleCancel = useEffectEvent((event: Event) => onCancel?.(event));

  useEffect(() => {
    if (!("CloseWatcher" in window)) {
      return;
    }
    const watcher = new CloseWatcher();
    watcher.addEventListener("cancel", (event) => handleCancel(event));
    watcher.addEventListener("close", () => handleClose());
    return () => watcher.destroy();
  }, []);
}
