// Radio 2 in the app (the headphones next to Live), and what you hear of it to your own Last.fm (Settings), if you connect that.
// The sound is NPO's public stream, straight from them. Here we know for certain that it plays: a song counts as heard for as long as the
// player really moved on while that song was on air. Which song that is comes from the Raspberry Pi (pi/radio2.py), never from our estimate.
// Last.fm wants a secret with every message; that's only on the Pi, which signs and passes on. The key to your profile (sk) is only on
// this device (t2k-fm); the Pi keeps nothing of it.
window.T2kRadio = (() => {
  const STREAM = "https://icecast.omroep.nl/radio2-bb-mp3", KEY = "t2k-fm", WAIT = "t2k-fm-wait", $ = (s) => document.querySelector(s);
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch {} };
  let hooks = null;                                             // { pi: its address, clock(), over(), poll(): ask the Pi now, draw(), say() }

  // ---------------------------------------------------------------- the player
  let a = null, wanted = false, tries = 0, again = 0, since = 0;      // since: when something else paused it
  const on = () => wanted;
  function tune() {                                             // always from now: a live stream goes on without you
    clearTimeout(again); at = 0; seen = hooks.clock();
    a.src = STREAM;
    a.play().catch((e) => { if (wanted && e.name === "NotAllowedError") { stop(); hooks.say("Radio 2", "Tap the headphones once more."); } });
  }
  function make() {
    a = new Audio(); a.preload = "none";
    a.addEventListener("playing", () => { tries = 0; since = 0; draw(); });
    a.addEventListener("timeupdate", tick);
    for (const what of ["error", "ended"]) a.addEventListener(what, () => {      // the connection broke, as when you leave the Wi-Fi
      if (!wanted) return;
      if (++tries > 8) { stop(); return hooks.say("Radio 2", "The stream doesn't answer. Try again in a moment."); }
      clearTimeout(again); again = setTimeout(tune, Math.min(15000, 1000 * 2 ** (tries - 1))); draw();
    });
    a.addEventListener("pause", () => { if (wanted && !a.ended && !a.error) { wanted = false; since = Date.now(); clearTimeout(again); state(); draw(); } });      // a call, or another app
    a.addEventListener("play", () => { if (wanted || !since) return; const long = Date.now() - since; wanted = true; since = 0; if (long > 5000) tune(); state(); draw(); });      // and the phone goes on by itself
    const m = navigator.mediaSession;
    for (const [what, f] of [["play", play], ["pause", stop], ["stop", stop]]) try { m?.setActionHandler(what, f); } catch {}
  }
  function play() {
    if (wanted) return;
    if (!a) make();
    T2kEmbed.stop(); T2kLink.quiet();                           // one thing at a time
    wanted = true; tries = since = 0;
    tune(); state(); draw(); hooks.poll();
  }
  function stop() {
    if (!wanted && !since) return;
    tick(); wanted = false; since = 0; clearTimeout(again);
    a.pause(); a.removeAttribute("src"); a.load();              // or it goes on fetching
    state(); draw();
  }
  function state() {                                            // the buttons and the song on the lock screen
    const m = navigator.mediaSession;
    if (!m || !window.MediaMetadata || (!wanted && !a)) return;
    m.playbackState = wanted ? "playing" : "paused";
    if (wanted) m.metadata = new MediaMetadata({ title: cur?.title || "NPO Radio 2", artist: cur?.artist || "Top 2000", album: cur ? "Top 2000 · NPO Radio 2" : "", artwork: [{ src: new URL("icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }] });
  }
  function draw() {
    const b = $("#tune"), what = wanted ? "Stop Radio 2" : "Listen to Radio 2";
    b.setAttribute("aria-pressed", wanted); b.setAttribute("aria-label", what); b.title = what;
    b.classList.toggle("wait", wanted && (!a || a.readyState < 3));
    hooks.draw();
  }

  // ---------------------------------------------------------------- what you heard
  let cur = null, at = 0, seen = 0, spans = [], told = 0;       // cur: { title, artist, from, long } on air; spans: [from, to] in ms that there was sound; told: the song Last.fm knows is on
  function tick() {
    if (!a || !wanted) return;
    const now = hooks.clock(), c = a.currentTime, went = Math.min(c - at, (now - seen) / 1000 + 1);
    if (went < .2) { if (c < at) at = c; return; }
    const last = spans.at(-1), begin = now - went * 1000;
    if (last && begin - last[1] < 2500) last[1] = now; else spans.push([begin, now]);
    at = c; seen = now; spans = spans.filter((s) => s[1] > now - 36e5);
    count();
  }
  const heard = (s) => spans.reduce((n, [x, y]) => n + Math.max(0, Math.min(y, s.from + s.long * 1000 + 45000) - Math.max(x, s.from)), 0) / 1000;      // (the stream is some seconds behind)
  // Last.fm's own rule: half of the song, or four minutes; never one under half a minute.
  function count() {
    const fm = read(KEY);
    if (!cur || !fm?.sk) return;
    if (told !== cur.from && heard(cur) > 5) { told = cur.from; send("now", { sk: fm.sk, artist: cur.artist, track: cur.title, long: cur.long }).catch(() => {}); }
    if (cur.long > 30 && !(fm.done >= cur.from) && heard(cur) >= Math.min(240, cur.long / 2)) {
      write(KEY, { ...fm, done: cur.from, queue: [...(fm.queue || []), { artist: cur.artist, track: cur.title, long: cur.long, at: Math.floor(cur.from / 1000) }].slice(-200) });
      flush();
    }
  }
  function song(s) {                                            // from the Pi, every 20 seconds: the song on air, or null
    const other = s?.from !== cur?.from;
    cur = s;
    if (other && wanted) state();
    if (wanted) { tick(); count(); }
  }

  // ---------------------------------------------------------------- Last.fm
  async function send(what, body) {
    const r = await fetch(hooks.pi + "fm" + (what ? "/" + what : ""), { method: body ? "POST" : "GET", body: body && JSON.stringify(body), cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout?.(20000) });
    return r.json();
  }
  let busy = false, rest = 0;
  async function flush() {                                      // one by one; what doesn't arrive stays for later
    if (busy || Date.now() < rest) return;
    busy = true;
    try {
      for (let fm; (fm = read(KEY))?.sk && fm.queue?.length; ) {
        const x = fm.queue[0], r = await send("scrobble", { sk: fm.sk, ...x }), now = read(KEY);
        if (now?.sk !== fm.sk) continue;                        // disconnected in the meantime
        if (r.gone) { write(KEY, { name: fm.name, gone: true }); break; }      // you took our access away on Last.fm
        if (!r.ok && r.again !== false) throw new Error("later");
        write(KEY, { ...now, queue: now.queue.filter((q) => q.at !== x.at), ...(r.ok && { sent: (now.sent || 0) + 1, last: `${x.track} · ${x.artist}` }) });
        show();
      }
    } catch { rest = Date.now() + 6e4; } finally { busy = false; }
  }
  let key = "";
  function show(msg) {
    const fm = read(KEY), linked = Boolean(fm?.sk), wait = fm?.queue?.length;
    $("#fm").hidden = !(linked || (key && !hooks.over()));
    $("#fmText").textContent = linked ? `Connected as ${fm.name}. ${fm.sent ? `${fm.sent} ${fm.sent === 1 ? "song" : "songs"} scrobbled, the last one: ${fm.last}` : "Songs you hear here with the headphones button go to your profile."}${wait ? ` (${wait} on the way)` : ""}`
      : fm?.gone ? "Last.fm doesn't let this app in anymore. Connect again." : "Scrobble the Top 2000 songs you hear here, with the headphones button.";
    $("#fmOn").hidden = linked; $("#fmOff").hidden = !linked;
    if (msg !== undefined) $("#fmMsg").textContent = msg;
  }
  async function ready() { try { if (!key) key = (await send("")).key || ""; } catch {} show(); }
  // Back from Last.fm with ?token=. Only if this device asked for it, a moment ago. The address is put right before t2klist.js reads it.
  const back = (() => {
    const token = new URLSearchParams(location.search).get("token"), w = read(WAIT);
    if (!token || !w) return null;
    write(WAIT, null);
    history.replaceState(null, "", location.pathname + (w.view || ""));
    return Date.now() - w.at < 36e5 ? token : null;
  })();
  async function finish() {
    if (!back) return;
    try {
      const r = await send("link", { token: back });
      if (!r.sk) throw new Error();
      write(KEY, { sk: r.sk, name: r.name, sent: 0, queue: [] });
      show(); hooks.say("Last.fm is connected", "Listen with the headphones button and your songs are scrobbled.");
    } catch { hooks.say("Last.fm", "Connecting didn't work. Try again in Settings."); }
  }
  function start(h) {
    hooks = h;
    $("#tune").addEventListener("click", () => (wanted ? stop() : play()));
    $("#gear").addEventListener("click", () => { show(""); ready(); });
    $("#fmOn").addEventListener("click", () => {
      write(WAIT, { at: Date.now(), view: location.search });
      go("https://www.last.fm/api/auth/?" + new URLSearchParams({ api_key: key, cb: location.origin + location.pathname.replace(/[^/]*$/, "") }));
    });
    $("#fmOff").addEventListener("click", () => { write(KEY, null); told = 0; show(""); ready(); });
    setInterval(() => { tick(); if (read(KEY)?.queue?.length) flush(); }, 5000);
    finish();
  }
  let go = (url) => (location.href = url);
  return { start, song, on, stop, test: (f) => (go = f) };      // test: for tools/smoke.js, which can't leave the page
})();
