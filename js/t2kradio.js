// Radio 2 in the app (the headphones next to Live), and what you hear of it to your own Last.fm (Settings), if you connect that.
// The sound is NPO's public stream, straight from them. Here we know for certain that it plays: a song counts as heard for as long as the
// player really moved on while that song was on air. Which songs were on comes from Radio 2, by the Raspberry Pi (pi/radio2.py), never from our estimate alone.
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
    tick(); wanted = false; since = 0; clearTimeout(again); if (read(KEY)?.sk) write(SPANS, spans);
    a.pause(); a.removeAttribute("src"); a.load();              // or it goes on fetching
    state(); draw();
  }
  function state() {                                            // the buttons and the song on the lock screen
    const m = navigator.mediaSession;
    if (!m || !window.MediaMetadata || (!wanted && !a)) return;
    m.playbackState = wanted ? "playing" : "paused";
    bar();
    const { place, moved, by = [] } = cur?.about || {}, more = by.length > 3 ? [...by.slice(0, 2), `${by.length - 2} others`] : by;      // the place first: a long title is cut off
    if (wanted && cur?.card) return void (m.metadata = new MediaMetadata({ title: cur.card.title, artist: cur.card.artist, album: "", artwork: [{ src: cur.card.src, sizes: "1000x1000", type: "image/jpeg" }] }));      // on trial (js/t2kcard.js)
    if (wanted) m.metadata = new MediaMetadata({ title: cur ? `${place ? `#${place}${moved ? ` ${moved}` : ""} · ` : ""}${cur.title}` : "NPO Radio 2", artist: cur ? [cur.artist, more.length && `♥ ${more.join(", ")}`].filter(Boolean).join(" · ") : "Top 2000", album: cur ? "Top 2000 · NPO Radio 2" : "", artwork: [cur?.cover ? { src: cur.cover, sizes: "500x500", type: "image/jpeg" } : { src: new URL("icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }] });
  }
  function bar() {                                              // how far the song is. Not known: nothing, as for any live stream
    const { from, to } = (wanted && cur?.about) || {}, long = (to - from) / 1000;
    try { navigator.mediaSession.setPositionState(long > 0 ? { duration: long, position: Math.max(0, Math.min(long, (hooks.clock() - from) / 1000)), playbackRate: 1 } : undefined); } catch {}
  }
  function draw() {
    const b = $("#tune"), what = wanted ? "Radio 2 is on: open the player" : "Listen to Radio 2";
    b.setAttribute("aria-pressed", wanted); b.setAttribute("aria-label", what); b.title = what;
    b.classList.toggle("wait", wanted && (!a || a.readyState < 3));
    hooks.draw();
  }

  // ---------------------------------------------------------------- what you heard
  const SPANS = "t2k-fm-heard";
  let cur = null, at = 0, seen = 0, told = "", plays = [], saved = 0;      // cur: { title, artist } on air; told: the one Last.fm knows is on; plays: what has been on (js/t2klist.js)
  let spans = read(SPANS) || [];                                // [from, to] in ms that there was sound, the past hour; kept, for songs we only hear about later
  function tick() {
    if (!a || !wanted) return;
    const now = hooks.clock(), c = a.currentTime, went = Math.min(c - at, (now - seen) / 1000 + 1);
    if (went < .2) { if (c < at) at = c; return; }
    const last = spans.at(-1), begin = now - went * 1000;
    if (last && begin - last[1] < 2500) last[1] = now; else spans.push([begin, now]);
    at = c; seen = now; spans = spans.filter((s) => s[1] > now - 36e5);
    if (read(KEY)?.sk && Math.abs(now - saved) > 10000) { saved = now; write(SPANS, spans); }
    count();
  }
  const heard = (s) => spans.reduce((n, [x, y]) => n + Math.max(0, Math.min(y, s.to) - Math.max(x, s.from)), 0) / 1000;
  // Last.fm's own rule: half of the song, or four minutes; never one under half a minute. Radio 2's page can be late: then a song counts later,
  // with the time it was on. In one edition a song is on once, so it counts once.
  function count() {
    const fm = read(KEY);
    if (!fm?.sk) return;
    const name = (s) => `${s.artist}|${s.title}`;
    if (wanted && cur && told !== name(cur)) { told = name(cur); send("now", { sk: fm.sk, artist: cur.artist, track: cur.title, long: 240 }).catch(() => {}); }
    const done = Array.isArray(fm.done) ? fm.done : [], more = plays.filter((s) => s.long > 30 && s.from > (fm.since || 0) && !done.includes(name(s)) && heard(s) >= Math.min(240, s.long / 2));
    if (!more.length) return;
    write(KEY, { ...fm, done: [...done, ...more.map(name)].slice(-60), queue: [...(fm.queue || []), ...more.map((s) => ({ artist: s.artist, track: s.title, long: s.long, at: Math.floor(s.from / 1000) }))].slice(-200) });
    flush();
  }
  function song(s, about) {                                     // on air now, or null: for the lock screen, and "listening now" on Last.fm. about: js/t2klist.js
    if (s?.id === cur?.id) {
      if (!cur) return;
      const old = cur.about; cur.about = about;
      if (wanted && String(old?.by) !== String(about?.by)) { state(); paint(cur); } else if (wanted && !(Math.abs(old?.from - about?.from) < 3000 && Math.abs(old?.to - about?.to) < 3000) && (old?.from || about?.from)) bar();
      return;
    }
    cur = s && { id: s.id, title: s.t, artist: s.a, about };
    if (wanted) state();
    const mine = cur;
    if (s && a) T2kMini.cover({ song: s, pos: s.p.at(-1), year: Engine.t2k.data().years.at(-1) }).then((url) => { if (cur !== mine) return; if (url) { cur.cover = url; if (wanted) state(); } mine.s = s; paint(mine); });
  }
  async function paint(mine) {                                  // the picture with the graph, if that's on (js/t2kcard.js)
    if (!mine.s || !T2kCard.kind()) return;
    const card = await T2kCard.make({ t: mine.s.t, a: mine.s.a, y: mine.s.y, p: mine.s.p }, Engine.t2k.data().years, mine.cover, mine.about?.by || []);
    if (card && cur === mine) { mine.card = card; if (wanted) state(); }
  }
  function heardOf(list) { plays = list; tick(); count(); }     // from the Pi, every 20 seconds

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
    T2kLink.connections();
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
      write(KEY, { sk: r.sk, name: r.name, sent: 0, queue: [], since: hooks.clock() - 6e5 });      // from now on, and the song you were hearing
      show(); hooks.say("Last.fm is connected", "Listen with the headphones button and your songs are scrobbled.");
    } catch { hooks.say("Last.fm", "Connecting didn't work. Try again in Settings."); }
  }
  function start(h) {
    hooks = h;
    $("#gear").addEventListener("click", () => { show(""); ready(); });
    $("#fmOn").addEventListener("click", () => {
      write(WAIT, { at: Date.now(), view: location.search });
      go("https://www.last.fm/api/auth/?" + new URLSearchParams({ api_key: key, cb: location.origin + location.pathname.replace(/[^/]*$/, "") }));
    });
    $("#fmOff").addEventListener("click", () => { write(KEY, null); write(SPANS, null); told = ""; show(""); ready(); });
    setInterval(() => { tick(); if (read(KEY)?.queue?.length) flush(); }, 5000);
    finish();
  }
  let go = (url) => (location.href = url);
  return { start, song, heard: heardOf, on, play, stop, test: (f) => (go = f) };      // test: for tools/smoke.js, which can't leave the page
})();
