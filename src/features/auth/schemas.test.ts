import { describe, expect, it } from "vitest";

import {
  backupCodeSchema,
  changePasswordSchema,
  setPasswordSchema,
  totpCodeSchema,
} from "./schemas";

describe("auth security schemas", () => {
  it("accepts a matching password change with at least 8 characters", () => {
    const parsed = changePasswordSchema.safeParse({
      currentPassword: "old-password",
      newPassword: "new-strong-password",
      confirmPassword: "new-strong-password",
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects mismatched confirmation passwords", () => {
    const parsed = changePasswordSchema.safeParse({
      currentPassword: "old-password",
      newPassword: "new-strong-password",
      confirmPassword: "different-password",
    });

    expect(parsed.success).toBe(false);
  });

  it("accepts a matching initial password and rejects mismatches", () => {
    expect(
      setPasswordSchema.safeParse({
        newPassword: "new-strong-password",
        confirmPassword: "new-strong-password",
      }).success,
    ).toBe(true);

    expect(
      setPasswordSchema.safeParse({
        newPassword: "new-strong-password",
        confirmPassword: "different-password",
      }).success,
    ).toBe(false);
  });

  it("validates 6-digit TOTP codes", () => {
    expect(totpCodeSchema.safeParse("123456").success).toBe(true);
    expect(totpCodeSchema.safeParse(" 123456 ").success).toBe(true);
    expect(totpCodeSchema.safeParse("12345").success).toBe(false);
    expect(totpCodeSchema.safeParse("abcdef").success).toBe(false);
  });

  it("validates backup code length bounds", () => {
    expect(backupCodeSchema.safeParse("abcd1234").success).toBe(true);
    expect(backupCodeSchema.safeParse("abc").success).toBe(false);
  });
});
