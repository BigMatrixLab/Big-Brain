/* Big-Matrix Ops service worker.
   - Offline: caches the app shell on install and serves /offline/ when a
     navigation fails without a network.
   - Web Push: shows notifications sent by apps/api and focuses or opens the
     app when one is clicked. Payload: { title, body, url, tag, reply? }. A chat
     payload carries reply { conversationId, replies } and shows reply buttons. */

// Bump when the caching rules change: activation deletes every older cache.
const CACHE = "bb-shell-v5";
const OFFLINE_URL = "/offline/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll([
          OFFLINE_URL,
          "/icons/icon-192.png",
          "/themes/standard/tokens.css",
          "/themes/standard/components.css",
          "/themes/fui/tokens.css",
          "/themes/fui/components.css",
        ]),
      )
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Theme stylesheets keep the same name on every deploy: network first, so a
  // new release shows at once; the cached copy is only for offline use.
  if (url.origin === self.location.origin && url.pathname.startsWith("/themes/")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || Response.error())),
    );
    return;
  }
  // Build assets under /_next/static/ are content-hashed (a new release gets new
  // names), so cache first is safe and keeps the offline page styled.
  if (url.origin === self.location.origin && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }
  if (request.mode !== "navigate") return;
  event.respondWith(
    fetch(request).catch(() => caches.match(OFFLINE_URL).then((page) => page || Response.error())),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Big-Matrix Ops", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Big-Matrix Ops";
  const reply = data.reply && data.reply.conversationId ? data.reply : null;
  const options = {
    body: data.body || "",
    tag: data.tag,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: data.url || "/", reply },
  };
  if (reply) options.actions = replyActions(reply.replies || []);
  event.waitUntil(self.registration.showNotification(title, options));
});

/* Reply buttons: a text box where the platform has one (Chrome on Android), then the quick answers. The browser
   says how many actions it can show; the rest are dropped from the end. */
function replyActions(replies) {
  const actions = [{ action: "reply", type: "text", title: "Reply", placeholder: "Write a reply" }];
  replies.slice(0, 2).forEach((text, i) => actions.push({ action: "quick:" + i, title: String(text) }));
  const max = typeof Notification !== "undefined" && Notification.maxActions ? Notification.maxActions : 2;
  return actions.slice(0, max);
}

function sendReply(conversationId, text) {
  return fetch("/api/v1/conversations/" + encodeURIComponent(conversationId) + "/messages", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ text, clientId: "push-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) }),
  }).then((res) => {
    if (!res.ok) throw new Error("status " + res.status);
  });
}

function openApp(url) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    for (const client of windows) {
      if ("focus" in client) {
        client.navigate(url);
        return client.focus();
      }
    }
    return self.clients.openWindow(url);
  });
}

/* Answers a chat notification without opening the app. Failure (signed out, offline) falls back to a notification that opens the chat. */
function answer(notification, action, typed) {
  const data = notification.data || {};
  const reply = data.reply;
  let text = "";
  if (action === "reply") text = (typed || "").trim();
  else if (action.indexOf("quick:") === 0 && reply) text = String((reply.replies || [])[Number(action.slice(6))] || "");
  if (!reply || !text) return openApp(data.url || "/");
  const tag = notification.tag;
  return sendReply(reply.conversationId, text).then(
    () =>
      self.registration
        .showNotification("Reply sent", { body: text, tag: tag, silent: true, icon: "/icons/icon-192.png", data: { url: data.url || "/" } })
        .then(() => new Promise((done) => setTimeout(done, 4000)))
        .then(() => self.registration.getNotifications({ tag }))
        .then((list) => list.forEach((n) => n.close())),
    () =>
      self.registration.showNotification("Reply not sent", {
        body: "Open Big Brain to send it: " + text,
        tag: tag,
        icon: "/icons/icon-192.png",
        data: { url: data.url || "/" },
      }),
  );
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action) {
    event.waitUntil(answer(event.notification, event.action, event.reply));
    return;
  }
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if ("focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
