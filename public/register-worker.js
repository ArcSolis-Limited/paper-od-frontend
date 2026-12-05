if (window.isSecureContext && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/desk-sw.js").catch(() => {
      console.warn("Overnight Desk notifications are unavailable on this device.");
    });
  });
}
