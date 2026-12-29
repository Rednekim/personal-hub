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
});
