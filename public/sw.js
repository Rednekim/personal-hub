self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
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
      icon: "/icons/icon-192.svg",
      badge: "/icons/icon-192.svg",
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
