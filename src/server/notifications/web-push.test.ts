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

  it("falls back to preview mode without calling fetch when VAPID keys are unset", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const outcome = await sendTickleWebPush("https://push.example.com/sub-preview");

    expect(outcome).toEqual({ mode: "preview", status: "logged" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mockLogger.info).toHaveBeenCalledWith("notifications.push_preview", {
      endpointHost: "push.example.com",
    });
  });

  it("caches the imported VAPID CryptoKey, signs ES256 Authorization headers, and passes an AbortSignal timeout", async () => {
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
    const headers = firstInit?.headers as Record<string, string>;
    const authHeader = headers.Authorization ?? "";
    expect(authHeader).toMatch(
      new RegExp(`^vapid t=[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+, k=${keys.publicKey}$`),
    );

    const jwt = authHeader.slice("vapid t=".length, authHeader.indexOf(", "));
    const [encodedHeader, encodedPayload] = jwt.split(".");
    const decodedHeader = JSON.parse(Buffer.from(encodedHeader ?? "", "base64url").toString());
    const decodedPayload = JSON.parse(Buffer.from(encodedPayload ?? "", "base64url").toString());
    expect(decodedHeader).toEqual({ typ: "JWT", alg: "ES256" });
    expect(decodedPayload).toMatchObject({
      aud: "https://push.example.com",
      sub: "mailto:test@example.ch",
    });
  });

  it("reports a gone subscription on 410 and a failure on network errors", async () => {
    const keys = await generateVapidKeyPair();
    mockEnv.VAPID_PUBLIC_KEY = keys.publicKey;
    mockEnv.VAPID_PRIVATE_KEY = keys.privateKey;

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Gone", { status: 410 }))
      .mockRejectedValueOnce(new Error("timeout"));

    const httpFail = await sendTickleWebPush("https://push.example.com/sub-gone");
    expect(httpFail).toEqual({ mode: "live", status: "gone" });
    expect(mockLogger.warn).toHaveBeenCalledWith("notifications.push_http_error", { status: 410 });

    const netFail = await sendTickleWebPush("https://push.example.com/sub-timeout");
    expect(netFail).toEqual({ mode: "live", status: "failed" });
    expect(mockLogger.error).toHaveBeenCalledWith("notifications.push_failed", expect.any(Object));
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
