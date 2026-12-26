// The player of Radio 2: the headphones start it and open this card, with the song that's on. The arrow (or swiping down) makes it small again;
// the radio goes on. It's low, so the list goes on above it, also when a tap in the card leads there. Not on Wrapped. What it shows and where a tap leads comes from js/t2klist.js, the sound from js/t2kradio.js.
// The cover: Deezer's public address of the album, by place in the edition (data/top2000_covers.json, made with top2000-tools/covers.py),
// or else what Spotify gave for the song.
window.T2kMini = (() => {
  const $ = (s) => document.querySelector(s), box = () => $("#mini");
  const SPOTIFY = "M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.34c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.3c-.3.42-.84.6-1.26.3-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-1.02-.12-1.14-.6-.12-.48.12-1.02.6-1.14C9.6 9.9 15 10.56 18.72 12.84c.36.18.54.78.24 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.54.3.72 1.02.42 1.56-.3.42-1.02.6-1.56.3z";
  let hooks = null, covers = null, open = false, shown;          // shown: the id of the song in the card (undefined: nothing drawn yet)
  const load = () => (covers ||= fetch("data/top2000_covers.json").then((r) => (r.ok ? r.json() : {})).catch(() => { covers = null; return {}; }));
  async function cover(s) {                                      // its address, or null
    if (!s) return null;
    const hash = (await load())[s.year]?.[s.pos - 1];
    return hash ? `https://cdn-images.dzcdn.net/images/cover/${hash}/500x500-000000-80-0-0.jpg` : T2kLink.sleeve(s.song).catch(() => null);
  }
  async function art(s) {                                        // the new one fades in over the old one
    const url = await cover(s), at = $("#miniArt"), old = [...at.children], gone = () => old.forEach((x) => x.remove());
    if (shown !== s?.song.id) return;
    if (!url) return gone();
    const img = new Image();
    img.alt = ""; img.referrerPolicy = "no-referrer"; img.src = url;
    try { await img.decode(); } catch { return shown === s.song.id && gone(); }
    if (shown !== s.song.id) return;
    at.append(img); setTimeout(gone, 700);
  }
  function draw() {
    const s = hooks.song();                                      // { song, pos, year, change, html, plot(el, text) } or null: outside the Top 2000
    $("#miniPlace").textContent = s ? `#${s.pos.toLocaleString("en-GB")}` : "NPO Radio 2";
    if (shown !== (s?.song.id ?? null)) {
      shown = s?.song.id ?? null;
      $("#miniSong").innerHTML = s ? s.html : "<h2>NPO Radio 2</h2><p>The Top 2000 isn't on now.</p>";
      $("#miniChg").innerHTML = s?.change || "";
      if (s) s.plot($("#miniSong .plot"), $("#miniSong .reads"));
      const to = $("#miniSp");
      to.hidden = !s;
      if (s) { const id = shown; to.href = T2kLink.find(s.song); T2kLink.view(s.song).then((url) => { if (shown === id) to.href = url; }).catch(() => {}); }      // only shows it: the radio goes on
      art(s);
    }
    const like = $("#miniLike"), on = T2kRadio.on(), b = $("#miniPlay");
    like.hidden = !s; if (s) like.setAttribute("aria-pressed", hooks.liked(s.song));
    b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", on ? "Pause Radio 2" : "Listen to Radio 2"); b.title = b.getAttribute("aria-label");
  }
  // The bubble with the headphones is a drop that grows into the card: sideways first, then up, a little too far and back. Closing: the other way round,
  // and the headphones catch it. The card is cut to the drop's shape (clip-path), its shining edge (#miniRim) goes along.
  const spring = (t, k, w) => (t >= 1 ? 1 : 1 - Math.exp(-k * t) * (Math.cos(w * t) + (k / w) * Math.sin(w * t)));
  const ease = (t) => ((t = Math.max(0, Math.min(1, t))) < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
  let moving = [];
  function morph(yes, done) {
    moving.forEach((a) => a.cancel()); moving = [];
    const m = box(), rim = $("#miniRim"), c = m.getBoundingClientRect(), b = $("#tunes").getBoundingClientRect(), wide = b.width > 80;
    if (!m.animate || !b.width || !c.width || matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
    const away = [b.top - c.top, c.right - b.right, c.bottom - b.bottom, b.left - c.left], N = 36, cut = [], edge = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, x = yes ? spring(t, 7.5, 9) : 1 - ease((t - 0.14) / 0.86), y = yes ? spring(t * 1.08 - 0.08 > 0 ? t * 1.08 - 0.08 : 0, 6.5, 7) : 1 - ease(t / 0.84);
      const at = away.map((d, k) => `${Math.max(0, d * (1 - (k % 2 ? x : y))).toFixed(1)}px`).join(" "), round = `${(26 + 16 * Math.sin(Math.PI * Math.max(0, Math.min(1, y)))).toFixed(1)}px`;
      cut.push({ clipPath: `inset(${at} round ${round})`, scale: `${(1 + Math.max(0, x - 1) * 0.3).toFixed(4)} ${(1 + Math.max(0, y - 1) * 0.6).toFixed(4)}` });
      edge.push({ inset: at, borderRadius: round });
    }
    m.style.transformOrigin = `${b.left + b.width / 2 - c.left}px ${b.top + b.height / 2 - c.top}px`;
    rim.innerHTML = `<i>${wide ? $("#tunePause").innerHTML.replace("<svg", `<svg class="bars"`) + $("#tune .on").outerHTML : $("#tune .off").outerHTML}</i>`;
    const duration = yes ? 460 : 300, go = (el, frames, more) => { const a = el.animate(frames, { duration, fill: "both", ...more }); moving.push(a); return a; };
    const main = go(m, cut);
    go(rim, edge);
    go(rim, yes ? [{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1 }]);
    go(rim.firstChild, yes ? [{ opacity: 1 }, { opacity: 0, offset: 0.26 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0, offset: 0.62 }, { opacity: 1, offset: 0.92 }, { opacity: 1 }]);
    go($("#miniIn"), yes ? [{ opacity: 0, filter: "blur(10px)", translate: "0 14px" }, { opacity: 0, filter: "blur(10px)", translate: "0 14px", offset: 0.2, easing: "cubic-bezier(.2, .8, .3, 1)" }, { opacity: 1, filter: "blur(0)", translate: "0 0", offset: 0.75 }, { opacity: 1, filter: "blur(0)", translate: "0 0" }]
      : [{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(8px)", offset: 0.5 }, { opacity: 0, filter: "blur(8px)" }]);
    go($("#miniArt"), yes ? [{ scale: "1.35", easing: "cubic-bezier(.2, .8, .3, 1)" }, { scale: "1" }] : [{ scale: "1" }, { scale: "1.25" }]);
    main.onfinish = () => {
      moving.forEach((a) => a.cancel()); moving = []; rim.textContent = "";
      done();
      if (!yes) $("#tunes").animate([{ scale: "1.16 .9" }, { scale: ".95 1.07", offset: 0.35 }, { scale: "1.03 .98", offset: 0.65 }, { scale: "1 1" }], { duration: 300, easing: "ease-out" });
    };
  }
  function show(yes) {
    if (open === yes) return;
    open = yes;
    document.body.classList.toggle("tuned", yes);
    box().inert = !yes;
    if (yes) { box().hidden = false; shown = undefined; draw(); $("#miniIn").scrollTop = 0; $("#miniClose").focus({ preventScroll: true }); } else $("#tune").focus({ preventScroll: true });
    morph(yes, () => { box().hidden = !yes; });
  }
  function start(h) {
    hooks = h;
    $("#miniSp path").setAttribute("d", SPOTIFY);
    $("#tune").addEventListener("click", () => { T2kRadio.play(); show(true); });
    $("#tunePause").addEventListener("click", () => { T2kRadio.stop(); $("#tune").focus({ preventScroll: true }); });      // small again: the headphones
    $("#miniClose").addEventListener("click", () => show(false));
    $("#miniPlay").addEventListener("click", () => (T2kRadio.on() ? T2kRadio.stop() : T2kRadio.play()));
    $("#miniLike").addEventListener("click", () => { hooks.like(hooks.song().song); draw(); });
    $("#miniSong").addEventListener("click", (e) => {            // elsewhere in the app; the card stays
      const b = e.target.closest("[data-artist], [data-voter], [data-label], .to");
      if (!b) return;
      if (b.dataset.label) return hooks.label(b.dataset.label);
      b.dataset.artist ? hooks.artist(b.dataset.artist) : b.dataset.voter ? hooks.voter(b.dataset.voter) : hooks.go(hooks.song().song.id);
    });
    addEventListener("keydown", (e) => { if (open && e.key === "Escape" && !document.querySelector("dialog[open]")) show(false); });
    let from = null;                                             // swiping down, from the top of the card (not over the chart, that reads along)
    box().addEventListener("touchstart", (e) => { from = $("#miniIn").scrollTop < 2 && !e.target.closest(".plot") ? e.touches[0].clientY : null; }, { passive: true });
    box().addEventListener("touchend", (e) => { if (from !== null && e.changedTouches[0].clientY - from > 70) show(false); }, { passive: true });
    new ResizeObserver(() => document.body.style.setProperty("--mini", `${box().offsetHeight}px`)).observe(box());      // the page leaves this much room
    let w = innerWidth;
    addEventListener("resize", () => { if (open && innerWidth !== w) { shown = undefined; draw(); } w = innerWidth; });
  }
  return { start, cover, draw: () => open && draw() };
})();
