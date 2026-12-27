// Service worker: lets Friends2000 open without internet. Only the page's own files are kept; the encrypted lists (lists/) never are.
// After changing files run tools/release.ps1: it raises VERSION here and the ?v= number of every script and stylesheet, and checks FILES.
// Other apps at the same address (abestman.github.io) have caches of their own: only touch the ones that start with "top2000-".
const VERSION = "top2000-v45.1";
const NUMBER = VERSION.split("-v")[1];
const FILES = [
  "./", "index.html", "glass.css",
  "js/lists.js", "js/t2klink.js", "js/t2kembed.js", "js/t2kworld.js", "js/t2kdev.js", "js/t2kapp.js", "js/t2khall.js", "js/t2kcrew.js", "js/t2krad.js", "js/t2kyou.js", "js/t2kring.js", "js/t2kcard.js", "js/t2kradio.js", "js/t2kflow.js", "js/t2kmini.js", "js/t2klist.js",
  "data/top2000.json", "data/top2000_flags.json", "data/top2000_artists.json", "data/world.json",
  "manifest.webmanifest", "icon-192.png", "icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(/\.(js|css)$/.test(f) ? `${f}?v=${NUMBER}` : f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("top2000-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// A script or stylesheet with this version's number never changes: at once from what's kept, without asking. The rest is
// network first (so updates arrive), what's kept when you're offline. "no-cache": the browser asks GitHub for a newer copy instead of
// using its own of the last 10 minutes, which could mix a new page with old scripts (on install: "reload", for the same reason). The page
// is kept once, whatever is in its address. Other websites (Spotify) aren't touched.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/lists/")) return;
  const kept = async () => (await caches.open(VERSION)).match(e.request, { ignoreSearch: true }), fixed = url.searchParams.get("v") === NUMBER;
  e.respondWith((async () => (fixed && (await kept())) ||
    fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" })
      .then((res) => {
        if (res.ok && !url.search.includes("code=")) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request.mode === "navigate" ? "./" : e.request, copy)); }
        return res;
      })
      .catch(async () => (await kept()) || Response.error())
  )());
});

// A song somebody in your lists voted for is coming up (js/t2kring.js). The message is empty; the Pi says what it's about. PI: the same address as RADIO in js/t2klist.js.
const PI = "https://bestberry.tail5e88bb.ts.net:8443/";
const show = (title, body, tag) => self.registration.showNotification(title, { body, tag, icon: "icon-192.png", data: "live" });
const names = async () => { try { return await (await (await caches.open("friends2000-ring")).match("ring")).json(); } catch { return {}; } };      // place -> who voted for it
async function coming(songs, by) {
  for (const s of songs) {
    const l = by[s.place] || [], who = l.length > 3 ? [...l.slice(0, 2), `${l.length - 2} others`] : l;
    await show(s.title, `${s.artist} · number ${s.place}\n${s.minutes > 1 ? `On Radio 2 in about ${s.minutes} minutes` : "On Radio 2 now"}${who.length ? `\nVoted for by ${who.length > 1 ? `${who.slice(0, -1).join(", ")} and ${who.at(-1)}` : who[0]}` : ""}`, `song-${s.place}`);
  }
}
self.addEventListener("message", (e) => { if (e.data?.show) e.waitUntil(coming(e.data.show, e.data.by)); });      // the example in Settings
self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    let got = {};
    try {
      const sub = await self.registration.pushManager.getSubscription();
      got = await (await fetch(PI + "due", { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint }), cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout?.(15000) })).json();
    } catch {}
    const songs = got.songs || [];
    await coming(songs, await names());
    if (got.hello) await show("Notifications are on", "You'll get one before every song you chose.", "hello");
    else if (!songs.length) await show("A song from your lists is coming up", "Turn on Radio 2!", "song");      // a browser wants something on screen for every message
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find((c) => c.url.startsWith(self.registration.scope));
    if (!open) return self.clients.openWindow("./?list=t2k#live");
    await open.focus();
    open.postMessage("live");
  })());
});
