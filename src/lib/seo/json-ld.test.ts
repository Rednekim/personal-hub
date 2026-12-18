import type { WebApplication, WithContext } from "schema-dts";
import { describe, expect, it } from "vitest";

import { serializeJsonLd } from "./json-ld";

describe("serializeJsonLd", () => {
  it("escapes HTML-significant characters to prevent script tag breakout", () => {
    const payload: WithContext<WebApplication> = {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: 'App </script><script>alert("xss")</script> & More',
      url: "https://example.eu",
    };

    const output = serializeJsonLd(payload);

    expect(output).not.toContain("</script>");
    expect(output).not.toContain("<");
    expect(output).not.toContain(">");
    expect(output).not.toContain("&");
    expect(output).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(output)).toMatchObject({
      "@type": "WebApplication",
      name: 'App </script><script>alert("xss")</script> & More',
    });
  });
});
