// Service worker: lets Friends2000 open without internet. Only the page's own files are kept; the encrypted lists (lists/) never are.
// After changing files run tools/release.ps1: it raises VERSION here and the ?v= number of every script and stylesheet, and checks FILES.
// Other apps at the same address (abestman.github.io) have caches of their own: only touch the ones that start with "top2000-".
const VERSION = "top2000-v21";
const FILES = [
  "./", "index.html", "glass.css",
  "js/lists.js", "js/t2klink.js", "js/t2kembed.js", "js/t2kworld.js", "js/t2kdev.js", "js/t2kapp.js", "js/t2khall.js", "js/t2kcrew.js", "js/t2krad.js", "js/t2kyou.js", "js/t2klist.js",
  "data/top2000.json", "data/top2000_artists.json", "data/world.json",
  "manifest.webmanifest", "icon-192.png", "icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("top2000-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first (so updates arrive), what's kept when you're offline. "no-cache": the browser asks GitHub for a newer copy instead of
// using its own of the last 10 minutes, which could mix a new page with old scripts (on install: "reload", for the same reason). The page
// is kept once, whatever is in its address. Other websites (Spotify) aren't touched.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/lists/")) return;
  e.respondWith(
    fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" })
      .then((res) => {
        if (res.ok && !url.search.includes("code=")) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request.mode === "navigate" ? "./" : e.request, copy)); }
        return res;
      })
      .catch(async () => (await (await caches.open(VERSION)).match(e.request, { ignoreSearch: true })) || Response.error())
  );
});
