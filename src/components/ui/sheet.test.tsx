// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/i18n/context";
import { enDictionary } from "@/lib/i18n/en";

import { Sheet, SheetContent, SheetHeader, useSheetGuard } from "./sheet";

function Form({ isDirty }: { isDirty: boolean }) {
  useSheetGuard(isDirty);
  return null;
}

function TestSheet({
  isDirty,
  onOpenChange,
}: {
  isDirty: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(true);
  const change = (next: boolean) => {
    onOpenChange(next);
    setOpen(next);
  };
  return (
    <LocaleProvider locale="en" dictionary={enDictionary}>
      <Sheet open={open} onOpenChange={change}>
        <SheetContent aria-describedby={undefined}>
          <SheetHeader
            title="Add"
            backLabel="Back"
            closeLabel="Close"
            onClose={() => change(false)}
          />
          <Form isDirty={isDirty} />
        </SheetContent>
      </Sheet>
    </LocaleProvider>
  );
}

function button(name: string): HTMLButtonElement {
  const match = [...document.querySelectorAll("button")].find(
    (element) => (element.getAttribute("aria-label") ?? element.textContent) === name,
  );
  if (!match) {
    throw new Error(`No button named ${name}`);
  }
  return match;
}

function pressEscape() {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  });
}

async function renderSheet(isDirty: boolean) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onOpenChange = vi.fn();
  act(() => root.render(<TestSheet isDirty={isDirty} onOpenChange={onOpenChange} />));
  return { root, onOpenChange };
}

describe("SheetContent", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("closes an untouched sheet at once", async () => {
    const { root, onOpenChange } = await renderSheet(false);

    pressEscape();

    expect(onOpenChange).toHaveBeenCalledWith(false);
    act(() => root.unmount());
  });

  it("asks before Esc or Close discards input", async () => {
    const { root, onOpenChange } = await renderSheet(true);

    pressEscape();
    expect(onOpenChange).not.toHaveBeenCalled();
    act(() => button("Keep editing").click());

    act(() => button("Close").click());
    expect(onOpenChange).not.toHaveBeenCalled();
    act(() => button("Discard").click());

    expect(onOpenChange).toHaveBeenCalledWith(false);
    act(() => root.unmount());
  });
});
