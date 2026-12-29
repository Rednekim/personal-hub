// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/i18n/context";
import { enDictionary } from "@/lib/i18n/en";

import { ReminderForm } from "./reminder-form";

const createReminderActionMock = vi.fn<(formData: FormData) => Promise<unknown>>();

vi.mock("@/features/reminders/actions", () => ({
  createReminderAction: (formData: FormData) => createReminderActionMock(formData),
  updateReminderAction: vi.fn(),
}));

let container: HTMLDivElement;
let root: Root;

function button(text: string) {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.textContent === text,
  );
  if (!match) {
    throw new Error(`No "${text}" button`);
  }
  return match;
}

/** Types into an input the way React notices it. */
function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("ReminderForm custom alert", () => {
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    createReminderActionMock.mockResolvedValue({ ok: true, data: { id: "rem-1" } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root.render(
        <LocaleProvider locale="en" dictionary={enDictionary}>
          <ReminderForm mode="create" onSuccess={() => {}} onCancel={() => {}} />
        </LocaleProvider>,
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("accepts a new value after the field is cleared, and saves it", async () => {
    await act(async () => button("Custom").click());
    const input = container.querySelector<HTMLInputElement>("#sheet-oneoff-value");
    if (!input) {
      throw new Error("No custom field");
    }
    expect(document.activeElement).toBe(input);

    await act(async () => type(input, ""));
    expect(input.value).toBe("");
    await act(async () => type(input, "5"));
    expect(input.value).toBe("5");

    const title = container.querySelector<HTMLInputElement>("#sheet-reminder-title");
    if (!title) {
      throw new Error("No title field");
    }
    await act(async () => type(title, "Pay rent"));
    await act(async () => container.querySelector("form")?.requestSubmit());

    const sent = createReminderActionMock.mock.calls[0]?.[0];
    expect(sent?.get("alertsJson")).toBe(JSON.stringify([{ offsetValue: 5, offsetUnit: "hours" }]));
  });
});
