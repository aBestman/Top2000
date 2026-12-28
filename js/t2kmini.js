// The player of Radio 2: one thing in two shapes. In the Top 2000 it's a card, in the place of the song that's on. Scroll that away and it runs
// together into a bar above the tabs, as a drop does; scroll back and the bar pours itself out into the card. The bar is there once the radio is
// on, also on the friends' list and Stats; before that the card becomes the Live button, which leads back to it. Not on Wrapped. What it shows and where a tap leads comes from js/t2klist.js, the sound from js/t2kradio.js.
// The cover: Deezer's public address of the album, by place in the edition (data/top2000_covers.json, made with top2000-tools/covers.py),
// or else what Spotify gave for the song.
window.T2kMini = (() => {
  const $ = (s) => document.querySelector(s), box = $("#mini"), drop = $("#drop");
  const SPOTIFY = "M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.34c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.3c-.3.42-.84.6-1.26.3-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-1.02-.12-1.14-.6-.12-.48.12-1.02.6-1.14C9.6 9.9 15 10.56 18.72 12.84c.36.18.54.78.24 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.54.3.72 1.02.42 1.56-.3.42-1.02.6-1.56.3z";
  let hooks = null, covers = null, shown, html = null, plotted = false, drawn = null, leaving = false;      // shown: the id of the song (undefined: nothing drawn yet)
  const load = () => (covers ||= fetch("data/top2000_covers.json").then((r) => (r.ok ? r.json() : {})).catch(() => { covers = null; return {}; }));
  const COVER = (hash) => `https://cdn-images.dzcdn.net/images/cover/${hash}/500x500-000000-80-0-0.jpg`;
  async function cover(s) {                                      // its address, or null
    if (!s) return null;
    const hash = (await load())[s.year]?.[s.pos - 1];
    return hash ? COVER(hash) : T2kLink.sleeve(s.song).catch(() => null);
  }
  async function art(s, now) {                                   // the new one fades in over the old one; now: it's there at once, the drop brings it
    const url = await cover(s), all = [$("#miniArt"), $("#dropArt")], old = all.flatMap((x) => [...x.children]), gone = () => old.forEach((x) => x.remove());
    if (shown !== s?.song.id) return;
    if (!url) return gone();
    const img = new Image();
    img.alt = ""; img.referrerPolicy = "no-referrer"; img.src = url;
    try { await img.decode(); } catch { return shown === s.song.id && gone(); }
    if (shown !== s.song.id) return;
    for (const at of all) { const x = at === all[0] ? img : img.cloneNode(); at.append(x); if (!now || !climbing || at !== all[0]) x.animate({ opacity: [0, 1] }, 600); }
    if (now && climbing) all[0].replaceChildren(img); setTimeout(gone, 700);
    const next = (await load())[s.year]?.[s.pos - 2];             // the next one is ready by the time it's on
    if (next) { const x = new Image(); x.referrerPolicy = "no-referrer"; x.src = COVER(next); }
  }
  function draw() {
    if (!hooks) return;
    const s = hooks.song(), esc = (t) => { const x = document.createElement("i"); x.textContent = t; return x.innerHTML; };      // { song, pos, year, change, html, plot(el, text) } or null: outside the Top 2000
    const id = s?.song.id ?? null, now = s ? s.html + s.change : "", place = s && `#${s.pos.toLocaleString("en-GB")}`;
    if (shown !== id) {
      const next = s && shown && !frame && !still();      // the next song, while you see it
      if (next && bar) turn();
      shown = id;
      $("#miniPlace").textContent = place || "";
      $("#dropText").innerHTML = s ? `<b>${place}</b><span class="run"><span><strong>${esc(s.song.t)}</strong> – ${esc(s.song.a)}</span></span>` : "<strong>NPO Radio 2</strong>";
      const to = $("#miniSp");
      if (s) { to.href = T2kLink.find(s.song); T2kLink.view(s.song).then((url) => { if (shown === id) to.href = url; }).catch(() => {}); }      // only shows it: the radio goes on
      drawn = art(s, Boolean(next && seen && leaving)); leaving = false;
      if (!turning) roll();
    }
    if (html !== now) {                                          // also when the votes come in later
      html = now; plotted = false;
      $("#miniSong").innerHTML = s?.html || ""; $("#miniChg").innerHTML = $("#dropChg").innerHTML = s?.change || "";
    }
    if (s && !plotted && box.offsetWidth) plotted = s.plot($("#miniSong .plot"), $("#miniSong .reads"));
    if (s) $("#miniLike").setAttribute("aria-pressed", hooks.liked(s.song));
    const on = T2kRadio.on(), says = on ? "Pause Radio 2" : "Listen to Radio 2";
    for (const b of [$("#miniPlay"), $("#dropPlay")]) { b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", says); b.title = says; b.classList.toggle("wait", T2kRadio.waiting()); }
    $("#mini header").classList.toggle("radio-on", on);
  }
  // The next song in the bar: the line that's over holds on for a moment, then the new one, from above as in the list, pushes it out.
  let turning = null;
  function turn() {
    turning?.();
    const go = $("#dropGo"), text = $("#dropText"), old = document.createElement("span"), how = { duration: 760 / pace, fill: "both" };
    old.className = "past"; old.setAttribute("aria-hidden", "true"); old.innerHTML = text.innerHTML; go.append(old);
    const a = [old.animate([{ translate: "0" }, { translate: "0 7px", offset: 0.4, easing: "cubic-bezier(.5, 0, .9, .5)" }, { translate: "0 58px", offset: 0.66 }, { translate: "0 58px" }], how),
      text.animate([{ translate: "0 -58px" }, { translate: "0 -50px", offset: 0.4, easing: "cubic-bezier(.5, 0, .75, .7)" }, { translate: "0 6px", offset: 0.7, easing: "ease-out" }, { translate: "0 -2px", offset: 0.86, easing: "ease-in-out" }, { translate: "0" }], how)];
    const end = turning = () => { turning = null; for (const x of a) x.cancel(); old.remove(); roll(); };
    a[1].onfinish = end;
  }

  // ---------------------------------------------------------------- the next song, in the list
  // Two drops that run together: the row of the next song and the card of the one that's over bulge towards each other, touch, and through the neck
  // between them the new one drinks the old one, slowly at first (it holds on), then all at once. What's left of the old one pinches off as its
  // row. Meanwhile the list scrolls the new card to the middle. The list itself is in its new state at once; this is a picture over it (.climb),
  // cut to one outline (outline()), and the rows below are moved back to where they were and slide to their place.
  // Call it before the change; what it gives does the rest after it. null: too far, or it can't.
  let climbing = null, touched = -1e4, pace = 1;                // pace: slower on DEV, to look at it
  // The upper drop from y0 to s - gap, the lower one from s + gap to y1, 2w wide around x. neck: half of how wide they're joined (0: apart, then
  // tip is how far each one bulges to the other); r: how far the corners at the seam reach down the sides.
  function outline(x, w, y0, y1, s, gap, neck, tip, r) {
    const n = (v) => v.toFixed(1), R = Math.min(22, (y1 - y0) / 2), deep = w - neck, cx = Math.min(22 + (r - 22) * 0.5, deep * 0.55), ru = Math.min(r, Math.max(4, (s - gap - y0) / 2)), rl = Math.min(r, Math.max(4, (y1 - s - gap) / 2));
    const edge = (k, dir) => {                                   // from the side to the middle, along the upper (dir -1) or lower (1) edge of the seam; k: 1 right, -1 left
      const y = s + dir * gap, a = [x + k * w, y + dir * (dir < 0 ? ru : rl)], b = [x + k * (w - cx), y];
      const end = neck ? [x + k * neck, s] : [x, y - dir * tip], c = neck ? [[x + k * (neck + (deep - cx) * 0.4), y], [x + k * neck, s + dir * gap * 0.75]] : [[x + k * w * 0.34, y], [x + k * w * 0.2, y - dir * tip]];
      return [a, [[x + k * w, y + dir * (dir < 0 ? ru : rl) * 0.4], [x + k * (w - cx * 0.4), y], b], [...c, end]];
    };
    const go = ([a, one, two]) => `L${a.map(n)}C${one.flat().map(n)}C${two.flat().map(n)}`, back = ([a, one, two]) => `C${[two[1], two[0], one[2]].flat().map(n)}C${[one[1], one[0], a].flat().map(n)}`;
    const top = `M${n(x - w)} ${n(y0 + R)}Q${n(x - w)} ${n(y0)} ${n(x - w + R)} ${n(y0)}L${n(x + w - R)} ${n(y0)}Q${n(x + w)} ${n(y0)} ${n(x + w)} ${n(y0 + R)}`;
    const foot = `L${n(x + w)} ${n(y1 - R)}Q${n(x + w)} ${n(y1)} ${n(x + w - R)} ${n(y1)}L${n(x - w + R)} ${n(y1)}Q${n(x - w)} ${n(y1)} ${n(x - w)} ${n(y1 - R)}`;
    if (neck) return top + go(edge(1, -1)) + back(edge(1, 1)) + foot + go(edge(-1, 1)) + back(edge(-1, -1)) + "Z";
    const low = edge(-1, 1);
    return `${top}${go(edge(1, -1))}${back(edge(-1, -1))}Z M${low[0].map(n)}${go(low).slice(go(low).indexOf("C"))}${back(edge(1, 1))}${foot}Z`;
  }
  function climb(was, to, middle) {
    climbing?.();
    const a = was.getBoundingClientRect(), b = to.getBoundingClientRect(), d = a.top - b.top, foot = innerHeight + 200;
    if (still() || frame || !seen || box.parentNode !== was || !(d > 0 && d - b.height < 160)) return null;
    const copy = (x) => { const c = x.cloneNode(true); c.inert = true; return c; }, make = (name, ...x) => { const e = document.createElement("div"); e.className = name; e.append(...x); return e; };
    const ghost = copy(to), old = copy(box.querySelector(".in")), art = copy($("#miniArt")), from = new Map(), paper = (x) => { const c = getComputedStyle(x).backgroundColor; return `linear-gradient(${c}, ${c}), #0d0d0f`; }, tint = paper(to);
    let past = false;
    for (const x of document.querySelectorAll("#songs .song, #songs h2:not(.song h2)")) {
      if (x === to) { past = true; continue; }
      if (!past) continue;
      const top = x.getBoundingClientRect().top;
      if (top > foot) break;
      from.set(x, top);
    }
    leaving = true;
    return () => {
      const text = copy(box.querySelector(".in")), art2 = make("art"), H = to.getBoundingClientRect().height, left = copy(was), h2 = was.getBoundingClientRect().height, W = b.width, S = a.height;
      const bed = make("bed"), upper = make("half", bed, make("full", art2), make("mini", text), ghost), lower = make("half"), bed2 = make("bed"), body = make("goo", make("full", art), make("mini", old), lower, upper), stage = make("climb", body);
      lower.append(bed2, left); bed.style.background = tint; bed2.style.background = paper(was);
      body.insertAdjacentHTML("beforeend", '<svg aria-hidden="true"><path class="sheen"/><path/></svg>');
      const lines = body.querySelectorAll(":scope > svg path");
      stage.setAttribute("aria-hidden", "true"); art2.style.opacity = text.style.opacity = left.style.opacity = bed2.style.opacity = 0;
      art.parentNode.style.height = `${S}px`; art2.parentNode.style.height = `${H}px`; Object.assign(ghost.style, { height: `${b.height}px`, width: `${W}px` }); Object.assign(left.style, { height: `${h2}px`, width: `${W}px` });
      document.body.append(stage); to.classList.add("climbs"); was.style.opacity = 0;
      scrollBy(0, to.getBoundingClientRect().top - b.top);       // the browser may have kept another row in its place
      const d2 = was.getBoundingClientRect().top - to.getBoundingClientRect().top, end0 = d + S, end1 = d2 + h2;      // where the lower one begins and ends, before and after
      const rest = [...from].filter(([x]) => x !== was).map(([x, top]) => ({ x, off: top - x.getBoundingClientRect().top }));
      for (const r of rest) r.x.style.willChange = "translate";
      const gap0 = (d - b.height) / 2, gap1 = (d2 - H) / 2, seam0 = b.height + gap0, seam1 = H + gap1, HOLD = 0.5, TOUCH = 0.52, flow = { p: 0, v: 0 }, roll = { p: 0, v: 0 }, neck = { p: 0, v: 0 };
      const spring = (e, to, k, z, dt) => { for (let i = 0; i < 6; i++) { e.v += (k * (to - e.p) - 2 * z * Math.sqrt(k) * e.v) * dt / 6; e.p += e.v * dt / 6; } };
      let t = 0, came = Infinity, last = 0, free = performance.now() - touched < 900, id = 0, off = 0;      // off: since when they're apart again
      const mid = middle(to), stop = () => { free = true; }, hands = ["pointerdown", "wheel", "keydown"], slide = (p) => { const far = to.getBoundingClientRect().top - mix(b.top, mid, p); if (!free && Math.abs(far) >= 0.5) scrollBy(0, far); };
      for (const e of hands) addEventListener(e, stop, { passive: true, capture: true });      // you scroll yourself
      const end = climbing = () => {
        climbing = null; cancelAnimationFrame(id); stage.remove(); to.classList.remove("climbs"); was.style.removeProperty("opacity");
        for (const r of rest) for (const k of ["translate", "will-change"]) r.x.style.removeProperty(k);
        for (const e of hands) removeEventListener(e, stop, { capture: true });
      };
      const paint = (now) => {
        if (!to.isConnected) return end();
        const dt = Math.max(0, Math.min(0.05, last ? (now - last) / 1000 : 0)); last = now; t += dt;
        const q = clip(t / HOLD), far = t - HOLD, ease = q * q * (3 - 2 * q), joined = q >= TOUCH && !off;
        if (far > 0) { spring(flow, 1, 105, 0.74, dt); spring(roll, 1, 70, 0.9, dt); }
        const u = flow.p, shut = clip((u - 0.62) / 0.3);          // how far the neck is closing again
        if (joined) {
          if (far <= 0) neck.p = 0.05 + 0.2 * ((q - TOUCH) / (1 - TOUCH)) ** 0.8;      // it holds on: a thin neck
          else spring(neck, shut < 0.15 ? 0.96 : 0, shut < 0.15 ? 150 : 330, 1, dt);
          if (shut > 0.5 && neck.p < 0.035) { off = t; neck.p = 0; }
        }
        const after = off ? t - off : 0, ring = off ? Math.exp(-7.5 * after) * Math.cos(19 * after) : 1;      // it springs back, and trembles
        const gap = (off ? mix(gap1, gap1 + 12, ring) : far > 0 ? mix(mix(gap0 + 10, 9, clip(u * 3)), gap1 + 12, shut) : gap0 + 10 * ease), tip = off ? gap * ring * 0.96 : gap * Math.min(1, (q / TOUCH) ** 2.2);
        const seam = mix(seam0, seam1, u) + (far > 0 ? 7 * (1 - clip(u * 4)) : 7 * ease), wide = W / 2 * (1 - 0.028 * (far > 0 ? 1 - clip(far * 5) : ease)) + (off ? -5 * Math.exp(-6 * after) * Math.sin(17 * after) : 0);
        const y0 = (far > 0 ? 4 * Math.exp(-9 * far) * Math.cos(15 * far) : 4 * ease), y1 = mix(end0, end1, u) + (off ? 5 * Math.exp(-7 * after) * Math.sin(18 * after) : 0), r = 22 + 34 * (joined ? clip(neck.p * 1.6) : 0);
        slide(roll.p);
        const c = to.getBoundingClientRect(), T = 30;             // T: room around it
        stage.style.clipPath = `inset(${Math.max(0, hooks.top()).toFixed(1)}px 0 0)`;      // under the heading of the hour, as the rows are
        const path = outline(W / 2, wide, y0 + T, Math.max(y1, seam + gap + 20) + T, seam + T, gap, joined ? Math.max(1, neck.p * wide) : 0, Math.max(-6, tip), r);
        Object.assign(body.style, { transform: `translate(${c.left}px, ${(c.top - T).toFixed(1)}px)`, width: `${W}px`, height: `${Math.max(end0, end1) + 2 * T + 20}px`, clipPath: `path("${path}")` });
        const wet = joined ? 1 : off ? Math.exp(-5 * after) : clip(q * 2);
        for (const l of lines) l.setAttribute("d", path);
        lines[0].style.opacity = wet; lines[1].style.strokeOpacity = mix(0.3, 0.55, wet);
        const soft = joined ? 46 * clip(neck.p * 2) : 0, on = clip((q - TOUCH) / 0.3);
        Object.assign(upper.style, { top: `${T}px`, height: `${seam + soft / 2}px`, maskImage: soft ? `linear-gradient(#000 calc(100% - ${soft.toFixed(0)}px), transparent)` : "none" });
        Object.assign(lower.style, { top: `${seam + T}px`, height: `${Math.max(end0, end1) + T}px` });
        art.parentNode.style.top = `${mix(end0, end1, u) - S + T}px`; old.style.translate = `0 ${(mix(end0, end1, u) - S + T).toFixed(1)}px`;
        left.style.transform = `translateY(${(mix(end0, end1, u) - h2 - seam).toFixed(1)}px)`;
        ghost.style.opacity = 1 - clip(on * 1.6); bed.style.background = on > 0.05 ? "#0a0a0b" : tint;
        art2.style.opacity = Math.min(on, clip((t - came) / 0.15)); text.style.opacity = clip((u - 0.3) / 0.35);
        old.style.opacity = 1 - clip((u - 0.04) / 0.3); bed2.style.opacity = clip((u - 0.66) / 0.24); left.style.opacity = clip((u - 0.78) / 0.2);
        for (const r of rest) r.x.style.translate = `0 ${(r.off * (1 - u)).toFixed(1)}px`;
        if (off && after > 0.42 && [flow, roll].every((e) => Math.abs(1 - e.p) < 0.004 && Math.abs(e.v) < 0.05)) { slide(1); return end(); }
        id = requestAnimationFrame(paint);
      };
      const cover = async () => { const x = $("#miniArt").lastElementChild?.cloneNode(); if (!x) return; x.decoding = "sync"; await x.decode().catch(() => {}); art2.replaceChildren(x); came = t; };
      Promise.resolve(drawn).then(cover);
      paint(performance.now());
    };
  }
  // A title and artist too long for the bar show their end once, and go back; the place stays where it is.
  let rolling = null;
  function roll() {
    rolling?.cancel(); rolling = null;
    const text = $("#dropText .run > span"), over = text ? text.offsetWidth - text.parentNode.clientWidth : 0;
    if (over < 8 || still()) return;
    const ms = 5200 + over * 44, a = 2200 / ms, b = 1 - 1500 / ms;
    rolling = text.animate([{ translate: "0" }, { translate: "0", offset: a, easing: "ease-in-out" }, { translate: `${-over}px`, offset: a + (b - a) * 0.62 }, { translate: `${-over}px`, offset: b, easing: "ease-in-out" }, { translate: "0" }], ms);
  }

  // ---------------------------------------------------------------- where it is
  // li: its row in the list; may: { live, on, page }: is Live for this list, is the radio on, does the bar go with this page; seen: the card is on
  // screen; bar: the bar is there; kept: the radio was on since you last saw the card, so after a pause the bar stays; red: small is the Live button; spot: where that is
  let waits = false, li = null, may = {}, seen = false, bar = false, kept = false, red = false, spot = null;
  const still = () => document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;
  function inView() {                                            // enough of it to be the player; it lets go later than it comes back, or it would flutter
    const part = li?.closest(".hour, .group")?.getBoundingClientRect(), hi = hooks.top(), lo = hooks.foot();
    if (!part?.width || part.bottom < hi || part.top > lo) return false;      // (without asking for the row itself the browser needn't lay out what's off screen)
    const r = li.getBoundingClientRect();
    return Math.min(r.bottom, lo) - Math.max(r.top, hi) > r.height * (seen ? 0.2 : 0.32);
  }
  // Not only scrolling moves the card: a song above it that opens or closes does too. So its row itself is watched, in steps of a hundredth.
  let asked = 0;
  const look = () => { asked ||= requestAnimationFrame(() => { asked = 0; check(); }); };
  const watch = new IntersectionObserver(look, { threshold: Array.from({ length: 101 }, (_, i) => i / 100) });
  function check(cut) {                                          // cut: no way from one to the other (another list, another tab)
    if (!hooks) return;
    const was = seen, had = bar;
    const live = $("#live");
    if (!frame && live.offsetWidth) spot = live.getBoundingClientRect();
    seen = inView(); kept = may.on || (kept && !seen); bar = Boolean(kept && may.page) && !seen;
    if (was !== seen) red = !(seen ? had : bar);
    live.hidden = !may.live || seen;
    document.body.classList.toggle("tuned", bar);
    box.inert = !seen;
    if (was === seen && had === bar && !cut) return;
    if (cut || still() || !li || (was === seen)) return rest(had);
    run();
  }
  function put(row, x) {                                         // from js/t2klist.js, every time something can have changed
    const cut = !li?.isConnected || !row;
    if (row !== li && climbing) climbing();
    if (row !== li) { watch.disconnect(); if (row) watch.observe(row); }
    li = row; may = x;
    if (row && box.parentNode !== row) { box.parentNode.classList.remove("hosts"); row.append(box); row.classList.add("hosts"); }
    if (!row) home();
    draw(); if (!waits) check(cut);
  }
  function home() { climbing?.(); if (box.parentNode !== $("#miniHome")) { box.parentNode.classList.remove("hosts"); $("#miniHome").append(box); } }

  // ---------------------------------------------------------------- the drop
  // Its top, its bottom and its sides are three springs between the bar (0) and the card (1). The end that's nearest to where it goes leads, the
  // other one is pulled along: that makes it long and thin on the way, and a little too big when it lands. It can turn round halfway.
  const edge = { top: { p: 1, v: 0 }, bottom: { p: 1, v: 0 }, side: { p: 1, v: 0 } };
  // The shape itself, on a sheet as big as the screen that never changes size (.ink): x0, y0 its corner, r its rounding, wet how much light there is on it.
  const sheet = $("#dropInk"), pen = sheet.getContext("2d");
  let sharp = 0, was = [0, 0, 0, 0], cover0 = null, dark = null;      // sharp: pixels per point (2.5 is plenty for what moves, and a third less work than 3); was: what was drawn last, only that is wiped; dark: the cover as it's in the bar, made once per song
  function lay() {                                               // the size of the screen; only then does the browser make a new sheet
    sharp = Math.min(2.5, devicePixelRatio);
    const w = Math.round(sheet.clientWidth * sharp), h = Math.round(sheet.clientHeight * sharp);
    if (w && (sheet.width !== w || sheet.height !== h)) { sheet.width = w; sheet.height = h; }
  }
  function sleeve(w, h) {
    const img = $("#dropArt").lastElementChild;
    if (!img?.naturalWidth) return null;
    if (cover0 !== img || dark.w !== w || dark.h !== h) {
      const c = document.createElement("canvas"), p = c.getContext("2d"), W = c.width = Math.round(w * 2), H = c.height = Math.round(h * 2), k = Math.max(W / img.naturalWidth, H / img.naturalHeight), g = p.createLinearGradient(0, 0, W, 0);
      p.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
      g.addColorStop(0, "rgba(10, 10, 11, .84)"); g.addColorStop(1, "rgba(10, 10, 11, .72)"); p.fillStyle = g; p.fillRect(0, 0, W, H);
      cover0 = img; dark = { c, w, h };
    }
    return dark.c;
  }
  function ink(x0, y0, w, h, r, wet, art, W, H) {               // art: how much of the cover (W by H, around the middle) you see
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(...was);
    was = [Math.floor((x0 - 2) * sharp), Math.floor((y0 - 2) * sharp), Math.ceil((w + 4) * sharp) + 1, Math.ceil((h + 4) * sharp) + 1];
    pen.setTransform(sharp, 0, 0, sharp, x0 * sharp, y0 * sharp);
    const shape = new Path2D(); shape.roundRect(0, 0, w, h, r);
    pen.fillStyle = red ? "#d9151b" : "#141417"; pen.fill(shape);
    pen.save(); pen.clip(shape);
    const pic = art > 0.01 && sleeve(W, H);
    if (pic) { pen.globalAlpha = art; pen.drawImage(pic, (w - W) / 2, (h - H) / 2, W, H); pen.globalAlpha = 1; }
    if (wet > 0.01) {                                            // the light that runs over it, at a slant
      const a = 115 * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), far = (Math.abs(w * dx) + Math.abs(h * dy)) / 2, g = pen.createLinearGradient(w / 2 - dx * far, h / 2 - dy * far, w / 2 + dx * far, h / 2 + dy * far);
      for (const [at, how] of [[0.22, 0], [0.44, 0.3], [0.54, 0.07], [0.7, 0]]) g.addColorStop(at, `rgba(255, 255, 255, ${how * wet})`);
      pen.fillStyle = g; pen.fillRect(0, 0, w, h);
    }
    pen.restore();
    const edge = (y, a, b) => { const g = pen.createLinearGradient(0, y, 0, h - y), k = Math.min(0.5, r / h); g.addColorStop(0, `rgba(255, 255, 255, ${a})`); g.addColorStop(k, "rgba(255, 255, 255, 0)"); g.addColorStop(1 - k, "rgba(255, 255, 255, 0)"); g.addColorStop(1, `rgba(255, 255, 255, ${b})`); return g; };
    const line = (y, wide) => { const p = new Path2D(); p.roundRect(y, y, w - 2 * y, h - 2 * y, Math.max(0, r - y)); pen.lineWidth = wide; pen.stroke(p); };
    pen.strokeStyle = "rgba(255, 255, 255, .17)"; line(0.5, 1);
    pen.strokeStyle = edge(1, 0.7 * wet, 0.4 * wet); line(1.75, 1.5);
  }
  let frame = 0, last = 0, fresh = 0;                           // fresh: its first pictures, while the browser still draws the place it goes to
  const mix = (a, b, t) => a + (b - a) * t, clip = (t) => Math.max(0, Math.min(1, t));
  function rest(had) {                                           // no movement (anymore)
    cancelAnimationFrame(frame); frame = 0;
    for (const e of Object.values(edge)) { e.p = seen ? 1 : 0; e.v = 0; }
    drop.classList.remove("moving", "red"); box.style.willChange = ""; drop.removeAttribute("style"); $("#dropLine").removeAttribute("style"); sheet.hidden = true;
    box.style.opacity = seen ? "" : 0; $("#live").style.opacity = "";
    drop.hidden = !bar;
    if (bar && had === false && !still()) drop.animate([{ scale: ".3 .8", opacity: 0, transformOrigin: "50% 100%" }, { scale: "1.04 .94", opacity: 1, offset: 0.55, transformOrigin: "50% 100%" }, { scale: "1", opacity: 1, transformOrigin: "50% 100%" }], { duration: 340, easing: "cubic-bezier(.2, .8, .3, 1)" });
    if (bar && had !== undefined) roll();
  }
  function run() {
    climbing?.();
    drop.hidden = false; drop.classList.add("moving"); box.style.willChange = "opacity";      // on a sheet of its own, or its shadows are drawn again for every picture
    drop.classList.toggle("red", red);
    if (sheet.hidden) { sheet.hidden = false; lay(); pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, sheet.width, sheet.height); }
    if (!frame) { last = 0; fresh = 2; frame = requestAnimationFrame(step); }
  }
  function step(now) {
    if (!li?.isConnected) return rest();
    const to = seen ? 1 : 0, dt = fresh > 0 ? (fresh--, 0.004) : Math.max(0, Math.min(0.036, last ? (now - last) / 1000 : 0.016)),      // a hitch makes it wait, not jump; 30 pictures a second is still its own speed
      b = (red && ($("#live").offsetWidth ? $("#live").getBoundingClientRect() : spot)) || $("#dropAt").getBoundingClientRect(), c = li.getBoundingClientRect();
    last = now;
    const hi = hooks.top(), lo = hooks.foot(), top = Math.max(hi - c.height, Math.min(lo, c.top)), up = top + c.height / 2 < b.top;      // far away it's just off screen
    for (const [k, e] of Object.entries(edge)) {
      const lead = k === "side" ? null : (k === "top") === (up === Boolean(to)), K = lead === null ? 230 : lead ? 430 : 135, D = 2 * Math.sqrt(K) * (lead === null ? 0.68 : lead ? 0.84 : 0.8);
      for (let i = 0; i < 6; i++) { e.v += (K * (to - e.p) - D * e.v) * dt / 6; e.p += e.v * dt / 6; }
    }
    const { top: T, bottom: B, side: X } = edge, way = clip((T.p + B.p) / 2), apart = Math.abs(T.p - B.p), long = apart * Math.abs(top - b.top) / Math.max(innerHeight, 1);
    if (Object.values(edge).every((e) => (to ? e.p > 0.965 : Math.abs(e.p) < 0.004 && Math.abs(e.v) < 0.06))) { rest(); if (bar) roll(); return; }
    const y0 = mix(b.top, top, T.p), y1 = Math.max(y0 + 34, mix(b.bottom, top + c.height, B.p)), thin = Math.min(0.42, long * 1.05) * mix(b.width, c.width, clip(X.p)) / 2;
    const x0 = mix(b.left, c.left, X.p) + thin, x1 = mix(b.right, c.right, X.p) - thin, w = x1 - x0, h = y1 - y0;
    sheet.style.opacity = Math.min(1 - clip((way - 0.72) / 0.24), red ? clip(way * 9) : 1);
    ink(x0, y0, w, h, Math.min(w / 2, h / 2, mix(30, 22, way) + long * 150), clip(Math.min(way, 1 - way) * 3.2 + long), red ? clip((way - 0.12) * 2) : mix(1, 0.55, clip(long * 2)), c.width, c.height);
    if (red) $("#live").style.opacity = 1 - clip(way * 6);
    const says = clip(1 - way * 4);                             // the line of text: as wide as the shape, for as long as you see it
    if (says && !red) { drop.style.transform = `translate(${x0.toFixed(1)}px, ${(up ? y1 - b.height : y0).toFixed(1)}px)`; $("#dropLine").style.right = `${(b.width - w).toFixed(1)}px`; }
    $("#dropLine").style.opacity = says;
    box.style.opacity = clip((way - 0.55) / 0.35);
    frame = requestAnimationFrame(step);
  }

  function start(h) {
    hooks = h;
    $("#miniSp path").setAttribute("d", SPOTIFY);
    for (const b of [$("#miniPlay"), $("#dropPlay")]) b.addEventListener("click", () => (T2kRadio.on() ? T2kRadio.stop() : T2kRadio.play()));
    $("#dropGo").addEventListener("click", () => hooks.live());
    $("#miniLike").addEventListener("click", () => { hooks.like(hooks.song().song); draw(); });
    $("#miniSong").addEventListener("click", (e) => {            // elsewhere in the app
      const b = e.target.closest("[data-artist], [data-voter], [data-label], .to");
      if (!b) return;
      if (b.dataset.label) return hooks.label(b.dataset.label);
      b.dataset.artist ? hooks.artist(b.dataset.artist) : b.dataset.voter ? hooks.voter(b.dataset.voter) : hooks.go(hooks.song().song.id);
    });
    let w = innerWidth;
    for (const e of ["touchmove", "wheel"]) addEventListener(e, () => { touched = performance.now(); }, { passive: true });      // a list that still coasts isn't pulled another way
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", () => { if (innerWidth !== w) { w = innerWidth; plotted = false; draw(); } look(); });
  }
  return { start, cover, put, home, climb, wait: () => { waits = true; }, settle: () => { waits = false; check(true); }, seen: () => seen };
})();
