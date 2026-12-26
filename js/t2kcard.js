// The picture for Android's player (notifications, quick panel, lock screen) while Radio 2 plays in the app, drawn on the phone. The player's
// layout is Android's own: ours are the title, the artist and this square. It shows it small, or as the background, cut to a wide strip:
// so what counts is in the middle half, from BAND on.
//   all:  everything in the picture
//   line: the text stays text; the graph as a line over the cover, behind it
//   tile: the text stays text; the position, big enough for a small square, and the line
self.T2kCard = (() => {
  const W = 1000, H = 1000, PAD = 60, BAND = 260, FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', BLACK = "10, 10, 11";
  const WHITE = "#fff", SOFT = "#cfcfd4", UP = "#6fdc9a", DOWN = "#ff8f8f", RED = "#d9151b";
  const fmt = (n) => n.toLocaleString("en-GB"), font = (c, size, weight = 700) => { c.font = `${weight} ${size}px ${FONT}`; };
  function text(c, s, x, y, { size = 42, weight = 700, color = WHITE, align = "left", max = W, min = size } = {}) {      // shrinks to min, then gets cut off; gives its width
    font(c, size, weight);
    while (size > min && c.measureText(s).width > max) font(c, (size -= 2), weight);
    if (c.measureText(s).width > max) { while (s.length > 1 && c.measureText(s + "…").width > max) s = s.slice(0, -1).trimEnd(); s += "…"; }
    c.fillStyle = color; c.textAlign = align; c.shadowColor = "rgba(0, 0, 0, .75)"; c.shadowBlur = 14;
    c.fillText(s, x, y);
    c.shadowBlur = 0;
    return c.measureText(s).width;
  }
  function change(s) {                                          // since the edition before
    const now = s.p.at(-1), was = s.p.at(-2);
    if (!was) return s.p.slice(0, -1).some(Boolean) ? { word: "Back" } : { word: "New" };
    return { by: was - now };
  }
  function place(c, s, x, y, size) {                            // #917 ▲ 29, from x; gives where it ends
    x += text(c, `#${fmt(s.p.at(-1))}`, x, y, { size, weight: 800 }) + size * 0.3;
    const d = change(s), small = Math.round(size * 0.58);
    if (d.word) return x + text(c, d.word, x, y, { size: small, color: UP });
    if (!d.by) return x + text(c, "–", x, y, { size: small, color: SOFT });
    const w = small * 0.62, top = y - small * 0.68, low = y - small * 0.06, up = d.by > 0;
    c.fillStyle = up ? UP : DOWN; c.beginPath();
    c.moveTo(x, up ? low : top); c.lineTo(x + w, up ? low : top); c.lineTo(x + w / 2, up ? top : low); c.fill();
    x += w + small * 0.28;
    return x + text(c, fmt(Math.abs(d.by)), x, y, { size: small });
  }
  function graph(c, s, years, x0, x1, y0, y1, size = 0) {       // the position in each edition, the highest on top; size: of its texts, 0: only the line
    const n = years.length, inList = s.p.map((p, i) => (p ? i : -1)).filter((i) => i >= 0), all = inList.map((i) => s.p[i]), best = Math.min(...all), worst = Math.max(...all);
    const axis = y1 - size * 1.25, top = y0 + size * 1.45, low = axis - size * 1.55, a = x0 + 10, b = x1 - 10;
    const x = (i) => a + (i / (n - 1)) * (b - a), y = (p) => (all.length < 2 ? (top + low) / 2 : top + ((p - best) / Math.max(worst - best, 9)) * (low - top));
    if (size) {
      c.strokeStyle = "rgba(255, 255, 255, .28)"; c.lineWidth = 2; c.beginPath(); c.moveTo(x0, axis); c.lineTo(x1, axis); c.stroke();
      text(c, String(years[0]), x0, y1, { size, weight: 500, color: SOFT }); text(c, String(years.at(-1)), x1, y1, { size, weight: 500, color: SOFT, align: "right" });
    }
    c.lineJoin = c.lineCap = "round"; c.strokeStyle = WHITE; c.lineWidth = size ? 7 : 12; c.shadowColor = "rgba(0, 0, 0, .7)"; c.shadowBlur = 12; c.beginPath();
    for (const i of inList) { if (s.p[i - 1]) c.lineTo(x(i), y(s.p[i])); else { c.moveTo(x(i), y(s.p[i])); } }
    c.stroke(); c.shadowBlur = 0; c.fillStyle = WHITE;
    for (const i of inList) if (!s.p[i - 1] && !s.p[i + 1]) { c.beginPath(); c.arc(x(i), y(s.p[i]), 8, 0, 7); c.fill(); }      // a year on its own
    const mark = (p, color, dy, word) => {
      const at = inList.filter((i) => s.p[i] === p), i = at.at(-1), cx = x(i), label = word || `#${fmt(p)} · ${at.length > 1 ? `${at.length} times` : years[i]}`;
      c.fillStyle = `rgb(${BLACK})`; c.beginPath(); c.arc(cx, y(p), size ? 17 : 23, 0, 7); c.fill(); c.fillStyle = color; c.beginPath(); c.arc(cx, y(p), size ? 12 : 15, 0, 7); c.fill();
      if (!size) return;
      font(c, size); const half = c.measureText(label).width / 2;
      text(c, label, Math.max(x0 + half, Math.min(x1 - half, cx)), y(p) + dy, { size, align: "center" });
    };
    if (all.length < 2) return mark(best, "#35d07f", -size * 0.8, "First time in the list");
    if (worst > best) mark(worst, "#ff3b3b", size * 1.35);
    mark(best, "#35d07f", -size * 0.75);
  }
  function back(c, img, dark) {                                 // the cover under a heavy vignette
    c.fillStyle = `rgb(${BLACK})`; c.fillRect(0, 0, W, H);
    if (img) c.drawImage(img, 0, 0, W, H);
    const g = c.createRadialGradient(W / 2, H / 2, W * 0.1, W / 2, H / 2, W * 0.72); g.addColorStop(0, `rgba(${BLACK}, ${dark})`); g.addColorStop(0.55, `rgba(${BLACK}, ${(1 + dark) / 2})`); g.addColorStop(1, `rgba(${BLACK}, .95)`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  const people = (l) => (l.length > 3 ? [...l.slice(0, 2), `${l.length - 2} others`] : l);
  const voted = (l) => { const w = people(l); return w.length ? `♥ ${w.length > 1 ? `${w.slice(0, -1).join(", ")} and ${w.at(-1)}` : w[0]}` : ""; };
  // s: { t, a, y, p: [position in each edition, 0 = not in it] }; img: the cover (ImageBitmap) or null; gives the drawing
  function draw(kind, { s, years, img, by = [] }) {
    const canvas = new OffscreenCanvas(W, H), c = canvas.getContext("2d"), who = voted(by), R = W - PAD;
    back(c, img, kind === "all" ? 0.62 : kind === "line" ? 0.3 : 0.5);
    if (kind === "all") {
      const end = place(c, s, PAD, BAND + 62, 60);
      if (who) text(c, who, R, BAND + 60, { size: 34, weight: 600, align: "right", max: R - end - 30, min: 28 });
      text(c, s.t, PAD, BAND + 134, { size: 62, weight: 800, max: R - PAD, min: 44 });
      text(c, `${s.a}${s.y ? ` · ${s.y}` : ""}`, PAD, BAND + 182, { size: 36, weight: 500, color: SOFT, max: R - PAD, min: 30 });
      graph(c, s, years, PAD, R, BAND + 210, W - BAND - 6, 32);
    } else if (kind === "line") graph(c, s, years, 30, W - 30, BAND + 50, W - BAND - 50);
    else {
      const wide = (size) => place(new OffscreenCanvas(1, 1).getContext("2d"), s, 0, 0, size), size = Math.min(190, 190 * (880 / wide(190)));
      place(c, s, (W - wide(size)) / 2, BAND + 200, size);
      graph(c, s, years, PAD, R, BAND + 270, W - BAND - 20);
    }
    return canvas;
  }
  // The player's own words with it: { title, artist }
  function words(kind, s, by = []) {
    if (kind === "all") return { title: "NPO Radio 2", artist: "Top 2000" };
    const d = change(s), moved = d.word || (d.by ? `${d.by > 0 ? "▲" : "▼"}${fmt(Math.abs(d.by))}` : "");
    return { title: kind === "line" ? `#${fmt(s.p.at(-1))}${moved ? ` ${moved}` : ""} · ${s.t}` : s.t, artist: [s.a, voted(by)].filter(Boolean).join(" · ") };
  }
  const cover = async (hash) => { try { return await createImageBitmap(await (await fetch(`https://cdn-images.dzcdn.net/images/cover/${hash}/500x500-000000-80-0-0.jpg`, { referrerPolicy: "no-referrer", credentials: "omit" })).blob()); } catch { return null; } };
  // On trial: ?card=all, line or tile in the address turns it on, on this device only; ?card=off turns it off. Everybody else keeps the cover.
  const KEY = "t2k-card", KINDS = ["all", "line", "tile"];
  try { const asked = new URLSearchParams(location.search).get("card"); if (asked) KINDS.includes(asked) ? localStorage.setItem(KEY, asked) : localStorage.removeItem(KEY); } catch {}
  const kind = () => { try { const k = localStorage.getItem(KEY); return KINDS.includes(k) ? k : null; } catch { return null; } };
  let last = null;                                              // the address of the picture that's on; the one before is let go
  // Once per song: { title, artist, src } or null (off, or it can't be drawn: then the cover stays)
  async function make(s, years, url, by) {
    const k = kind();
    if (!k) return null;
    try {
      const img = url && (await fetch(url, { referrerPolicy: "no-referrer", credentials: "omit" }).then((r) => r.blob()).then(createImageBitmap).catch(() => null));
      const blob = await draw(k, { s, years, img, by }).convertToBlob({ type: "image/jpeg", quality: 0.85 }), src = URL.createObjectURL(blob), old = last;
      img?.close?.();
      last = src; if (old) setTimeout(() => URL.revokeObjectURL(old), 30000);
      return { ...words(k, s, by), src };
    } catch (e) { console.warn("The picture of the player: " + e.message); return null; }
  }
  return { draw, words, cover, make, kind };
})();
