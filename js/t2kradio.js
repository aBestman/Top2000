// Radio 2 in the app (the player: js/t2kmini.js), and what you hear of it to your own Last.fm (Settings), if you connect that.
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
  let moved = 0, was = 0, lost = 0;                             // when the sound last went on, and where it was; lost: since when we're without
  const QUIET = 8000, GIVEUP = 15 * 60e3, BACK = 30 * 60e3;     // ms: silent for that long is a dead line (longer while it starts, and after every try); trying for that long; back in the app within that: it goes on
  const on = () => wanted, waiting = () => wanted && (!a || a.readyState < 3);
  function tune() {                                             // always from now: a live stream goes on without you
    clearTimeout(again); again = 0; at = was = 0; seen = hooks.clock(); moved = Date.now();
    a.src = STREAM;
    a.play().catch((e) => { if (wanted && e.name === "NotAllowedError") { stop(); hooks.say("Radio 2", "Tap play once more."); } });
  }
  // The line is gone, or silent. That happens a lot on a phone in a pocket (the Wi-Fi saves power, or it changes to mobile), and often without an
  // error: then it only waits. A page that's silent in the background is put to sleep, and then nothing brings it back. So something plays on in the
  // meantime that you can't hear, we try at once, and we don't give up soon.
  let hum = null;
  function bridge(yes) {
    if (!yes) return void (hum && !hum.paused && hum.pause());
    if (!hum) {
      const N = 80000, b = new Uint8Array(44 + N), v = new DataView(b.buffer), word = (at, t) => [...t].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));      // ten seconds: a short one doesn't count as playing
      word(0, "RIFF"); v.setUint32(4, 36 + N, true); word(8, "WAVEfmt "); [[16, 4], [1, 2], [1, 2], [4000, 4], [8000, 4], [2, 2], [16, 2]].reduce((at, [x, n]) => (n === 4 ? v.setUint32(at, x, true) : v.setUint16(at, x, true), at + n), 16); word(36, "data"); v.setUint32(40, N, true);
      for (let i = 0; i < N / 2; i++) v.setInt16(44 + 2 * i, 33 * Math.sin(i * Math.PI / 100), true);      // 20 Hz, 60 dB down
      hum = new Audio(URL.createObjectURL(new Blob([b], { type: "audio/wav" }))); hum.loop = true;
    }
    if (hum.paused) hum.play().catch(() => {});
  }
  function retry(why) {
    if (!wanted) return;
    lost ||= Date.now(); note(why); bridge(true);
    if (Date.now() - lost > GIVEUP) { stop("gave up"); return hooks.say("Radio 2", "The stream doesn't answer. Try again in a moment."); }
    clearTimeout(again); again = setTimeout(tune, tries ? Math.min(15000, 1000 * 2 ** (tries - 1)) : 0); tries++; draw();
  }
  function watch() {                                            // does it really go on?
    if (!wanted || !a || again) return;
    if (a.currentTime !== was) { was = a.currentTime; moved = Date.now(); return; }
    if (Date.now() - moved > Math.min(30000, (was ? QUIET : 1.5 * QUIET) * (1 + tries / 2))) retry("silent");
  }
  // What happened to the radio, on this device only: to find out why it stopped. Seen in Settings after opening the app once with ?log=on.
  const LOG = "t2k-radio-log", BEAT = "t2k-radio-beat", SHOWS = "t2k-radio-shows";
  function note(what) {
    const l = read(LOG) || [];
    l.push([Date.now(), what + (document.hidden ? " (in the background)" : "")]);
    write(LOG, l.slice(-60));
  }
  function log() {
    const l = read(LOG) || [], line = ([t, what]) => `${new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}  ${what}`;
    return l.slice().reverse().map(line).join("\n");
  }

  function make() {
    a = new Audio(); a.preload = "none";
    a.addEventListener("playing", () => { if (lost) note(`on again after ${Math.round((Date.now() - lost) / 1000)} s`); tries = lost = 0; since = 0; moved = Date.now(); bridge(false); draw(); });
    a.addEventListener("timeupdate", () => { watch(); tick(); });
    a.addEventListener("waiting", () => { if (wanted && was) bridge(true); });      // it ran dry
    a.addEventListener("seeking", () => { if (wanted) tune(); });      // somebody moved the bar of the phone's player: a live stream can't do that and falls silent, so tune in again
    for (const what of ["error", "ended"]) a.addEventListener(what, () => {      // the connection broke, as when you leave the Wi-Fi
      retry(what === "error" ? `connection lost (${a.error?.code ?? "?"})` : "connection ended");
    });
    a.addEventListener("pause", () => { if (wanted && !a.ended && !a.error) { note("paused by the phone"); wanted = false; since = Date.now(); clearTimeout(again); again = 0; bridge(false); state(); draw(); } });      // a call, or another app
    a.addEventListener("play", () => { if (wanted || !since) return; const long = Date.now() - since; note("the phone goes on"); wanted = true; since = 0; if (long > 5000) tune(); state(); draw(); });      // and the phone goes on by itself
    // Back in the app: what the phone paused goes on again, and a dead line is dialled at once.
    document.addEventListener("visibilitychange", () => {
      if (wanted || since) note(document.hidden ? "you left the app" : "you're back");
      if (document.hidden) return;
      if (since && Date.now() - since < BACK) { wanted = true; since = 0; tune(); state(); draw(); } else if (lost) { tries = 0; retry("back"); }
    });
    addEventListener("online", () => { if (wanted && (lost || a.readyState < 3)) { tries = 0; retry("online again"); } });
    for (const e of ["freeze", "resume"]) document.addEventListener(e, () => { if (wanted || since) note(e === "freeze" ? "put to sleep by the browser" : "woken up"); if (e === "resume") watch(); });
    const m = navigator.mediaSession;
    for (const [what, f] of [["play", play], ["pause", () => stop("your button")], ["stop", () => stop("your button")]]) try { m?.setActionHandler(what, f); } catch {}
  }
  function play() {
    if (wanted) return;
    if (!a) make();
    T2kEmbed.stop(); T2kLink.quiet();                           // one thing at a time
    wanted = true; tries = since = lost = 0;
    note("on"); tune(); state(); draw(); hooks.poll();
  }
  function stop(why) {
    if (!wanted && !since) return;
    note(typeof why === "string" ? `off: ${why}` : "off");
    tick(); wanted = false; since = lost = 0; clearTimeout(again); again = 0; bridge(false); if (read(KEY)?.sk) write(SPANS, spans);
    a.pause(); a.removeAttribute("src"); a.load();              // or it goes on fetching
    state(); draw();
  }
  function state() {                                            // the buttons and the song on the lock screen
    const m = navigator.mediaSession;
    if (!m || !window.MediaMetadata || (!wanted && !a)) return;
    m.playbackState = wanted ? "playing" : "paused";
    const { place, moved, by = [] } = cur?.about || {}, more = by.length > 3 ? [...by.slice(0, 2), `${by.length - 2} others`] : by;      // the place first: a long title is cut off
    if (wanted && cur?.card) return void (m.metadata = new MediaMetadata({ title: cur.card.title, artist: cur.card.artist, album: "", artwork: [{ src: cur.card.src, sizes: "1000x1000", type: "image/jpeg" }] }));      // on trial (js/t2kcard.js)
    if (wanted) m.metadata = new MediaMetadata({ title: cur ? `${place ? `#${place}${moved ? ` ${moved}` : ""} · ` : ""}${cur.title}` : "NPO Radio 2", artist: cur ? [cur.artist, more.length && `♥ ${more.join(", ")}`].filter(Boolean).join(" · ") : "Top 2000", album: cur ? "Top 2000 · NPO Radio 2" : "", artwork: [cur?.cover ? { src: cur.cover, sizes: "500x500", type: "image/jpeg" } : { src: new URL("icon-512.png", location.href).href, sizes: "512x512", type: "image/png" }] });
  }
  const draw = () => hooks.draw();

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
      if (wanted && String(old?.by) !== String(about?.by)) state();
      return;
    }
    cur = s && { id: s.id, title: s.t, artist: s.a, about };
    if (wanted) state();
    const mine = cur;
    if (s && a) T2kMini.cover({ song: s, pos: s.p.at(-1), year: Engine.t2k.data().years.at(-1) }).then((url) => { if (cur !== mine) return; if (url) { cur.cover = url; if (wanted) state(); } mine.s = s; paint(mine); });
  }
  async function paint(mine) {                                  // the picture with the graph, if that's on (js/t2kcard.js)
    if (!mine.s || !T2kCard.on()) return;
    const card = await T2kCard.make({ t: mine.s.t, a: mine.s.a, y: mine.s.y, p: mine.s.p }, Engine.t2k.data().years, mine.cover, mine.about);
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
    $("#fmText").textContent = linked ? `Connected as ${fm.name}. ${fm.sent ? `${fm.sent} ${fm.sent === 1 ? "song" : "songs"} scrobbled, the last one: ${fm.last}` : "The songs you hear on Radio 2 in this app go to your profile."}${wait ? ` (${wait} on the way)` : ""}`
      : fm?.gone ? "Last.fm doesn't let this app in anymore. Connect again." : "Scrobble the Top 2000 songs you hear on Radio 2 in this app.";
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
      show(); hooks.say("Last.fm is connected", "Play Radio 2 in this app and your songs are scrobbled.");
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
    // The last thing in the log was that it played, and now the page starts anew: the browser threw it away meanwhile.
    const beat = read(BEAT); if (beat) { write(BEAT, null); const l = read(LOG) || []; l.push([beat, "last sign of life: the page was closed or thrown away"]); write(LOG, l.slice(-60)); }
    const q = new URLSearchParams(location.search).get("log"); if (q) write(SHOWS, q === "on");
    $("#radioLog").hidden = !read(SHOWS);
    $("#radioLog").addEventListener("toggle", () => { $("#radioLog pre").textContent = log() || "Nothing yet."; });
    setInterval(() => { watch(); if (wanted) write(BEAT, Date.now()); else if (read(BEAT)) write(BEAT, null); tick(); if (read(KEY)?.queue?.length) flush(); }, 5000);
    finish();
  }
  let go = (url) => (location.href = url);
  return { start, song, heard: heardOf, on, waiting, play, stop, test: (f) => (go = f) };      // test: for tools/smoke.js, which can't leave the page
})();
