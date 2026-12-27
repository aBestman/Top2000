// How things flow, everywhere but on Wrapped: as drops of the same liquid. A shape is a field (how far a point is from its edge, less than 0 inside);
// fields melt together where they come close, and trace() draws the outline of the whole. Everything that moves is on springs, so it can turn round at
// any moment without a jump. The glass on the tabs (js/t2klist.js) uses the same; the player has its own (js/t2kmini.js).
// pour(el, ...): el, a panel that's shown and hidden with `hidden` or `open`, grows out of what it belongs to, holds on to it by a neck, lets go,
// and runs back into it when it closes. Nothing else needs to know: el itself is there, or gone, at once.
// Light enough for a phone: while it moves there's no blur behind it (a phone blurs the whole screen again for every picture) but a nearly solid
// colour, which clears up into glass when it lands; and per picture only the outline changes, nothing is measured or laid out again.
window.T2kFlow = (() => {
  const clip = (x) => Math.max(0, Math.min(1, x)), mix = (a, b, x) => a + (b - a) * x, smooth = (x) => { const q = clip(x); return q * q * (3 - 2 * q); }, n = (v) => Math.round(v * 100) / 100;
  const still = () => document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;
  // A box with round corners, and two of them melted together over a width of k.
  const box = (l, t, r, b, c) => { const x = (l + r) / 2, y = (t + b) / 2, w = Math.max(0, (r - l) / 2), h = Math.max(0, (b - t) / 2), q = Math.min(c, w, h); return (X, Y) => { const a = Math.abs(X - x) - w + q, e = Math.abs(Y - y) - h + q; return (a > 0 && e > 0 ? Math.hypot(a, e) : Math.max(a, e)) - q; }; };
  const melt = (a, b, k) => { if (k <= 0.01) return Math.min(a, b); const q = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - q * q * k / 4; };
  // The time since the last picture, in s. Never less than nothing: a busy browser can give a picture a time from before the tap, and springs
  // that go back in time fly off to infinity (then the panel hung halfway, v42 to v44).
  const tick = (now, last) => Math.max(0, Math.min(0.025, last ? (now - last) / 1000 : 0.012));
  // A spring: K how hard it pulls, z how much it's braked (1: it doesn't pass its goal). In small steps, so it's the same at 60 and 120 pictures a second.
  const spring = (e, to, K, z, dt) => { for (let i = 0; i < 4; i++) { e.v += (K * (to - e.p) - 2 * z * Math.sqrt(K) * e.v) * dt / 4; e.p += e.v * dt / 4; } };

  // The outline of field f within a rectangle (which must lie outside it), on a grid of s: along each row it skips what can't be near the edge.
  let grid = new Float32Array(0), to = new Int32Array(0);
  const T = 0, R = 1, B = 2, L = 3, TURNS = [[], [T, L], [R, T], [R, L], [B, R], [T, L, B, R], [B, T], [B, L], [L, B], [T, B], [R, T, L, B], [R, B], [L, R], [T, R], [L, T], []];
  function trace(f, x0, y0, x1, y1, s) {
    const nx = Math.ceil((x1 - x0) / s) + 1, ny = Math.ceil((y1 - y0) / s) + 1, all = nx * ny, starts = [];
    if (grid.length < all) { grid = new Float32Array(all); to = new Int32Array(all * 2); }
    to.fill(-1, 0, all * 2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx;) {
      const d = f(x0 + i * s, y0 + j * s), far = Math.min(nx, i + Math.max(1, Math.floor(Math.abs(d) / s - 1.5)));
      grid[j * nx + i++] = d || 1e-4;
      while (i < far) grid[j * nx + i++] = d;
    }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, turns = TURNS[(grid[a] < 0) + 2 * (grid[a + 1] < 0) + 4 * (grid[a + nx + 1] < 0) + 8 * (grid[a + nx] < 0)];
      for (let t = 0; t < turns.length; t += 2) { const id = (e) => (e === T ? 2 * a : e === B ? 2 * (a + nx) : e === L ? 2 * a + 1 : 2 * (a + 1) + 1), from = id(turns[t]); to[from] = id(turns[t + 1]); starts.push(from); }
    }
    const at = (e) => { const a = e >> 1, down = e & 1, b = down ? a + nx : a + 1, q = grid[a] / (grid[a] - grid[b]), x = x0 + (a % nx) * s, y = y0 + Math.floor(a / nx) * s; return down ? [x, y + q * s] : [x + q * s, y]; };
    let path = "";
    for (const from of starts) {
      if (to[from] < 0) continue;
      const dots = [];
      for (let e = from; to[e] >= 0;) { const go = to[e]; to[e] = -1; dots.push(at(e)); e = go; }
      if (dots.length < 4) continue;
      const half = (a, b) => `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
      path += `M${half(dots.at(-1), dots[0])}`;
      for (let i = 0; i < dots.length; i++) path += `Q${n(dots[i][0])} ${n(dots[i][1])} ${half(dots[i], dots[(i + 1) % dots.length])}`;
      path += "Z";
    }
    return path;
  }

  // seat(): the element it grows out of (null: it comes up in its own place). spot(): the button on it. under: the seat lies over it, and tints the neck.
  const SPEED = 1.5;                                            // of everything here and of the tabs
  let pace = SPEED;
  function pour(el, { seat, spot, under = false, step = 5 }) {
    const top = el.hasAttribute("popover"), shown = () => (top ? el.open : !el.hidden), edges = ["l", "t", "r", "b"];
    let stage = null, sheet0 = null, fill, line, skin, rim, e = null, goal = 0, frame = 0, last = 0, home = null, glass = null, fresh = false;
    function make() {                                            // once, in a quiet moment, and then only shown: adding something to the page costs more than that
      if (!sheet0) {
        sheet0 = document.createElement("div"); sheet0.className = "liquid"; sheet0.setAttribute("aria-hidden", "true");
        sheet0.innerHTML = '<div></div><svg><path/></svg><svg><path/></svg>';
        if (top) { sheet0.popover = "manual"; document.body.append(sheet0); } else { sheet0.hidden = true; el.before(sheet0); }
      }
    }
    (window.requestIdleCallback || setTimeout)(make);
    function build() {
      if (stage) return;
      make(); stage = sheet0; fresh = true;
      fill = stage.children[0]; line = stage.children[2]; skin = stage.children[1].firstElementChild; rim = line.firstElementChild;
      skin.removeAttribute("d"); rim.removeAttribute("d"); stage.style.opacity = line.style.clipPath = "";
      if (top) stage.showPopover(); else stage.hidden = false;
      if (shown() || !glass) { const c = getComputedStyle(el); glass = { position: c.position, zIndex: c.zIndex, solid: c.backgroundColor.replace(/^rgba\((.*), *[\d.]+\)$/, "rgb($1)") }; }      // (asking when it's just hidden would take it away at once)
      const c = glass;
      stage.style.position = top || c.position === "fixed" ? "fixed" : "absolute"; stage.style.zIndex = c.position === "fixed" ? c.zIndex : -1;
      if (under) fill.style.backgroundColor = c.solid; else skin.style.fill = c.solid;
      el.classList.add("flows");
    }
    function rest(landed) {
      cancelAnimationFrame(frame); frame = 0;
      if (landed && goal && !under) el.animate([{ backgroundColor: glass.solid }, {}], { duration: 240, easing: "ease-out" });
      if (stage) { if (top) stage.hidePopover(); else stage.hidden = true; }
      stage = null; e = null;
      el.classList.remove("flows"); el.style.removeProperty("clip-path"); el.style.removeProperty("opacity");
    }
    const rect = (x) => { const r = x.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    // The sheet it's drawn on: big enough for all of it, so it needn't change on the way.
    function sheet(H) {
      home = H;
      if (!stage) return H;
      const { P, from } = H, o = stage.getBoundingClientRect(), B = (H.B = { l: Math.min(P.l, from.l) - 60, t: Math.min(P.t, from.t) - 60, r: Math.max(P.r, from.r) + 60, b: Math.max(P.b, from.b) + 60 });
      for (const x of [fill, skin.parentNode, line]) Object.assign(x.style, { left: `${n(B.l - o.left)}px`, top: `${n(B.t - o.top)}px`, width: `${n(B.r - B.l)}px`, height: `${n(B.b - B.t)}px` });
      fresh = false;
      return H;
    }
    // Where it is and what it comes out of. dir: which way it goes from there.
    function look() {
      if (home && stage && !fresh && !under) return home;       // (what it comes out of moves itself only on the button up)
      const P = rect(el);
      if (P.r - P.l < 1) return home && sheet(home);              // hidden, in a browser that takes it away at once
      const own = seat?.(), b = spot?.(), S = own?.getClientRects().length ? rect(own) : frame && home ? home.S : null, m = b ? rect(b) : S || P, x = (m.l + m.r) / 2, y = (m.t + m.b) / 2;
      const dir = !S ? null : P.t >= S.b - 1 ? "b" : P.b <= S.t + 1 ? "t" : P.r <= S.l + 1 ? "l" : null, h = Math.min(22, (P.b - P.t) / 2, (P.r - P.l) / 2);
      const X = Math.max(P.l + h, Math.min(P.r - h, x)), Y = Math.max(P.t + h, Math.min(P.b - h, y));
      const from = dir === "b" ? { l: X - h, r: X + h, t: S.b - 2 * h - 4, b: S.b - 4 } : dir === "t" ? { l: X - h, r: X + h, t: S.t + 4, b: S.t + 4 + 2 * h } : dir === "l" ? { l: S.l + 4, r: S.l + 4 + 2 * h, t: Y - h, b: Y + h } : { l: X - h, r: X + h, t: Y - h, b: Y + h };
      return sheet({ P, S, dir, from, h, X, Y, R: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, SR: S ? parseFloat(getComputedStyle(own).borderTopLeftRadius) || 0 : 0 });
    }
    function paint(now) {
      const dt = tick(now, last) * pace, H = look();
      last = now;
      if (!H || !stage) return rest();
      const { P, S, dir, from, R } = H, near = { b: "t", t: "b", l: "r" }[dir];
      for (const k of edges) {                                   // opening, the far side leads and the side it hangs on to comes last; closing, the other way round
        const lead = dir ? (k === dir ? 1 : k === near ? -1 : 0) : Math.abs(P[k] - from[k]) > 60 ? 1 : 0, K = goal ? [105, 175, 215][lead + 1] : [360, 330, 260][lead + 1];
        spring(e[k], goal, K, goal && lead === 1 ? 0.88 : 1, dt);
      }
      const now4 = {}; for (const k of edges) now4[k] = mix(from[k], P[k], e[k].p);
      const least = Math.min(...edges.map((k) => e[k].p)), most = Math.max(...edges.map((k) => e[k].p)), settled = edges.every((k) => Math.abs(goal - e[k].p) < (goal ? 0.0025 : 0.05) && (!goal || Math.abs(e[k].v) < 0.05));
      if (settled) return rest(true);
      const w = now4.r - now4.l, h = now4.b - now4.t, round = Math.min(w / 2, h / 2, mix(Math.max(R, 74), R, smooth((least - 0.35) / 0.6)));
      const deeper = dir ? round * clip((w - 200) / 100) * (1 - smooth((e[near].p - 0.5) / 0.42)) : 0, sunk = { ...now4 };      // a wide one hangs in its seat with straight sides, and gets its corners there when it lets go
      if (dir) sunk[near] += dir === "b" ? -deeper : deeper;
      const body = box(sunk.l, sunk.t, sunk.r, sunk.b, round), tall = under && dir ? (S.b - S.t) / 2 : 0;
      let f = body, gone = 1;
      if (dir) {
        const room = Math.max(1, Math.abs(P[near] - S[dir])), gap = (now4[near] - S[dir]) * (dir === "b" ? 1 : -1);
        gone = clip(gap / room);                                 // 0: it still hangs in its seat, 1: it's loose
        const k = mix(30 + (dir === "b" ? 30 * clip((w - 60) / 140) : 0), 0, smooth(gone * 1.15)), wide = mix(H.h * 1.15, 0, smooth(gone * 1.08)), a = S[dir], z = now4[near];
        const seatBox = box(S.l, S.t, S.r, S.b, H.SR), cut = box(S.l + 1, S.t + 1, S.r - 1, S.b - 1, H.SR - 1), deep = 16;
        const neck = wide < 0.7 ? null : dir === "b" ? box(H.X - wide, a - deep, H.X + wide, Math.max(a, z) + deep, 4) : dir === "t" ? box(H.X - wide, Math.min(a, z) - deep, H.X + wide, a + deep, 4) : box(Math.min(a, z) - deep, H.Y - wide, a + deep, H.Y + wide, 4);
        f = (x, y) => { const c = cut(x, y); let d = body(x, y); if (neck) d = melt(d, neck(x, y), k * 0.8); d = melt(d, seatBox(x, y), k); return under ? Math.max(d, -c - 14, Math.abs(y - (S.t + S.b) / 2) - tall) : Math.max(d, -c, Math.min(S.l, P.l) - x, x - Math.max(S.r, P.r)); };
      }
      const B = H.B, pad = 14, u = { l: Math.min(P.l, now4.l), t: Math.min(P.t, now4.t), r: Math.max(P.r, now4.r), b: Math.max(P.b, now4.b) };
      // Only the part of the seat it comes near; there the seat itself is cut off from the outline.
      const X0 = Math.min(u.l, from.l) - pad - 24, Y0 = Math.min(u.t, from.t) - pad, X1 = Math.max(u.r, from.r) + pad + 24, Y1 = Math.max(u.b, from.b) + pad;
      const ends = dir ? box(X0 + step, Y0 + step, X1 - step, Y1 - step, 0) : null, all = ends ? (x, y) => Math.max(f(x, y), ends(x, y)) : f;
      const d = trace((x, y) => all(x + B.l, y + B.t), X0 - B.l, Y0 - B.t, X1 - B.l, Y1 - B.t, step);
      if (under) fill.style.clipPath = `path("${d}")`; else skin.setAttribute("d", d);
      rim.setAttribute("d", d);
      if (dir) {                                                 // no line between the neck and its seat
        const a = S[dir] - (dir === "l" ? B.l : B.t);
        line.style.clipPath = dir === "b" ? `inset(${n(a)}px -9px -9px)` : dir === "t" ? `inset(-9px -9px ${n(B.b - B.t - a)}px)` : `inset(-9px ${n(B.r - B.l - a)}px -9px -9px)`;
        if (under) fill.style.backgroundImage = `linear-gradient(90deg, transparent ${n(a - 30)}px, color-mix(in srgb, var(--red) ${Math.round(100 * (1 - smooth(gone)))}%, transparent) ${n(a + 4)}px)`;
      } else stage.style.opacity = clip(most * 7);
      const see = goal ? smooth((Math.min(...edges.filter((k) => k !== near).map((k) => e[k].p)) - 0.9) / 0.09) : null;     // what's in it comes when the drop is nearly there; closing, glass.css lets it go first
      if (goal) el.style.opacity = see;
      el.style.clipPath = `inset(${edges.map((k) => k).sort((a, b) => "trbl".indexOf(a) - "trbl".indexOf(b)).map((k) => `${n(Math.max(0, (now4[k] - P[k]) * (k === "l" || k === "t" ? 1 : -1)))}px`).join(" ")})`;       // a plain rectangle: round corners would cost a mask per picture
      frame = requestAnimationFrame(paint);
    }
    function start(open) {
      if (still() || document.body.classList.contains("tale") || (top && !HTMLElement.prototype.showPopover) || !CSS.supports("clip-path", 'path("M0 0")')) return rest();
      build(); goal = open ? 1 : 0;
      if (e) for (const k of edges) e[k].v = goal ? Math.max(e[k].v, 2) : Math.min(e[k].v, -2);      // turned round on the way: at once, not after it has run out
      e ||= Object.fromEntries(edges.map((k) => [k, { p: open ? 0 : 1, v: 0 }]));
      if (open) el.style.opacity = 0; else el.style.removeProperty("opacity");
      if (!frame) { last = 0; paint(performance.now()); }
    }
    const change = () => {
      const on = shown(), was = home;
      if (!e && !on && !el.dataset.poured) return;
      fresh = true;
      if (on && goal && e && was) { const a = look(); if (a && Math.abs(a.X - was.X) > 2) for (const k of edges) e[k] = { p: 0, v: 0 }; return; }      // the other button of the two: from there
      el.dataset.poured = 1;
      if (on === Boolean(goal) && (e || !on)) return;
      start(on);
    };
    new ResizeObserver(() => { fresh = true; }).observe(el); addEventListener("resize", () => { fresh = true; });
    new MutationObserver(change).observe(el, { attributes: true, attributeFilter: [top ? "open" : "hidden"] });
    return { ready() { if (top && !el.open && !still() && !document.body.classList.contains("tale") && HTMLElement.prototype.showPopover) build(); } };      // before it's shown: the glass has to lie under it
  }
  // A button that answers when your finger lands, not when it leaves: on a phone that's 0.1 to 0.25 s sooner. Only for what costs nothing to undo and
  // where a finger can't begin to scroll (touch-action in glass.css): menus, tabs, closing. The click that follows is swallowed, also when something
  // else lies there by then. The keyboard, a screen reader and click() still come as a click. which: only these buttons within el.
  let landed = false;
  addEventListener("pointerdown", () => { landed = false; }, true);
  addEventListener("click", (e) => { if (landed && e.isTrusted && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); } landed = false; }, true);
  function tap(el, f, which) {
    const hit = (e) => { const b = which ? e.target.closest(which) : el; return b && !b.disabled ? b : null; };
    el.addEventListener("pointerdown", (e) => {
      const b = e.isPrimary && !e.button && hit(e);
      if (!b) return;
      e.preventDefault(); landed = true;                        // (no mouse events after it: those would move the focus)
      const at = document.activeElement; if (at?.matches("input") && !el.contains(at)) at.blur();
      f(e, b);
    });
    el.addEventListener("click", (e) => { const b = hit(e); if (b) f(e, b); });
  }
  return { clip, mix, smooth, still, box, melt, spring, trace, pour, tap, pace: (x) => (pace = x * SPEED), time: (now, last) => tick(now, last) * pace };
})();
