import { describe, expect, it, vi } from "vitest";

import { type AccountError, buildUserDataExport, deleteUserAccount } from "./service";

describe("account service", () => {
  it("exports profile, linked providers, and sessions without leaking tokens or passwords", async () => {
    const logAudit = vi.fn();

    const exported = await buildUserDataExport(
      {
        findUserById: async (userId) => ({
          id: userId,
          name: "Ada Lovelace",
          email: "ada@example.ch",
          emailVerified: true,
          image: null,
          defaultCurrency: "EUR",
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
          updatedAt: new Date("2026-01-02T00:00:00.000Z"),
        }),
        findAccountsByUserId: async () => [
          {
            providerId: "google",
            accountId: "google-sub-123",
            createdAt: new Date("2026-01-01T00:00:00.000Z"),
            accessToken: "ya29.secret-access-token",
            refreshToken: "1//secret-refresh-token",
            idToken: "eyJ.secret-id-token",
            password: "hashed-password",
          },
        ],
        findSessionsByUserId: async () => [
          {
            id: "sess_1",
            createdAt: new Date("2026-01-02T00:00:00.000Z"),
            expiresAt: new Date("2026-02-02T00:00:00.000Z"),
            userAgent: "Mozilla/5.0",
            token: "raw-session-token-must-not-leak",
          },
        ],
        findExpensesByUserId: async () => [
          {
            id: "exp_1",
            occurredDate: "2026-11-05",
            merchant: "Coop",
            description: "Groceries",
            category: "Groceries",
            amountCents: 4250,
            currency: "CHF",
            convertedAmountCents: 4505,
            convertedCurrency: "EUR",
            fxRate: "1.06",
            fxRateDate: "2026-11-05",
            createdAt: new Date("2026-11-05T10:00:00.000Z"),
          },
        ],
        findRemindersByUserId: async () => [
          {
            id: "rem_1",
            title: "Passport renewal",
            notes: "",
            kind: "deadline",
            dueAt: new Date("2027-02-20T09:00:00.000Z"),
            status: "active",
            notifyEmail: true,
            notifyPush: true,
            createdAt: new Date("2026-11-01T10:00:00.000Z"),
          },
        ],
        findNotificationLogsByUserId: async () => [],
        logAudit,
      },
      "user_123",
    );

    const serialized = JSON.stringify(exported);
    expect(exported.user.email).toBe("ada@example.ch");
    expect(exported.user.defaultCurrency).toBe("EUR");
    expect(exported.expenses).toHaveLength(1);
    expect(exported.expenses[0]).toMatchObject({
      amountCents: 4250,
      currency: "CHF",
      convertedAmountCents: 4505,
      convertedCurrency: "EUR",
      fxRate: "1.06",
      fxRateDate: "2026-11-05",
    });
    expect(exported.reminders).toHaveLength(1);
    expect(exported.linkedProviders).toEqual([
      {
        providerId: "google",
        accountId: "google-sub-123",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    expect(exported.sessions).toEqual([
      {
        id: "sess_1",
        createdAt: "2026-01-02T00:00:00.000Z",
        expiresAt: "2026-02-02T00:00:00.000Z",
        userAgent: "Mozilla/5.0",
      },
    ]);
    expect(serialized).not.toContain("secret-access-token");
    expect(serialized).not.toContain("secret-refresh-token");
    expect(serialized).not.toContain("raw-session-token");
    expect(serialized).not.toContain("hashed-password");
    expect(logAudit).toHaveBeenCalledWith("account.data_exported", { userId: "user_123" });
  });

  it("rejects unauthenticated exports and missing users", async () => {
    await expect(
      buildUserDataExport(
        {
          findUserById: async () => null,
          findAccountsByUserId: async () => [],
          findSessionsByUserId: async () => [],
          logAudit: vi.fn(),
        },
        null,
      ),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" } satisfies Partial<AccountError>);

    await expect(
      buildUserDataExport(
        {
          findUserById: async () => null,
          findAccountsByUserId: async () => [],
          findSessionsByUserId: async () => [],
          logAudit: vi.fn(),
        },
        "missing_user",
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" } satisfies Partial<AccountError>);
  });

  it("requires authentication and exact DELETE confirmation before deleting an account", async () => {
    const performDelete = vi.fn(async () => {});
    const logAudit = vi.fn();

    await expect(
      deleteUserAccount({ performDelete, logAudit }, undefined, { confirmation: "DELETE" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" } satisfies Partial<AccountError>);

    await expect(
      deleteUserAccount({ performDelete, logAudit }, "user_123", { confirmation: "delete" }),
    ).rejects.toMatchObject({ code: "INVALID_CONFIRMATION" } satisfies Partial<AccountError>);

    expect(performDelete).not.toHaveBeenCalled();

    const result = await deleteUserAccount({ performDelete, logAudit }, "user_123", {
      confirmation: "DELETE",
    });

    expect(result).toEqual({ deleted: true });
    expect(performDelete).toHaveBeenCalledWith("user_123");
    expect(logAudit).toHaveBeenCalledWith("account.deleted", { userId: "user_123" });
  });
});
