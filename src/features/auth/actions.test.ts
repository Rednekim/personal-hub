import { beforeEach, describe, expect, it, vi } from "vitest";

const getSessionMock = vi.fn();
const setPasswordMock = vi.fn();
const isPasswordCompromisedMock = vi.fn();
const revalidatePathMock = vi.fn();
const headersMock = vi.fn();

const { getLocaleMock } = vi.hoisted(() => ({ getLocaleMock: vi.fn(async () => "en") }));

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

vi.mock("@/server/i18n", () => ({ getServerLocale: getLocaleMock }));
vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("better-auth/plugins", () => ({
  isPasswordCompromised: isPasswordCompromisedMock,
}));

vi.mock("@/server/auth", () => ({
  auth: {
    api: {
      getSession: getSessionMock,
      setPassword: setPasswordMock,
    },
  },
  getServerSession: getSessionMock,
}));

vi.mock("@/server/logger", () => ({
  logger: {
    error: vi.fn(),
  },
}));

describe("setPasswordAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    headersMock.mockResolvedValue(new Headers());
  });

  it("rejects mismatched passwords before calling auth APIs", async () => {
    const { setPasswordAction } = await import("./actions");
    const result = await setPasswordAction({
      newPassword: "new-strong-password",
      confirmPassword: "different-password",
    });

    expect(result).toEqual({
      ok: false,
      error: "Passwords do not match.",
      code: "INVALID_INPUT",
    });
    expect(getSessionMock).not.toHaveBeenCalled();
  });

  it("requires an authenticated session", async () => {
    getSessionMock.mockResolvedValue(null);
    const { setPasswordAction } = await import("./actions");
    const result = await setPasswordAction({
      newPassword: "new-strong-password",
      confirmPassword: "new-strong-password",
    });

    expect(result).toEqual({
      ok: false,
      error: "Authentication required.",
      code: "UNAUTHORIZED",
    });
    expect(setPasswordMock).not.toHaveBeenCalled();
  });

  it("rejects compromised passwords via HIBP", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    isPasswordCompromisedMock.mockResolvedValue(true);

    const { setPasswordAction } = await import("./actions");
    const result = await setPasswordAction({
      newPassword: "password123",
      confirmPassword: "password123",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("PASSWORD_COMPROMISED");
    }
    expect(setPasswordMock).not.toHaveBeenCalled();
  });

  it("sets the password and revalidates /account for an authenticated user", async () => {
    const reqHeaders = new Headers({ cookie: "session=abc" });
    headersMock.mockResolvedValue(reqHeaders);
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    isPasswordCompromisedMock.mockResolvedValue(false);
    setPasswordMock.mockResolvedValue({ status: true });

    const { setPasswordAction } = await import("./actions");
    const result = await setPasswordAction({
      newPassword: "a-very-strong-unique-password",
      confirmPassword: "a-very-strong-unique-password",
    });

    expect(result).toEqual({ ok: true });
    expect(setPasswordMock).toHaveBeenCalledWith({
      body: { newPassword: "a-very-strong-unique-password" },
      headers: reqHeaders,
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/account");
  });
});
