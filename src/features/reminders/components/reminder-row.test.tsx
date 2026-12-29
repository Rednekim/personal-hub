// @vitest-environment jsdom
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/i18n/context";
import { enDictionary } from "@/lib/i18n/en";

import { ReminderRow } from "./reminder-row";

const originalTz = process.env.TZ;

describe("ReminderRow", () => {
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it("shows the browser's local time after hydrating a UTC server render", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const row = (
      <LocaleProvider locale="en" dictionary={enDictionary}>
        <ul>
          <ReminderRow
            item={{
              id: "rem-1",
              title: "Pay rent",
              notes: "",
              kind: "one_off",
              status: "active",
              dueAt: "2027-01-10T08:00:00.000Z",
              completedAt: null,
              createdAt: "2026-12-01T08:00:00.000Z",
              notifyEmail: true,
              notifyPush: false,
              alerts: [],
              attachments: [],
            }}
            nowMs={Date.parse("2027-01-01T08:00:00.000Z")}
            onToggleStatus={() => {}}
            onOpenDetail={() => {}}
          />
        </ul>
      </LocaleProvider>
    );

    process.env.TZ = "UTC";
    const container = document.createElement("div");
    container.innerHTML = renderToString(row);
    expect(container.textContent).not.toContain("08:00");

    process.env.TZ = "Europe/Rome";
    const onRecoverableError = vi.fn();
    await act(async () => {
      hydrateRoot(container, row, { onRecoverableError });
    });

    expect(container.textContent).toContain("10 Jan 2027 · 09:00");
    expect(onRecoverableError).not.toHaveBeenCalled();
  });
});
