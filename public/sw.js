// Só cuida do lembrete diário. O aviso chega vazio, então o texto é sempre este.
self.addEventListener("push", (event) => {
  event.waitUntil(self.registration.showNotification("Casca Grossa", {
    body: "Ainda falta hábito hoje. Abra e registre.", icon: "/icon-192.png", badge: "/icon-192.png", tag: "lembrete",
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window" }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow("/hoje"))));
});
