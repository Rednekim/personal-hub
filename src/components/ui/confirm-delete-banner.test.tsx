// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConfirmDeleteBanner } from "./confirm-delete-banner";

describe("ConfirmDeleteBanner", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("takes focus, keeps Esc from the layer around it, and gives focus back", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const opener = document.createElement("button");
    const container = document.createElement("div");
    document.body.append(opener, container);
    opener.focus();

    const onCancel = vi.fn();
    const outerEscape = vi.fn();
    document.addEventListener("keydown", outerEscape, true);
    const root = createRoot(container);

    act(() => {
      root.render(
        <ConfirmDeleteBanner
          prompt="Delete?"
          cancelLabel="Keep"
          confirmLabel="Delete"
          busy={false}
          onCancel={onCancel}
          onConfirm={() => {}}
        />,
      );
    });
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(document.activeElement?.textContent).toBe("Keep");

    act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(onCancel).toHaveBeenCalledOnce();
    expect(outerEscape).not.toHaveBeenCalled();

    act(() => root.unmount());
    expect(document.activeElement).toBe(opener);
    document.removeEventListener("keydown", outerEscape, true);
  });

  it("leaves Esc to a dialog opened over it", () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(container, dialog);
    const onCancel = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        <ConfirmDeleteBanner
          prompt="Undo?"
          cancelLabel="Keep"
          confirmLabel="Undo"
          busy={false}
          onCancel={onCancel}
          onConfirm={() => {}}
        />,
      );
    });
    act(() => {
      dialog.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(onCancel).not.toHaveBeenCalled();

    act(() => root.unmount());
  });
});
