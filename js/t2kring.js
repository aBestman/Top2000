// Notifications (Settings): a message on this phone some minutes before a song is on Radio 2 that you voted for, or anybody else you choose from
// your lists. Also with the app closed.
// The Raspberry Pi (pi/radio2.py) knows what's on and sends them. It gets the address the browser gives for this phone, the places in the
// Top 2000 of those votes and the minutes; never a name. The message itself is empty: sw.js asks the Pi what it's about, and finds who voted for it
// in what this page left on the device (NAMES, in the cache storage: a service worker can't read localStorage).
window.T2kRing = (() => {
  const KEY = "t2k-ring", $ = (s) => document.querySelector(s);      // { on, minutes, who: [names], or not there: you, sent: what the Pi has }
  const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const keep = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...x })); } catch {} };
  const minutes = () => Math.min(60, Math.max(1, Math.round(Number(kept().minutes)) || 10));
  let hooks = null, busy = null;                                // { pi: its address, votes() -> { year, whole, come(place), song(place), of: name -> [places], lists: [{ title, names }] }, over() }
  const can = () => "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
  async function ask(path, body) {
    const r = await fetch(hooks.pi + path, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout?.(20000) });
    return r.json();
  }
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const phone = async () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("no service worker")), 6000))]);
  const address = async () => (await phone()).pushManager.getSubscription();
  const NAMES = "friends2000-ring", me = () => localStorage.getItem("t2k-me");
  // Who you chose, and what they voted for: { names, songs: [places], by: { place: [names] }, left: [places still to come] }
  function chosen(v) {
    const names = (kept().who || [me()]).filter((n) => v.of.has(n)).sort((a, b) => (b === me()) - (a === me())), by = {};
    for (const n of names) for (const p of v.of.get(n)) (by[p] ||= []).push(n === me() ? "you" : n);
    const songs = Object.keys(by).map(Number).sort((a, b) => b - a);
    return { names, songs, by, left: songs.filter(v.come) };
  }
  const leave = async (by) => (await caches.open(NAMES)).put("ring", new Response(JSON.stringify(by)));
  async function tell(sub, hello) {                             // the Pi: this phone, these songs, so many minutes
    const v = await hooks.votes(), { songs, by } = chosen(v);
    if (!v.whole && !hello) return true;                        // a list couldn't be opened just now: leave it as it was
    await leave(by);
    const what = { songs, minutes: minutes(), year: v.year }, sent = `${sub.endpoint}|${JSON.stringify(what)}`;
    if (!hello && kept().sent === sent) return true;
    const r = await ask("on", { endpoint: sub.endpoint, ...what, hello });
    if (r.ok) keep({ sent });
    return Boolean(r.ok);
  }
  const NOT = "Notifications can't be turned on right now. Try again later.";
  async function allowed() {                                    // gives what's wrong, or ""
    if (!can()) return /iPhone|iPad/.test(navigator.userAgent) ? "On an iPhone this only works in the app: put Friends2000 on your home screen first." : "This browser can't show notifications.";
    if ((await Notification.requestPermission()) !== "granted") return "Your phone blocks notifications of this app. Allow them in the settings of the app or browser.";
    return "";
  }
  async function on() {                                         // the same
    const no = await allowed();
    if (no) return no;
    try {
      const { key } = await ask("key");
      if (!key) return NOT;
      const reg = await phone(), old = await reg.pushManager.getSubscription(), had = old?.options.applicationServerKey, want = bytes(key);
      const same = had && String(new Uint8Array(had)) === String(want);
      if (old && !same) await old.unsubscribe();
      const sub = same ? old : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
      if (!(await tell(sub, true))) return NOT;
      keep({ on: true });
      return "";
    } catch (e) { console.warn("Notifications: " + e.message); return NOT; }
  }
  async function off() {
    keep({ on: false, sent: "" });
    caches.delete(NAMES).catch(() => {});
    try {
      const sub = can() && (await address());
      if (sub) { await ask("off", { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }      // without the address nothing arrives, even if the Pi didn't hear it
    } catch {}
  }
  // Another name, other votes or other minutes: the Pi hears it. Also when the page opens.
  async function sync() {
    if (!hooks || !kept().on || hooks.over() || !can()) return;
    if (Notification.permission !== "granted") return keep({ on: false, sent: "" });
    try { const sub = await address(); sub ? await tell(sub) : keep({ on: false, sent: "" }); } catch {}
  }
  async function example() {                                    // the next one that's coming, as you'd see it
    const no = await allowed();
    if (no) return no;
    try {
      const v = await hooks.votes(), { songs, by, left } = chosen(v), p = left[0] || songs[0] || 1, s = v.song(p);
      (await phone()).active.postMessage({ show: [{ place: p, title: s.t, artist: s.a, minutes: minutes() }], by });
      return "";
    } catch (e) { console.warn("Notifications: " + e.message); return "The example can't be shown right now."; }
  }
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), some = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  let v = null, late = 0;
  async function draw(fresh = true) {
    $("#ringing").hidden = hooks.over();
    const box = $("#ring");
    box.checked = Boolean(kept().on); $("#ringMin").value = minutes();
    if (fresh) v = await hooks.votes();
    const { names, left } = chosen(v), n = names.length, whose = n > 1 ? `${n} people` : names[0];
    box.disabled = !kept().on && !left.length;
    $("#ringText").textContent = !n ? "Choose whose votes below" : left.length ? `${n > 1 ? some(left.length, "song", "songs") : some(left.length, "vote", "votes")} of ${whose} to come` : `All votes of ${whose} have been on`;
    $("#ringList").innerHTML = v.lists.filter((l) => l.names.length).map((l, i) => `<div class="whos"><header>${esc(l.title)}<button type="button" data-all="${i}">${l.names.every((x) => names.includes(x)) ? "Nobody" : "Everybody"}</button></header><div>${l.names.map((x) =>
      `<button type="button" data-who="${esc(x)}" aria-pressed="${names.includes(x)}">${esc(x)}<small>${v.of.get(x).filter(v.come).length}</small></button>`).join("")}</div></div>`).join("");
  }
  function pick(e) {                                            // a name, or a whole list on or off
    const b = e.target.closest("[data-who], [data-all]");
    if (!b) return;
    const now = new Set(chosen(v).names), l = b.dataset.all !== undefined && v.lists.filter((x) => x.names.length)[b.dataset.all].names, on = l ? !l.every((x) => now.has(x)) : !now.has(b.dataset.who);
    for (const x of l || [b.dataset.who]) on ? now.add(x) : now.delete(x);
    const same = now.size === 1 && now.has(me());
    keep({ who: same ? undefined : [...now] });                 // only you: then it goes along when you pick another name in Wrapped
    const at = b.dataset.all !== undefined ? `[data-all="${b.dataset.all}"]` : `[data-who="${CSS.escape(b.dataset.who)}"]`;
    draw(false).then(() => $(`#ringList ${at}`)?.focus({ preventScroll: true }));
    clearTimeout(late); late = setTimeout(sync, 1000);          // the Pi hears it when you're done tapping
  }
  function start(h) {
    hooks = h;
    $("#ringList").addEventListener("click", pick);
    $("#ringTry").addEventListener("click", async () => { const wrong = await example(); $("#ringMsg").textContent = wrong; });
    $("#gear").addEventListener("click", () => { draw(); $("#ringMsg").textContent = ""; });
    $("#ring").addEventListener("change", async (e) => {
      const box = e.target, msg = $("#ringMsg"), want = box.checked;
      if (busy) return (box.checked = !want);
      busy = true; msg.textContent = want ? "One moment…" : ""; msg.classList.add("calm");
      const wrong = want ? await on() : await off();
      busy = null; box.checked = want && !wrong;
      msg.textContent = wrong || ""; msg.classList.remove("calm");
      draw();
    });
    $("#ringMin").addEventListener("change", (e) => { keep({ minutes: Number(e.target.value) || 10 }); e.target.value = minutes(); sync(); });
    draw(); sync();
  }
  return { start, sync };
})();
