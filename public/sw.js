const CACHE_NAME = "personalhub-offline-v1";
const OFFLINE_URL = "/offline";
const PRECACHE_ICONS = ["/icons/icon-192.png", "/icons/icon-512.png", "/icons/badge-96.png"];
const PRECACHE_ICON_SET = new Set(PRECACHE_ICONS);

/** Extracts same-origin stylesheet URLs referenced by the /offline HTML response. */
function extractStylesheetUrls(html) {
  const urls = new Set();
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];

  for (const tag of linkTags) {
    if (!/\brel=["']stylesheet["']/i.test(tag)) {
      continue;
    }
    const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
    if (!hrefMatch || !hrefMatch[1]) {
      continue;
    }
    try {
      const parsed = new URL(hrefMatch[1], self.location.origin);
      if (parsed.origin === self.location.origin) {
        urls.add(parsed.pathname + parsed.search);
      }
    } catch {
      // Ignore malformed stylesheet URLs.
    }
  }

  return Array.from(urls);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        const offlineResponse = await fetch(OFFLINE_URL, { cache: "reload" });
        if (!offlineResponse.ok) {
          throw new Error(`Failed to precache ${OFFLINE_URL}: HTTP ${offlineResponse.status}`);
        }
        const html = await offlineResponse.clone().text();
        await cache.put(OFFLINE_URL, offlineResponse);
        const stylesheetUrls = extractStylesheetUrls(html);
        await cache.addAll([...PRECACHE_ICONS, ...stylesheetUrls]);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      // Lets a navigation request start while the service worker is still booting.
      .then(() => self.registration.navigationPreload?.enable())
      .then(() => self.clients.claim()),
  );
});

// Network-first fallback for GET document navigations, plus cache-first for precached icons and offline CSS chunks.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      Promise.resolve(event.preloadResponse)
        .then((preloaded) => preloaded || fetch(request))
        .catch(async (error) => {
          const cached = await caches.match(OFFLINE_URL);
          if (cached) {
            return cached;
          }
          throw error;
        }),
    );
    return;
  }

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  const isOfflineAsset =
    PRECACHE_ICON_SET.has(requestUrl.pathname) ||
    (requestUrl.pathname.startsWith("/_next/static/") && requestUrl.pathname.endsWith(".css"));

  if (!isOfflineAsset) {
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) {
        return cached;
      }
      return fetch(request);
    }),
  );
});

self.addEventListener("push", (event) => {
  let title = "PersonalHub reminder due";
  let body = "Open PersonalHub to view your scheduled deadline alert and attachments.";
  let url = "/reminders";

  if (event.data) {
    try {
      const payload = event.data.json();
      if (payload && typeof payload.title === "string") {
        title = payload.title;
      }
      if (payload && typeof payload.body === "string") {
        body = payload.body;
      }
      if (payload && typeof payload.url === "string") {
        url = payload.url;
      }
    } catch {
      // Empty tickle push intentionally omits sensitive payload details.
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/reminders";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
