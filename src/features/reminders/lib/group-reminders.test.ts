import { describe, expect, it } from "vitest";

import { groupReminders } from "./group-reminders";

const item = (dueAt: string) => ({ dueAt });

describe("groupReminders", () => {
  it("treats due exactly now and exactly seven days ahead as the next 7 days", () => {
    const now = Date.parse("2026-12-24T09:00:00.000Z");
    const groups = groupReminders(
      [
        item("2026-12-24T08:59:59.999Z"),
        item("2026-12-24T09:00:00.000Z"),
        item("2026-12-31T09:00:00.000Z"),
        item("2026-12-31T09:00:00.001Z"),
      ],
      now,
    );

    expect(groups.overdue).toEqual([item("2026-12-24T08:59:59.999Z")]);
    expect(groups.next7).toEqual([
      item("2026-12-24T09:00:00.000Z"),
      item("2026-12-31T09:00:00.000Z"),
    ]);
    expect(groups.later).toEqual([item("2026-12-31T09:00:00.001Z")]);
  });
});
