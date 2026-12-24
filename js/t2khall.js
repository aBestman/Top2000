// The hall of fame in Wrapped (Eregalerij): a wall of portraits, one for each prize in the group, and nobody knows yet of whom. Tap one: a roll of
// the drums, the portrait shows who won it, with a song that belongs to it. What you've seen stays on the wall, so you fill it one by one.
// Nobody's face is in here: a portrait is a drawing, with something of its own for everybody (headphones, a hat, ...).
// How it looks can be tried in dev mode (LOOKS); that's kept on the device (t2k-hall).
window.T2kHall = (() => {
  const LOOKS = {                                               // the first one is what everybody gets
    portret: ["Portret", { buste: "Buste", letter: "Letters", plaat: "Gouden plaat" }],
    lijst: ["Lijst", { goud: "Goud", strak: "Strak", glas: "Glas" }],
    onthulling: ["Onthulling", { doek: "Doek", draai: "Draai", spot: "Spot" }],
    podium: ["Podium", { groot: "Groot", muur: "Aan de muur" }],
  };
  const SLIDES = { roffel: ["Roffel", .5, 3.5, .1, 1.7, (v) => `${v.toLocaleString("nl-NL")} s`], volume: ["Volume", 0, 100, 5, 60, (v) => (v ? `${v}%` : "uit")] };      // name, from, to, step, what everybody gets, how it's written
  const STORE = "t2k-hall", IDLE = 12000;                       // IDLE: ms you leave the wall alone before the page may go on without you
  const saved = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
  const look = (k) => { const v = saved()[k]; return LOOKS[k] ? (LOOKS[k][1][v] ? v : Object.keys(LOOKS[k][1])[0]) : Number.isFinite(v) ? v : SLIDES[k][4]; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // ---------------------------------------------------------------- the portraits: 100 x 125
  const GROUND = ["#d9151b", "#e6dcc6", "#b98a3c", "#9aa0a8", "#6b0a10", "#f1f1ee", "#c96a4a"], INK = ["#160607", "#1c1b19", "#1b1206", "#131417", "#f0d9c4", "#1a1a1c", "#1d0c07"];
  const EXTRA = [                                               // [behind the head, in front of it]: c = the ink, g = the ground
    () => ["", `<path d="M27 52a23 25 0 0 1 46 0" fill="none" stroke="C" stroke-width="5"/><rect x="21" y="48" width="11" height="20" rx="5" fill="C" stroke="G" stroke-width="1.5"/><rect x="68" y="48" width="11" height="20" rx="5" fill="C" stroke="G" stroke-width="1.5"/>`],
    () => ["", `<path d="M29 45c0-31 42-31 42 0l19 3c2 4-2 6-6 5l-55-2z" fill="C" stroke="G" stroke-width="1.5"/>`],
    () => [`<g fill="C"><circle cx="50" cy="40" r="25"/><circle cx="29" cy="50" r="13"/><circle cx="71" cy="50" r="13"/><circle cx="33" cy="32" r="12"/><circle cx="67" cy="32" r="12"/></g>`, ""],
    () => ["", `<path d="M30 49h40" stroke="G" stroke-width="3"/><rect x="31" y="47" width="17" height="12" rx="5" fill="G"/><rect x="52" y="47" width="17" height="12" rx="5" fill="G"/>`],
    () => ["", `<path d="M33 37 31 9h38l-2 28z" fill="C"/><path d="M32.500 30h35l-.4 6H33z" fill="G"/><rect x="21" y="36" width="58" height="6" rx="3" fill="C"/>`],
    () => [`<path d="M26 92c-4-20-1-36 1-44 5-28 41-28 46 0 2 8 5 24 1 44z" fill="C"/>`, `<path d="M41 80v12" stroke="G" stroke-width="0"/>`],
    () => ["", `<path d="M28 46c0-34 44-34 44 0z" fill="C"/><rect x="26" y="40" width="48" height="9" rx="4.500" fill="C" stroke="G" stroke-width="1.5"/><circle cx="50" cy="16" r="7" fill="C"/>`],
    () => ["", `<path d="M31 42c-4-18 8-30 26-28 12-6 20 4 14 14 2 5 1 9-1 14-7-8-26-10-39 0z" fill="C"/>`],
  ];
  const HEAD = `<path d="M8 125c0-29 18-37 34-39v-9h16v9c16 2 34 10 34 39z" fill="C"/><ellipse cx="50" cy="55" rx="20" ry="25" fill="C"/>`;
  const ink = (svg, c, g) => svg.replaceAll('"C"', `"${c}"`).replaceAll('"G"', `"${g}"`);
  const paint = (i) => { const n = i + Math.floor(i / EXTRA.length); return [GROUND[n % GROUND.length], INK[n % INK.length], EXTRA[i % EXTRA.length]()]; };      // everybody their own
  const letters = (name) => { const w = name.trim().split(/[\s-]+/); return ((w[0]?.[0] || "") + (w.length > 1 ? w.at(-1)[0] : w[0]?.[1] || "")).toUpperCase(); };
  const svg = (inside) => `<svg viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inside}</svg>`;
  const disc = (c, line, label, words, fg) => `<circle cx="50" cy="60" r="44" fill="${c}"/><g fill="none" stroke="${line}" stroke-width=".9">${[40, 36.5, 33, 29.500, 26, 22.500].map((r) => `<circle cx="50" cy="60" r="${r}"/>`).join("")}</g><circle cx="50" cy="60" r="18" fill="${label}"/><text x="50" y="66" text-anchor="middle" font-size="${words.length > 3 ? 11 : 16}" fill="${fg}">${esc(words)}</text>`;
  const HIDDEN = {
    buste: () => `<rect width="100" height="125" fill="#26262a"/>${ink(HEAD, "#0c0c0e", "#26262a")}<text x="50" y="67" text-anchor="middle" font-size="34" fill="#8d8d95">?</text>`,
    letter: () => `<rect width="100" height="125" fill="#26262a"/><text x="50" y="86" text-anchor="middle" font-size="68" fill="#77777f">?</text>`,
    plaat: () => `<rect width="100" height="125" fill="#1b1b1e"/>${disc("#0a0a0b", "#2d2d31", "#3a3a40", "?", "#a6a6ae")}`,
  };
  const SHOWN = {
    buste: (who) => {
      const n = who.length, one = ([, i], k) => { const [g, c, [back, front]] = paint(i), w = 100 / n, s = n > 1 ? .5 + .22 / (n - 1) : 1; return `<svg x="${k * w}" width="${w}" height="125" viewBox="0 0 ${w} 125"><rect width="${w}" height="125" fill="${g}"/><g transform="translate(${w / 2 - 50 * s} ${125 - 125 * s}) scale(${s})">${ink(back + HEAD + front, c, g)}</g></svg>`; };
      return who.map(one).join("");
    },
    letter: (who) => who.map(([name, i], k) => { const [g, c] = paint(i), h = 125 / who.length; return `<rect y="${k * h}" width="100" height="${h + .5}" fill="${g}"/><text x="50" y="${k * h + h / 2 + (who.length > 1 ? 14 : 18)}" text-anchor="middle" font-size="${who.length > 1 ? 38 : 52}" fill="${c}">${esc(letters(name))}</text>`; }).join(""),
    plaat: (who) => `<rect width="100" height="125" fill="#3a0508"/>${disc("#dcab45", "#a87a22", "#d9151b", who.map(([n]) => letters(n)).join("&"), "#fff")}<rect x="27" y="109" width="46" height="9" rx="1.500" fill="#dcab45"/>`,
  };
  const frame = (who) => `<span class="frame"><span class="pic"><span class="unseen">${svg(HIDDEN[look("portret")]())}</span><span class="face">${svg(SHOWN[look("portret")](who))}</span></span></span>`;

  // ---------------------------------------------------------------- the page. prizes: [{ title, ask, who: [[name, which number in the group]], say, you, what, right, song, quiet }]
  const names = (p) => p.who.map(([n]) => n).join(" & ");
  const tile = (p, open) => `<li><button type="button" class="work${open ? " open" : ""}" data-work="${esc(p.title)}" aria-label="${esc(open ? `${p.title}: ${names(p)}` : `${p.title}: wie is het?`)}">${frame(open ? p.who : [])}<small>${esc(p.title)}</small><b>${open ? esc(names(p)) : "&nbsp;"}</b></button></li>`;
  const told = (n, all) => (!n ? "Wie hangt waar? Tik op een portret!" : n < all ? `Nog ${all - n} te onthullen` : "De galerij hangt vol!");
  function controls() {
    const chips = Object.entries(LOOKS).map(([k, [name, all]]) => `<div><span>${name}</span>${Object.entries(all).map(([v, t]) => `<button type="button" class="hit chip${look(k) === v ? " on" : ""}" data-look="${k}" data-value="${v}" aria-pressed="${look(k) === v}">${t}</button>`).join("")}</div>`);
    const slides = Object.entries(SLIDES).map(([k, [name, from, to, step, , write]]) => `<label><span>${name}</span><input type="range" min="${from}" max="${to}" step="${step}" value="${look(k)}" data-slide="${k}"><b>${write(look(k))}</b></label>`);
    return `<details class="trying styling"><summary>Pas de galerij aan</summary><div class="sheetje">${chips.join("")}${slides.join("")}<div><button type="button" class="hit chip" data-all="shut">Alles dicht</button><button type="button" class="hit chip" data-all="open">Alles open</button></div></div></details>`;
  }
  const page = (prizes, open, share, trial) => `<section class="leaf hall"><div><p class="name"><span>Eregalerij</span>${share}</p><p class="ask">${told(prizes.filter((p) => open.has(p.title)).length, prizes.length)}</p><ul class="wallet">${prizes.map((p) => tile(p, open.has(p.title))).join("")}</ul></div><div class="podium" hidden></div>${trial ? controls() : ""}</section>`;

  // o: { prizes, open (a Set of titles, kept while you're in this Wrapped), pace(), sound(), song(s), dress(leaf) }
  function start(leaf, o) {
    const podium = leaf.querySelector(".podium"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let run = 0, on = null, busy = false, last = performance.now();      // run: which opening this is; on: the prize on the podium; busy: until it's told
    const work = (p) => [...leaf.querySelectorAll(".work")].find((b) => b.dataset.work === p.title);
    const styles = () => { leaf.dataset.lijst = look("lijst"); leaf.dataset.podium = look("podium"); };
    const wall = () => { leaf.querySelector(".wallet").innerHTML = o.prizes.map((p) => tile(p, o.open.has(p.title))).join(""); count(); };
    const count = () => { leaf.querySelector(".ask").textContent = told(o.prizes.filter((p) => o.open.has(p.title)).length, o.prizes.length); };
    const move = (el, from, to, ms) => {                        // from where it hangs to the podium, or back
      if (still || !el || !from.width || !to.width) return Promise.resolve();
      const back = `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width})`;
      return el.animate([{ transform: back }, { transform: "none" }], { duration: ms, easing: "cubic-bezier(.3, .9, .3, 1)" }).finished.catch(() => {});
    };
    const rect = (el) => el.getBoundingClientRect();
    function shake(el, ms) {                                    // more and more, until the last beat
      if (still) return;
      const n = Math.max(6, Math.round(ms / 45));
      el.animate(Array.from({ length: n + 1 }, (_, i) => { const k = i === n ? 0 : (i / n) ** 1.5; return { rotate: `${(i % 2 ? 1 : -1) * 2.2 * k}deg`, scale: 1 + .06 * k }; }), { duration: ms });
    }
    function reveal(box, how) {                                 // box: the .frame that shows itself
      const pic = box.querySelector(".pic"), cloth = box.querySelector(".cloth");
      if (still) { box.classList.add("open"); cloth?.remove(); return; }
      if (how === "draai") {
        const half = { duration: 190, easing: "ease-in" };
        pic.animate([{ transform: "perspective(500px) rotateY(0)" }, { transform: "perspective(500px) rotateY(90deg)" }], half).finished.then(() => { box.classList.add("open"); pic.animate([{ transform: "perspective(500px) rotateY(-90deg)" }, { transform: "perspective(500px) rotateY(0)" }], { duration: 420, easing: "cubic-bezier(.2, 1.5, .5, 1)" }); }, () => {});
      } else if (how === "doek") {
        box.classList.add("open");
        cloth?.animate([{ transform: "none" }, { transform: "translateY(-5%) scaleX(.94)", offset: .16 }, { transform: "translate(7%, 108%) rotate(9deg) scaleX(.62)" }], { duration: 620, easing: "cubic-bezier(.5, 0, .8, .5)" }).finished.then(() => cloth.remove(), () => {});
      } else {
        box.classList.add("open");
        pic.animate([{ filter: "brightness(0)" }, { filter: "brightness(2.4)", offset: .18 }, { filter: "brightness(1)" }], { duration: 800, easing: "ease-out" });
      }
    }
    async function open(p) {
      if (busy) return;
      const mine = ++run, b = work(p), before = o.open.has(p.title), big = look("podium") === "groot", how = look("onthulling"), ms = before ? 0 : look("roffel") * 1000;
      busy = true; on = p; last = performance.now();
      podium.innerHTML = `<div>${big ? `<h3 style="--len:${Math.max(...p.title.split(" ").map((x) => x.length))}">${esc(p.title)}</h3><p class="ask">${esc(p.ask)}</p><div class="stand">${frame(p.who)}</div>` : ""}<div class="takes" aria-live="polite"><strong style="--len:${Math.max(p.who.length > 2 ? 12 : 5, ...p.who.map(([n], i) => n.length + 2 * i))}">${p.who.map(([n], i) => `<span>${i ? "& " : ""}${esc(n)}</span>`).join("")}</strong><p class="say">${p.say}</p>${p.you ? `<p class="you2">${p.you}</p>` : ""}${p.song ? `<p class="which">${p.what}</p><button type="button" class="beam" data-own="${p.song.id}"><span><b>${esc(p.song.t)}</b><small>${esc(p.song.a)}</small></span>${p.right ? `<em>${p.right}</em>` : ""}</button>` : ""}</div>${big ? `<button type="button" class="small" data-hang>Hang aan de muur</button>` : ""}</div>`;
      podium.className = `podium${big ? " big" : " low"}`; podium.hidden = false; leaf.classList.toggle("busy", big);
      if (!big && !before) { const f = b.querySelector(".frame"), pic = f.querySelector(".face"); pic.innerHTML = svg(SHOWN[look("portret")](p.who)); }
      const box = (big ? podium : b).querySelector(".frame");
      if (before) box.classList.add("open"); else if (how === "doek") box.querySelector(".pic").insertAdjacentHTML("beforeend", `<i class="cloth"></i>`);
      if (big) { b.classList.add("away"); move(box, rect(b.querySelector(".frame")), rect(box), 420); }
      o.dress(leaf);
      if (ms) {
        T2kEmbed.ready(p.song);
        if (o.sound() && look("volume")) T2kEmbed.drum(ms, look("volume") / 100);
        shake(box, ms);
        await new Promise((r) => setTimeout(r, ms));
        if (mine !== run || !leaf.isConnected) return;
        reveal(box, how); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(18);
      }
      if (!p.quiet && p.song) o.song(p.song);
      o.open.add(p.title); podium.classList.add("unveiled"); count();
      if (!big) { b.classList.add("open"); b.querySelector("b").textContent = names(p); b.setAttribute("aria-label", `${p.title}: ${names(p)}`); }
      await new Promise((r) => setTimeout(r, before || still ? 0 : 650));      // no closing it by accident
      if (mine !== run) return;
      busy = false; last = performance.now();
    }
    function close(quick) {                                     // it goes back to its place, with the name below it
      if (!on || (busy && !quick)) return;
      const p = on, from = podium.querySelector(".stand .frame"), was = from && rect(from);
      ++run; busy = false; on = null; last = performance.now(); T2kEmbed.drum(0); wall();
      podium.hidden = true; podium.innerHTML = ""; leaf.classList.remove("busy");
      if (was && !quick) { const el = work(p)?.querySelector(".frame"); if (el) { el.closest("li").style.zIndex = 3; move(el, was, rect(el), 460).then(() => { el.closest("li").style.zIndex = ""; }); } }
    }
    leaf.addEventListener("click", (e) => {
      const b = e.target.closest("[data-work]"), chip = e.target.closest("[data-look]"), all = e.target.closest("[data-all]");
      last = performance.now();
      if (chip) {
        localStorage.setItem(STORE, JSON.stringify({ ...saved(), [chip.dataset.look]: chip.dataset.value })); close(true); styles(); wall();
        for (const x of leaf.querySelectorAll(`[data-look="${chip.dataset.look}"]`)) { x.classList.toggle("on", x === chip); x.setAttribute("aria-pressed", x === chip); }
      } else if (all) { close(true); o.open.clear(); if (all.dataset.all === "open") for (const p of o.prizes) o.open.add(p.title); wall(); }
      else if (b) { if (on && !busy) close(true); open(o.prizes.find((p) => p.title === b.dataset.work)); }
      else if (e.target.closest(".podium") && !e.target.closest(".beam")) close();
    });
    leaf.addEventListener("input", (e) => {
      const k = e.target.dataset.slide; if (!k) return;
      localStorage.setItem(STORE, JSON.stringify({ ...saved(), [k]: Number(e.target.value) })); e.target.nextElementSibling.textContent = SLIDES[k][5](Number(e.target.value));
    });
    const set = leaf.querySelector(".styling");                 // no other page or tab from there
    if (set) for (const t of ["pointerdown", "touchstart", "touchmove", "touchend", "wheel"]) set.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    styles();
    leaf.hall = { close: () => close(true), arrive: () => { last = performance.now(); }, done: () => !on && !set?.open && (o.prizes.every((p) => o.open.has(p.title)) || performance.now() - last > IDLE), busy: () => busy };
  }

  // For the image you share: g is the canvas, the wall in a box from L to R, from y on, H high. Only who you've seen.
  async function picture(g, prizes, open, { L, R, y, H, font, put, clip }) {
    const cols = 3, w = (R - L) / cols, rows = Math.ceil(prizes.length / cols), row = H / rows, h = row - 44, pw = h * .8;
    for (const [i, p] of prizes.entries()) {
      const seen = open.has(p.title), r = Math.floor(i / cols), n = Math.min(cols, prizes.length - r * cols), cx = (L + R) / 2 + (i % cols + .5 - n / 2) * w, top = y + r * row;
      const text = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 100 125" font-family="system-ui, sans-serif" font-weight="800">${seen ? SHOWN[look("portret")](p.who) : HIDDEN[look("portret")]()}</svg>`;
      const img = new Image(); img.src = `data:image/svg+xml,${encodeURIComponent(text)}`; await img.decode();
      g.fillStyle = { goud: "#c4933a", strak: "#f4f4f2", glas: "rgba(255, 255, 255, .35)" }[look("lijst")]; g.fillRect(cx - pw / 2 - 4, top, pw + 8, h + 8); g.drawImage(img, cx - pw / 2, top + 4, pw, h);
      font(11, 600); g.globalAlpha = .75; put(clip(p.title, w - 6), cx, top + h + 22, "center"); g.globalAlpha = 1; font(14, 800); put(seen ? clip(names(p), (n === 1 ? 2 : 1) * w - 6) : "?", cx, top + h + 38, "center");
    }
  }
  return { page, start, picture };
})();
