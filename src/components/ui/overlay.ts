import { useState } from "react";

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
