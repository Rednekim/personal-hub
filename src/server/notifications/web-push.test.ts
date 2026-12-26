import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockEnv, mockLogger } = vi.hoisted(() => ({
  mockEnv: {
    VAPID_PUBLIC_KEY: undefined as string | undefined,
    VAPID_PRIVATE_KEY: undefined as string | undefined,
    VAPID_SUBJECT: undefined as string | undefined,
  },
  mockLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/env", () => ({ env: mockEnv }));
vi.mock("@/server/logger", () => ({ logger: mockLogger }));

import { sendTickleWebPush } from "./web-push";

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/g, "");
}

async function generateVapidKeyPair(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  if (!jwk.d) {
    throw new Error("Expected private EC key component d.");
  }
  return {
    publicKey: toBase64Url(rawPub),
    privateKey: jwk.d,
  };
}

describe("sendTickleWebPush", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnv.VAPID_PUBLIC_KEY = undefined;
    mockEnv.VAPID_PRIVATE_KEY = undefined;
    mockEnv.VAPID_SUBJECT = undefined;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("caches the imported VAPID CryptoKey and passes an AbortSignal timeout to fetch", async () => {
    const keys = await generateVapidKeyPair();
    mockEnv.VAPID_PUBLIC_KEY = keys.publicKey;
    mockEnv.VAPID_PRIVATE_KEY = keys.privateKey;
    mockEnv.VAPID_SUBJECT = "mailto:test@example.ch";

    const importKeySpy = vi.spyOn(crypto.subtle, "importKey");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 201 }));

    const first = await sendTickleWebPush("https://push.example.com/sub-1");
    const second = await sendTickleWebPush("https://push.example.com/sub-2");

    expect(first).toEqual({ mode: "live", status: "sent" });
    expect(second).toEqual({ mode: "live", status: "sent" });
    expect(importKeySpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    const firstInit = fetchSpy.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(firstInit?.signal).toBeInstanceOf(AbortSignal);
  });
});
