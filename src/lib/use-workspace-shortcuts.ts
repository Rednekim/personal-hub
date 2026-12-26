"use client";

import { useEffect, useRef } from "react";

export interface WorkspaceShortcutsOptions {
  disabled: boolean;
  canSearch: boolean;
  onSearch: () => void;
  onCreate: () => void;
}

/** Registers global `/` (search) and `n` (create) workspace shortcuts while ignoring inputs and open overlays. */
export function useWorkspaceShortcuts(options: WorkspaceShortcutsOptions): void {
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const current = optionsRef.current;
      if (event.metaKey || event.ctrlKey || event.altKey || current.disabled) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "/" && current.canSearch) {
        event.preventDefault();
        current.onSearch();
      } else if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        current.onCreate();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
