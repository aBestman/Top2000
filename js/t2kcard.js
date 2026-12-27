// The picture for Android's player while Radio 2 plays in the app, drawn on the phone. The player's layout is Android's own: ours are the title,
// the artist and this square. The song is in the words, as Samsung writes those in all three places, so the picture leaves it out.
// Measured on Samsung's (One UI, 27 Dec 2026):
//   quick panel: only the strip y 305-695, darkened: some 45% is left at its top, 15% at its bottom. On it: the output at the top left
//                ("HK Onyx Studio 7": to x 250) and right, so the place, the change and the badges stand in between; the words on one line (y 422); a bar that
//                can't be turned off (y 485-499, x 64-933), so nothing is there; the button (500, 603), the label of a record.
//   lock screen: nearly the whole square, as bright as it is, with the words at y 770-860. Above the strip: the position in each edition.
//   the pill at the bottom of the home and lock screen: the words on one line, some 34 characters, and the square as a tiny circle.
self.T2kCard = (() => {
  const W = 1000, H = 1000, PAD = 60, FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', BLACK = "10, 10, 11";
  const WHITE = "#fff", SOFT = "#cfcfd4", UP = "#6fdc9a", DOWN = "#ff8f8f", GOOD = "#35e08a", BAD = "#ff4646";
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
  function moved(c, s, x, y, size) {                            // ▲ 29, from x; gives where it ends
    const d = change(s);
    if (d.word) return x + text(c, d.word, x, y, { size, color: UP });
    if (!d.by) return x + text(c, "–", x, y, { size, color: SOFT });
    const w = size * 0.62, top = y - size * 0.68, low = y - size * 0.04, up = d.by > 0;
    c.fillStyle = up ? UP : DOWN; c.beginPath();
    c.moveTo(x, up ? low : top); c.lineTo(x + w, up ? low : top); c.lineTo(x + w / 2, up ? top : low); c.fill();
    x += w + size * 0.22;
    return x + text(c, fmt(Math.abs(d.by)), x, y, { size });
  }
  function record(c, x, y) {                                    // the button of the player covers its label
    c.lineWidth = 2;
    for (let r = 84; r < 420; r += 14) { c.strokeStyle = `rgba(255, 255, 255, ${(0.3 * (1 - r / 420)).toFixed(3)})`; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); }
    c.fillStyle = `rgba(${BLACK}, .55)`; c.beginPath(); c.arc(x, y, 62, 0, 7); c.fill();
    c.strokeStyle = "#ff2a32"; c.lineWidth = 6; c.stroke();
    c.fillStyle = WHITE; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill();
  }
  function graph(c, s, years) {                                 // the position in each edition, the highest on top
    const n = years.length, inList = s.p.map((p, i) => (p ? i : -1)).filter((i) => i >= 0), all = inList.map((i) => s.p[i]), best = Math.min(...all), worst = Math.max(...all);
    const from = Math.min(inList[0], n - 8), y0 = 112, y1 = 236, size = 32;      // a song that's new in the list: its last 8 editions, or it's a dot in the corner
    const x = (i) => PAD + 12 + ((i - from) / (n - 1 - from)) * (W - 2 * PAD - 24), y = (p) => (all.length < 2 ? y0 : y0 + ((p - best) / Math.max(worst - best, 9)) * (y1 - y0));
    c.lineJoin = c.lineCap = "round"; c.strokeStyle = c.fillStyle = WHITE; c.lineWidth = 8; c.shadowColor = "rgba(0, 0, 0, .8)"; c.shadowBlur = 12; c.beginPath();
    for (const i of inList) if (s.p[i - 1]) c.lineTo(x(i), y(s.p[i])); else c.moveTo(x(i), y(s.p[i]));
    c.stroke(); c.shadowBlur = 0;
    for (const i of inList) if (!s.p[i - 1] && !s.p[i + 1]) { c.beginPath(); c.arc(x(i), y(s.p[i]), 8, 0, 7); c.fill(); }      // a year on its own
    const mark = (p, color, dy, word) => {
      const at = inList.filter((i) => s.p[i] === p), i = at.at(-1), label = word || `#${fmt(p)} · ${at.length > 1 ? `${at.length} times` : years[i]}`;
      c.fillStyle = `rgb(${BLACK})`; c.beginPath(); c.arc(x(i), y(p), 18, 0, 7); c.fill(); c.fillStyle = color; c.beginPath(); c.arc(x(i), y(p), 12, 0, 7); c.fill();
      font(c, size); const half = c.measureText(label).width / 2;
      text(c, label, Math.max(PAD + half, Math.min(W - PAD - half, x(i))), y(p) + dy, { size, align: "center" });
    };
    if (all.length < 2) return mark(best, GOOD, -34, "First time in the list");
    if (worst > best) mark(worst, BAD, 50);
    mark(best, GOOD, -30);
  }
  function back(c, img) {                                       // the cover under a heavy vignette
    c.fillStyle = `rgb(${BLACK})`; c.fillRect(0, 0, W, H);
    if (!img) return;
    c.drawImage(img, 0, 0, W, H);
    const g = c.createRadialGradient(W / 2, H / 2, W * 0.1, W / 2, H / 2, W * 0.72); g.addColorStop(0, `rgba(${BLACK}, .6)`); g.addColorStop(0.55, `rgba(${BLACK}, .8)`); g.addColorStop(1, `rgba(${BLACK}, .95)`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const low = c.createLinearGradient(0, 700, 0, 860); low.addColorStop(0, `rgba(${BLACK}, 0)`); low.addColorStop(1, `rgba(${BLACK}, .55)`);      // under Android's words
    c.fillStyle = low; c.fillRect(0, 700, W, 300);
  }
  // icons: the paths of the badges, on a 16 x 16 grid, or a number (js/t2klist.js); gives where they end
  function badges(c, icons, x, y, r = 20) {
    for (const d of icons) {
      c.fillStyle = "rgba(255, 255, 255, .16)"; c.strokeStyle = "rgba(255, 255, 255, .75)"; c.lineWidth = 2; c.beginPath(); c.arc(x + r, y, r, 0, 7); c.fill(); c.stroke();
      if (/^\d+$/.test(d)) text(c, d, x + r, y + 8, { size: 22, weight: 800, align: "center" });
      else { c.save(); c.translate(x + r - 12.8, y - 12.8); c.scale(1.6, 1.6); c.strokeStyle = WHITE; c.lineWidth = 1.7; c.lineCap = c.lineJoin = "round"; c.stroke(new Path2D(d)); c.restore(); }
      x += 2 * r + 10;
    }
    return x - 10;
  }
  // s: { t, a, y, p: [position in each edition, 0 = not in it] }; img: the cover (ImageBitmap) or null; next: { t, a } or nothing; gives the drawing
  function draw({ s, years, img, icons = [], next }) {
    const canvas = new OffscreenCanvas(W, H), c = canvas.getContext("2d"), mid = { align: "center" };
    back(c, img);
    record(c, W / 2, 603);
    const place = `#${fmt(s.p.at(-1))}`, gap = 22;                // one row: the place, the change and the badges that still fit
    font(c, 50, 800); const left = c.measureText(place).width + gap, both = left + moved(new OffscreenCanvas(1, 1).getContext("2d"), s, 0, 0, 42);
    const wide = (n) => (n ? gap + n * 50 - 10 : 0); while (icons.length && both + wide(icons.length) > 450) icons = icons.slice(0, -1);
    const x = (W - both - wide(icons.length)) / 2;
    text(c, place, x, 380, { size: 50, weight: 800 });
    moved(c, s, x + left, 380, 42);
    badges(c, icons, x + both + gap, 364);
    graph(c, s, years);
    if (next) text(c, `Next up: ${next.t} – ${next.a}`, W / 2, 925, { ...mid, size: 32, weight: 600, max: 780, min: 24 });
    return canvas;
  }
  const cover = async (hash) => { try { return await createImageBitmap(await (await fetch(`https://cdn-images.dzcdn.net/images/cover/${hash}/500x500-000000-80-0-0.jpg`, { referrerPolicy: "no-referrer", credentials: "omit" })).blob()); } catch { return null; } };
  // On trial: ?card=on in the address turns it on, on this device only; ?card=off turns it off. Everybody else keeps the cover.
  const KEY = "t2k-card";
  try { const asked = new URLSearchParams(location.search).get("card"); if (asked) asked !== "off" ? localStorage.setItem(KEY, "on") : localStorage.removeItem(KEY); } catch {}
  const on = () => { try { return Boolean(localStorage.getItem(KEY)); } catch { return false; } };
  let last = null;                                              // the address of the picture that's on; the one before is let go
  // The title: the place goes first and then the change, as far as they fit in the pill together with the song and the artist
  function words(s) {
    const d = change(s), place = `#${fmt(s.p.at(-1))}`, by = d.word || (d.by ? `${d.by > 0 ? "▲" : "▼"}${fmt(Math.abs(d.by))}` : "");
    return [[place, by], [place]].map((x) => [...x.filter(Boolean), s.t].join(" ")).find((t) => t.length + 3 + s.a.length <= 34) || s.t;
  }
  // Once per song: { title, artist, src } or null (off, or it can't be drawn: then the cover stays)
  async function make(s, years, url, { icons, next } = {}) {
    if (!on()) return null;
    try {
      const img = url && (await fetch(url, { referrerPolicy: "no-referrer", credentials: "omit" }).then((r) => r.blob()).then(createImageBitmap).catch(() => null));
      const blob = await draw({ s, years, img, icons, next }).convertToBlob({ type: "image/jpeg", quality: 0.85 }), src = URL.createObjectURL(blob), old = last;
      img?.close?.();
      last = src; if (old) setTimeout(() => URL.revokeObjectURL(old), 30000);
      return { title: words(s), artist: s.a, src };
    } catch (e) { console.warn("The picture of the player: " + e.message); return null; }
  }
  return { draw, cover, make, on, words };
})();
