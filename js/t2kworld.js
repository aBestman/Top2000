// The world in Wrapped: a searchlight goes over a dark map, past your countries from number five to number one. The map is data/world.json
// (made with tools/world.py). No page needs it until search() is called; then it's fetched once.
//   T2kWorld.search(canvas, { tour: [["SE", "#b87", 1800, 1], ["GB", "#fc0"]], pace: () => 1, at, found }) -> { end(), stop(), done }
//     tour: the countries with the colour they get (null: none, and at() isn't told), ms to look at it, and how long to get there (1: normal), the winner last. The light stands still in the middle, the world slides by below it
//     at(i, x, y): the light is on country i of the tour, its top is at x, y of the canvas (-1: on none)
//     found() is called when the light has the winner, before it zooms in; end(): everything at once, as it ends; stop(): no more drawing
//   T2kWorld.name("GB")   "Verenigd Koninkrijk"
//   T2kWorld.lasts(tour)   ms at pace 1 (a guess until the map is there)
window.T2kWorld = (() => {
  const BACK = "#0a0a0b", R = 102;                              // R: the light, px
  const CLOSE = .75;                                            // px per unit
  const LEG = 900, PER = .49, FOUND = 500, ZOOM = 1700;      // ms: from one country to the next (and per unit of distance), still at the last one, zooming in
  let names = null;                                             // made when it's asked for: that takes a moment
  const name = (code) => { try { return (names ||= new Intl.DisplayNames("nl", { type: "region" })).of(code); } catch { return code; } };
  const mid = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (t) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
  let here = null;                                              // the map, once it's there
  const lasts = (tour) => (here?.land[tour.at(-1)[0]] ? route(here, tour).all + ZOOM : 1.6e4);

  let world = null;
  function load() {
    return (world ||= fetch(new URL("data/world.json", document.baseURI)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((d) => {
      const read = (s) => { if (!s) return null; const v = s.split(",").map(Number), p = [[v[0], v[1]]]; for (let i = 2; i < v.length; i += 2) p.push([p.at(-1)[0] + v[i], p.at(-1)[1] + v[i + 1]]); return p; };
      const box = (p) => p.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
      const arcs = d.arcs.map(read), of = {}, list = [];        // of: the outline per country; list, shore, borders: { path, b: the box around it }
      for (const [c, { rings }] of Object.entries(d.land)) {
        const p = of[c] = new Path2D();
        for (const ring of rings) { let first = true; for (const i of ring) for (const [x, y] of i < 0 ? [...arcs[~i]].reverse() : arcs[i]) { first ? p.moveTo(x, y) : p.lineTo(x, y); first = false; } p.closePath(); }
        list.push({ path: p, b: box(rings.flat().flatMap((i) => arcs[i < 0 ? ~i : i])) });
      }
      const lines = (idx) => idx.map((i) => { const p = new Path2D(); arcs[i].forEach(([x, y], k) => (k ? p.lineTo(x, y) : p.moveTo(x, y))); return { path: p, b: box(arcs[i]) }; });
      return here = { ...d, of, list, shore: lines(d.coast), borders: lines(d.inland) };
    }).catch((e) => { world = null; throw e; }));
  }

  // The land. k: px per unit; view: [left, top, right, bottom] in units, only what's in there is drawn.
  function land(g, w, k, view) {
    const seen = (b) => b[0] < view[2] && b[2] > view[0] && b[1] < view[3] && b[3] > view[1], px = 1 / k, a = g.globalAlpha;
    const stroke = (l) => { for (const p of l) if (seen(p.b)) g.stroke(p.path); };
    g.lineJoin = g.lineCap = "round"; g.fillStyle = g.strokeStyle = "#fff";
    g.globalAlpha = a * .13; for (const p of w.list) if (seen(p.b)) g.fill(p.path, "evenodd");
    g.globalAlpha = a * .36; g.lineWidth = .8 * px; stroke(w.borders); g.globalAlpha = a * .95; g.lineWidth = 1.3 * px; stroke(w.shore);
    g.globalAlpha = a;
  }

  // Where the light is after t ms: a look at every country, a bit past the last one and back to it. legs: { p, q, t, ms, i }, from p to q, from
  // t on, i: which country of the tour is there (none: undefined), until: when it goes on.
  function route(w, tour) {
    const stops = tour.map(([c, , look, haste], i) => ({ i, look, haste, q: w.land[c]?.at })).filter((x) => x.q), { i: won, q: h } = stops.pop(), last = stops.at(-1)?.q || [h[0] - 500, h[1] + 200];
    const first = stops[0]?.q || last, from = [clamp(first[0] + (first[0] > w.w / 2 ? -700 : 700), 200, w.w - 200), clamp(first[1] + 420, 0, w.h)], dx = h[0] - last[0], dy = h[1] - last[1], far = Math.hypot(dx, dy) || 1;
    const past = [h[0] + (dx / far) * Math.min(240, far * .3), h[1] + (dy / far) * Math.min(140, far * .3)], legs = [];
    let p = from, t = 0;
    for (const [q, look, bend, i, haste = 1] of [...stops.map(({ q, i, look, haste }, n) => [q, look, n % 2 ? -.16 : .16, i, haste]), [past, 40, .1], [h, FOUND, 0, won]]) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]), ms = ((q === h ? LEG * .7 : LEG) + PER * d) * haste;
      legs.push({ p, q, t, ms, bend, i, until: t + ms + look }); t += ms + look; p = q;
    }
    return { all: t, legs, at: (ms) => {
      const l = legs.findLast((x) => ms >= x.t) || legs[0], u = ease(clamp((ms - l.t) / l.ms)), b = Math.sin(Math.PI * u) * l.bend;
      return { x: mid(l.p[0], l.q[0], u) - (l.q[1] - l.p[1]) * b, y: mid(l.p[1], l.q[1], u) + (l.q[0] - l.p[0]) * b, u, l, before: legs[legs.indexOf(l) - 1] };
    } };
  }

  function search(canvas, { tour, pace = () => 1, at = () => {}, found = () => {} }) {
    const home = tour.at(-1)[0];
    const it = { done: false }, g = canvas.getContext("2d"), lit = document.createElement("canvas"), x = lit.getContext("2d");
    let w = null, way = null, ms = 0, told = false, stopped = false, frame = 0, before = 0;
    const draw = () => {
      const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2.5, devicePixelRatio || 1);
      if (!W || !H) return;
      for (const c of [canvas, lit]) if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const spot = w.land[home].at, z = ease(clamp((ms - way.all) / ZOOM)), now = way.at(Math.min(ms, way.all)), { x: lx, y: ly, u, l: leg } = now;
      const fits = (i) => (i === undefined ? CLOSE : clamp(Math.min((.3 * W) / w.land[tour[i][0]].at[2], (.27 * H) / w.land[tour[i][0]].at[3]), .4, CLOSE * 2.4));      // zoomed in: big countries from further away, small ones from closer by
      const k0 = fits(now.before?.i) * (fits(leg.i) / fits(now.before?.i)) ** u, k1 = Math.max(k0, Math.min(CLOSE * 4, (.36 * W) / spot[2], (.3 * H) / spot[3])), k = k0 * (k1 / k0) ** z;
      const done = z ? (1 / k0 - 1 / k) / (1 / k0 - 1 / k1 || 1) : 0;
      const cx = mid(lx, spot[0], done), cy = mid(ly, spot[1], done), Y = H / 2;
      const X = (v) => (v - cx) * k + W / 2, Q = (v) => (v - cy) * k + Y, px = X(lx), py = Q(ly);
      const put = (c) => c.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (Y - cy * k)), view = [cx - W / 2 / k, cy - Y / k, cx + W / 2 / k, cy + (H - Y) / k];
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = BACK; g.fillRect(0, 0, canvas.width, canvas.height);
      const paint = (c, part) => { for (const l of way.legs) {      // the countries the light has been to keep their colour
        if (l.i === undefined) continue;
        const [code, ink] = tour[l.i], a = w.land[code].at, on = clamp((ms - l.t - l.ms * .82) / 350), top = l.i === tour.length - 1;
        if (!on || !ink) continue;
        const shape = w.of[code]; c.globalAlpha = on * part * (top ? 1 : ms > l.until ? .5 : .72); c.fillStyle = ink; c.fill(shape, "evenodd"); c.globalAlpha = on * part; c.strokeStyle = top ? "#fff" : ink; c.lineWidth = 1.6 / k; c.stroke(shape);
        if (a[2] * k < 7) { c.beginPath(); c.arc(a[0], a[1], 7 / k, 0, 7); c.fill(); c.stroke(); }      // an island you'd hardly see
      } };
      put(g); g.globalAlpha = .15; land(g, w, k, view); paint(g, .45);      // the dark: you can just see there's a world
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; x.clearRect(0, 0, lit.width, lit.height);
      x.fillStyle = `rgba(255, 255, 255, ${.075 * (1 - z)})`; x.fillRect(0, 0, lit.width, lit.height);
      const r = mid(R, Math.hypot(W, H), z * z), rim = (r + 3) / k, lamp = [Math.max(view[0], lx - rim), Math.max(view[1], ly - rim), Math.min(view[2], lx + rim), Math.min(view[3], ly + rim)];      // outside the light it's wiped out below
      put(x); x.globalAlpha = mid(1, .6, z); land(x, w, k, lamp); paint(x, 1);
      const light = x.createRadialGradient(px, py, 0, px, py, r);
      light.addColorStop(0, "#000"); light.addColorStop(.86, "#000"); light.addColorStop(1, "transparent");
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "destination-in"; x.fillStyle = light; x.fillRect(0, 0, W, H);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(lit, 0, 0);
      const stop = leg.i < tour.length - 1 && tour[leg.i][1] && ms > leg.t + leg.ms * .82 && ms < leg.until, a = stop && w.land[tour[leg.i][0]].at;
      stop ? at(leg.i, X(a[0]), Math.max(Q(a[1]) - Math.max(7, a[3] * k), Q(a[1]) - R)) : at(-1);
    };
    const tell = () => { if (!told) { told = true; found(); } };
    const step = (now) => {
      if (stopped || !canvas.isConnected) return;
      ms += Math.min(100, Math.max(0, now - before)) * pace(); before = now;
      if (ms >= way.all) tell();
      draw();
      if (ms >= way.all + ZOOM) it.done = true; else frame = requestAnimationFrame(step);
    };
    const size = new ResizeObserver(() => { if (w && (it.done || stopped)) draw(); });
    it.end = () => { ms = 1e9; stopped = it.done = true; cancelAnimationFrame(frame); tell(); if (w) draw(); };
    it.stop = () => { stopped = true; cancelAnimationFrame(frame); size.disconnect(); };
    it.ready = load().then((d) => {
      if (!d.land[home]) throw new Error(`No country ${home} on the map`);
      w = d; way = route(w, tour); size.observe(canvas);
      if (it.done) return draw();
      if (stopped) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return it.end();
      before = performance.now(); frame = requestAnimationFrame(step);
    }).catch((e) => { console.warn(e); it.done = true; at(-1); tell(); });
    return it;
  }
  return { name, lasts, load, search };
})();
