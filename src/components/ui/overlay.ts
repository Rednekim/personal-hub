import { useState } from "react";

/** The dimmed page behind a sheet or dialog. */
export const backdropClass =
  "fixed inset-0 z-50 bg-foreground/30 backdrop-blur-[1px] transition-opacity duration-150 dark:bg-black/60";

/** Toasts sit outside every modal, so pressing one must not close the modal. */
export function isToastTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-sonner-toaster]") !== null;
}

/**
 * Remembers what had focus when an overlay mounted and gives it back on close. The sheets have no
 * Radix trigger, so Radix cannot do this itself. Call it in a component that mounts with the
 * overlay content.
 */
export function useReturnFocus() {
  const [opener] = useState(() => document.activeElement);

  return (event: Event) => {
    const target =
      opener instanceof HTMLElement && opener.isConnected
        ? opener
        : document.getElementById("main-content");
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };
}
