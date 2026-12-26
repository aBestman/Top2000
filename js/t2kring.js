// Notifications (Settings): a message on this phone some minutes before one of your songs is on Radio 2, also with the app closed.
// The Raspberry Pi (pi/radio2.py) knows what's on and sends them. It gets the address the browser gives for this phone, the places in the
// Top 2000 of your votes and the minutes; never a name. The message itself is empty: sw.js asks the Pi what it's about.
window.T2kRing = (() => {
  const KEY = "t2k-ring", $ = (s) => document.querySelector(s);      // { on, minutes, sent: what the Pi has }
  const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const keep = (x) => { try { localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...x })); } catch {} };
  const minutes = () => Math.min(60, Math.max(1, Math.round(Number(kept().minutes)) || 10));
  let hooks = null, busy = null;                                // { pi: its address, votes() -> { name, year, songs: [places], left } or null, over() }
  const can = () => "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
  async function ask(path, body) {
    const r = await fetch(hooks.pi + path, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout?.(20000) });
    return r.json();
  }
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const phone = async () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("no service worker")), 6000))]);
  const address = async () => (await phone()).pushManager.getSubscription();
  async function tell(sub, hello) {                             // the Pi: this phone, these songs, so many minutes
    const v = hooks.votes(), what = { songs: v?.songs || [], minutes: minutes(), year: v?.year }, sent = `${sub.endpoint}|${JSON.stringify(what)}`;
    if (!v || (!hello && kept().sent === sent)) return true;
    const r = await ask("on", { endpoint: sub.endpoint, ...what, hello });
    if (r.ok) keep({ sent });
    return Boolean(r.ok);
  }
  const NOT = "Notifications can't be turned on right now. Try again later.";
  async function on() {                                         // gives what went wrong, or ""
    if (!can()) return /iPhone|iPad/.test(navigator.userAgent) ? "On an iPhone this only works in the app: put Friends2000 on your home screen first." : "This browser can't show notifications.";
    if ((await Notification.requestPermission()) !== "granted") return "Your phone blocks notifications of this app. Allow them in the settings of the app or browser.";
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
  function draw() {
    const v = hooks.votes(), box = $("#ring");
    $("#ringing").hidden = hooks.over();
    box.checked = Boolean(kept().on);
    box.disabled = !kept().on && !v?.left;
    $("#ringMin").value = minutes();
    $("#ringText").textContent = !v ? "First pick your name in Wrapped" : v.left ? `${v.left} ${v.left === 1 ? "vote" : "votes"} of ${v.name} to come` : `All votes of ${v.name} have been on`;
  }
  function start(h) {
    hooks = h;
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
