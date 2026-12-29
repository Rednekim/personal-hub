import { describe, expect, it, vi } from "vitest";

import { createLogger } from "./logger";

describe("structured JSON logger", () => {
  it("emits single-line JSON and redacts nested sensitive fields", () => {
    const lines: string[] = [];
    const logger = createLogger({
      debug: (line) => lines.push(line),
      info: (line) => lines.push(line),
      warn: (line) => lines.push(line),
      error: (line) => lines.push(line),
    });

    logger.info("auth.sign_in", {
      userId: "user_1",
      password: "super-secret-password",
      headers: {
        authorization: "Bearer secret-jwt",
        cookie: "session=abc",
      },
      nested: [{ apiKey: "secret-key", ok: true }],
    });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? "{}") as Record<string, unknown>;
    expect(parsed.level).toBe("info");
    expect(parsed.message).toBe("auth.sign_in");
    expect(parsed.userId).toBe("user_1");
    expect(parsed.password).toBe("[REDACTED]");
    expect(parsed.headers).toEqual({
      authorization: "[REDACTED]",
      cookie: "[REDACTED]",
    });
    expect(parsed.nested).toEqual([{ apiKey: "[REDACTED]", ok: true }]);
  });

  it("serializes Error instances safely without leaking stack traces", () => {
    const errorSink = vi.fn();
    const logger = createLogger({
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: errorSink,
    });

    logger.error("db.query_failed", { error: new Error("connection timeout") });

    const parsed = JSON.parse(errorSink.mock.calls[0]?.[0] ?? "{}") as Record<string, unknown>;
    expect(parsed.error).toEqual({
      name: "Error",
      message: "connection timeout",
    });
  });

  it("drops query parameters and keeps the database cause", () => {
    const errorSink = vi.fn();
    const logger = createLogger({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: errorSink });
    const cause = Object.assign(new Error('relation "expense" does not exist'), { code: "42P01" });

    logger.error("db.query_failed", {
      error: new Error("Failed query: insert into expense\nparams: SAMPLE MERCHANT,4210", {
        cause,
      }),
    });

    const line = errorSink.mock.calls[0]?.[0] ?? "";
    expect(line).not.toContain("SAMPLE MERCHANT");
    expect(JSON.parse(line).error).toEqual({
      name: "Error",
      message: "Failed query: insert into expense",
      cause: { name: "Error", message: 'relation "expense" does not exist', code: "42P01" },
    });
  });

  it("captures logged errors without parameters, and nothing otherwise", () => {
    const captureError = vi.fn();
    const logger = createLogger(
      { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      captureError,
    );

    logger.error("no.error", { userId: "user_1" });
    expect(captureError).not.toHaveBeenCalled();

    logger.error("db.query_failed", { error: new Error("Failed query\nparams: SAMPLE MERCHANT") });

    const [error, event] = captureError.mock.calls[0] ?? [];
    expect(event).toBe("db.query_failed");
    expect(error.message).toBe("Failed query");
    expect(error.stack).toContain("Failed query");
    expect(error.stack).not.toContain("SAMPLE MERCHANT");
  });
});
