import { env } from "@/lib/env";
import { logger } from "@/server/logger";

const PUSH_FETCH_TIMEOUT_MS = 8_000;
const vapidKeyCache = new Map<string, Promise<CryptoKey>>();

export interface PushDeliveryOutcome {
  mode: "live" | "preview";
  status: "sent" | "logged" | "failed";
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  let encoded = btoa(binary).replaceAll("+", "-").replaceAll("/", "_");
  while (encoded.endsWith("=")) {
    encoded = encoded.slice(0, -1);
  }
  return encoded;
}

function base64UrlDecode(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getVapidSigningKey(
  publicKeyBase64Url: string,
  privateKeyBase64Url: string,
): Promise<CryptoKey> {
  const cacheKey = `${publicKeyBase64Url}:${privateKeyBase64Url}`;
  const cached = vapidKeyCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const pubRaw = base64UrlDecode(publicKeyBase64Url);
  // Uncompressed P-256 point: 0x04 || X(32) || Y(32)
  const x = base64UrlEncode(pubRaw.subarray(1, 33));
  const y = base64UrlEncode(pubRaw.subarray(33, 65));

  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x,
    y,
    d: privateKeyBase64Url,
  };

  const keyPromise = crypto.subtle
    .importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"])
    .catch((error) => {
      vapidKeyCache.delete(cacheKey);
      throw error;
    });

  vapidKeyCache.set(cacheKey, keyPromise);
  return keyPromise;
}

async function createVapidJwt(
  audience: string,
  subject: string,
  publicKeyBase64Url: string,
  privateKeyBase64Url: string,
): Promise<string> {
  const key = await getVapidSigningKey(publicKeyBase64Url, privateKeyBase64Url);

  const header = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ aud: audience, exp, sub: subject })),
  );

  const unsigned = `${header}.${payload}`;
  const signatureBuffer = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(unsigned),
  );

  return `${unsigned}.${base64UrlEncode(new Uint8Array(signatureBuffer))}`;
}

/**
 * Sends a privacy-preserving empty-payload Web Push tickle notification via VAPID ES256.
 * Falls back to structured console log + in-app preview mode when VAPID keys are unset.
 */
export async function sendTickleWebPush(endpoint: string): Promise<PushDeliveryOutcome> {
  const publicKey = env.VAPID_PUBLIC_KEY;
  const privateKey = env.VAPID_PRIVATE_KEY;

  if (!publicKey || !privateKey) {
    logger.info("notifications.push_preview", {
      endpointHost: new URL(endpoint).host,
    });
    return { mode: "preview", status: "logged" };
  }

  try {
    const url = new URL(endpoint);
    const audience = `${url.protocol}//${url.host}`;
    const subject = env.VAPID_SUBJECT ?? "mailto:hello@personalhub.local";
    const jwt = await createVapidJwt(audience, subject, publicKey, privateKey);

    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(PUSH_FETCH_TIMEOUT_MS)
        : undefined;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        TTL: "86400",
        Urgency: "normal",
        Authorization: `vapid t=${jwt}, k=${publicKey}`,
      },
      ...(signal ? { signal } : {}),
    });

    if (!response.ok) {
      logger.warn("notifications.push_http_error", {
        status: response.status,
      });
      return { mode: "live", status: "failed" };
    }

    return { mode: "live", status: "sent" };
  } catch (error) {
    logger.error("notifications.push_failed", { error });
    return { mode: "live", status: "failed" };
  }
}
