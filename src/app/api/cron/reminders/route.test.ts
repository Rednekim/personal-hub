import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockEnv, mockDispatchPendingDueAlerts, mockLogger } = vi.hoisted(() => ({
  mockEnv: {
    CRON_SECRET: undefined as string | undefined,
  },
  mockDispatchPendingDueAlerts: vi.fn(),
  mockLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/env", () => ({ env: mockEnv }));
vi.mock("@/features/reminders/dispatch", () => ({
  dispatchPendingDueAlerts: mockDispatchPendingDueAlerts,
}));
vi.mock("@/server/logger", () => ({ logger: mockLogger }));

import { POST } from "./route";

describe("POST /api/cron/reminders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.CRON_SECRET = undefined;
  });

  it("returns 401 when CRON_SECRET is configured and the bearer token is missing or wrong", async () => {
    mockEnv.CRON_SECRET = "top-secret-cron-token";

    const missingAuth = await POST(
      new Request("https://hub.example.ch/api/cron/reminders", { method: "POST" }),
    );
    expect(missingAuth.status).toBe(401);

    const wrongAuth = await POST(
      new Request("https://hub.example.ch/api/cron/reminders", {
        method: "POST",
        headers: { authorization: "Bearer wrong-token" },
      }),
    );
    expect(wrongAuth.status).toBe(401);
    expect(mockDispatchPendingDueAlerts).not.toHaveBeenCalled();
  });

  it("dispatches pending due alerts when the bearer token matches CRON_SECRET", async () => {
    mockEnv.CRON_SECRET = "top-secret-cron-token";
    mockDispatchPendingDueAlerts.mockResolvedValueOnce({
      processed: 3,
      emailCount: 2,
      pushCount: 1,
    });

    const response = await POST(
      new Request("https://hub.example.ch/api/cron/reminders", {
        method: "POST",
        headers: { authorization: "Bearer top-secret-cron-token" },
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      processed: 3,
      emailCount: 2,
      pushCount: 1,
    });
    expect(mockDispatchPendingDueAlerts).toHaveBeenCalledTimes(1);
  });

  it("warns in production when CRON_SECRET is unset and still dispatches", async () => {
    vi.stubEnv("NODE_ENV", "production");
    mockDispatchPendingDueAlerts.mockResolvedValueOnce({
      processed: 0,
      emailCount: 0,
      pushCount: 0,
    });

    try {
      const response = await POST(
        new Request("https://hub.example.ch/api/cron/reminders", { method: "POST" }),
      );
      expect(response.status).toBe(200);
      expect(mockLogger.warn).toHaveBeenCalledWith("cron.reminders_missing_secret");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
