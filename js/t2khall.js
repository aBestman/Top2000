// The hall of fame in Wrapped (Eregalerij): a reel that goes sideways, a portrait for each prize in the group. First only what the prize is, with a
// roll of the drums and a cloth over the portrait; tap, and it shows who won it, with a song and mostly the list it's about. Who shares a prize
// comes from behind the first portrait, and only then: before it nobody can see how many there are. At the end of the reel
// all the winners hang side by side. Nobody's face is in here: a portrait is a golden record with the winner's letters on its label.
// How it looks can be tried in dev mode (LOOKS); that's kept on the device (t2k-hall).
window.T2kHall = (() => {
  const LOOKS = {                                               // the first one is what everybody gets
    lijst: ["Lijst", { goud: "Goud", strak: "Strak", glas: "Glas" }],
    onthulling: ["Onthulling", { doek: "Doek", draai: "Draai", spot: "Spot" }],
    muur: ["Slot", { vier: "4 naast elkaar", twee: "2 naast elkaar" }],
  };
  const SLIDES = {                                              // name, from, to, step, what everybody gets, how it's written
    roffel: ["Roffel", .5, 3.5, .1, 1.7, (v) => `${v.toLocaleString("nl-NL")} s`], volume: ["Volume", 0, 100, 5, 60, (v) => (v ? `${v}%` : "uit")],
    verder: ["Verder na", 0, 20, 1, 9, (v) => (v ? `${v} s` : "uit")],      // the reel goes on by itself, this long after a winner
  };
  const STORE = "t2k-hall", IDLE = 12000;                       // IDLE: ms you leave a cloth alone before the page may go on without you
  const saved = () => T2kDev.kept(STORE);
  const look = (k) => { const v = saved()[k]; return LOOKS[k] ? (LOOKS[k][1][v] ? v : Object.keys(LOOKS[k][1])[0]) : Number.isFinite(v) ? v : SLIDES[k][4]; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // ---------------------------------------------------------------- the portraits: 100 x 125
  const letters = (name) => { const w = name.trim().split(/[\s-]+/); return ((w[0]?.[0] || "") + (w.length > 1 ? w.at(-1)[0] : w[0]?.[1] || "")).toUpperCase(); };
  const svg = (inside) => `<svg viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inside}</svg>`;
  const disc = (back, c, line, label, words, fg) => `<rect width="100" height="125" fill="${back}"/><circle cx="50" cy="62.500" r="44" fill="${c}"/><g fill="none" stroke="${line}" stroke-width=".9">${[40, 36.5, 33, 29.500, 26, 22.500].map((r) => `<circle cx="50" cy="62.500" r="${r}"/>`).join("")}</g><circle cx="50" cy="62.500" r="18" fill="${label}"/><text x="50" y="68.500" text-anchor="middle" font-size="${words.length > 3 ? 11 : 16}" fill="${fg}">${esc(words)}</text>`;
  const HIDDEN = disc("#1b1b1e", "#0a0a0b", "#2d2d31", "#3a3a40", "?", "#a6a6ae");
  const SHOWN = (who) => disc("#3a0508", "#dcab45", "#a87a22", "#d9151b", who.map(([n]) => letters(n)).join("&"), "#fff");
  const frame = (who) => `<span class="frame"><span class="pic"><span class="unseen">${svg(HIDDEN)}</span><span class="face">${svg(SHOWN(who))}</span></span></span>`;

  // ---------------------------------------------------------------- the page. prizes: [{ title, ask, who: [[name, which number in the group]], say, you, what, right, song, list: [[song, what's said at the right]], quiet }]
  const names = (p) => p.who.map(([n]) => n).join(" & "), CLOTH = `<i class="cloth"></i>`;
  const row = ([s, right]) => `<li><div class="srow" data-own="${s.id}"><span><b>${esc(s.t)}</b> <small>${esc(s.a)}</small></span>${right ? `<em>${right}</em>` : ""}</div></li>`;
  function panel(p, open, i) {
    const list = p.list.filter(([s]) => s !== p.song), f = frame(p.who.slice(0, 1)), mates = p.who.slice(1).map((w, i) => frame([w]).replace(`class="frame"`, `class="frame mate" style="--i:${i + 1}"`)).join("");
    return `<section class="paneel${open ? " unveiled" : ""}${list.length ? "" : " ruim"}" data-prize="${esc(p.title)}"><div><h3>${esc(p.title)}</h3><p class="ask">${esc(p.ask)}</p><div class="stand${open ? " open" : ""}"${mates ? ` data-with="${p.who.length}"` : ""}>${mates}${!open && look("onthulling") === "doek" ? f.replace(/<\/span><\/span>$/, `${CLOTH}</span></span>`) : f}<button type="button" class="small tik"${open ? " hidden" : ""}>Tik voor de winnaar</button>${i ? `<button type="button" class="pijl terug" data-to="${i - 1}" aria-label="Vorige prijs"></button>` : ""}<button type="button" class="pijl" data-to="${i + 1}" aria-label="Volgende prijs"></button></div>
      <div class="takes" aria-live="polite"${open ? "" : " inert"}><strong style="--len:${Math.max(5, ...p.who.map(([n], i) => n.length + 2 * i))}">${p.who.map(([n], i) => `<span>${i ? "& " : ""}${esc(n)}</span>`).join("")}</strong><p class="say">${p.say}</p>${p.you ? `<p class="you2">${p.you}</p>` : ""}${p.song ? `<p class="which">${p.what}</p><div class="beam" data-own="${p.song.id}"><span><b>${esc(p.song.t)}</b><small>${esc(p.song.a)}</small></span>${p.right ? `<em>${p.right}</em>` : ""}</div>` : ""}${list.length ? `<div class="slab"><ul class="rows" tabindex="0" aria-label="De nummers">${list.map(row).join("")}</ul></div>` : ""}</div></div></section>`;
  }
  const tile = (p, i, open) => `<li><button type="button" class="work${open ? " open" : ""}" data-to="${i}" aria-label="${esc(open ? `${p.title}: ${names(p)}` : `${p.title}: wie is het?`)}">${frame(open ? p.who : [])}<small>${esc(p.title)}</small><b>${open ? esc(names(p)) : "?"}</b></button></li>`;
  const told = (n, all) => (n < all ? `Nog ${all - n} te onthullen` : "De galerij hangt vol!");
  const wall = (prizes, open) => prizes.map((p, i) => tile(p, i, open.has(p.title))).join("");
  const strip = (prizes, open, share) => `${prizes.map((p, i) => panel(p, open.has(p.title), i)).join("")}<section class="paneel zaal"><div><p class="name"><span>Eregalerij</span>${share}</p><p class="ask">${told(prizes.filter((p) => open.has(p.title)).length, prizes.length)}</p><ul class="wallet">${wall(prizes, open)}</ul></div></section>`;
  function controls() {
    const chips = Object.entries(LOOKS).map(([k, [name, all]]) => `<div><span>${name}</span>${Object.entries(all).map(([v, t]) => `<button type="button" class="hit chip${look(k) === v ? " on" : ""}" data-look="${k}" data-value="${v}" aria-pressed="${look(k) === v}">${t}</button>`).join("")}</div>`);
    const slides = Object.entries(SLIDES).map(([k, [name, from, to, step, , write]]) => `<label><span>${name}</span><input type="range" min="${from}" max="${to}" step="${step}" value="${look(k)}" data-slide="${k}"><b>${write(look(k))}</b></label>`);
    return `<details class="trying styling"><summary>Pas de galerij aan</summary><div class="sheetje">${chips.join("")}${slides.join("")}<div><button type="button" class="hit chip" data-all="shut">Alles dicht</button><button type="button" class="hit chip" data-all="open">Alles open</button></div></div></details>`;
  }
  const page = (prizes, open, share, trial) => `<section class="leaf hall"><div class="strook">${strip(prizes, open, share)}</div><nav class="bolletjes" aria-label="Eregalerij">${[...prizes.map((p) => p.title), "Eregalerij"].map((t, i) => `<button type="button" data-to="${i}" aria-label="${esc(t)}"></button>`).join("")}</nav>${trial ? controls() : ""}</section>`;

  // o: { prizes, open (a Set of titles, kept while you're in this Wrapped; open.at: where the reel is), sound(), song(s), dress(leaf), lists(leaf): the lists are new }
  function start(leaf, o) {
    const reel = leaf.querySelector(".strook"), share = leaf.querySelector(".share").outerHTML, still = matchMedia("(prefers-reduced-motion: reduce)").matches, set = leaf.querySelector(".styling"), END = o.prizes.length;
    let at = o.open.at || 0, here = false, last = 0, since = 0, timer = 0, next = 0, shaking = null, goal = null, pulling = false, sign = 0;      // here: the page is on screen; last: when you touched it; since: when this winner came; goal: the panel it goes to; sign: when it last showed there's more
    const panels = () => [...reel.children], first = () => panels()[at], p = () => o.prizes[at];
    const styles = () => { leaf.dataset.lijst = look("lijst"); leaf.dataset.muur = look("muur"); };
    const dots = () => [...leaf.querySelector(".bolletjes").children].forEach((b, i) => { b.classList.toggle("on", i === at); b.classList.toggle("had", i < END && o.open.has(o.prizes[i].title)); });
    const go = (i, how = "smooth") => reel.scrollTo({ left: Math.max(0, Math.min(END, i)) * reel.clientWidth, behavior: still ? "instant" : how });
    // Up and down go through the reel too (js/t2kyou.js): can it go that way, along with your finger, and on (1), back (-1) or not (0).
    const rests = () => { clearTimeout(timer); timer = setTimeout(() => { if (pulling || !leaf.isConnected) return; reel.style.scrollSnapType = ""; goal = null; if (Math.abs(reel.scrollLeft - at * reel.clientWidth) < 3) enter(); }, 140); };
    const can = (way) => way > 0 ? (goal ?? at) < END : way < 0 && (goal ?? at) > 0;
    function pull(d) { const W = reel.clientWidth; pulling = true; reel.style.scrollSnapType = "none"; reel.scrollTo({ left: (goal ?? at) * W + Math.max(-W, Math.min(W, d * .7)), behavior: "instant" }); }
    function step(way) { pulling = false; reel.style.scrollSnapType = "none"; goal = Math.max(0, Math.min(END, (goal ?? at) + way)); if (Math.abs(reel.scrollLeft - goal * reel.clientWidth) < 1) rests(); else go(goal); }
    function beckon() {                                         // there's more beside it: the arrow hops and the dots light up one by one
      sign = performance.now(); const el = first(), hop = [0, 12, 0, 7, 0].map((x) => ({ translate: `${x}px 0` }));
      el.querySelector(".pijl:not(.terug)").animate(hop, { duration: 950, easing: "ease-in-out" });
      el.querySelector(":scope > div").animate([{ transform: "none" }, { transform: "translateX(-14px)", offset: .3 }, { transform: "none" }], { duration: 800, easing: "ease-in-out" });
      [...leaf.querySelector(".bolletjes").children].slice(at + 1).forEach((b, i) => b.animate([{ scale: 1 }, { scale: 1.7, offset: .4 }, { scale: 1 }], { duration: 420, delay: 120 + i * 60, easing: "ease-in-out" }));
    }
    const quiet = () => { T2kEmbed.drum(0); shaking?.cancel(); shaking = null; };
    function paint() { reel.innerHTML = strip(o.prizes, o.open, share); styles(); dots(); o.dress(leaf); o.lists(leaf); }
    function count() { const z = reel.querySelector(".zaal"); z.querySelector(".ask").textContent = told(o.prizes.filter((x) => o.open.has(x.title)).length, END); z.querySelector(".wallet").innerHTML = wall(o.prizes, o.open); dots(); }
    function enter() {                                          // the reel stands still here
      o.open.at = at; last = since = performance.now(); dots(); quiet();
      if (!here || at === END) return;
      if (o.open.has(p().title)) { if (!p().quiet && p().song) o.song(p().song); return; }
      T2kEmbed.ready(p().song);
      if (o.sound() && look("volume")) T2kEmbed.drum(look("roffel") * 1000, look("volume") / 100);
      if (!still) shaking = first().querySelector(".frame:not(.mate)").animate([0, 1, -1, 1, -1, 0].map((k) => ({ rotate: `${k * .9}deg` })), { duration: 260, iterations: Infinity });
      if (shaking) { shaking.playbackRate = .6; setTimeout((s) => { if (s === shaking) s.playbackRate = 1; }, look("roffel") * 600, shaking); }
    }
    function reveal(box) {                                      // box: what holds the .frame that shows itself
      const pic = box.querySelector(".frame:not(.mate) .pic"), cloth = box.querySelector(".cloth"), how = look("onthulling");
      if (still) { box.classList.add("open"); cloth?.remove(); return; }
      if (how === "draai") {
        pic.animate([{ transform: "perspective(500px) rotateY(0)" }, { transform: "perspective(500px) rotateY(90deg)" }], { duration: 190, easing: "ease-in" }).finished.then(() => { box.classList.add("open"); pic.animate([{ transform: "perspective(500px) rotateY(-90deg)" }, { transform: "perspective(500px) rotateY(0)" }], { duration: 420, easing: "cubic-bezier(.2, 1.5, .5, 1)" }); }, () => {});
      } else if (how === "doek") {
        box.classList.add("open");
        cloth?.animate([{ transform: "none" }, { transform: "translateY(-5%) scaleX(.94)", offset: .16 }, { transform: "translate(7%, 108%) rotate(9deg) scaleX(.62)" }], { duration: 620, easing: "cubic-bezier(.5, 0, .8, .5)" }).finished.then(() => cloth.remove(), () => {});
      } else {
        box.classList.add("open");
        pic.animate([{ filter: "brightness(0)" }, { filter: "brightness(2.4)", offset: .18 }, { filter: "brightness(1)" }], { duration: 800, easing: "ease-out" });
      }
    }
    function unveil() {
      const el = first(), now = p(); quiet();
      if (o.sound() && look("volume")) T2kEmbed.hit(look("volume") / 100);
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(18);
      o.open.add(now.title); reveal(el.querySelector(".stand")); el.classList.add("unveiled"); el.querySelector(".tik").hidden = true; el.querySelector(".takes").inert = false;
      last = since = performance.now(); next = since; count();
      if (!now.quiet && now.song) o.song(now.song);
    }
    reel.addEventListener("scroll", () => {
      const i = Math.round(reel.scrollLeft / (reel.clientWidth || 1)); if (!pulling) last = performance.now(); next = 0;
      if (i !== at) { quiet(); at = i; dots(); }
      rests();
    }, { passive: true });
    new ResizeObserver(() => go(at, "instant")).observe(reel);
    leaf.addEventListener("click", (e) => {
      const to = e.target.closest("[data-to]"), chip = e.target.closest("[data-look]"), all = e.target.closest("[data-all]");
      last = performance.now();
      if (chip) {
        localStorage.setItem(STORE, JSON.stringify({ ...saved(), [chip.dataset.look]: chip.dataset.value })); quiet(); paint();
        for (const x of leaf.querySelectorAll(`[data-look="${chip.dataset.look}"]`)) { x.classList.toggle("on", x === chip); x.setAttribute("aria-pressed", x === chip); }
      } else if (all) { quiet(); o.open.clear(); if (all.dataset.all === "open") for (const x of o.prizes) o.open.add(x.title); paint(); go(all.dataset.all === "open" ? END : 0); }
      else if (to) go(Number(to.dataset.to));
      else if (at < END && e.target.closest(".paneel") === first() && !e.target.closest(".beam, .slab")) { if (!o.open.has(p().title)) unveil(); else if (performance.now() - since > 700) go(at + 1); }
    });
    leaf.addEventListener("input", (e) => {
      const k = e.target.dataset.slide; if (!k) return;
      localStorage.setItem(STORE, JSON.stringify({ ...saved(), [k]: Number(e.target.value) })); e.target.nextElementSibling.textContent = SLIDES[k][5](Number(e.target.value));
    });
    for (const t of ["pointerdown", "touchmove", "wheel"]) leaf.addEventListener(t, () => { last = performance.now(); if (next) next = last; }, { capture: true, passive: true });
    reel.addEventListener("pointerdown", (e) => e.stopPropagation());      // sideways is the reel, not another tab
    if (set) for (const t of ["pointerdown", "touchstart", "touchmove", "touchend", "wheel"]) set.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    const ticking = setInterval(() => {                         // the winner has been there for a while: on to the next
      if (!leaf.isConnected) return clearInterval(ticking);
      const now = performance.now(), rested = here && !still && !document.hidden && !set?.open && at < END && o.open.has(p().title);
      if (rested && now - last > 2200 && now - sign > 3600) beckon();
      if (here && next && !document.hidden && !set?.open && look("verder") && performance.now() - next > look("verder") * 1000) { next = 0; go(at + 1); }
    }, 200);
    styles(); dots();
    leaf.hall = {
      can, pull, step,
      close: () => { if (here) { here = false; next = 0; quiet(); } },
      arrive: () => { here = true; go(at, "instant"); clearTimeout(timer); timer = setTimeout(() => here && enter(), 650); last = performance.now(); },
      done: () => !set?.open && (at === END || (!o.open.has(p().title) && performance.now() - last > IDLE)),
    };
  }

  // For the image you share: g is the canvas, the wall in a box from L to R, from y on, H high. Only who you've seen.
  async function picture(g, prizes, open, { L, R, y, H, font, put, clip }) {
    const cols = 3, w = (R - L) / cols, rows = Math.ceil(prizes.length / cols), row = H / rows, h = Math.min(row - 44, (w * .8) / .8), pw = h * .8, gap = (H - rows * (h + 44)) / Math.max(1, rows);
    for (const [i, p] of prizes.entries()) {
      const seen = open.has(p.title), r = Math.floor(i / cols), n = Math.min(cols, prizes.length - r * cols), cx = (L + R) / 2 + (i % cols + .5 - n / 2) * w, top = y + r * (h + 44 + gap);
      const text = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 100 125" font-family="system-ui, sans-serif" font-weight="800">${seen ? SHOWN(p.who) : HIDDEN}</svg>`;
      const img = new Image(); img.src = `data:image/svg+xml,${encodeURIComponent(text)}`; await img.decode();
      g.fillStyle = { goud: "#c4933a", strak: "#f4f4f2", glas: "rgba(255, 255, 255, .35)" }[look("lijst")]; g.fillRect(cx - pw / 2 - 4, top, pw + 8, h + 8); g.drawImage(img, cx - pw / 2, top + 4, pw, h);
      font(12, 600); g.globalAlpha = .75; put(clip(p.title, w - 6), cx, top + h + 23, "center"); g.globalAlpha = 1; font(15, 800); put(seen ? clip(names(p), w - 4) : "?", cx, top + h + 40, "center");
    }
  }
  // What was changed here, for "Kopieer alles" (js/t2kdev.js).
  const changed = () => Object.fromEntries([...Object.entries(LOOKS).map(([k, [, all]]) => [k, Object.keys(all)[0]]), ...Object.entries(SLIDES).map(([k, x]) => [k, x[4]])].filter(([k, standard]) => look(k) !== standard).map(([k]) => [k, look(k)]));
  return { page, start, picture, changed };
})();
