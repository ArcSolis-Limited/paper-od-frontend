// The authenticated dashboard and API always use the network.
self.addEventListener("push", event => {
  let message;
  try { message = event.data?.json(); } catch { return; }
  if (!message || !["BUY", "SELL", "TEST"].includes(message.action)) return;
  event.waitUntil(self.registration.showNotification("Overnight Desk · PAPER", {
    body: String(message.body || message.action).slice(0, 180),
    icon: "/desk-icon.svg",
    data: { path: "/#coin-feed" }
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const page = pages.find(item => new URL(item.url).origin === self.location.origin);
    if (page) { await page.navigate("/#coin-feed"); await page.focus(); }
    else await self.clients.openWindow("/#coin-feed");
  })());
});
