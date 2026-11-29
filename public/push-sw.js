// Push-напоминания в service worker (шаг 10 в docs/specs/06-audit-fixes.md). Подключается в sw.js через
// workbox.importScripts (vite.config.ts). Текст пишет сервер (server/push.ts) на языке устройства; здесь только
// показ и переход по нажатию. Пустой или кривой push всё равно показываем: браузер требует уведомление на каждый push,
// иначе отзывает подписку.

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Kolo", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/badge-96.png", // белый силуэт знака: Android сам красит значок
      tag: data.tag || "kolo-daily-reminder",
      data: { url: data.url || "/" },
    }),
  );
});

// Нажали на напоминание: Kolo уже открыт — просто показываем его (не уводим со страницы, вдруг там тренировка),
// иначе открываем новое окно
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) return open.focus();
      return self.clients.openWindow(url);
    })(),
  );
});
