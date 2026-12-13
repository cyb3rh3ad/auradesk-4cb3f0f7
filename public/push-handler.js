// AuraDesk Push Notification Handler (Service Worker)
// Handles messages, calls, and other notifications

self.addEventListener("push", function (event) {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "AuraDesk", body: event.data ? event.data.text() : "New notification" };
  }

  console.log("[SW] Push received:", JSON.stringify(data));

  const title = data.title || "AuraDesk";
  const isCall = data.isCall === true || data.data?.type === "call";

  const options = {
    body: data.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: data.data || data,
    renotify: true,
    actions: [],
  };

  if (isCall) {
    // ── INCOMING CALL ──
    // Persistent, vibrating, requires user action
    options.tag = "auradesk-call-" + (data.data?.conversationId || "active");
    options.vibrate = [400, 100, 400, 100, 400, 100, 400, 100, 400, 100, 400];
    options.requireInteraction = true;
    options.silent = false;
    options.urgency = "high";
    options.actions = [
      // "Answer" opens the app and joins the call if it is still ringing.
      // "Ignore" only closes this notice; the caller is not told.
      { action: "accept", title: "Answer" },
      { action: "decline", title: "Ignore" },
    ];
  } else if (data.data?.type === "message") {
    // ── NEW MESSAGE ──
    options.tag = "auradesk-msg-" + (data.data?.conversationId || Date.now());
    options.vibrate = [100, 50, 100];
    options.actions = [
      { action: "open", title: "Open Chat" },
    ];
  } else {
    // ── GENERIC NOTIFICATION ──
    options.tag = "auradesk-" + Date.now();
    options.vibrate = [100, 50, 100];
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", function (event) {
  const action = event.action;
  const data = event.notification.data || {};

  console.log("[SW] Notification click, action:", action, "data:", JSON.stringify(data));

  // Ignore = just close this notice
  event.notification.close();
  if (action === "decline") return;

  // The app decides which screen this belongs to (src/lib/notificationRoutes.ts),
  // so browser and phone notifications always open the same place.
  const payload = { data: data, action: action || null };

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clientList) {
      // An open app is told what was tapped and brought to the front
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ("focus" in client) {
          client.postMessage({ type: "notification-open", data: payload.data, action: payload.action });
          return client.focus();
        }
      }
      // A closed app is opened with the same information in its address
      if (clients.openWindow) {
        return clients.openWindow("/#/open?n=" + encodeURIComponent(JSON.stringify(payload)));
      }
    })
  );
});

// Keep service worker alive for push events
self.addEventListener("pushsubscriptionchange", function (event) {
  console.log("[SW] Push subscription changed");
});
