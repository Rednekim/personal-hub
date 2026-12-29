import { describe, expect, it } from "vitest";

import { sentryServerOptions } from "./sentry-server-options";

describe("sentryServerOptions", () => {
  it("drops query parameters from unhandled errors and ignores console output", () => {
    const event = sentryServerOptions.beforeSend({
      type: undefined,
      exception: { values: [{ value: "Failed query: select 1\nparams: person@example.com" }] },
    });

    expect(event.exception?.values?.[0]?.value).toBe("Failed query: select 1");
    expect(sentryServerOptions.beforeBreadcrumb({ category: "console" })).toBeNull();
    expect(sentryServerOptions.beforeBreadcrumb({ category: "fetch" })).not.toBeNull();
  });

  it("collects no request or user data", () => {
    expect(sentryServerOptions.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpBodies: [],
      httpHeaders: false,
      urlQueryParams: false,
    });
  });

  it("drops query parameters from the status of a failed span", () => {
    const span = sentryServerOptions.beforeSendSpan({
      attributes: { "sentry.status.message": "Failed query: x\nparams: person@example.com" },
    });

    expect(span.attributes["sentry.status.message"]).toBe("Failed query: x");
  });
});
