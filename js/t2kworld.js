// The world in Wrapped: a searchlight goes over a dark map, past your countries from number five to number one. The map is data/world.json
// (made with tools/world.py). No page needs it until search() is called; then it's fetched once.
//   T2kWorld.search(canvas, { tour: [["SE", "#b87"], ["GB", "#fc0"]], close, style, pace: () => 1, at, found }) -> { end(), stop(), style(name), done }
//     tour: the countries with the colour they get, the winner last
//     close: zoomed in, the light stands still in the middle and the world slides by below it (otherwise the light goes over the whole map)
//     at(i, x, y): the light is on country i of the tour, its top is at x, y of the canvas (-1: on none)
//     found() is called when the light has the winner, before it zooms in; end(): everything at once, as it ends; stop(): no more drawing
//   T2kWorld.STYLES   how the land looks: { key: name }        T2kWorld.name("GB")   "Verenigd Koninkrijk"
//   T2kWorld.lasts(tour, close)   ms at pace 1 (a guess until the map is there)
window.T2kWorld = (() => {
  const STYLES = { hoekig: "Hoekig", lijnen: "Fijn", vlak: "Vlak" };
  const BACK = "#0a0a0b";
  const WIDE = .62, MOST = 9, R = 96;                           // the height of the map on the screen; how far it zooms in at most; the light, px
  const CLOSE = .75, SLOW = 1.45;                               // zoomed in: px per unit; and how much longer the light takes then
  const LEG = 620, PER = .34, LOOK = 1400, FOUND = 500, ZOOM = 1700;      // ms: from one country to the next (and per unit of distance), a look at it, still at the last one, zooming in
  let names = null;                                             // made when it's asked for: that takes a moment
  const name = (code) => { try { return (names ||= new Intl.DisplayNames("nl", { type: "region" })).of(code); } catch { return code; } };
  const mid = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (t) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
  let here = null;                                              // the map, once it's there
  const lasts = (tour, close) => (here?.land[tour.at(-1)[0]] ? route(here, tour, close).all + ZOOM : 1.6e4);

  let world = null;
  function load() {
    return (world ||= fetch(new URL("data/world.json", document.baseURI)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((d) => {
      const read = (s) => { if (!s) return null; const v = s.split(",").map(Number), p = [[v[0], v[1]]]; for (let i = 2; i < v.length; i += 2) p.push([p.at(-1)[0] + v[i], p.at(-1)[1] + v[i + 1]]); return p; };
      const box = (p) => p.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
      const part = (path, b) => ({ path, b });
      const drawn = (pack, rings) => {                          // the map from these arcs; rings: per country
        const arcs = pack.map(read), of = {}, all = new Path2D(), list = [];
        for (const [c, l] of Object.entries(rings)) {
          const p = of[c] = new Path2D();
          for (const ring of l) { let first = true; for (const i of ring) for (const [x, y] of i < 0 ? [...arcs[~i]].reverse() : arcs[i]) { first ? p.moveTo(x, y) : p.lineTo(x, y); first = false; } p.closePath(); }
          all.addPath(p); list.push(part(p, box(l.flat().flatMap((i) => arcs[i < 0 ? ~i : i]))));
        }
        const lines = (idx) => { const l = idx.filter((i) => arcs[i]).map((i) => { const p = new Path2D(); arcs[i].forEach(([x, y], k) => (k ? p.lineTo(x, y) : p.moveTo(x, y))); return part(p, box(arcs[i])); }), all = new Path2D(); for (const x of l) all.addPath(x.path); return { all, list: l }; };
        return { all: { all, list }, coast: lines(d.coast), inland: lines(d.inland), of };
      };
      return here = { ...d, fine: drawn(d.arcs, Object.fromEntries(Object.entries(d.land).map(([c, x]) => [c, x.rings]))), rough: drawn(d.low.arcs, d.low.land) };
    }).catch((e) => { world = null; throw e; }));
  }

  // The land in one of the styles, the same from far away and close by; k: px per unit.
  // view: [left, top, right, bottom] in units: only what's in there is drawn (null: all of it).
  const sort = (w, style) => (style === "hoekig" ? w.rough : w.fine);
  function land(g, world, style, k, view) {
    const w = sort(world, style), seen = (b) => b[0] < view[2] && b[2] > view[0] && b[1] < view[3] && b[3] > view[1];
    const fill = (x) => { if (!view) return g.fill(x.all, "evenodd"); for (const p of x.list) if (seen(p.b)) g.fill(p.path, "evenodd"); }, stroke = (x) => { if (!view) return g.stroke(x.all); for (const p of x.list) if (seen(p.b)) g.stroke(p.path); };
    const px = 1 / k, a = g.globalAlpha;
    g.lineJoin = g.lineCap = "round"; g.fillStyle = g.strokeStyle = "#fff";
    if (style === "vlak") {
      g.globalAlpha = a * .3; fill(w.all); g.globalAlpha = a; g.strokeStyle = BACK; g.lineWidth = 1.4 * px; stroke(w.inland);
    } else {
      g.globalAlpha = a * .13; fill(w.all); g.globalAlpha = a * .36; g.lineWidth = .8 * px; stroke(w.inland); g.globalAlpha = a * .95; g.lineWidth = 1.3 * px; stroke(w.coast);
    }
    g.globalAlpha = a;
  }

  // Where the light is after t ms: a look at every country, a bit past the last one and back to it. legs: { p, q, t, ms, i }, from p to q, from
  // t on, i: which country of the tour is there (none: undefined), until: when it goes on.
  function route(w, tour, close) {
    const slow = close ? SLOW : 1, stops = tour.map(([c], i) => ({ i, q: w.land[c]?.at })).filter((x) => x.q), { i: won, q: h } = stops.pop(), last = stops.at(-1)?.q || [h[0] - 500, h[1] + 200];
    const first = stops[0]?.q || last, from = [clamp(first[0] + (first[0] > w.w / 2 ? -700 : 700), 200, w.w - 200), clamp(first[1] + 420, 0, w.h)], dx = h[0] - last[0], dy = h[1] - last[1], far = Math.hypot(dx, dy) || 1;
    const past = [h[0] + (dx / far) * Math.min(240, far * .3), h[1] + (dy / far) * Math.min(140, far * .3)], legs = [];
    let p = from, t = 0;
    for (const [q, look, bend, i] of [...stops.map(({ q, i }, n) => [q, LOOK, n % 2 ? -.16 : .16, i]), [past, 40, .1], [h, FOUND, 0, won]]) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]), ms = ((q === h ? LEG * .7 : LEG) + PER * d) * slow;
      legs.push({ p, q, t, ms, bend, i, until: t + ms + look }); t += ms + look; p = q;
    }
    return { all: t, legs, at: (ms) => {
      const l = legs.findLast((x) => ms >= x.t) || legs[0], u = ease(clamp((ms - l.t) / l.ms)), b = Math.sin(Math.PI * u) * l.bend;
      return { x: mid(l.p[0], l.q[0], u) - (l.q[1] - l.p[1]) * b, y: mid(l.p[1], l.q[1], u) + (l.q[0] - l.p[0]) * b, u, l, before: legs[legs.indexOf(l) - 1] };
    } };
  }

  function search(canvas, { tour, close = false, style = "hoekig", pace = () => 1, at = () => {}, found = () => {} }) {
    const home = tour.at(-1)[0];
    const it = { done: false }, g = canvas.getContext("2d"), lit = document.createElement("canvas"), x = lit.getContext("2d");
    let w = null, way = null, ms = 0, told = false, stopped = false, frame = 0, before = 0;
    let sheet = null;                                           // the whole map as a picture: all it takes until it zooms in
    const flat = (k, dpr) => {
      const key = `${style} ${k} ${dpr}`;
      if (sheet?.key === key) return sheet;
      sheet = document.createElement("canvas"); sheet.key = key; sheet.width = Math.ceil((w.w + 200) * k * dpr); sheet.height = Math.ceil(w.h * k * dpr);
      const s = sheet.getContext("2d"); s.setTransform(dpr * k, 0, 0, dpr * k, dpr * k * 100, 0); land(s, w, style, k, null);
      return sheet;
    };
    const draw = () => {
      const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2.5, devicePixelRatio || 1);
      if (!W || !H) return;
      for (const c of [canvas, lit]) if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const spot = w.land[home].at, z = ease(clamp((ms - way.all) / ZOOM)), now = way.at(Math.min(ms, way.all)), { x: lx, y: ly, u, l: leg } = now;
      const fits = (i) => (i === undefined ? CLOSE : clamp(Math.min((.3 * W) / w.land[tour[i][0]].at[2], (.27 * H) / w.land[tour[i][0]].at[3]), .4, CLOSE * 2.4));      // zoomed in: big countries from further away, small ones from closer by
      const k0 = close ? fits(now.before?.i) * (fits(leg.i) / fits(now.before?.i)) ** u : (WIDE * H) / w.h, k1 = close ? Math.max(k0, Math.min(CLOSE * 4, (.36 * W) / spot[2], (.3 * H) / spot[3])) : Math.max(k0, Math.min(k0 * MOST, (.36 * W) / spot[2], (.14 * H) / spot[3])), k = k0 * (k1 / k0) ** z;
      const sway = close ? 0 : 9 * (1 - z), half = W / 2 / k0, cx0 = close ? lx : clamp(lx, half * .8, w.w - half * .8), done = z ? (1 / k0 - 1 / k) / (1 / k0 - 1 / k1 || 1) : 0;
      const cx = mid(cx0, spot[0], done), cy = mid(close ? ly : w.h / 2, spot[1], done), Y = H * (close ? .5 : mid(.46, .48, z));
      const X = (v) => (v - cx) * k + W / 2 + sway * Math.sin(ms / 410), Q = (v) => (v - cy) * k + Y + sway * Math.cos(ms / 530), px = X(lx), py = Q(ly);
      const put = (c) => c.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (Y - cy * k)), view = [cx - W / 2 / k, cy - Y / k, cx + W / 2 / k, cy + (H - Y) / k];
      const world = (c) => (z || close ? land(c, w, style, k, view) : c.drawImage(flat(k0, dpr), -100, 0, w.w + 200, w.h));
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = BACK; g.fillRect(0, 0, canvas.width, canvas.height);
      const paint = (c, part) => { for (const l of way.legs) {      // the countries the light has been to keep their colour
        if (l.i === undefined) continue;
        const [code, ink] = tour[l.i], a = w.land[code].at, on = clamp((ms - l.t - l.ms * .82) / 350), top = l.i === tour.length - 1;
        if (!on) continue;
        const shape = sort(w, style).of[code]; c.globalAlpha = on * part * (top ? 1 : ms > l.until ? .5 : .72); c.fillStyle = ink; c.fill(shape, "evenodd"); c.globalAlpha = on * part; c.strokeStyle = top ? "#fff" : ink; c.lineWidth = 1.6 / k; c.stroke(shape);
        if (a[2] * k < 7) { c.beginPath(); c.arc(a[0], a[1], 7 / k, 0, 7); c.fill(); c.stroke(); }      // an island you'd hardly see
      } };
      put(g); g.globalAlpha = close ? .15 : .09; world(g); paint(g, .45);      // the dark: you can just see there's a world
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; x.clearRect(0, 0, lit.width, lit.height);
      x.fillStyle = `rgba(255, 255, 255, ${.075 * (1 - z)})`; x.fillRect(0, 0, lit.width, lit.height);
      put(x); x.globalAlpha = mid(1, .6, z); world(x); paint(x, 1);
      const r = mid(R * (close ? 1.06 : 1 + .04 * Math.sin(ms / 300)), Math.hypot(W, H), z * z), light = x.createRadialGradient(px, py, 0, px, py, r);
      light.addColorStop(0, "#000"); light.addColorStop(.86, "#000"); light.addColorStop(1, "transparent");
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "destination-in"; x.fillStyle = light; x.fillRect(0, 0, W, H);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(lit, 0, 0);
      const stop = leg.i < tour.length - 1 && ms > leg.t + leg.ms * .82 && ms < leg.until, a = stop && w.land[tour[leg.i][0]].at;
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
    it.style = (s) => { style = s; if (w) draw(); };
    it.ready = load().then((d) => {
      if (!d.land[home]) throw new Error(`No country ${home} on the map`);
      w = d; way = route(w, tour, close); size.observe(canvas);
      if (it.done) return draw();
      if (stopped) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return it.end();
      before = performance.now(); frame = requestAnimationFrame(step);
    }).catch((e) => { console.warn(e); it.done = true; at(-1); tell(); });
    return it;
  }
  return { STYLES, name, lasts, load, search };
})();
