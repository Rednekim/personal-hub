// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/i18n/context";
import { enDictionary } from "@/lib/i18n/en";

import { ReminderForm } from "./reminder-form";

const createReminderActionMock = vi.fn<(formData: FormData) => Promise<unknown>>();
const useSheetGuardMock = vi.fn((_isDirty: boolean) => vi.fn());

vi.mock("@/components/ui/sheet", () => ({
  useSheetGuard: (isDirty: boolean) => useSheetGuardMock(isDirty),
}));

vi.mock("@/features/reminders/actions", () => ({
  createReminderAction: (formData: FormData) => createReminderActionMock(formData),
  updateReminderAction: vi.fn(),
}));

let container: HTMLDivElement;
let root: Root;

async function renderForm(props: Partial<ComponentProps<typeof ReminderForm>> = {}) {
  await act(async () => {
    root.render(
      <LocaleProvider locale="en" dictionary={enDictionary}>
        <ReminderForm mode="create" onSuccess={() => {}} onCancel={() => {}} {...props} />
      </LocaleProvider>,
    );
  });
}

function button(text: string) {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.textContent === text,
  );
  if (!match) {
    throw new Error(`No "${text}" button`);
  }
  return match;
}

function field(selector: string) {
  const match = container.querySelector<HTMLInputElement>(selector);
  if (!match) {
    throw new Error(`No ${selector} field`);
  }
  return match;
}

/** Types into an input the way React notices it. */
function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function submit() {
  await act(async () => type(field("#sheet-reminder-title"), "Pay rent"));
  await act(async () => container.querySelector("form")?.requestSubmit());
}

function sentAlerts(): unknown {
  return JSON.parse(String(createReminderActionMock.mock.calls[0]?.[0].get("alertsJson")));
}

describe("ReminderForm alerts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    createReminderActionMock.mockResolvedValue({ ok: true, data: { id: "rem-1" } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("accepts a new custom value after the field is cleared, and saves it", async () => {
    await renderForm();
    await act(async () => button("Custom").click());
    const input = field("#sheet-oneoff-value");
    expect(document.activeElement).toBe(input);

    await act(async () => type(input, ""));
    expect(input.value).toBe("");
    await act(async () => type(input, "5"));
    expect(input.value).toBe("5");
    await submit();

    expect(sentAlerts()).toEqual([{ offsetValue: 5, offsetUnit: "hours" }]);
  });

  it("counts as unsaved input only after the user changes an alert", async () => {
    await renderForm();
    expect(useSheetGuardMock).toHaveBeenLastCalledWith(false);

    await act(async () => button("Custom").click());

    expect(useSheetGuardMock).toHaveBeenLastCalledWith(true);
  });

  it("does not save while the custom field is empty", async () => {
    await renderForm();
    await act(async () => button("Custom").click());
    await act(async () => type(field("#sheet-oneoff-value"), ""));
    await submit();

    expect(createReminderActionMock).not.toHaveBeenCalled();
  });

  it("keeps the sixth slot for an open custom row, and saves its value", async () => {
    await renderForm({
      initialDraft: {
        kind: "deadline",
        dueDate: "2099-06-10",
        dueTime: "09:00",
        alerts: [
          { offsetValue: 2, offsetUnit: "months" },
          { offsetValue: 1, offsetUnit: "months" },
          { offsetValue: 2, offsetUnit: "weeks" },
          { offsetValue: 1, offsetUnit: "weeks" },
          { offsetValue: 2, offsetUnit: "days" },
        ],
      },
    });
    await act(async () => button("Custom").click());

    expect(button("At due time").disabled).toBe(true);
    await submit();

    expect(sentAlerts()).toHaveLength(6);
    expect(sentAlerts()).toContainEqual({ offsetValue: 3, offsetUnit: "days" });
  });

  it("shows a passed saved alert as sent, not as one that will not be sent", async () => {
    await renderForm({
      mode: "edit",
      initialReminder: {
        id: "rem-1",
        title: "Pay rent",
        notes: "",
        kind: "one_off",
        status: "active",
        dueAt: "2020-01-10T08:00:00.000Z",
        completedAt: null,
        createdAt: "2019-12-01T08:00:00.000Z",
        notifyEmail: true,
        notifyPush: false,
        alerts: [
          {
            id: "alert-1",
            offsetValue: 1,
            offsetUnit: "days",
            label: "1 giorno prima",
            triggerAt: "2020-01-09T08:00:00.000Z",
            sentAt: "2020-01-09T08:05:00.000Z",
          },
        ],
        attachments: [],
      },
    });

    expect(container.textContent).toContain(enDictionary.reminders.sentPrefix);
    expect(container.textContent).not.toContain(enDictionary.reminders.pastAlertWarning);
  });
});
