/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

// The driver app's service worker (scope /driver/). It only shows push
// notifications and opens the right screen when one is tapped; it caches
// nothing, so the app always loads fresh from the server.
//
// A push carries JSON: { title, body, url, tag }. Messages with the same tag
// replace each other (a shift changed twice shows once).

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    m = { body: event.data ? event.data.text() : "" };
  }
  const tag = typeof m.tag === "string" && m.tag ? m.tag : undefined;
  event.waitUntil(
    self.registration.showNotification(typeof m.title === "string" && m.title ? m.title : "Team Cargo", {
      body: typeof m.body === "string" ? m.body : "",
      tag,
      renotify: Boolean(tag),
      icon: "/driver/icon-192.png",
      data: { url: typeof m.url === "string" ? m.url : "/driver" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let target = new URL((event.notification.data && event.notification.data.url) || "/driver", self.location.origin);
  // Only ever open the driver app itself.
  if (target.origin !== self.location.origin || !/^\/driver(\/|$)/.test(target.pathname)) {
    target = new URL("/driver", self.location.origin);
  }
  // A notification about the driver's own day opens My work, also for a team
  // leader (plain /driver opens on Team for them, see proxy.ts).
  if (target.pathname === "/driver" && !target.search) target.search = "?work";
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of open) {
        if (new URL(client.url).pathname.startsWith("/driver")) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target.href);
          return;
        }
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
