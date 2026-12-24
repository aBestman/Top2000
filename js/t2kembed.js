// Music in Wrapped: each page puts its song in a player that nobody sees and it plays along by itself, if "Spotify speelt mee"
// (or "Muziek speelt mee") is on. For now that's Apple's clips (SPOTIFY = false): apple(), 30 seconds of each song, no login, for everybody
// whose list came with their addresses. The songs of the Wrapped you're looking at are fetched while the first page moves (ahead()) and
// kept in memory only: gone when you pick another name or year, leave Wrapped or close the page. Nothing is stored on the device.
// A list without those addresses still plays by Spotify. With SPOTIFY = true everything is as before; there are two players for that:
// - whole(): the Web Playback SDK, for who linked Spotify with Premium (and said yes to "streaming"). Whole songs, also on a
//   phone, and it has a volume: one song fades out, the next one fades in. (On an iPhone a page can't set the volume: no fade.)
// - clips(): the embedded player, for everybody else. No login needed, samples of 30 seconds and no volume. On a phone it never
//   plays more than that, whoever is signed in: Spotify decides so (isMobile in its code).
// If whole() can't (no Premium, not on the list, a browser without protected music) clips() takes over; how() says why.
// - The addresses of the songs come with the encrypted list, or are looked up with the link (T2kLink.look). A page whose song has
//   none: what plays goes on.
// - Unseen means opacity 0 and still on the screen: outside it, or with display: none, the browser lets clips() sleep and it
//   doesn't load the next song.
// - A browser gives no sound before you've touched the page once; until then it waits for that. If it still refuses clips() (the
//   touch has to be in the player itself), that shows up once, to be tapped, and disappears when it plays.
// - You can't see what plays, so it's quiet as soon as you leave Wrapped or the browser, and goes on when you're back.
// ?embed=1 on localhost: clips() even with Spotify linked.
window.T2kEmbed = (() => {
  const SPOTIFY = false;                                        // false: Apple's clips instead of the players of Spotify (which stay here, ready to go back to)
  const FIRST = "221/v4/1c/e6/56/1ce6567e-76dd-3ed7-9504-e705e410656e/mzaf_17519143145554883452";      // the clip of OPEN
  // What the whole country chose ("Nederland koos...") is often on nobody's list, so it hasn't got its clip from there. Once a year: the new
  // highest climber, faller and new one of the Top 2000 (previewUrl of itunes.apple.com/search).
  const CHOSEN = {
    "Marco Borsato|Zij": "221/v4/02/e8/83/02e8834d-afa4-3576-3c11-c228783ce1da/mzaf_14501557440906216744",
    "Suzan & Freek|Lichtje branden": "221/v4/85/16/f4/8516f41e-9db0-f05e-2b19-87921824562c/mzaf_17805505780539189908",
    "Queen|It's a Beautiful Day": "211/v4/bb/f4/52/bbf45264-ad1b-692c-6397-98a4bc8c58e2/mzaf_3311542360295017730",
    "Youp van 't Hek|Flappie": "125/v4/c5/73/b7/c573b7f0-7dee-7c0b-40dc-cb32b49f77e8/mzaf_12831465107737761273",
    "Sam Fender & Olivia Dean|Rein Me In": "221/v4/3d/26/22/3d262293-acae-a29a-cb4f-36e2e1562e66/mzaf_5775688282668792244",
    "René Karst|Atje voor de sfeer": "221/v4/dd/00/9a/dd009a51-405e-dc37-0d75-4d8d0aa55600/mzaf_8829653170574847491",
  };
  const OPEN = "spotify:track:3VTNVsTTu05dmTsVFrmGpK";          // the song of the calendar (OPEN in js/t2kyou.js), for everyone
  const forced = location.hostname === "localhost" && new URLSearchParams(location.search).has("embed");
  const INSTEAD = true;                                         // a trial: these players with Spotify linked too; false = then the Spotify app plays (T2kLink.along)
  const apple = () => !SPOTIFY && !forced && T2kLink.clipped();
  const on = () => forced || apple() || (T2kLink.linked() ? INSTEAD : T2kLink.came());      // the link still finds the songs and covers
  const REFUSED = 6000;                                         // ms without a sound: the browser wants a tap in the player
  const FROM = 45000;                                           // whole songs start here (ms), past the intro; the one of the calendar at the beginning
  const OUT = 450, IN = 1100;                                   // ms: fading
  let dock = null, player = null, making = null, kind = null;   // making: the promise of the player; kind: which of the two
  let turn = 0, loaded = null, timer = 0;
  let wanted = false, playing = false, resume = false;          // there should be music now; there is; it was cut off by leaving
  let last = null;                                              // the song that was put in the player
  let heard = false, asked = false;                             // there has been music; the player has shown itself
  let failed = "";                                              // why whole() can't: "premium", "guest", "browser", "again"
  const can = () => !forced && !failed && T2kLink.whole();
  const how = () => (apple() ? "apple" : can() ? "whole" : failed || (T2kLink.linked() ? "again" : "clips"));
  const script = (src, ready) => new Promise((done, no) => {
    window[ready] = done;
    const s = document.createElement("script");
    s.src = src; s.async = true; s.onerror = () => { s.remove(); no(new Error("browser")); };
    document.head.append(s);
  });
  function sounds(yes) {                                        // what the player says it does
    playing = yes;
    if (!yes) return;
    heard = true; clearTimeout(timer); if (dock) ask(false);
    if (!wanted || document.hidden) player?.pause();            // it only started after you left
  }

  // ---------------------------------------------------------------- Apple's clips
  const AT_ONCE = 3, WAIT = 500, READY = 3;                     // clips fetched at the same time; ms before it starts (you may be tapping past the names); how many are unpacked (10 MB each)
  const RISE = .9, LOUD = .75;                                  // s: fading in, while the one before fades out; and how loud: two at a time have to fit
  let blend = { rise: RISE, out: OUT, loud: 1 };                // how one goes over into the next: s, ms, part of LOUD
  const mix = ({ rise = RISE, out = OUT, loud = 1 } = {}) => { blend = { rise, out, loud }; };
  let ctx = null, plan = [], started = false, soon = 0, cut = new AbortController();      // plan: the clips of this Wrapped, in order
  // Whatever else is playing has to be quiet. Spotify linked: it's paused when the music starts (T2kLink.quiet). And on Android other apps only stop for a
  // real player, not for the sound we make here: so a player with nothing in it plays along, and the phone does the rest. If that one is stopped by
  // something else (a call, or you put Spotify on again), the clips stop too, until you touch the page.
  let still = null, ours = true, away = false, asks = false;    // ours: we stopped it ourselves; away: something else did; asks: Spotify has been told
  function alone(yes) {
    ours = !yes;
    if (!still && !navigator.audioSession) {                    // iPhone: arranged in wake()
      if (!yes) return;
      const N = 80000, b = new Uint8Array(44 + N).fill(128), v = new DataView(b.buffer), word = (at, t) => [...t].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));      // ten seconds: shorter ones don't count
      word(0, "RIFF"); v.setUint32(4, 36 + N, true); word(8, "WAVEfmt "); [[16, 4], [1, 2], [1, 2], [8000, 4], [8000, 4], [1, 2], [8, 2]].reduce((at, [x, n]) => (n === 4 ? v.setUint32(at, x, true) : v.setUint16(at, x, true), at + n), 16); word(36, "data"); v.setUint32(40, N, true);
      still = new Audio(URL.createObjectURL(new Blob([b], { type: "audio/wav" }))); still.loop = true;
      still.addEventListener("pause", () => { if (ours || !still.paused || !ctx) return; away = true; ctx.suspend(); });
      still.addEventListener("play", () => { if (away) { away = false; wake(); } });      // on again with the buttons of the phone
      if (navigator.mediaSession && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: "Wrapped", artist: "Friends2000" });
    }
    if (yes) { if (!asks && ctx?.state === "running") { asks = true; T2kLink.quiet(); } if (still?.paused) still.play().catch(() => {}); } else { asks = false; still?.pause(); }
  }
  // The drums, made here. drum(ms): a roll that grows for that long and then goes on softly (HOLD) until hit(): a beat and a cymbal. drum(0): stop.
  // What plays goes quiet for it.
  const HOLD = 7;                                               // s
  let roll = null, noise = null;
  const rush = () => { if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return noise; };
  const hiss = (out, at, type, hz, high, long) => { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = rush(); s.loop = true; f.type = type; f.frequency.value = hz; g.gain.setValueAtTime(high, at); g.gain.exponentialRampToValueAtTime(.0008, at + long); s.connect(f).connect(g).connect(out); s.start(at, Math.random()); s.stop(at + long); };
  const skin = (out, at, from, to, high, long) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + long * .7); g.gain.setValueAtTime(high, at); g.gain.exponentialRampToValueAtTime(.0008, at + long); o.connect(g).connect(out); o.start(at); o.stop(at + long); };
  const louder = (loud) => { const out = ctx.createGain(); out.gain.value = loud; out.connect(ctx.destination); return out; };
  function drum(ms, loud = .6) {
    if (roll) { const { out, timer } = roll; roll = null; clearInterval(timer); out.gain.setTargetAtTime(0, ctx.currentTime, .03); setTimeout(() => out.disconnect(), 400); player?.duck?.(false); }
    if (!ms) return;
    wake();
    const out = louder(loud), t0 = ctx.currentTime + .05, full = t0 + ms / 1000, end = full + HOLD; let t = t0, i = 0;
    const mine = (roll = { out, timer: setInterval(() => beats(), 150) });
    const beats = () => {                                       // left, right, left: a bit faster as it grows; half a second ahead at most
      if (roll !== mine) return;
      for (const till = Math.min(end, ctx.currentTime + .5); t < till; i++) {
        const k = Math.min(1, (t - t0) / (full - t0)), soft = t < full ? 1 : Math.max(.42, 1 - (t - full) * .8) * Math.min(1, (end - t) / 2), high = (.1 + .42 * k ** 1.6) * soft * (i % 2 ? .86 : 1);
        if (high > .002) { hiss(out, t, "bandpass", 1900 + 300 * (i % 2), high, .09); skin(out, t, 210, 160, high * .5, .07); }
        t += .062 - .018 * k;
      }
      if (t >= end) setTimeout(() => { if (roll === mine) drum(0); }, 600);
    };
    beats(); player?.duck?.(true);
  }
  function hit(loud = .6) {
    drum(0); wake();
    const out = louder(loud), at = ctx.currentTime + .02;
    hiss(out, at, "highpass", 5200, .5, 1.5); hiss(out, at, "bandpass", 1700, .7, .16); skin(out, at, 130, 46, .95, .38);
    player?.duck?.(true); setTimeout(() => { if (!roll) player?.duck?.(false); }, 700); setTimeout(() => out.disconnect(), 2000);
  }
  const packed = new Map(), open = new Map();                   // address -> promise of the clip as it came; and unpacked
  function wake() {                                             // the browser wants this in a touch, the first time
    if (!ctx) {
      if (navigator.audioSession) navigator.audioSession.type = "playback";      // iPhone: also with the ringer off, like any music
      ctx = new AudioContext();
      ctx.addEventListener("statechange", () => { if (kind === "apple" && player) { if (ctx.state === "running" && player.on()) alone(true); sounds(ctx.state === "running" && player.on()); } });
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return ctx;
  }
  function get(url) {
    if (!packed.has(url)) {
      const p = fetch(url, { signal: cut.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" }).then((r) => { if (!r.ok) throw new Error(`Apple ${r.status}`); return r.arrayBuffer(); });
      packed.set(url, p);
      p.catch(() => { if (packed.get(url) === p) packed.delete(url); });
    }
    return packed.get(url);
  }
  function unpack(url) {
    const p = open.get(url) || get(url).then((b) => ctx.decodeAudioData(b.slice(0)));
    open.delete(url); open.set(url, p);                         // the last one used at the end
    p.catch(() => { if (open.get(url) === p) open.delete(url); });
    while (open.size > READY) open.delete(open.keys().next().value);
    return p;
  }
  function empty() { clearTimeout(soon); cut.abort(); cut = new AbortController(); packed.clear(); open.clear(); started = false; }
  function ahead(songs) {                                       // the songs of the Wrapped on screen, in the order you'll hear them
    if (!apple()) return;
    const next = [...new Set(songs.map(clipOf).filter(Boolean))];
    if (next.join() === plan.join()) return;
    empty(); plan = next;
  }
  function fetchAll() {
    if (started || !plan.length) return;
    started = true; clearTimeout(soon);
    soon = setTimeout(() => {
      const todo = [...plan], mine = cut;
      const one = async () => { while (todo.length && mine === cut) await get(todo.shift()).catch(() => {}); };      // one that doesn't come: tried again at its page
      for (let i = 0; i < AT_ONCE; i++) one();
    }, WAIT);
  }
  const clipOf = (s) => (s.opens ? T2kLink.clipAt(FIRST) : T2kLink.clip(s) || T2kLink.clipAt(CHOSEN[`${s.a}|${s.t}`]));
  async function clipsOfApple(first) {
    let uri = first, now = null, run = 0;
    const end = (x, s) => { if (!x) return; const t = ctx.currentTime; x.gain.gain.cancelScheduledValues(t); x.gain.gain.setTargetAtTime(0, t, s / 4); x.src.stop(t + s * 1.5); };
    const rise = (x) => { const t = ctx.currentTime; x.gain.gain.cancelScheduledValues(t); x.gain.gain.setTargetAtTime(LOUD * blend.loud, t, blend.rise / 4); };
    return {
      on: () => Boolean(now),
      loadUri(u) { uri = u; },
      async play() {
        const mine = ++run, it = uri;
        let b;
        if (away) return;                                       // until you touch the page
        wake();
        try { b = await unpack(it); } catch (e) { if (mine === run) loaded = null; if (e.name !== "AbortError") console.warn(e.message); return; }      // offline, or Apple took it away: what plays goes on
        if (mine !== run || !wanted || document.hidden) return;
        end(now, blend.out / 1000);
        const src = ctx.createBufferSource(), gain = ctx.createGain();
        src.buffer = b; src.loop = true; gain.gain.value = 0;   // you may stay longer than 30 seconds
        src.connect(gain).connect(ctx.destination); src.start();
        now = { src, gain, uri: it }; rise(now); alone(true); sounds(ctx.state === "running");
        const next = plan[plan.indexOf(it) + 1];
        if (next && started) unpack(next).catch(() => {});
      },
      pause() { ++run; alone(false); if (!now) return; if (document.hidden) ctx.suspend(); else { end(now, OUT / 1000); now = null; } sounds(false); },
      resume() { if (away) return; if (now && now.uri === uri) { wake(); alone(true); rise(now); } else this.play(); },
      touch() { const back = away; away = false; wake(); if (now) alone(true); if (back && now?.uri !== uri) this.play(); },
      duck(yes) { if (now) now.gain.gain.setTargetAtTime(LOUD * blend.loud * (yes ? .16 : 1), ctx.currentTime, .12); },
      close() { ++run; alone(false); away = false; end(now, OUT / 1000); now = null; if (document.hidden) ctx?.suspend(); else setTimeout(() => { if (kind !== "apple") ctx?.suspend(); }, 1000); },
    };
  }

  // ---------------------------------------------------------------- Spotify's two players: { loadUri, play, pause, resume, close }
  async function clips(uri) {
    dock = document.createElement("div");
    dock.className = "dock"; dock.innerHTML = "<small>Tik op ▶ voor muziek</small><div></div>";
    document.body.append(dock);
    ask(false);
    const API = window.SpotifyIframeApi ||= await script("https://open.spotify.com/embed/iframe-api/v1", "onSpotifyIframeApiReady");
    return new Promise((done) => API.createController(dock.querySelector("div"), { uri, width: "100%", height: 80 }, (c) => {
      c.close = () => { c.destroy?.(); dock?.remove(); dock = null; };
      c.addListener("ready", () => done(c));
      c.addListener("playback_update", ({ data: d }) => { if (d.isPaused) sounds(false); else if (!d.isBuffering && d.position) sounds(true); else playing = true; });
    }));
  }
  async function whole(first) {
    if (!window.Spotify?.Player) await script("https://sdk.scdn.co/spotify-player.js", "onSpotifyWebPlaybackSDKReady");
    let uri = first, run = 0, level = 0, fading = 0, up = 0, started = false;
    const p = new Spotify.Player({ name: "Wrapped", volume: 0, getOAuthToken: (give) => T2kLink.key().then((k) => k && give(k)) });
    const fade = (to, ms) => new Promise((done) => {
      clearInterval(fading);
      const from = level, t0 = performance.now();
      if (from === to) return done();
      fading = setInterval(() => {
        const x = Math.min(1, (performance.now() - t0) / ms);
        level = from + (to - from) * x;
        p.setVolume(level * level).catch(() => {});             // squared: evenly for the ear
        if (x === 1) { clearInterval(fading); done(); }
      }, 50);
    });
    const rise = () => { clearTimeout(up); started = false; fade(1, IN); };
    const c = {
      loadUri(u) { uri = u; },
      async play() {
        const mine = ++run, it = uri, order = () => T2kLink.playIn(id, it, it === OPEN ? 0 : FROM);
        clearTimeout(up); started = false;
        try {
          if (playing) await fade(0, OUT); else { clearInterval(fading); level = 0; p.setVolume(0).catch(() => {}); }
          if (mine !== run) return;
          started = true;                                       // from now on: the first sound is the new song
          try { await order(); } catch (e) {
            if (e.message !== "closed" || mine !== run) throw e;
            await new Promise((r) => setTimeout(r, 900));       // Spotify doesn't know this player yet
            if (mine !== run) return;
            await order();
          }
          if (mine !== run) return void (wanted || p.pause());
          up = setTimeout(rise, 1500);                          // in case it doesn't say that it plays
        } catch (e) {
          if (mine !== run) return;
          if (["premium", "guest", "again"].includes(e.message)) giveUp(e.message); else console.warn(e);
        }
      },
      async pause() {
        const mine = ++run;
        clearTimeout(up); started = false;
        if (!document.hidden) await fade(0, OUT);               // in a hidden page the fading would take seconds
        if (mine === run) await p.pause().catch(() => {});
      },
      async resume() { ++run; await p.resume().catch(() => {}); rise(); },
      touch: () => p.activateElement?.()?.catch?.(() => {}),
      close() { ++run; clearTimeout(up); clearInterval(fading); p.disconnect(); },
    };
    let id = null;
    return new Promise((done, no) => {
      const wrong = (why) => () => { no(new Error(why)); if (player === c) giveUp(why); };
      p.addListener("ready", ({ device_id }) => { id = device_id; done(c); });
      p.addListener("initialization_error", wrong("browser"));
      p.addListener("authentication_error", wrong("again"));
      p.addListener("account_error", wrong("premium"));
      p.addListener("player_state_changed", (s) => {
        const yes = Boolean(s && !s.paused && !s.loading);
        if (yes && started) rise();
        sounds(yes);
      });
      p.connect().then((ok) => ok || no(new Error("browser")), () => no(new Error("browser")));
      setTimeout(() => no(new Error("browser")), 12000);
    }).catch((e) => { c.close(); throw e; });
  }

  // ---------------------------------------------------------------- which one, and what it has to do
  function make(uri) {
    const k = apple() ? "apple" : can() ? "whole" : "clips";
    if (making && kind !== k) drop();                           // linked, or unlinked, in the meantime
    if (making) return making;
    kind = k;
    const mine = (making = ({ apple: clipsOfApple, whole, clips })[k](uri).then((c) => { if (making !== mine) { c.close(); throw new Error("late"); } player = c; loaded = uri; return c; }, (e) => {
      if (making !== mine) throw e;
      if (k !== "whole") { drop(); throw e; }
      fail(e.message); drop();
      return make(uri);
    }));
    return mine;
  }
  function drop() { const c = player; player = making = kind = null; loaded = null; playing = false; clearTimeout(timer); c?.close(); if (dock) { dock.remove(); dock = null; } }
  function fail(why) { failed = why; dispatchEvent(new Event("t2k-how")); }      // js/t2kyou.js shows it at the names
  function giveUp(why) {                                        // whole() can't after all: the same song as a sample
    const uri = loaded;
    fail(why); drop();
    make(uri).then(() => go()).catch((e) => console.warn(e));
  }
  function ask(yes) { dock.classList.toggle("ask", yes); dock.inert = !yes; }      // the player in sight, or not
  const touched = () => navigator.userActivation?.hasBeenActive ?? true;
  function go(on) {                                             // on: where it was, not from the start
    if (!player || !wanted || document.hidden || !touched()) return;
    if (on) player.resume(); else player.play();
    clearTimeout(timer);
    if (dock && !asked) timer = setTimeout(() => { if (dock && wanted && !playing && !document.hidden) { asked = true; ask(true); } }, REFUSED);
  }
  // The page you're at: its song, or null (what plays goes on). plays: is the sound on?
  async function card(s, plays, soon) {                         // soon: at once, you asked for it
    const mine = ++turn;
    if (!plays()) return;
    if (dock) ask(false);
    if (apple()) fetchAll();
    if (!s) return void make(apple() ? T2kLink.clipAt(FIRST) : OPEN).catch((e) => console.warn(e));      // on the cover already, so that the calendar starts with music
    if (!soon) await new Promise((r) => setTimeout(r, 350));               // passing by: don't load it
    if (mine !== turn) return;
    try {
      const uri = apple() ? clipOf(s) : s.opens ? OPEN : await T2kLink.look(s);
      if (mine !== turn || !uri) return;
      await make(uri);
      if (mine !== turn || (uri === loaded && playing && wanted)) return;
      if (uri !== loaded) { loaded = uri; if (dock) playing = false; player.loadUri(uri); }
      wanted = true; last = s;
      go();
    } catch (e) { console.warn(e); }                            // no music, no fuss
  }
  function stop() {                                             // you left Wrapped, or turned the sound off
    turn++; clearTimeout(timer);
    if (dock) ask(false);
    if (wanted) player?.pause();
    wanted = resume = false;
    if (kind === "apple") { drop(); empty(); }                 // nothing is kept once you're gone
  }
  // The first touch, when a page was already waiting for it. Not after that: a song that's over stays over.
  for (const t of ["pointerup", "touchend", "keydown"]) addEventListener(t, () => { if (!heard || (kind === "apple" && wanted && ctx?.state !== "running")) player?.touch?.(); if (wanted && !heard) setTimeout(() => { if (!heard) go(); }); }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!wanted || !player) return;
    if (document.hidden) { resume = playing || !heard; clearTimeout(timer); player.pause(); } else if (resume) { resume = false; go(heard); }
  });
  const again = () => { failed = ""; drop(); };                 // try whole songs once more
  const now = () => ({ kind, playing, loaded, kept: packed.size, plan: plan.length });      // for tools/smoke.js
  const song = () => (wanted && playing ? last : null);         // what you hear now
  const ready = (s) => { const url = s && apple() && clipOf(s); if (url && ctx) unpack(url).catch(() => {}); };      // it will be asked for in a moment
  return { on, song, card, drum, hit, ready, mix, ahead, clip: (s) => clipOf(s), now, stop, how, again };
})();
