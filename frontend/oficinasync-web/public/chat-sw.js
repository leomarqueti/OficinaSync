/* Avisos do chat interno com o app fechado (Web Push). Carregado pelo service worker do PWA. */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "OficinaSync", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Nova mensagem";
  const urgent = Boolean(data.urgent);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      // com o app aberto e na frente, ele mesmo toca o som e mostra o aviso
      const visible = clients.some((c) => c.visibilityState === "visible" && c.focused);
      if (visible) return undefined;
      return self.registration.showNotification(title, {
        body: data.body || "",
        tag: data.tag || "chat",
        renotify: true,
        requireInteraction: urgent,
        vibrate: urgent ? [600, 200, 600, 200, 600, 200, 600] : [300, 120, 300],
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        data: { url: data.url || "/conversas" },
      });
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || "/conversas";
  // só abre telas do próprio app
  const target = new URL(path.startsWith("/") ? path : "/conversas", self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          return client.focus().then((c) => (c && "navigate" in c ? c.navigate(target) : undefined));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
