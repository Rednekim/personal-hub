import { decodeBase64Url, encodeBase64Url } from "@/lib/base64url";
import { env } from "@/lib/env";
import { logger } from "@/server/logger";

const PUSH_FETCH_TIMEOUT_MS = 8_000;
const vapidKeyCache = new Map<string, Promise<CryptoKey>>();

export interface PushDeliveryOutcome {
  mode: "live" | "preview";
  /** "gone" means the subscription no longer exists and should be deleted. */
  status: "sent" | "logged" | "failed" | "gone";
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

  const pubRaw = decodeBase64Url(publicKeyBase64Url);
  // Uncompressed P-256 point: 0x04 || X(32) || Y(32)
  const x = encodeBase64Url(pubRaw.subarray(1, 33));
  const y = encodeBase64Url(pubRaw.subarray(33, 65));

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

  const header = encodeBase64Url(
    new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })),
  );
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = encodeBase64Url(
    new TextEncoder().encode(JSON.stringify({ aud: audience, exp, sub: subject })),
  );

  const unsigned = `${header}.${payload}`;
  const signatureBuffer = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(unsigned),
  );

  return `${unsigned}.${encodeBase64Url(new Uint8Array(signatureBuffer))}`;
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
      const gone = response.status === 404 || response.status === 410;
      return { mode: "live", status: gone ? "gone" : "failed" };
    }

    return { mode: "live", status: "sent" };
  } catch (error) {
    logger.error("notifications.push_failed", { error });
    return { mode: "live", status: "failed" };
  }
}
