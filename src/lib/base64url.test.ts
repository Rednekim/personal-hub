import { describe, expect, it } from "vitest";

import { decodeBase64Url, encodeBase64Url } from "./base64url";

describe("src/lib/base64url", () => {
  it("round-trips bytes including URL-unsafe characters and unpadded lengths", () => {
    const sample = new Uint8Array([0, 1, 2, 251, 252, 253, 254, 255]);
    const encoded = encodeBase64Url(sample);
    expect(encoded).not.toContain("+");
    expect(encoded).not.toContain("/");
    expect(encoded).not.toContain("=");
    expect(Array.from(decodeBase64Url(encoded))).toEqual(Array.from(sample));
  });

  it("handles empty inputs", () => {
    expect(encodeBase64Url(new Uint8Array())).toBe("");
    expect(Array.from(decodeBase64Url(""))).toEqual([]);
  });
});
