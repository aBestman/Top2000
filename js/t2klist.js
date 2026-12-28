// The Top 2000 list (index.html): one edition, all 2000 songs, with the change since another edition.
// The lists and the labels come from js/lists.js (Engine.t2k).
// Tap a song for its chart, then its artist for all the artist's songs in that edition.
// Two lists in the same format, each with its own edition, search and place: the Top 2000 and your own (see "two lists").
// Address: ?list=own&year=2025&since=2020&artist=queen (since=none: no changes shown); only=queen, song=12, released=1975, voter=Ab (initials) or label=record: what you searched; list=you or list=story: the other tabs (js/t2kyou.js). Nothing = Wrapped if you have an own list.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n).toLocaleString("en-GB");

  // The labels: name, explanation, icon (lines on a 16 × 16 grid). Same meaning as T2K_LABEL in top2000.js; they
  // always compare with the edition right before, whatever "Change since" says. ("out" never shows in a list of
  // the songs that are in it.)
  const LABEL = {
    new: ["New", "In the Top 2000 for the very first time", "M8 2v12M2 8h12"],
    back: ["Returned", "Back after missing the edition before", "M6 4 2.5 7.5 6 11M3 7.5h6.5a3.5 3.5 0 0 1 0 7H8"],
    comeback: ["Comeback", "Back after five or more editions away", "M13.5 8a5.5 5.5 0 1 1-1.8-4.1M13.5 1.8v3h-3"],
    record: ["Record", "Its highest position ever", "M4.5 2.5h7v4a3.5 3.5 0 0 1-7 0zM8 10v3.5M5 13.5h6M4.5 4H2.3c0 2.2.9 3.3 2.5 3.5M11.5 4h2.2c0 2.2-.9 3.3-2.5 3.5"],
    top10: ["First top 10", "In the top 10 for the first time", "m8 1.8 1.9 4 4.3.5-3.2 3 .9 4.4L8 11.5l-3.9 2.2.9-4.4-3.2-3 4.3-.5z"],
    top100: ["First top 100", "In the top 100 for the first time", "m8 1.8 1.9 4 4.3.5-3.2 3 .9 4.4L8 11.5l-3.9 2.2.9-4.4-3.2-3 4.3-.5z"],
    climber: ["Big climber", "250 or more places higher than the edition before", "m3 8.5 5-5 5 5M3 13l5-5 5 5"],
    crash: ["Crash", "250 or more places lower than the edition before", "m3 7.5 5 5 5-5M3 3l5 5 5-5"],
    rising: ["Rising streak", "Higher three editions in a row", "M2 12.5 6 8l3 2.5L14 4M10 4h4v4"],
    falling: ["Falling streak", "Lower three editions in a row", "M2 3.5 6 8l3-2.5L14 12M10 12h4V8"],
    evergreen: ["Evergreen", "In every edition so far", "M8 1.5 4.5 6h2L3 11h10L9.5 6h2zM8 11v3.5"],
    fresh: ["Fresh release", "Released that year or the year before", "M6 12.5V3l7-1.5V11M6 12.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"],
  };
  LABEL.escape = ["Great Escape", "Expected to drop out, but still in the list", "M2 2.8 6.4 11 12.6 3M8.9 3.3l3.8-.4.5 3.8M2 14h12"];
  LABEL.last = ["Last Call", "Expected to drop out in the next edition", "M4 2h8M4 14h8M5 2v2.5L8 8l3-3.5V2M5 14v-2.5L8 8l3 3.5V14M6.8 12.5h2.4"];
  LABEL.liked = ["Liked", "Your hearts, on this device", "M8 13.6 2.9 8.5a3.2 3.2 0 0 1 4.5-4.6l.6.6.6-.6a3.2 3.2 0 0 1 4.5 4.6z"];
  // Your hearts, by artist and title (the numbers of the songs can change with a new edition). On this device only.
  const LIKES = "t2k-likes", likeKey = (s) => `${s.a}|${s.t}`;
  let likes = new Set();
  try { likes = new Set(JSON.parse(localStorage.getItem(LIKES)) || []); } catch {}
  const heart = (s) => `<button type="button" class="heart" data-like aria-pressed="${likes.has(likeKey(s))}" aria-label="Like" title="Like">${icon(LABEL.liked[2])}</button>`;
  const NUM = { top10: "10", top100: "100" };                   // icon only: the number says it better than a star
  const icon = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;

  let T = null, year = null, since = null, artist = null, filter = null;      // since: an edition before `year`, or null = no changes; artist: key or null = the whole list;
                                                                // filter: { artist: key } or { song: id } chosen in the search box, { released: year }, { voter: name } or { label: key }, or null
  let perArtist = null, home = null;                            // see songsOf() and leave()
  let kind = "t2k";                                             // which of the two lists; `kept` has what was on screen of the other (see "two lists")
  const kept = {};
  const before = (y) => T.years[T.years.indexOf(y) - 1] ?? null;

  // ---------------------------------------------------------------- one song
  function change(s, yi, ci, years = T.years) {
    if (ci < 0) return { html: "" };
    const now = s.p[yi], was = s.p[ci], from = years[ci];
    if (!now) return { type: "out", html: `<span class="chg word gone" title="#${was} in ${from}">Out</span>` };
    if (!was) {
      const known = s.p.slice(0, ci).some(Boolean);
      return { type: known ? "back" : "new", html: `<span class="chg word" title="${known ? `Not in ${from}, but in an earlier edition` : `Not in any edition up to ${from}`}">${known ? "Back" : "New"}</span>` };
    }
    const n = was - now;
    if (!n) return { html: `<span class="chg same" title="Same place as in ${from}"><span class="sr">same place</span></span>` };
    return { html: `<span class="chg ${n > 0 ? "up" : "down"}" title="#${was} in ${from}"><span class="sr">${n > 0 ? "up" : "down"}</span>${fmt(Math.abs(n))}</span>` };
  }
  // A song that isn't in this edition: the last edition it was in, or (for an older edition) the first one later on.
  function elsewhere(s, yi) {
    let i = yi - 1;
    while (i >= 0 && !s.p[i]) i--;
    const later = i < 0;
    if (later) for (i = yi + 1; !s.p[i]; ) i++;
    return { i, later, year: T.years[i], pos: s.p[i] };
  }
  // Who of your own list voted for this song, as circles with the number of votes each gave it. Shown with the chart; in the Top 2000 the colour of the row says there are any.
  // crowd(): the list they come from; in the Top 2000 that can be all your lists together (Settings, js/t2klink.js).
  const crowd = () => (kind === "own" ? T : kept.own?.T.top || kept.own?.T);
  const votersOf = (id) => (kind === "own" ? T.songs[id].by : crowd()?.voters.get(id)) || null;
  const circles = (id, v = votersOf(id)) => {
    return v ? `<div class="dots">${v.map((p) => `<button type="button" class="dot" style="--c:${p.color}" ${voter(p)}>${esc(p.initials)}<sup>${p.years.length}</sup></button>`).join("")}</div>` : "";
  };
  // The same in your own list: in every row, in place of the labels and in their style.
  const badges = (id) => {
    const v = votersOf(id);
    return `<div class="dots plain">${v.map((p) => `<button type="button" class="label" ${voter(p)}><span class="num">${esc(p.initials)}</span><sup>${p.years.length}</sup></button>`).join("")}</div>`;
  };
  // Tap one: only the songs this person voted for; tap it again: the whole list.
  const voter = (p) => `data-voter="${esc(p.name)}" aria-pressed="${filter?.voter === p.name}" title="${esc(`${p.name}: ${p.years.join(", ")}`)}" aria-label="${esc(`${p.name}, voted in ${p.years.join(" and ")}: show only their votes`)}"`;
  const releasedIn = (y) => T.songs.filter((s) => s && s.y === y);
  const votedBy = (name) => T.songs.filter((s) => s && votersOf(s.id)?.some((p) => p.name === name));
  // Your own list: where the song is in the Top 2000 of that year, or null.
  const there = (s, yi) => {
    if (kind !== "own" || !s.real) return null;
    const R = kept.t2k.T, i = R.years.indexOf(T.years[yi]);
    return i >= 0 && s.real.p[i] ? { id: s.real.id, year: R.years[i], pos: s.real.p[i] } : null;
  };
  // And how it moved there between the same two editions ("" when it was in neither). Both only in an opened song, with the name of the list.
  const moved = (s, yi, ci) => {
    if (kind !== "own" || !s.real || ci < 0) return "";
    const years = kept.t2k.T.years, i = years.indexOf(T.years[yi]), j = years.indexOf(T.years[ci]);
    return i >= 0 && j >= 0 && (s.real.p[i] || s.real.p[j]) ? change(s.real, i, j, years).html : "";
  };
  function in2000(s) {
    const yi = T.years.indexOf(year), nl = there(s, yi), m = moved(s, yi, since ? T.years.indexOf(since) : -1), text = "<span>Position in the Top 2000</span>";
    return nl ? `<button type="button" class="nl" data-top="${nl.id}" title="To the song in the Top 2000"><b>${nl.pos}</b>${text}${m}</button>` : m ? `<div class="nl"><b>–</b>${text}${m}</div>` : "";
  }
  function absent(id, yi) {
    const s = T.songs[id], e = elsewhere(s, yi);
    return `<li class="song absent${kind === "t2k" && votersOf(id) ? " voted" : ""}" data-id="${id}"><span class="pos">–</span>
      <div class="what"><h2><button type="button" class="open" aria-expanded="false">${esc(s.t)}</button></h2><p><span class="who">${esc(s.a)}</span>${s.y ? ` <span class="rel">${s.y}</span>` : ""}</p>
      <div class="note"><b>${e.later ? `Not yet in the ${T.years[yi]} list` : `No longer in the ${T.years[yi]} list`}</b>
        <button type="button" class="go" data-go="${e.year}">${e.later ? "First" : "Last"} in ${e.year} at #${fmt(e.pos)}</button></div>${kind === "own" ? badges(id) : ""}</div></li>`;
  }
  function row(id, yi, ci) {
    const s = T.songs[id], c = change(s, yi, ci);
    // "New" / "Back" in the change column already says it, unless you compare with an older edition.
    const said = ci === yi - 1 ? [c.type] : [];
    const labels = kind === "own" ? [] : Engine.t2k.labels(s, yi, T).filter((k) => LABEL[k] && !said.includes(k));
    return `<li class="song${s.p[yi] ? "" : " out"}${kind === "t2k" && votersOf(id) ? " voted" : ""}" data-id="${id}"><span class="pos">${s.p[yi] || s.p[ci]}</span>
      <div class="what"><h2><button type="button" class="open" aria-expanded="false">${esc(s.t)}</button></h2><p><span class="who">${esc(s.a)}</span>${s.y ? ` <span class="rel">${s.y}</span>` : ""}</p>${labels.length
        ? `<div class="labels">${labels.map((k) => `<button type="button" class="label" data-label="${k}" title="${LABEL[k][0]}">${NUM[k] ? `<span class="num" aria-hidden="true">${NUM[k]}</span>` : ""}${icon(LABEL[k][2])}<span class="name">${LABEL[k][0]}</span></button>`).join("")}</div>` : ""}${kind === "own" ? badges(id) : ""}</div>
      ${kind === "own" ? c.html : `<span class="side">${c.html}${heart(s)}</span>`}</li>`;
  }

  // ---------------------------------------------------------------- a song opened: its position in every edition
  let opened = null;                                            // song id; one at a time
  const SIDE = 12, TALL = { H: 190, TOP: 36, LOW: 138, AXIS: 164, up: 13, down: 21, year: 19 };   // the margin; the chart's height, the band of the line, the axis, and how far the texts are from their marks
  // The Top 2000: always the same scale, #1 to #2,000, with a faint line at every 500 places and every ten years. A magnifier leaves out the blocks of 500
  // the song never was in; a line that's nearly flat (at most FLAT places between best and worst) goes as high as it can. A list of friends has a ranking of its own: always filled.
  const FLAT = 250, fixed = (L) => L === Engine.t2k.data();
  function closer(s, L) {                                       // what the magnifier shows: { from, to }, own: only the song's own places; nothing: it wouldn't help
    const all = s.p.filter(Boolean), best = Math.min(...all), worst = Math.max(...all), low = Math.min(1500, Math.floor(best / 500) * 500), from = low || 1, to = Math.max(low + 500, Math.ceil(worst / 500) * 500);
    if (!fixed(L) || all.length < 2) return null;
    return worst > best && worst - best <= FLAT ? { own: true } : from > 1 || to < 2000 ? { from, to } : null;
  }
  let charts = 0;
  // The magnifier is in the lower left corner. Does the line come there? A flat one then stops above it, zoomed in (low); otherwise the magnifier goes up (up).
  function corner(s, L, w, size) {
    const { LOW } = size, x = (i) => SIDE + (i / Math.max(L.years.length - 1, 1)) * (w - 2 * SIDE), all = s.p.filter(Boolean), best = Math.min(...all), worst = Math.max(...all);
    const busy = (y) => s.p.some((p, i) => p && x(i) < 55 && y(p) > 117) || (x(s.p.lastIndexOf(worst)) < 98 && y(worst) > 100) || (x(s.p.lastIndexOf(best)) < 98 && y(best) > 131);
    const near = busy(height(s, L, size, 1)), own = closer(s, L).own, up = busy(height(s, L, size)) || (near && !own);
    return { up, low: near && !up ? 99 : LOW };
  }
  function height(s, L, { TOP, LOW, AXIS }, zoom = 0, low = LOW) {          // position -> how far down; zoom: 0 = the fixed scale, 1 = closer, between: on its way
    const all = s.p.filter(Boolean), best = Math.min(...all), far = Math.max(Math.max(...all) - best, 9);      // at least 10 places high: #1 to #3 is no cliff
    const { from, to } = closer(s, L) || {}, full = from ? (p) => TOP + ((p - from) / (to - from)) * (AXIS - TOP) : (p) => TOP + ((p - best) / far) * (low - TOP), same = (p) => TOP + ((p - 1) / 1999) * (AXIS - TOP);      // the bottom line is #2,000
    return fixed(L) ? (p) => same(p) + (full(p) - same(p)) * zoom : full;
  }
  // Highest position on top, so up is better. A year without the song breaks the line.
  function chart(s, w, L, size, zoom) {
    const { H, TOP, AXIS, up, down, year } = size, T = L, grid = fixed(L), glass = closer(s, L) && corner(s, L, w, size), y = height(s, L, size, zoom, glass?.low), n = T.years.length, x = (i) => SIDE + (i / Math.max(n - 1, 1)) * (w - 2 * SIDE);
    const inList = s.p.map((p, i) => (p ? i : -1)).filter((i) => i >= 0), all = inList.map((i) => s.p[i]);
    const best = Math.min(...all), worst = Math.max(...all);
    let d = "", alone = "", soft = glass ? `<circle cx="${SIDE + 17}" cy="${glass.up ? 14 : AXIS - 21}" r="29" fill="url(#soft)"/>` : "";                                      // soft: where the lines fade away, around a dot, its text and the magnifier
    for (const i of inList) {
      d += `${s.p[i - 1] ? "L" : "M"}${x(i).toFixed(1)} ${y(s.p[i]).toFixed(1)}`;
      if (!s.p[i - 1] && !s.p[i + 1]) alone += `<circle class="alone" cx="${x(i)}" cy="${y(s.p[i])}" r="3"/>`;
    }
    // where a text begins: in the middle under or above its dot, but not past the sides, nor under the magnifier if that's up there
    const place = (cx, wide, base) => { const low = glass?.up && base < TOP + 11 ? SIDE + 41 : cx < 60 ? 2 : -99; return cx - wide / 2 < low ? [low, "start"] : cx > w - 60 ? [w - 2, "end"] : [cx, "middle"]; };
    const spotOf = (p) => { const at = inList.filter((i) => s.p[i] === p), i = at.at(-1); return { cx: x(i), says: `#${fmt(p)} · ${at.length > 1 ? `${at.length} times` : T.years[i]}` }; };
    // On the fixed scale a text doesn't always fit between its dot and the years: then it goes above the dot, or beside it, clear of the best one.
    const lowText = () => {
      const a = spotOf(best), b = spotOf(worst), wide = (q) => q.says.length * 7.4, left = (q, base) => { const [l, from] = place(q.cx, wide(q), base); return from === "start" ? l : from === "end" ? l - wide(q) : l - wide(q) / 2; };
      const Y = y(worst), hits = (l, base) => { const r = l + wide(b), t = base - 12, u = base + 4, by = y(best), al = left(a, by - up);
        return (r > a.cx - 8 && l < a.cx + 8 && u > by - 8 && t < by + 8) || (r > al - 4 && l < al + wide(a) + 4 && u > by - up - 12 && t < by - up + 4); };
      if (!grid || Y + down <= AXIS - 5) return { dy: down };
      const past = Math.abs(a.cx - b.cx) + 12, beside = (side, gap) => ({ dy: Math.min(4.5, AXIS - 5 - Y), l: side > 0 ? b.cx + gap : b.cx - gap - wide(b), side, gap }), away = b.cx < a.cx ? -1 : 1;
      const tries = [{ dy: -up, l: left(b, Y - up) }, beside(away, 12), beside(-away, 12), beside(-away, past)];      // the last one: past the best one's dot
      const fits = (q) => q.l >= 0 && q.l + wide(b) <= w;
      return tries.find((q) => fits(q) && !hits(q.l, Y + q.dy)) || { ...(fits(tries[3]) ? tries[3] : tries[1]), lift: 9 };      // both at the very bottom: the best one's text a bit higher
    };
    const mark = (p, cls, { dy, side, gap }) => {
      const { cx, says } = spotOf(p), half = says.length * 3.7, [tx, from] = side ? [cx + side * gap, side > 0 ? "start" : "end"] : place(cx, half * 2, y(p) + dy);
      const spot = `cx="${cx}" cy="${y(p)}"`;
      soft += `<ellipse cx="${tx + (from === "start" ? half : from === "end" ? -half : 0)}" cy="${y(p) + dy - 4.5}" rx="${half + 11}" ry="15" fill="url(#soft)" opacity=".88"/><circle ${spot} r="13.5" fill="url(#soft)" opacity=".88"/>`;
      return `<circle class="${cls}" ${spot} r="4.5"/><text class="val" y="${y(p) + dy}" x="${tx}" text-anchor="${from}">${says}</text>`;
    };
    // Out since 2000 or later: the editions before that are shaded, up to a line. (The year itself still counts.)
    const out = T.years.indexOf(s.y), edge = out > 0 ? x(out - 0.5) : 0;
    const closed = out > 0 ? `<rect class="closed" x="${SIDE}" y="${TOP - 8}" width="${edge - SIDE}" height="${AXIS - TOP + 8}" fill="url(#hatch)"/>
      <path class="release" d="M${edge} ${TOP - 8}V${AXIS}"/>` : "";
    const tens = grid ? T.years.map((v, i) => (v % 10 ? -1 : i)).filter((i) => i >= 0) : [];
    const ticks = grid ? [...tens, ...(n - 1 - (tens.at(-1) ?? -9) > 3 ? [n - 1] : [])] : [...new Set([0, 1, 2, 3].map((k) => Math.round((k / 3) * (n - 1))))], end = ticks.length - 1;
    const low = worst > best ? lowText() : null, marks = `${low ? mark(worst, "worst", low) : ""}${mark(best, "best", { dy: -up - (low?.lift || 0) })}`, id = `fade${++charts}`;
    const rows = [1, 500, 1000, 1500].filter((p) => y(p) > TOP - 1 && y(p) < AXIS - 2);      // zoomed in: the others are out of sight
    const guides = grid ? `<path class="guide dots" d="${rows.map((p) => `M${SIDE} ${y(p).toFixed(1)}H${w - SIDE}`).join("")}"/><path class="guide" d="${tens.map((i) => `M${x(i).toFixed(1)} ${TOP}V${AXIS}`).join("")}"/>` : "";
    return `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${H}"><rect width="${w}" height="${H}" fill="#fff"/>${soft}</mask>
      <g mask="url(#${id})">${closed}${guides}</g><path class="axis" d="M${SIDE} ${AXIS}H${w - SIDE}"/>${ticks.map((i, k) => `<text x="${k === 0 && !grid ? 2 : k === end ? w - 2 : x(i)}" y="${AXIS + year}" text-anchor="${k === 0 && !grid ? "start" : k === end ? "end" : "middle"}">${T.years[i]}</text>`).join("")}
      <path class="cross" d=""/><g mask="url(#${id})"><path class="line" d="${d}"/>${alone}</g>${marks}<circle class="here" r="5" cy="-20"/>`;
  }
  const caption = (s, L = T) => `Position in ${kind === "own" && L === T ? `${esc(T.name)}, ` : ""}each edition${L.years.indexOf(s.y) > 0 ? ` · released in ${s.y}` : ""}`;
  function plotIn(plot, text, s, L = T, size = TALL) {                       // draws it, and lets you read it; false: there's no room yet
    const w = Math.round(plot.clientWidth);
    if (!w) return false;
    const T = L, { H, TOP, AXIS } = size, near = closer(s, L), glass = near && corner(s, L, w, size);
    const words = () => (near?.from && plot.dataset.zoom ? `From #${fmt(near.from)} to #${fmt(near.to)}` : caption(s, L));      // which part of the scale you see
    let zoom = glass && plot.dataset.zoom ? 1 : 0, turn = 0;
    plot.innerHTML = `<svg viewBox="0 0 ${w} ${H}" role="img" aria-label="${T.years.indexOf(s.y) > 0 ? `Released in ${s.y}. ` : ""}${esc(T.years.map((v, i) => (s.p[i] ? `${v}: ${s.p[i]}` : "")).filter(Boolean).join(", "))}"></svg>${glass ? `<button type="button" class="zoom${glass.up ? " up" : ""}">${icon("M4 7a5 5 0 1 0 10 0a5 5 0 1 0-10 0M5.4 10.6 2 14")}</button>` : ""}`;
    const svg = plot.firstChild, b = plot.querySelector(".zoom"), show = () => (svg.innerHTML = chart(s, w, L, size, zoom));
    show();
    if (b) {                                                    // the magnifier: the scale runs to a part of it, and back
      const say = () => { b.setAttribute("aria-pressed", Boolean(plot.dataset.zoom)); b.title = plot.dataset.zoom ? "Zoom out" : "Zoom in"; b.setAttribute("aria-label", b.title); }; say();
      b.addEventListener("click", () => {
        if (plot.dataset.zoom) delete plot.dataset.zoom; else plot.dataset.zoom = 1;
        say(); text.textContent = words();
        const me = ++turn, from = zoom, to = plot.dataset.zoom ? 1 : 0, t0 = performance.now(), ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 280;
        const step = (now) => {
          if (me !== turn || !svg.isConnected) return;
          const q = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1; zoom = from + (to - from) * (1 - (1 - q) ** 3); show();
          if (q < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }
    const point = (e) => {                                      // slide over the chart to read each edition
      const n = T.years.length, i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - svg.getBoundingClientRect().left - SIDE) / (w - 2 * SIDE)) * (n - 1))));
      const p = s.p[i], x = SIDE + (i / Math.max(n - 1, 1)) * (w - 2 * SIDE);
      svg.querySelector(".cross").setAttribute("d", `M${x} ${TOP - 8}V${AXIS}`);
      svg.querySelector(".here").setAttribute("cx", x);
      svg.querySelector(".here").setAttribute("cy", p ? height(s, L, size, zoom, glass?.low)(p) : -20);
      text.innerHTML = `<b>${T.years[i]}</b> ${p ? `#${fmt(p)}` : T.years[i] < s.y ? "not out yet" : "not in the list"}`;
    };
    svg.addEventListener("pointerdown", point);
    svg.addEventListener("pointermove", point);
    svg.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;                    // after a tap the reading stays
      svg.querySelector(".cross").setAttribute("d", ""); svg.querySelector(".here").setAttribute("cy", -20);
      text.textContent = words();
    });
    return true;
  }
  function expand(li) {
    const s = T.songs[li.dataset.id];
    let more = li.querySelector(".more");
    if (!more) {
      li.insertAdjacentHTML("beforeend", `${kind === "own" ? in2000(s) : ""}<div class="more"><div>${kind === "own" ? "" : circles(s.id)}<p>${caption(s)}</p><div class="plot"></div></div></div>`);
      more = li.querySelector(".more");
    }
    if (!plotIn(more.querySelector(".plot"), more.querySelector("p"), s)) return;      // behind another tab: drawn again when the list is back
    // The artist becomes a bubble you can tap; a duet gets one for each. Not for the artist you're already looking at.
    const keys = Engine.t2k.who(s.a), names = Engine.t2k.artists(T);
    if (keys.some((k) => k !== artist)) li.querySelector(".who").innerHTML = keys.map((k) => (k === artist ? `<span>${esc(names.get(k).name)}</span>`
      : `<button type="button" class="bubble" data-artist="${esc(k)}">${esc(keys.length > 1 ? names.get(k).name : s.a)}</button>`)).join(" ");
    li.querySelector(".play")?.remove();                        // opened already: the window got another width
    li.querySelector(".who").insertAdjacentHTML("afterbegin", `<button type="button" class="play" data-play aria-label="Play ${esc(s.t)} on Spotify" title="Play on Spotify"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10l8-5z"/></svg></button>`);
    more.offsetHeight;                                          // so that it unfolds instead of popping open
    li.classList.add("on"); li.classList.toggle("ranked", Boolean(li.querySelector(".nl")));
    li.querySelector(".open").setAttribute("aria-expanded", true);
  }
  function fold(li, now, L = T) {
    const more = li.querySelector(".more");
    li.classList.remove("on", "ranked");
    li.querySelector(".nl")?.remove();
    li.querySelector(".open").setAttribute("aria-expanded", false);
    li.querySelector(".who").textContent = L.songs[li.dataset.id].a;
    if (now) more?.remove();
    else setTimeout(() => { if (!li.classList.contains("on")) more.remove(); }, 320);
  }
  $("#songs").addEventListener("click", (e) => {
    if (e.target.closest("#mini")) return;                      // the player has its own (js/t2kmini.js)
    const go = e.target.closest("[data-go]");
    if (go) return goTo(Number(go.closest(".song").dataset.id), Number(go.dataset.go));
    const nl = e.target.closest("[data-top]");
    if (nl) return jump(Number(nl.dataset.top), nl.closest(".song"));
    const v = e.target.closest("[data-voter]");
    if (v) return showVoter(v.dataset.voter, v.closest(".song"));
    const play = e.target.closest("[data-play]");
    if (play) return T2kLink.play(T.songs[play.closest(".song").dataset.id], play);
    const who = e.target.closest("[data-artist]");
    if (who) return openArtist(who.dataset.artist, who.closest(".song"));
    const b = e.target.closest(".open");
    if (!b) return;
    const li = b.closest(".song"), id = Number(li.dataset.id);
    if (opened === id) { opened = null; return fold(li); }
    const old = $(".song.on"), top = li.getBoundingClientRect().top;
    opened = id;
    if (old) {                                                  // the earlier one closes; at once if it's above, so this song stays put
      const above = old.compareDocumentPosition(li) & Node.DOCUMENT_POSITION_FOLLOWING;
      fold(old, above);
      if (above) scrollBy(0, li.getBoundingClientRect().top - top);
    }
    expand(li);
    T2kLink.opened(T.songs[id], li.querySelector(".play"));
    setTimeout(() => { if (li.classList.contains("on")) li.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 360);   // the whole chart in view
  });
  let width = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === width) return;                           // a phone's address bar only changes the height
    width = innerWidth;
    document.querySelectorAll(".song.on").forEach(expand);
    if (artist) drawArtist();
  });

  // ---------------------------------------------------------------- one artist: all songs in this edition as bars
  // Highest position first, higher bar = higher position. Red = this edition; green = won since the other
  // edition, light red = lost (the colours of the arrows); grey = out of the list: those come last. A star = new, an open star = back.
  function songsOf(key) {                                       // artist key -> songs (made once; the search asks often)
    if (!perArtist) {
      perArtist = new Map();
      for (const s of T.songs) for (const k of Engine.t2k.who(s.a)) perArtist.has(k) ? perArtist.get(k).push(s) : perArtist.set(k, [s]);
    }
    return perArtist.get(key) || [];
  }
  const mine = () => {                                          // { now: ids in this edition, gone: ids that were in the other one }
    const yi = T.years.indexOf(year), ci = since === null ? -1 : T.years.indexOf(since);
    const all = songsOf(artist);
    return { yi, ci, now: all.filter((s) => s.p[yi]).sort((a, b) => a.p[yi] - b.p[yi]).map((s) => s.id),
      gone: ci < 0 ? [] : all.filter((s) => !s.p[yi] && s.p[ci]).sort((a, b) => a.p[ci] - b.p[ci]).map((s) => s.id) };
  };
  const STAR = "M0-6 1.8-1.9 6.2-1.5 2.9 1.4 3.9 5.7 0 3.4-3.9 5.7-2.9 1.4-6.2-1.5-1.8-1.9z";
  function drawArtist() {
    const { yi, ci, now, gone } = mine(), box = $("#artist");
    const plural = (n) => `${n} ${n === 1 ? "song" : "songs"}`;
    const types = now.map((id) => change(T.songs[id], yi, ci).type);
    const count = (t) => types.filter((x) => x === t).length;
    const summary = [`<b>${now.length ? plural(now.length) : "No songs"}</b> in ${year}`, count("new") && `${count("new")} new`, count("back") && `${count("back")} back`, gone.length && `${gone.length} out`].filter(Boolean).join(" · ");
    box.innerHTML = `<p class="read">${summary}</p><div class="plot"></div><ul class="key"></ul>`;
    if (!now.length && !gone.length) return;
    const w = Math.round(box.querySelector(".plot").clientWidth), H = 284, TOP = 22, BOT = 254, LEFT = 44;
    const y = (p) => BOT - ((T.size + 1 - p) / T.size) * (BOT - TOP);
    const gap = [10, 20, 50, 100, 200, 500].find((g) => T.size / g <= 4) || 1000, lines = [1];   // 1, 500, 1000, … 2000
    for (let p = gap; p <= T.size; p += gap) lines.push(p);
    const split = now.length && gone.length ? 1 : 0;            // an empty place before the songs that are out
    const step = Math.min(34, (w - LEFT) / (now.length + split + gone.length)), bw = step - Math.max(1.5, Math.min(6, step * 0.2));
    const rect = (cls, from, to, x) => (to - from > 0.2 ? `<rect class="${cls}" x="${x.toFixed(1)}" y="${from.toFixed(1)}" width="${bw.toFixed(1)}" height="${(to - from).toFixed(1)}"/>` : "");
    const seen = new Set(), bars = [...now, ...gone].map((id, i) => {
      const s = T.songs[id], p = s.p[yi], was = ci >= 0 ? s.p[ci] : null, x = LEFT + (i + (p ? 0 : split)) * step + (step - bw) / 2;
      let g;
      if (!p) { seen.add("was"); g = rect("was", y(was), BOT, x); }
      else if (!was) {
        g = rect("bar-now", y(p), BOT, x);
        if (ci >= 0) { seen.add(types[i]); g += `<path class="star ${types[i]}" d="${STAR}" transform="translate(${(x + bw / 2).toFixed(1)} ${(y(p) - 10).toFixed(1)}) scale(${Math.min(1, Math.max(0.75, step / 13)).toFixed(2)})"/>`; }
      } else if (was > p) { seen.add("won"); g = rect("bar-now", y(was), BOT, x) + rect("won", y(p), y(was), x); }
      else { if (was < p) seen.add("lost"); g = rect("bar-now", y(p), BOT, x) + rect("lost", y(was), y(p), x); }
      return `<g data-id="${id}" data-x="${x + bw / 2}">${g}</g>`;
    });
    const gx = LEFT + (now.length + split) * step;              // where the songs that are out begin
    box.querySelector(".plot").innerHTML = `<svg viewBox="0 0 ${w} ${H}" style="height:${H}px" role="img" aria-label="Positions in ${year}, highest first; the same songs are listed below">
      ${lines.map((p) => `<path class="axis" d="M${LEFT} ${y(p).toFixed(1)}H${w}"/><text x="${LEFT - 8}" y="${(y(p) + 4.5).toFixed(1)}" text-anchor="end">${p}</text>`).join("")}
      ${bars.join("")}${gone.length ? `<text x="${Math.min(gx + (gone.length * step) / 2, w - 13)}" y="${BOT + 20}" text-anchor="middle">Out</text>` : ""}</svg>`;
    const sw = (c) => `<i class="${c}"></i>`, st = (c) => `<svg viewBox="-8 -8 16 16"><path class="star ${c}" d="${STAR}"/></svg>`;
    box.querySelector(".key").innerHTML = [now.length && [sw("bar-now"), `Position in ${year}`], seen.has("won") && [sw("won"), `Won since ${since}`], seen.has("lost") && [sw("lost"), `Lost since ${since}`], seen.has("was") && [sw("was"), `Out since ${since}`],
      seen.has("new") && [st("new"), "New"], seen.has("back") && [st("back"), "Back"]].filter(Boolean).map(([i, t]) => `<li>${i}${t}</li>`).join("");
    // Slide: which song is this? Click: to that song in the list. On a phone a tap first shows only that song, open, under
    // the chart, so you can go on tapping bars; the same bar again: all songs again. A song that's out goes on its own as before.
    const svg = box.querySelector(".plot svg"), gs = [...svg.querySelectorAll("g")], read = box.querySelector(".read");
    const spot = (e) => ((e.clientX - svg.getBoundingClientRect().left) * w) / svg.clientWidth;
    const nearest = (at) => gs.reduce((a, b) => (Math.abs(b.dataset.x - at) < Math.abs(a.dataset.x - at) ? b : a));
    let down = 0;
    const point = (e) => {
      if (e.type === "pointerdown") down = e.clientX;
      const g = nearest(spot(e)), s = T.songs[g.dataset.id];
      gs.forEach((o) => o.classList.toggle("lit", o === g));
      svg.classList.add("pick1");
      read.innerHTML = `<b>${s.p[yi] ? `#${fmt(s.p[yi])}` : `#${fmt(s.p[ci])} in ${since}`}</b><span class="name">${esc(s.t)}</span>${change(s, yi, ci).html}`;
    };
    svg.addEventListener("pointerdown", point);
    svg.addEventListener("pointermove", point);
    svg.addEventListener("click", (e) => {
      const at = spot(e), g = nearest(at);
      if (Math.abs(e.clientX - down) > 8 || Math.abs(g.dataset.x - at) > Math.max(step, 16)) return;   // you were sliding, or beside the bars
      const id = Number(g.dataset.id), li = $(`#songs .song[data-id="${id}"]`);
      if (!matchMedia("(hover: none)").matches || !li) return openSong(id);
      const all = li.hidden === false && li.classList.contains("only");
      for (const x of $("#songs").querySelectorAll(".song")) { x.hidden = !all && x !== li; x.classList.toggle("only", !all && x === li); }
      const old = $(".song.on");
      if (all) { if (old) { opened = null; fold(old, true); } svg.classList.remove("pick1"); gs.forEach((o) => o.classList.remove("lit")); read.innerHTML = summary; return; }
      if (old && old !== li) fold(old, true);
      if (old !== li) { opened = id; expand(li); }
    });
    svg.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;
      svg.classList.remove("pick1"); gs.forEach((o) => o.classList.remove("lit")); read.innerHTML = summary;
    });
  }
  // A step you can go back from. The way back leads to the same place in the list, with the same song open.
  // The first row that fits, block by block: measuring all 2,000 rows makes the browser lay out everything it skipped.
  function firstRow(fits) {
    for (const block of $("#songs").children) {
      if (!fits(block.getBoundingClientRect())) continue;
      const li = [...block.querySelectorAll(".song")].find((x) => fits(x.getBoundingClientRect()));
      if (li) return li;
    }
    return null;
  }
  function place(li) {                                          // where you are: the first song in view, and the one that's open
    const line = $("#bar").getBoundingClientRect().bottom;
    li = li || (scrollY > 0 ? firstRow((r) => r.bottom > line) : null);
    return { open: opened, id: li ? Number(li.dataset.id) : null, top: li ? li.getBoundingClientRect().top : 0 };
  }
  // After a jump the browser fills in the blocks it skipped one picture late, and on a phone that's an empty screen for a moment. So the ones around
  // the place it goes to are drawn beforehand (for Live: `.near`).
  function ready(li) {
    const at = li.closest(".hour, .group"), blocks = document.body.classList.contains("timed") ? [at.previousElementSibling, at, at.nextElementSibling].filter(Boolean) : [at];
    for (const x of blocks) x.style.contentVisibility = "visible";
    setTimeout(() => { for (const x of blocks) x.style.removeProperty("content-visibility"); }, 700);
  }
  function putBack(p) {
    const li = p?.id != null && $(`.song[data-id="${p.id}"]`);
    if (!li) return scrollTo(0, 0);
    ready(li);
    scrollBy(0, li.getBoundingClientRect().top - p.top);
    hold(li, p.top);
  }
  function leave(li) {
    const p = place(li);
    if (!artist) home = p;                                      // for the button above an artist, when the browser's own way back is gone
    history.scrollRestoration = "manual";
    history.replaceState({ ...history.state, ...p }, "");
    history.pushState({ inside: true }, "");                    // draw() writes the address
  }
  function openArtist(key, li) {
    leave(li);
    artist = key; opened = null;
    draw();
    scrollTo(0, 0);
  }
  addEventListener("popstate", (e) => {
    if (!T) return;
    const v = asked();
    if (v) { if (!view) keep(); return look(v); }
    if (view) look(null);
    readAddress();
    opened = e.state?.open ?? null;
    draw();
    putBack(e.state);
  });
  $("#back").addEventListener("click", () => {
    if (history.state?.inside) return history.back();
    artist = null; opened = home?.open ?? null;                 // opened by its address, or you've been to the other list
    draw(); putBack(home);
  });

  // ---------------------------------------------------------------- broadcast hours
  // T.hours[year] = { last: "2026-12-31T23", from: [1, 10, …] }: the last hour on air (Dutch time) and the first
  // position of every hour, going back one hour each time. #1 is played last.
  // The list goes hour by hour as long as the Top 2000 is on air, and is a plain list the rest of the year.
  const airs = new Map(), clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" }), date = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", weekday: "long", day: "numeric", month: "long" });
  const top = () => (kind === "own" ? kept.t2k.T : T);          // the Top 2000 itself, also when your own list is on screen
  const hoursOf = (y) => (kind === "own" ? null : airHours(y));
  function airHours(y) {                                        // kept per edition: writing out 168 times took longer than the rest of the list
    const h = top().hours[y];
    if (!h) return null;
    if (!airs.has(y)) {
      const last = new Date(h.last + ":00:00+01:00").getTime();
      airs.set(y, h.from.map((from, i) => {
        const t = last - i * 36e5;
        return { t, from, to: (h.from[i + 1] || 2001) - 1, time: `${clock.format(t)} – ${clock.format(t + 36e5)}`, day: date.format(t) };
      }));
    }
    return airs.get(y);
  }

  // ---------------------------------------------------------------- live: the hour that's on air now
  // On the DEV address (localhost) it's always Monday 28 December 14:30 of the newest edition with hours when the
  // page opens, unless the real Top 2000 is on; ?now=2026-12-30T08:15 is another moment, ?now=real the real time.
  let shift = 0;
  const clockNow = () => Date.now() + shift;
  function simulate() {
    if (location.hostname !== "localhost") return;
    const q = new URLSearchParams(location.search).get("now");
    if (q === "real" || (!q && airing())) return;
    const t = new Date(`${q || `${Object.keys(top().hours).sort().at(-1)}-12-28T14:30`}:00+01:00`).getTime();
    if (t) shift = t - Date.now();
  }
  function airing() {                                           // { year, t: start of the hour } or null outside the broadcast
    const now = clockNow();
    for (const y in top().hours) {
      const end = new Date(top().hours[y].last + ":00:00+01:00").getTime() + 36e5, n = top().hours[y].from.length;
      if (now < end && now >= end - n * 36e5) return { year: Number(y), t: end - Math.ceil((end - now) / 36e5) * 36e5 };
    }
    return null;
  }
  // The song that's on now, worked out from the list: the songs of the hour go from the highest number down, and take their
  // share of it by how long they are (top().seconds[year], by position; without it all the same). Right about 81% of the time, otherwise one song
  // off: how much they talk, and how much of a song they play, differs too much to do better from the list alone.
  // NPO's own site can't be read from another website; "On air" links to it. A Raspberry Pi can pass the song on (pi/radio2.py):
  // then it's that one, and the estimate is for when the Pi doesn't answer. On localhost ?radio=http://localhost:8770 is another one.
  const RADIO = "https://bestberry.tail5e88bb.ts.net:8443/", radio = (location.hostname === "localhost" && new URLSearchParams(location.search).get("radio")) || RADIO;
  let heard = null, deaf = 0;                                   // { pos, from, until, hold: the Pi hears it when this one is over }; how many times in a row there was no answer
  const letters = (s) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
  function alike(a, b) {                                        // 0 to 1: how many pairs of letters they share
    const pairs = (s) => Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)), x = pairs(letters(a)), y = pairs(letters(b)), n = x.length + y.length;
    if (letters(a) === letters(b)) return 1;
    return n ? 2 * x.filter((p) => { const i = y.indexOf(p); return i >= 0 && y.splice(i, 1); }).length / n : 0;
  }
  function recognise({ title, artist, from }) {                 // the song in the list, among those of the hour it started in and the ones around it
    const at = new Date(`${from.replace(" ", "T")}+01:00`).getTime(), l = airing(), bare = (s) => s.replace(/\(.*?\)/g, "");
    if (!l || !(at > clockNow() - 36e5 && at < clockNow() + 6e4)) return null;      // of today, just now
    const ids = top().byYear[top().years.indexOf(l.year)], best = { score: 0 };
    for (const h of airHours(l.year)) if (Math.abs(h.t + 18e5 - at) < 6e6) for (let pos = h.from; pos <= h.to; pos++) {
      const s = top().songs[ids[pos - 1]];
      if (!s) continue;
      const name = Math.max(alike(s.t, title), alike(bare(s.t), bare(title))), score = name + alike(s.a, artist) / 2;
      if (name > .5 && score > best.score) Object.assign(best, { score, pos, from: at });
    }
    return best.pos ? best : null;
  }
  // What has been on the past hour, for Last.fm (js/t2kradio.js): [{ title, artist, from, long, to }], oldest first. The songs Radio 2 named, in
  // our spelling, and the ones between two of those that they skipped: the list goes from high to low without exception, so those were on.
  function played(named) {
    const l = airing(), all = [], add = (pos, from) => { const s = top().songs[top().byYear[top().years.indexOf(l.year)][pos - 1]]; all.push({ pos, from, title: s.t, artist: s.a, long: Math.round(lengthOf(l.year, pos)) }); };
    if (!l) return all;
    for (const x of [...named].sort((a, b) => (a.from < b.from ? -1 : 1))) {
      const hit = recognise(x), from = hit?.from, last = all.at(-1);      // not recognised: it comes in between
      if (!hit || last?.pos <= hit.pos) continue;               // the same one again, under a slightly other name
      if (last && last.pos - hit.pos > 1 && last.pos - hit.pos < 15) {
        const between = Array.from({ length: last.pos - hit.pos - 1 }, (_, i) => last.pos - 1 - i), hour = (p) => airHours(l.year).findIndex((h) => p >= h.from && p <= h.to), sum = (l2) => l2.reduce((n, p) => n + lengthOf(l.year, p) * 1000, 0);
        const one = hour(last.pos) === hour(hit.pos), pace = one ? (from - last.from) / sum([last.pos, ...between]) : 1;      // over the news: from both sides, at their own length
        if (pace > .7 && pace < 1.6) for (const p of between) add(p, Math.round(one || hour(p) === hour(last.pos) ? last.from + pace * sum([last.pos, ...between.filter((q) => q > p)]) : from - sum(between.filter((q) => q <= p))));
      }
      add(hit.pos, from);
    }
    return all.sort((a, b) => a.from - b.from).map((s, i) => ({ ...s, to: Math.min(all[i + 1]?.from ?? Infinity, s.from + s.long * 1000) + 45000 }));      // (the stream is some seconds behind)
  }
  let soon = 0, ahead = 0;                                      // ahead: songs further than the real one, only with the button on localhost
  async function listen() {
    const l = T && airing();
    if (!radio || !l || (document.hidden && !T2kRadio.on()) || (shift && radio === RADIO) || (deaf > 2 && deaf++ % 6)) return;      // no answer three times: every two minutes
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 9000);
    try {
      const { song, age, hold, played: more } = await (await fetch(radio, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: stop.signal })).json();
      heard = song && age < 90 ? recognise(song) : null;
      T2kRadio.heard(played(more || (song ? [song] : [])));
      if (heard) heard.until = Date.now() + 9e4;
      if (heard && hold) {                                      // near the end of the song it asks twice as often
        heard.hold = Date.now() + 45e3;
        clearTimeout(soon);
        if (clockNow() > heard.from + lengthOf(l.year, heard.pos) * 1000 - 6e4) soon = setTimeout(listen, 1e4);
      }
      deaf = 0;
    } catch { deaf++; }
    clearTimeout(late);
    if (T) onAir();
  }
  // For the notifications (js/t2kring.js): everybody in the lists on this device, with the places of their votes in the latest edition
  // (of that year, or if they didn't vote then, all of them). Somebody in two lists is one person.
  async function ringing() {
    const all = Engine.t2k.data(), last = all.years.length - 1, year = all.years[last], hs = airHours(year), { lists: L, whole } = await T2kLink.everyone(), of = new Map();
    for (const l of L) for (const s of l.songs) if (s.real?.p[last]) for (const b of s.by) {
      if (!of.has(b.name)) of.set(b.name, { now: new Set(), ever: new Set() });
      const x = of.get(b.name);
      x.ever.add(s.real.p[last]); if (b.years.includes(year)) x.now.add(s.real.p[last]);
    }
    const come = (p) => Boolean(hs) && hs.find((h) => p <= h.to).t + 36e5 > clockNow();
    return { year, whole, come, song: (p) => all.songs[all.byYear[last][p - 1]], of: new Map([...of].map(([n, x]) => [n, [...(x.now.size ? x.now : x.ever)].sort((x, y) => y - x)])),
      lists: L.map((l) => ({ title: l.name, names: l.people.map((x) => x.name).filter((n) => of.has(n)) })) };
  }
  const lengthOf = (year, pos) => top().seconds?.[year]?.[pos - 1] || 235, atNight = (t) => Number(clock.format(t).slice(0, 2)) < 6;
  // When there's music in an hour, in ms: the first song begins about 5 minutes past by day (news, ads), 2 at night, and an hour with a lot of
  // music goes on longer. Measured on 26 December 2026; TALK is what's between two songs. The same in pi/radio2.py (Plan).
  // BEHIND: a stream that you start here runs that much behind the Pi, which hears a song end the moment it's sent (measured: it begins with 22 seconds at once).
  const TALK = 5000, BEHIND = 22e3, musicOf = (year, h) => { let n = 0; for (let p = h.from; p <= h.to; p++) n += lengthOf(year, p) * 1000; return n; };
  const begins = (h) => h.t + (atNight(h.t) ? 140e3 : 320e3), ends = (year, h) => h.t + (atNight(h.t) ? 357e4 : 333e4 + .36 * (musicOf(year, h) - 3e6));
  // The place that's on now, from the last song we know: the songs after it one by one, stretched or squeezed half as much as it takes to end
  // in time. Compared with 26 December 2026: right 90% of the time with their page a minute behind, 88% with the page stuck and the Pi listening.
  function reached(l) {                                         // { pos }, or null
    const h = airHours(l.year).find((x) => heard.pos >= x.from && heard.pos <= x.to), now = clockNow();
    if (!h || now > begins({ t: h.t + 36e5 }) - 15e3) return null;      // the next hour has begun: by the list
    if (Date.now() < heard.hold) return { pos: heard.pos < h.to && T2kRadio.on() && now < heard.from + BEHIND ? heard.pos + 1 : heard.pos };
    let rest = 0, from = heard.from;
    for (let p = h.from; p <= heard.pos; p++) rest += lengthOf(l.year, p) * 1000;
    const fits = (ends(l.year, h) - heard.from - TALK * (heard.pos - h.from + 1)) / rest, pace = Math.min(1.25, Math.max(.92, (1 + fits) / 2));
    for (let pos = heard.pos; pos > h.from; pos--) { const to = from + lengthOf(l.year, pos) * 1000 * pace + TALK; if (now < to) return { pos }; from = to; }
    return { pos: h.from };
  }
  function playing(l, real) {
    const ids = top().byYear[top().years.indexOf(l.year)];
    if (ahead && !real) { const p = ids.indexOf(playing(l, true)); return ids[Math.max(0, p - ahead)]; }
    if (heard && Date.now() < heard.until) {                    // counted on from the last song Radio 2 named: their own page can be minutes behind, or stuck
      const r = reached(l);
      if (r) return ids[r.pos - 1];
    }
    const h = airHours(l.year).find((x) => x.t === l.t), n = h.to - h.from + 1, pace = (ends(l.year, h) - begins(h) - 2 * TALK * n) / musicOf(l.year, h);
    let at = begins(h), pos = h.to;
    for (; pos > h.from; pos--) if (clockNow() < (at += lengthOf(l.year, pos) * 1000 * pace + 2 * TALK)) break;
    return ids[pos - 1];
  }
  // What the player of the phone shows with the song (js/t2kradio.js): its place, up or down, who voted for it, its badges and what comes next.
  function about(s, l) {
    const L = top(), yi = L.years.indexOf(l.year), now = s.p[yi], was = s.p[yi - 1], own = lists().own, type = change(s, yi, yi - 1, L.years).type, next = L.songs[L.byYear[yi][now - 2]];
    return { place: fmt(now), moved: yi < 1 || was === now ? "" : was ? `${was > now ? "▲" : "▼"}${fmt(Math.abs(was - now))}` : s.p.slice(0, yi).some(Boolean) ? "Back" : "New",
      by: ((own?.top || own)?.voters.get(s.id) || []).map((p) => p.name),
      icons: Engine.t2k.labels(s, yi, L).filter((k) => LABEL[k] && k !== type).map((k) => NUM[k] || LABEL[k][2]), next: next && { t: next.t, a: next.a } };
  }
  function onAir(fresh) {                                       // the mark on the hour, and the player in the place of the song. fresh: the list was just drawn
    const l = airing(), mine = l && here() === "t2k", h = mine && $(`.hour[data-t="${l.t}"] > h2`), old = $(".hour > h2.now");
    const li = mine && l.year === year ? $(`.song[data-id="${playing(l)}"]`) : null, was = $(".song.airs"), on = T2kRadio.on();
    const s = l && heard && top().songs[playing(l, true)];
    T2kRadio.song(s, s && about(s, l));
    const put = () => {
      if (was !== li) { was?.classList.remove("airs"); li?.classList.add("airs"); }
      T2kMini.put(li, { live: Boolean(mine), on, page: view !== "story" });
    };
    if (was === li || fresh === true) put();
    else if (was && li && T2kMini.seen()) {                     // the next song, while you look at it: the player climbs to it
      const top = was.getBoundingClientRect().top, climb = T2kMini.climb(was, li, middle);
      put();
      if (climb) { if (opened === Number(was.dataset.id)) expand(was); climb(); } else hold(li, top);
      if (!climb && !calm()) was.animate([{ opacity: 0, scale: ".97", filter: "blur(6px)" }, { opacity: 1, scale: "1", filter: "blur(0)" }], { duration: 420, easing: "cubic-bezier(.2, .8, .3, 1)" });
    } else inPlace(put);
    if (was && was !== li && opened === Number(was.dataset.id)) expand(was);
    if (h && (old !== h || !h.parentNode.classList.contains("near"))) {        // that hour and the ones next to it are always drawn, or Live leads to an empty screen for a moment
      for (const x of document.querySelectorAll(".hour.near")) x.classList.remove("near");
      for (const x of [h.parentNode.previousElementSibling, h.parentNode, h.parentNode.nextElementSibling]) if (x?.matches(".hour")) x.classList.add("near");
    }
    if (old === h) return;
    if (old) { old.classList.remove("now"); old.querySelector("em").remove(); }
    if (h) { h.classList.add("now"); h.insertAdjacentHTML("beforeend", `<em><a href="https://www.nporadio2.nl/gedraaid" target="_blank" rel="noopener" title="What Radio 2 has played">On air<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 8 8 2M3.5 2H8v4.5"/></svg></a></em>`); }
  }
  setInterval(() => { if (T) onAir(); }, 15000);
  const middle = (li) => Math.max($("#bar").getBoundingClientRect().bottom + ($(".hour > h2.now")?.offsetHeight || 42) + 34, (innerHeight - li.offsetHeight) / 2);      // the top of the player there, under the heading of its hour
  // From a notification (sw.js): to the song that's on.
  async function live() {
    if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
    if (!airing()) return;
    if (here() !== "t2k") await slide("t2k");
    if (here() === "t2k") $("#live").click();
  }
  navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data === "live" && T) live(); });
  if (location.hostname === "localhost") window.T2kRadioTest = { clock: clockNow, poll: listen, forget: () => (heard = null), next: () => { ahead++; onAir(); } };      // for tools/smoke.js and tools/frames.py
  const season = () => { if (T && !view && kind === "t2k" && !artist && hoursOf(year) && Boolean(airing()) !== document.body.classList.contains("timed")) inPlace(draw); };      // it began or ended while the page was open
  setInterval(() => { season(); listen(); }, 20000); setTimeout(listen, 1500);
  document.addEventListener("visibilitychange", () => { if (T && !document.hidden) { season(); onAir(); listen(); } });
  $("#live").addEventListener("click", () => {                  // (not T2kFlow.tap: a thumb begins to scroll right here, and a jump loses your place)
    const l = airing();
    if (!l) return onAir();
    leave();
    if (l.year === year && !filter && !artist && document.body.classList.contains("timed")) {      // the list is there already: drawing 2,000 rows again would hold up the way to the song
      const li = opened !== null && $(`.song[data-id="${opened}"]`);
      opened = null;
      if (li) fold(li, true);
      onAir();
    } else {
      if (l.year !== year) setYear(l.year);
      filter = null; artist = null; opened = null;
      draw();
    }
    for (const a of $("#badges").getAnimations()) a.finish();      // the bar may still be shrinking: the middle is measured from it
    const li = $(".song.airs"), top = middle(li);
    scrollBy(0, li.getBoundingClientRect().top - top);
    hold(li, top);
  });

  // ---------------------------------------------------------------- back to the top
  addEventListener("scroll", () => { $("#top").hidden = scrollY < innerHeight * 1.5; }, { passive: true });
  $("#top").addEventListener("click", () => scrollTo({ top: 0, behavior: scrollY < innerHeight * 6 ? "smooth" : "auto" }));   // far away: at once

  // ---------------------------------------------------------------- the page
  const rows = () => document.querySelectorAll(".song");
  // Two thousand rows take a phone a moment. The list you leave is kept as it stands, and put back when it would become the same again.
  const spare = new Map();
  let inIt = null, hearts = 0;                                  // what's on screen: { kind, html, T, key }; hearts: goes up with every heart
  // The whole list as it is: what decides how its rows look, so that they needn't be written again to find out they're the same
  const keyOf = () => `${kind} ${year} ${since} ${Boolean(airing())} ${hearts} ${(kind === "own" ? T : kept.own?.T)?.name}`;
  const kin = (x, key) => Boolean(key && x?.key === key && x.T === T && x.own === kept.own?.T);
  const unfold = (box, L) => { for (const li of new Set([...box.querySelectorAll(".song.on"), ...[...box.getElementsByClassName("more")].map((x) => x.parentNode)])) fold(li, true, L); };
  function show(html, key) {
    const box = $("#songs"), old = inIt, had = spare.get(kind);
    if (old?.kind === kind && kin(old, key)) return unfold(box, T);
    if (old && old.kind !== kind && old.html.length > 200000) {
      unfold(box, old.T);
      const all = document.createDocumentFragment(); all.append(...box.childNodes);
      spare.set(old.kind, { ...old, all });
    }
    spare.delete(kind); inIt = { kind, html, T, key, own: kept.own?.T };
    if (had?.html === html) box.replaceChildren(had.all); else box.innerHTML = html;
  }
  function draw() {
    const yi = T.years.indexOf(year), ci = since === null ? -1 : T.years.indexOf(since);
    shut();
    $("#year b").textContent = year;
    $("#cmp b").textContent = since ?? "Off";
    $("#cmp").disabled = yi === 0;                              // the first edition has nothing before it
    const a = artist && mine(), f = !a && filter ? found(yi) : null;
    drawSort();
    const ids = a ? a.now : f ? f.now : [...T.byYear[yi]].filter((id) => id >= 0);
    // In groups of 50: the browser skips whole groups that are off screen (glass.css). Per row that was 4 times slower.
    let html = "";
    const blocks = !a && airing() && hoursOf(year), key = a || f ? "" : keyOf(), same = [inIt, spare.get(kind)].find((x) => x?.kind === kind && kin(x, key));
    document.body.classList.toggle("timed", Boolean(blocks));
    if (same) html = same.html;
    else if (blocks) {
      let i = 0;
      for (const h of blocks) {                                 // the songs and the hours both go from #1 up
        const from = i;
        while (i < ids.length && T.songs[ids[i]].p[yi] <= h.to) i++;
        const inHour = ids.slice(from, i);
        if (inHour.length) html += `<section class="hour" data-t="${h.t}" style="--n:${inHour.length}"><h2><span>${h.day}</span> <b>${h.time}</b></h2><ol class="group">${inHour.map((id) => row(id, yi, ci)).join("")}</ol></section>`;
      }
    } else for (let i = 0; i < ids.length; i += 50) html += `<ol class="group" start="${i + 1}">${ids.slice(i, i + 50).map((id) => row(id, yi, ci)).join("")}</ol>`;
    if (a && a.gone.length) html += `<h2 class="part">Out since ${since}</h2><ol class="group">${a.gone.map((id) => row(id, yi, ci)).join("")}</ol>`;
    if (f && f.not.length) html += `${!("song" in filter) ? `<h2 class="part">Not in the ${year} list <span>${f.not.length}</span></h2>` : ""}<ol class="group">${f.not.map((id) => absent(id, yi)).join("")}</ol>`;
    T2kMini.home();                                             // it's in the list: out before that is thrown away
    show(html, key);
    onAir(true);
    $("#found").hidden = !f;
    $("#found").innerHTML = f ? f.head : "";
    document.body.classList.toggle("filtered", Boolean(f));
    $("#search").hidden = Boolean(a);
    $("#q").value = f ? f.name : "";
    $("#clear").hidden = !f;
    const name = a ? Engine.t2k.artists(T).get(artist).name : T.name;
    $("#title").textContent = name;
    $("#title").style.setProperty("--len", Math.max(name.length, 8));   // the list's name fits on one line
    $("#back").textContent = T.name;
    document.body.classList.toggle("one", Boolean(a));
    $("#back").hidden = $("#artist").hidden = !a;
    if (a) drawArtist();
    const open = opened !== null && $(`.song[data-id="${opened}"]`);
    if (open) expand(open);
    document.title = `${a || f ? `${(f || { name }).name} in ${kind === "t2k" ? "the " : ""}${T.name}` : T.name} of ${year} · Friends2000`;
    const u = new URL(location.href);
    u.searchParams.set("list", kind);
    year === T.years.at(-1) ? u.searchParams.delete("year") : u.searchParams.set("year", year);
    since === before(year) ? u.searchParams.delete("since") : u.searchParams.set("since", since ?? "none");
    a ? u.searchParams.set("artist", artist) : u.searchParams.delete("artist");
    filter?.artist ? u.searchParams.set("only", filter.artist) : u.searchParams.delete("only");
    filter && "song" in filter ? u.searchParams.set("song", filter.song) : u.searchParams.delete("song");
    filter?.released ? u.searchParams.set("released", filter.released) : u.searchParams.delete("released");
    filter?.voter ? u.searchParams.set("voter", crowd().people.find((p) => p.name === filter.voter).initials) : u.searchParams.delete("voter");   // no names in the address
    filter?.label ? u.searchParams.set("label", filter.label) : u.searchParams.delete("label");
    history.replaceState(history.state, "", u);
    T2kLink.drawn();
  }
  // The menu under the two year buttons: all editions at a glance, newest first.
  const menu = $("#menu"), veil = $("#veil");
  let asker = null;                                             // the button whose menu is open
  function ask(b) {
    if (asker === b) return shut();
    shut();
    asker = b;
    const own = b.id === "year", list = own ? T.years : T.years.slice(0, T.years.indexOf(year)), on = own ? year : since ?? "none";
    const opt = (v, text) => `<button type="button" role="option" tabindex="-1" data-year="${v}" aria-selected="${v === on}">${text}</button>`;
    menu.innerHTML = list.slice().reverse().map((y) => opt(y, y)).join("") + (own ? "" : opt("none", "Off"));
    menu.classList.toggle("red", own);
    menu.setAttribute("aria-label", own ? "Edition" : "Change since");
    b.setAttribute("aria-expanded", true);
    menu.hidden = veil.hidden = false;
    const r = $("#bar").getBoundingClientRect(), p = b.getBoundingClientRect(), w = Math.min(r.width, 400);
    const left = own ? r.left : Math.max(r.left, Math.min(p.right, r.right) - w);
    Object.assign(menu.style, { width: w + "px", left: left + "px", top: r.bottom + 8 + "px", maxHeight: innerHeight - r.bottom - 20 + "px" });
    menu.style.setProperty("--x", `${p.left + p.width / 2 - left}px`);
    (menu.querySelector('[aria-selected="true"]') || menu.firstChild).focus({ preventScroll: true });
  }
  function shut(back) {
    if (!asker) return;
    asker.setAttribute("aria-expanded", false);
    if (back) asker.focus({ preventScroll: true });
    asker = null;
    menu.hidden = veil.hidden = true;
  }
  for (const b of [$("#year"), $("#cmp")]) T2kFlow.tap(b, () => ask(b));
  T2kFlow.tap(veil, () => shut());
  addEventListener("scroll", () => shut(), { passive: true });
  addEventListener("resize", () => shut());
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); return shut(true); }
    if (e.key === "Tab") return shut(true);
    const all = [...menu.children], i = all.indexOf(document.activeElement);
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - 4, ArrowDown: Math.min(i + 4, all.length - 1), Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[to]?.focus();
  });
  menu.addEventListener("click", (e) => {
    const v = e.target.closest("[data-year]")?.dataset.year, b = asker;
    if (!v) return;
    shut(true);
    if (b.id === "cmp") {
      since = v === "none" ? null : Number(v);
      return inPlace(draw);
    }
    if (Number(v) === year) return;
    setYear(Number(v));                                         // changes stay "since the edition before", unless you chose another one that still comes earlier (or Off)
    opened = null;
    draw();
    scrollTo(0, 0);
  });
  // Change the list but stay at the same song.
  function inPlace(change, clear = 0) {                         // clear: put it this far under the bar
    const line = $("#bar").getBoundingClientRect().bottom, edge = line + (document.body.classList.contains("timed") ? 50 : 0);   // an hour's heading covers some too
    const middle = (li) => { const r = li.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
    const i = scrollY > 0 ? [...rows()].findIndex((li) => middle(li) > edge) : -1;   // the first song you see at least half of
    const top = i < 0 ? 0 : clear ? line + clear : rows()[i].getBoundingClientRect().top;
    change();
    if (i >= 0) hold(rows()[i], top);
  }
  // Groups off screen have a guessed height until they're shown, so put the song back until it stays there.
  function hold(li, top) {
    let at = scrollY;
    const settle = (left) => {
      if (Math.abs(scrollY - at) > 2) return;                   // you scrolled on yourself
      const off = li.getBoundingClientRect().top - top;
      if (Math.abs(off) >= 1) scrollBy(0, off);
      at = scrollY;
      if (left) requestAnimationFrame(() => settle(left - 1));
    };
    settle(3);
  }

  // The labels: only icons, or with their names. Tap any label to switch them all; remembered on this device.
  const NAMES = "t2k-label-names";
  $("#songs").classList.toggle("named", localStorage.getItem(NAMES) === "1");

  // ---------------------------------------------------------------- search: artists and songs from every edition
  // An artist filters the list to their songs; a song in this edition is opened in the list; a song that isn't
  // in it is shown on its own, with the edition it was last in.
  const hits = $("#hits"), q = $("#q");
  function found(yi) {
    if ("song" in filter) {
      const s = T.songs[filter.song], on = Boolean(s.p[yi]);
      return { name: s.t, now: on ? [s.id] : [], not: on ? [] : [s.id], head: "" };
    }
    const all = filter.voter ? votedBy(filter.voter) : filter.released ? releasedIn(filter.released) : filter.label ? labelled(yi).get(filter.label) || [] : songsOf(filter.artist);
    const name = filter.voter ? `${filter.voter}'s votes` : filter.released ? `Released in ${filter.released}` : filter.label ? LABEL[filter.label][0] : Engine.t2k.artists(T).get(filter.artist).name;
    const now = all.filter((s) => s.p[yi]).sort((a, b) => a.p[yi] - b.p[yi]).map((s) => s.id);
    // The most recent first; songs that only come later (older editions) at the end.
    const not = all.filter((s) => !s.p[yi]).map((s) => ({ s, e: elsewhere(s, yi) }))
      .sort((a, b) => a.e.later - b.e.later || (a.e.later ? a.e.i - b.e.i : b.e.i - a.e.i) || a.e.pos - b.e.pos);
    let line = `<p><b>${now.length} ${now.length === 1 ? "song" : "songs"}</b> in ${year}</p>`;
    if (filter.label) line += `<p>${explain(filter.label)}</p>`;
    else if (!now.length) {
      const e = not[0].e, n = all.filter((s) => s.p[e.i]).length;
      line = `<div class="note"><b>${e.later ? "Not yet" : "No longer"} in the ${year} list</b>
        <button type="button" class="go" data-edition="${e.year}">${e.later ? "First" : "Last"} in ${e.year} with ${n} ${n === 1 ? "song" : "songs"}</button></div>`;
    }
    return { name, now, not: not.map((x) => x.s.id), head: `<div><h1>${esc(name)}</h1>${line}</div>${now.length && filter.artist ? `<button type="button" class="chart" id="toChart">Chart</button>` : ""}` };
  }
  // The badges as a filter: all of them under the search box (the button next to it), with how many songs of this edition have each.
  // Your own list: its voters first (their badges are in the list), then the badges.
  let sorting = false, counted = null;
  const explain = (k) => LABEL[k][1].replace("the edition before", before(year) ?? "$&").replace("the Top 2000", kind === "t2k" ? "$&" : esc(T.name)).replace("250", T.jump);
  function labelled(yi) {                                       // label -> its songs in this edition, by position
    if (counted?.T !== T || counted.yi !== yi) {
      const by = new Map(Object.keys(LABEL).map((k) => [k, []]));
      for (const id of T.byYear[yi]) if (id >= 0) { const s = T.songs[id]; for (const k of Engine.t2k.labels(s, yi, T)) by.get(k)?.push(s); if (kind === "t2k" && likes.has(likeKey(s))) by.get("liked").push(s); }
      counted = { T, yi, by };
    }
    return counted.by;
  }
  function drawSort() {
    const box = $("#badges"), open = sorting && !artist, b = $("#sort");
    box.hidden = !open; b.hidden = Boolean(artist); bar.classList.toggle("unfolded", open);
    b.setAttribute("aria-expanded", open); b.classList.toggle("lit", Boolean(filter?.label || (kind === "own" && filter?.voter)));
    document.body.classList.toggle("own", kind === "own");
    if (open) fill(box); else if (!artist) later(prepare);
  }
  // They're made in a quiet moment, so that a tap only has to show them. filled: what they were made for.
  const later = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 3000 }) : (f) => setTimeout(f, 600);
  let filled = {};
  function prepare() {
    const box = $("#badges"), c = getComputedStyle(bar), w = bar.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
    if (sorting || artist || view || busy || !box.hidden || !(w > 0)) return;
    const away = document.createElement("div");
    away.className = "badges"; away.inert = true; away.style.cssText = `position: absolute; visibility: hidden; left: 0; top: 0; width: ${w}px; transition: none`;
    bar.append(away);
    if (fill(away)) box.replaceChildren(...away.children);
    away.remove();
  }
  function fill(box) {                                          // false: they're there already
    const yi = T.years.indexOf(year), key = [kind, year, hearts, filter?.label, filter?.voter].join("|");
    if (filled.T === T && filled.key === key) return false;
    filled = { T, key };
    const chip = (data, on, html, title) => `<button type="button" class="badge" ${data} aria-pressed="${on}" title="${esc(title)}">${html}</button>`;
    const who = kind !== "own" ? [] : T.people.map((p) => [p, votedBy(p.name).filter((s) => s.p[yi]).length]).filter((x) => x[1]);
    const names = who.map(([p, n]) => chip(`data-by="${esc(p.name)}"`, filter?.voter === p.name, `${esc(p.name)} <small>${n}</small>`, `${p.name}'s votes`)),
      has = [...labelled(yi)].filter(([, l]) => l.length).map(([k, l]) => chip(`data-has="${k}"`, filter?.label === k, `${NUM[k] ? `<b>${NUM[k]}</b>` : icon(LABEL[k][2])}${LABEL[k][0]} <small>${fmt(l.length)}</small>`, explain(k)));
    box.innerHTML = [names, has].filter((g) => g.length).map((g) => `<div class="lines">${g.join("")}</div>`).join("");
    for (const g of box.children) T2kYou.lines(g);
    return true;
  }
  T2kFlow.tap($("#sort"), () => { const p = place(); sorting = !sorting; drawSort(); putBack(p); high(); });
  $("#badges").addEventListener("click", (e) => {
    const b = e.target.closest(".badge");
    if (!b) return;
    close();
    leave();
    filter = b.getAttribute("aria-pressed") === "true" ? null : b.dataset.has ? { label: b.dataset.has } : { voter: b.dataset.by };
    artist = null; opened = null;
    draw(); scrollTo(0, 0);
  });
  function setYear(y) {
    const usual = since === before(year);
    year = y;
    if (usual || (since !== null && since >= y)) since = before(y);
  }
  function goTo(id, y = year) {                                 // a song in the whole list of an edition, opened
    const from = filter || artist ? null : place();
    leave();
    if (y !== year) setYear(y);
    filter = null; artist = null; opened = id;
    draw();
    glide(id, from);
  }
  // The way to a song: a quick scroll through the list. Far away: only the first and the last few screens of it, with a cut
  // at full speed, so it never takes longer and never draws all 2,000 rows. `from`: the place you were at, or null when
  // you come from another view (then only the arrival). Touching, scrolling or typing stops it.
  let gliding = 0;
  const calm = () => document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const t of ["pointerdown", "wheel", "keydown"]) addEventListener(t, () => gliding++, { passive: true, capture: true });
  function glide(id, from) {
    if (calm()) return reach(id);
    const li = $(`.song[data-id="${id}"]`), was = from?.id != null && $(`.song[data-id="${from.id}"]`), run = ++gliding;
    was ? scrollBy(0, was.getBoundingClientRect().top - from.top) : scrollTo(0, 0);
    const top = under(), gap = () => li.getBoundingClientRect().top - top, far = innerHeight * 6;
    const d = gap(), way = Math.sign(d), cut = from && Math.abs(d) > 2 * far, span = Math.min(Math.abs(d), from ? 2 * far : far);
    if (span < 2) return reach(id);
    if (!from) scrollBy(0, d - way * span);
    const ms = from ? 320 + 430 * (span / (2 * far)) : 450;
    const ease = from ? (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2) : (t) => 1 - (1 - t) ** 3;
    let begin = null, done = 0;
    const step = (now) => {
      if (run !== gliding || !li.isConnected) return;
      const t = Math.min(1, (now - (begin ??= now)) / ms), e = ease(t);
      if (t === 1) return reach(id);
      if (cut && e < 0.5) { scrollBy(0, way * span * e - done); done = way * span * e; }
      else scrollBy(0, gap() - way * span * (1 - e));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const under = () => $("#bar").getBoundingClientRect().bottom + (document.body.classList.contains("timed") ? 62 : 14);
  function reach(id) {                                          // scroll to a song, just under the bar
    const li = $(`.song[data-id="${id}"]`), top = under();
    scrollBy(0, li.getBoundingClientRect().top - top);
    hold(li, li.getBoundingClientRect().top > top + 2 ? li.getBoundingClientRect().top : top);
  }
  function openSong(id) {                                       // in the list, or on its own when it isn't in this edition
    if (T.songs[id].p[T.years.indexOf(year)]) return goTo(id);
    leave();
    filter = { song: id }; artist = null; opened = id;
    draw();
    scrollTo(0, 0);
  }
  function choose(el) {
    close();
    q.blur();                                                   // puts the keyboard away
    if (el.dataset.song) return openSong(Number(el.dataset.song));
    leave();
    const { voter, released, key } = el.dataset;
    filter = voter ? { voter } : released ? { released: Number(released) } : { artist: key };
    artist = null; opened = null;
    draw();
    scrollTo(0, 0);
  }
  function showVoter(name, li) {
    leave(li);
    const id = Number(li?.dataset.id), off = filter?.voter === name;
    filter = off ? null : { voter: name }; artist = null; opened = null;
    draw();
    off && li && $(`.song[data-id="${id}"]`) ? reach(id) : scrollTo(0, 0);
  }
  $("#found").addEventListener("click", (e) => {
    if (e.target.closest("#toChart")) return openArtist(filter.artist);
    const b = e.target.closest("[data-edition]");
    if (!b) return;
    leave();
    setYear(Number(b.dataset.edition));
    draw(); scrollTo(0, 0);
  });

  const PERSON = "M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 14a5.5 5.5 0 0 1 11 0";
  let at = -1;                                                  // the result chosen with the arrow keys
  // On top who you can choose: the voters of your own list, all of them or the ones you're typing. Digits: release years.
  function chips(text) {
    const t = text.toLowerCase(), chip = (data, on, html) => `<div role="option" class="hit chip${on ? " on" : ""}" ${data}>${html}</div>`;
    const who = crowd()?.people.filter((p) => p.name.toLowerCase().startsWith(t) && votedBy(p.name).length) || [];
    const n = new Map();
    if (/^\d{2,4}$/.test(t)) for (const s of T.songs) {           // 1975, 197 (1970 to 1979) or 75
      if (s?.y && (t.length === 2 ? String(s.y).endsWith(t) : String(s.y).startsWith(t))) n.set(s.y, (n.get(s.y) || 0) + (s.p[T.years.indexOf(year)] ? 1 : 0));
    }
    const group = (title, list) => (list.length ? `<div role="group" aria-label="${title}" class="chips"><h3>${title}</h3>${list.join("")}</div>` : "");
    return group("Voters", who.map((p) => chip(`data-voter="${esc(p.name)}"`, filter?.voter === p.name, esc(p.name))))
      + group("Released in", [...n].sort((a, b) => a[0] - b[0]).map(([y, c]) => chip(`data-released="${y}" aria-label="${y}, ${c} songs in ${year}"`, filter?.released === y, `${y} <small>${c}</small>`)));
  }
  function placed(text) {                                       // 12 or #12 in the Top 2000: the song at that position
    const n = kind === "t2k" && /^#?\s?\d{1,4}$/.test(text) ? Number(text.replace(/\D/g, "")) : 0, s = n && T.songs.find((s) => s?.p[T.years.indexOf(year)] === n);
    return s ? `<div role="group" aria-label="Position"><h3>Position in ${year}</h3><div role="option" class="hit" data-song="${s.id}"><span class="ic">${n}</span><span class="tx"><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span></div></div>` : "";
  }
  function suggest(all) {                                       // all: nothing typed yet
    const text = all === true ? "" : q.value.trim(), top = placed(text) + chips(text);
    $("#clear").hidden = !q.value;
    if (!text && !top) return close();
    const r = text && text[0] !== "#" ? Engine.t2k.suggest(text, T) : { artists: [], songs: [] };
    const yi = T.years.indexOf(year);
    const away = (e) => `<span class="away">${e.later ? "First" : "Last"} in ${e.year}</span>`;
    const artists = r.artists.slice(0, 4).map((a) => {
      const all = songsOf(a.key), n = all.filter((s) => s.p[yi]).length;
      const last = n ? null : all.map((s) => elsewhere(s, yi)).sort((x, y) => x.later - y.later || (x.later ? x.i - y.i : y.i - x.i))[0];
      return `<div role="option" class="hit person${n ? "" : " no"}" data-key="${esc(a.key)}"><span class="ic">${icon(PERSON)}</span><span class="tx"><b>${esc(a.name)}</b><small>${n ? `${n} ${n === 1 ? "song" : "songs"} in ${year}` : `Not in the ${year} list`}</small></span>${last ? away(last) : ""}</div>`;
    });
    const inList = ({ id }) => Boolean(T.songs[id].p[yi]);      // songs that aren't in this edition come last
    const songs = [...r.songs.filter(inList), ...r.songs.filter((x) => !inList(x))].map(({ id }) => {
      const s = T.songs[id], p = s.p[yi];
      return `<div role="option" class="hit${p ? "" : " no"}" data-song="${id}"><span class="ic">${p || "–"}</span><span class="tx"><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span>${p ? "" : away(elsewhere(s, yi))}</div>`;
    });
    hits.innerHTML = top + (artists.length ? `<div role="group" aria-label="Artists"><h3>Artists</h3>${artists.join("")}</div>` : "") + (songs.length ? `<div role="group" aria-label="Songs"><h3>Songs</h3>${songs.join("")}</div>` : "");
    if (!hits.innerHTML) hits.innerHTML = `<p>Nothing found for “${esc(text)}” in any edition.</p>`;
    hits.querySelectorAll(".hit").forEach((h, i) => (h.id = "hit" + i));
    at = -1; q.removeAttribute("aria-activedescendant");
    hits.hidden = false; hits.scrollTop = 0;
    q.setAttribute("aria-expanded", true);
    fit();
  }
  function close() {
    hits.hidden = true; at = -1;
    q.setAttribute("aria-expanded", false); q.removeAttribute("aria-activedescendant");
  }
  // The results end above the phone's keyboard.
  function fit() {
    const v = window.visualViewport;
    hits.style.maxHeight = Math.max(160, (v ? v.offsetTop + v.height : innerHeight) - $("#bar").getBoundingClientRect().bottom - 18) + "px";
  }
  window.visualViewport?.addEventListener("resize", () => { if (!hits.hidden) fit(); });
  q.addEventListener("input", () => suggest());
  q.addEventListener("focus", () => { q.select(); suggest(Boolean(filter)); });
  q.addEventListener("keydown", (e) => {
    const all = [...hits.querySelectorAll(".hit")];
    if (e.key === "Escape") { if (!hits.hidden) { e.preventDefault(); close(); } return; }
    if (hits.hidden || !all.length) return;
    if (e.key === "Enter") { e.preventDefault(); return at < 0 && !q.value ? undefined : choose(all[Math.max(at, 0)]); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    at = (at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + all.length) % all.length;
    all.forEach((h, i) => { h.classList.toggle("at", i === at); h.setAttribute("aria-selected", i === at); });
    all[at].scrollIntoView({ block: "nearest" });
    q.setAttribute("aria-activedescendant", all[at].id);
  });
  hits.addEventListener("click", (e) => { const h = e.target.closest(".hit"); if (h) choose(h); });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#hits, #search")) close(); });
  $("#clear").addEventListener("click", () => {
    close();
    q.value = ""; $("#clear").hidden = true;
    if (!filter) return q.focus();
    filter = null; opened = null;
    draw(); scrollTo(0, 0);
  });

  // The menu, the results and the settings pour out of the bar, a message out of the tabs (or the player's bar above them), the arrow out of Live.
  T2kFlow.pour(menu, { seat: () => $("#bar"), spot: () => asker?.querySelector("b"), step: 6 });
  T2kFlow.pour(hits, { seat: () => $("#bar"), spot: () => $("#search svg"), step: 6 });
  T2kFlow.pour($("#tip"), { seat: () => ($("#drop").hidden ? $("#tabs") : $("#drop")), step: 4 });
  T2kFlow.pour($("#top"), { seat: () => $("#live"), step: 3, under: true });
  const dish = T2kFlow.pour($("#settings"), { spot: () => $("#gear"), step: 8 });
  for (const e of ["pointerdown", "click"]) $("#gear").addEventListener(e, () => dish.ready(), { capture: true });

  // A short message at the bottom.
  let tipTimer;
  function say(name, text) {
    $("#tip").innerHTML = `<b>${name}</b> ${text}`;
    $("#tip").hidden = false;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => ($("#tip").hidden = true), /<a /.test(text) ? 8000 : 3500);
  }
  function liked(s) {                                           // or not anymore
    const k = likeKey(s), on = !likes.has(k);
    on ? likes.add(k) : likes.delete(k);
    hearts++;
    try { localStorage.setItem(LIKES, JSON.stringify([...likes])); } catch {}
    counted = null;
    if (kind !== "t2k") return;
    $(`.song[data-id="${s.id}"] .heart`)?.setAttribute("aria-pressed", on);
    if (!view) drawSort();                                      // (with only the hearts on screen it stays until you leave: you may have meant another)
  }
  $("#songs").addEventListener("click", (e) => {
    const like = e.target.closest("[data-like]");
    if (like) {
      return liked(T.songs[like.closest(".song").dataset.id]);
    }
    const b = e.target.closest("[data-label]");
    if (!b || b.closest("#mini")) return;
    const [name] = LABEL[b.dataset.label], li = b.closest(".song"), top = li.getBoundingClientRect().top;
    const on = $("#songs").classList.toggle("named");
    localStorage.setItem(NAMES, on ? "1" : "0");
    scrollBy(0, li.getBoundingClientRect().top - top);          // the song you tapped stays where it is
    hold(li, top);
    $("#tip").hidden = true;
    if (on) say(name, explain(b.dataset.label));   // say which: it may not be "Change since"
  });

  // ---------------------------------------------------------------- the lens: light bends at the rim of the bar
  // A picture the size of the bar says per pixel how far to shift what's behind it (red = sideways, green = up/down;
  // 128 = not at all): nothing in the middle, more and more towards the rounded edge. Only Chrome can use an SVG
  // filter on a backdrop; elsewhere the bar is plain frosted glass.
  const bar = $("#bar"), RIM = 22, glasses = new Map();         // glasses: the ones made before, by size
  function lens() {
    clearTimeout(lens.later);
    if (swelling()) {                                           // on the way the picture only stretches along; a new one takes too long to make for every step
      for (const el of [$("#lens"), $("#lensMap")]) el.setAttribute("height", bar.offsetHeight);
      lens.later = setTimeout(lens, 120);
      return;
    }
    const w = Math.round(bar.offsetWidth), h = Math.round(bar.offsetHeight), r = Math.min(h / 2, parseFloat(getComputedStyle(bar).borderTopLeftRadius) || 0);
    if (!w || !h) return;
    const show = (url) => { for (const el of [$("#lens"), $("#lensMap")]) { el.setAttribute("width", w); el.setAttribute("height", h); } $("#lensMap").setAttribute("href", url); bar.classList.add("lens"); }, name = `${w} ${h} ${r}`;
    if (glasses.has(name)) return show(glasses.get(name));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"), img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const inside = -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);   // distance to the edge
      let nx = 0, ny = 0;                                       // which way is out
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); nx = qx / l; ny = qy / l; } else if (qx > qy) nx = 1; else ny = 1;
      const k = inside < RIM ? (1 - Math.max(0, inside) / RIM) ** 2 : 0, i = (y * w + x) * 4;
      img.data[i] = 128 - Math.sign(px) * nx * k * 127; img.data[i + 1] = 128 - Math.sign(py) * ny * k * 127;
      img.data[i + 2] = 128; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    glasses.set(name, c.toDataURL()); show(glasses.get(name));
  }
  // How high it is, for what stays under it: the page (scroll-padding) and the headings of the hours, by a rule of their own. Not by a variable on the
  // page: all 2,000 rows would be worked out again. While the badges unfold it's said once, at the start: as high as it's going to be (the headings
  // slide along, glass.css).
  const pinned = document.head.appendChild(document.createElement("style")).sheet;
  pinned.insertRule(".hour > h2 { top: 132px; }");
  const swelling = () => $("#badges").getAnimations().some((a) => a.transitionProperty === "height" && a.playState === "running");
  let tall = 0;
  function high() {
    const way = swelling() ? $("#badges").getAnimations().map((a) => [a, a.currentTime]) : [];
    for (const [a] of way) a.currentTime = a.effect.getComputedTiming().endTime - 0.01;
    const h = bar.offsetHeight;
    for (const [a, t] of way) a.currentTime = t;
    if (h === tall) return;
    tall = h; document.documentElement.style.scrollPaddingTop = `${h}px`; pinned.cssRules[0].style.top = `${h + 16}px`;
  }
  let settled = 0;
  new ResizeObserver(() => { clearTimeout(settled); if (swelling()) settled = setTimeout(high, 120); else high(); }).observe(bar);
  if (navigator.userAgentData?.brands.some((b) => b.brand === "Chromium")) new ResizeObserver(lens).observe(bar);

  // ---------------------------------------------------------------- two lists: the Top 2000 and your own
  // Each keeps its own edition, comparison, search, artist and place. The variables at the top are
  // the list on screen; `kept` has the other one. Switching isn't a step for the back button.
  // Two more tabs aren't lists: "you" and "story" (js/t2kyou.js). `view` is the one on screen, or null; the list you came from
  // waits underneath, with its place in `kept`.
  let busy = false, view = null;
  const ORDER = ["story", "t2k", "own", "you"], VIEWS = ["you", "story"], here = () => view || kind;
  const lists = () => (kind === "own" ? { t2k: kept.t2k.T, own: T } : { t2k: T, own: kept.own?.T });
  function look(v) {                                            // a tab that isn't a list on screen, or (null) back to the lists
    if (view && !v) T2kYou.hide();
    view = v;
    document.body.classList.toggle("view", Boolean(v)); document.body.classList.toggle("tale", v === "story");
    $("#extra").hidden = !v;
    mark();
    if (!v) return;
    onAir();
    const from = T2kYou.show(v, { lists: () => { const l = lists(); return { ...l, own: l.own?.tale || l.own }; }, open: fromTale, say });
    document.title = `${v === "you" ? "Stats" : "Wrapped"} · Friends2000`;
    history.replaceState(history.state, "", `${location.pathname}?list=${v}`);
    scrollTo(0, from);
  }
  // Wrapped and Stats can be about all your lists together while the friends' list isn't: the same song there, else in the Top 2000.
  function fromTale(k, id) {
    const { own } = lists(), s = k === "own" && own.tale && own.tale.songs !== own.songs && [...own.tale.songs, ...own.tale.extra][id];
    if (!s) return visit(k, id);
    const same = own.songs.find((x) => (s.real ? x.real?.id === s.real.id : !x.real && x.a === s.a && x.t === s.t));
    if (same) return visit("own", same.id);
    s.real ? visit("t2k", s.real.id) : say(esc(s.t), `${esc(s.a)}. Only in another of your lists.`);
  }
  const tabs = $("#tabs"), page = $("#page"), thumb = $("#thumb");
  const keep = () => { kept[kind] = { T, year, since, artist, filter, opened, perArtist, home, place: place() }; };
  const take = (k) => { kind = k; ({ T, year, since, artist, filter, opened, perArtist, home } = kept[k]); };
  function offer(list) {                                        // there is an own list: show the tabs
    const y = list.years.at(-1);
    kept.own = { T: list, year: y, since: list.years.at(-2) ?? null, artist: null, filter: null, opened: null, perArtist: null, home: null, place: null };
    $("#ownName").textContent = list.name;
    kept.t2k = { T };
    tabs.hidden = false;
    document.body.classList.add("two");
  }
  // Another own list than the one that's there (settings): it comes on screen, unless it's the first one, still loading.
  // In Stats or Wrapped you stay there, with the new list.
  async function replace(list, first) {
    const was = kind === "own", at = was || view ? kept.t2k.place : null;
    if (was) take("t2k");
    if (filter?.voter) filter = null;
    offer(list); T2kRing.sync();
    if (view) {
      keep(); kept.t2k.place = at;
      if (was) take("own");
      look(view);
      return T2kLink.rematch();
    }
    if (was) {
      keep(); kept.t2k.place = at; take("own");
      history.replaceState({}, "");
      draw(); mark(); scrollTo(0, 0);
    } else {
      inPlace(draw); mark();
      if (first !== true) await slide("own");
    }
    T2kLink.rematch();
  }
  async function visit(k, id) {                                 // a song in one of the lists, from the Spotify pill
    if (busy) return;
    if (view) {                                                 // a step: back leads to this tab again
      const L = lists()[k], p = L.songs[id].p, y = (k === kind ? year : kept[k].year) ?? L.years.at(-1);
      history.pushState({ inside: true }, "");
      return slide(k, 0, { id, year: p[L.years.indexOf(y)] ? y : L.years[p.findLastIndex(Boolean)] });
    }
    const li = k === kind && opened === id && $(`.song.on[data-id="${id}"]`);
    if (li) {                                                   // open already: closes again, or back to it when it's off screen
      const r = li.getBoundingClientRect();
      if (r.bottom < $("#bar").getBoundingClientRect().bottom || r.top > innerHeight - 80 - (document.body.classList.contains("tuned") ? 68 : 0)) return glide(id, place());
      opened = null;
      return fold(li);
    }
    if (k !== kind) await slide(k);
    openSong(id);
  }
  function mark() {
    for (const b of tabs.querySelectorAll("button")) b.setAttribute("aria-selected", b.dataset.list === here());
    drop.at === null || calm() ? drop.rest(ORDER.indexOf(here())) : drop.pull(ORDER.indexOf(here()));
  }
  // The glass on the tabs is a drop. To another tab its front goes ahead, on a neck; the rest holds on, until the pull is strong enough, and flows
  // after it. Front and rest are each on their own spring, so it turns round smoothly when you tap another tab on the way, and goes along with your finger.
  const drop = (() => {
    const { mix, smooth, box, melt, spring, trace } = T2kFlow, line = thumb.firstElementChild;
    let at = null, goal = null, frame = 0, last = 0, held = null, ready = [];      // held: your finger has it, { to, q: how far }
    const front = { p: 0, v: 0 }, rest = { p: 0, v: 0 }, mass = { p: 1, v: 0 };      // where they are, in tabs; mass: how much of it is in the front already
    let size = { w: 0, h: 0 };                                   // measured only when it changes: asking for every picture has the browser lay out the page
    function shape() {
      if (!size.w) size = { w: tabs.clientWidth, h: tabs.clientHeight };
      const { w, h } = size, W = (w - 10) / 4, R = h / 2 - 5, y = h / 2, mid = (i) => 5 + W * (i + 0.5);
      if (!w) return;
      const a = mid(rest.p), b = mid(front.p), far = Math.abs(a - b), apart = smooth(far / (W * 0.7)), m = Math.max(0, Math.min(1, mass.p)), L = W / 2;
      const pill = (x, size) => { const r = R * mix(1, mix(0.5, 0.94, smooth(size)), apart), l = mix(L, Math.max(r, L * mix(0.28, 0.6, size)), apart); return { r, f: box(x - l, y - r, x + l, y + r, r) }; };
      const one = pill(a, 1 - m), two = pill(b, m), thin = Math.min(one.r, two.r) * mix(1, 0.3, smooth((far - W * 0.2) / (W * 0.7))), neck = box(Math.min(a, b), y - thin, Math.max(a, b), y + thin, thin), k = 26 * smooth(far / (W * 0.6));
      const f = (X, Y) => Math.max(melt(melt(one.f(X, Y), neck(X, Y), k), melt(two.f(X, Y), neck(X, Y), k), k * 0.5), Math.abs(Y - y) - R);
      line.setAttribute("d", trace(f, -8, 1, w + 8, h - 1, 3));
    }
    function still(i) { cancelAnimationFrame(frame); frame = 0; at = goal = i; held = null; front.p = rest.p = i; front.v = rest.v = 0; mass.p = 1; mass.v = 0; wet(i); shape(); land(); }
    const land = () => { for (const f of ready.splice(0)) f(); };
    function step(now) {
      const dt = T2kFlow.time(now, last);                        // a hitch makes it wait, not jump
      last = now;
      if (held) {                                                // your finger pulls the front out; the rest gives way slowly
        const { to, q } = held;
        spring(front, mix(at, to, smooth(q * 1.7)), 420, 1, dt); spring(rest, mix(at, to, 0.42 * q * q), 300, 1, dt); spring(mass, 0.75 * smooth(q * 1.4), 200, 1, dt);
      } else {
        const long = Math.max(1, Math.abs(goal - rest.p)), there = 1 - Math.min(1, Math.abs(goal - front.p) / long);
        spring(front, goal, 340, 1, dt); spring(rest, goal, mix(8, 520, smooth((there - 0.5) / 0.46)), 0.97, dt); spring(mass, 1, mix(48, 270, there), 1, dt);
        const off = Math.max(Math.abs(goal - front.p), Math.abs(goal - rest.p));
        if (off < 0.045) land();
        if (off < 0.004 && Math.abs(rest.v) < 0.04) return still(goal);
      }
      shape(); frame = requestAnimationFrame(step);
    }
    const wet = (i) => { for (const b of tabs.querySelectorAll("button")) b.classList.toggle("wet", b.dataset.list === ORDER[i]); };      // its name lights up as soon as the drop goes there
    const move = () => { wet(goal); if (!frame) { last = 0; frame = requestAnimationFrame(step); } };
    new ResizeObserver(() => { size = { w: tabs.clientWidth, h: tabs.clientHeight }; if (at !== null) shape(); }).observe(tabs);
    return {
      rest: still, get at() { return at; },
      pull(i) {                                                  // to that tab
        if (i === goal && !held) return;
        if (!frame || (held && mass.p > 0.98)) { mass.p = 0; mass.v = 0; }
        held = null; goal = i; move();
      },
      landed: () => (frame && !held ? new Promise((f) => ready.push(f)) : null),
      drag(i, q) {
        if (i === null) { held = null; goal = at; return move(); }
        if (!held) { if (!frame) mass.p = mass.v = 0; if (goal !== null) at = goal; }
        held = { to: i, q }; move();
      },
      back() { held = null; goal = at; move(); },
    };
  })();
  function swap(k, to) {                                        // to: a song in the other list, or nothing = where you were
    close(); $("#tip").hidden = true;
    if (!view) keep();
    history.scrollRestoration = "manual";
    if (VIEWS.includes(k)) { history.replaceState({}, ""); return look(k); }
    if (view) look(null);
    take(k);
    if (to) {
      if (to.year !== year) setYear(to.year);
      filter = null; artist = null; opened = to.id;
    } else history.replaceState({}, "");
    T2kMini.wait();                                             // (its place is worked out once: when the list is where it has to be)
    draw(); mark();
    to && calm() ? reach(to.id) : putBack(kept[k].place);      // to a song: slide() scrolls there
    T2kMini.settle();                                           // the player is where it belongs at once: the page itself moves already
  }
  // The page goes along with the drop on the tabs, and dims. `from`: how far your finger already moved it. Only when the drop has landed the other
  // one is drawn: that takes a moment on a phone (some 0.3 s), and now nothing moves that could stall. Until then the old one stays, dimmed, and
  // drifts on: the browser moves it by itself, also while the script is busy. So the screen is never empty and never stands still. Tap another tab
  // before that and it goes there instead.
  const DIM = 0.4, OUT = 120, LAND = 160, DRIFT = 900;           // LAND: longer than that it doesn't wait for the drop
  // Tapped while the new one is still coming in: it turns round there and then, from where it is.
  let next = null, off = false, last = null;                    // off: the page is still going away; last: it's coming in
  async function slide(k, from = 0, to = null, lit = 1) {
    if (busy) {
      if (to) return;
      next = off || k !== here() ? k : null; drop.pull(ORDER.indexOf(k));
      if (last && next) last.cancel();
      return;
    }
    if (k === here()) return;
    if (T2kFlow.still()) { page.style.translate = ""; return swap(k, to); }
    busy = off = true;
    const go = (x) => (ORDER.indexOf(x) > ORDER.indexOf(here()) ? -1 : 1), w = innerWidth, way = go(k), far = from + way * Math.min(90, w * 0.2);
    drop.pull(ORDER.indexOf(k));
    const out = page.animate([{ translate: `${from}px`, opacity: lit, easing: "cubic-bezier(.35, 0, .7, .8)" }, { translate: `${far}px`, opacity: DIM, offset: OUT / DRIFT, easing: "cubic-bezier(.1, .5, .4, 1)" }, { translate: `${far + way * 36}px`, opacity: DIM }], { duration: DRIFT, fill: "forwards" });
    await new Promise((f) => setTimeout(f, OUT));
    const until = performance.now() + LAND;
    for (let wait; performance.now() < until && (wait = drop.landed());) await Promise.race([wait, new Promise((f) => setTimeout(f, until - performance.now()))]);
    off = false;
    if (next) { k = next; next = null; to = null; }
    const come = -way * Math.min(56, w * 0.14);
    out.cancel(); page.style.opacity = DIM; page.style.translate = `${come}px`;      // on screen only together with the new list
    if (k !== here()) { swap(k, to); await new Promise((f) => { requestAnimationFrame(() => requestAnimationFrame(f)); setTimeout(f, 300); }); }      // drawn and all, before it moves
    page.style.translate = "";
    page.style.opacity = "";
    let at = come, dim = DIM;
    if (!next || next === here()) {
      const t0 = performance.now(), long = 280;
      last = page.animate([{ translate: `${come}px`, opacity: DIM }, { opacity: 1, offset: 0.5 }, { translate: "0px", opacity: 1 }], { duration: long, easing: "cubic-bezier(.16, .8, .2, 1)" });
      try { await last.finished; at = 0; dim = 1; } catch { const q = Math.min(1, (performance.now() - t0) / long), far = 1 - (1 - q) ** 4; at = come * (1 - far); dim = Math.min(1, DIM + (1 - DIM) * far * 2); }
      last = null;
    }
    busy = false;
    if (next && next !== here()) { const n = next; next = null; return slide(n, at, null, dim); }
    next = null;
    if (to) glide(to.id, place());
  }
  function jump(id, li) {                                       // from your own list to the same song in the Top 2000; back leads back here
    if (busy) return;
    const to = { id, year };
    leave(li);
    slide("t2k", 0, to);
  }
  T2kFlow.tap(tabs, (e, b) => slide(b.dataset.list), "button");
  tabs.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key] && ORDER[ORDER.indexOf(here()) + { ArrowLeft: -1, ArrowRight: 1 }[e.key]];
    if (k) { tabs.querySelector(`[data-list="${k}"]`).focus(); slide(k); }
  });
  // Swiping: the list follows your finger; past a fifth of the screen, or with a flick, it goes on to the next tab.
  // Up and down stays scrolling (touch-action in glass.css), and sliding over a chart still reads the chart.
  let drag = null;
  page.addEventListener("pointerdown", (e) => {
    drag = null;
    if (e.pointerType === "mouse" || !e.isPrimary || tabs.hidden || busy || e.target.closest(".plot")) return;
    const roll = e.target.closest(".years");                    // the years of "Your votes", when they scroll sideways
    if (roll && roll.scrollWidth > roll.clientWidth + 1) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, on: false };
  });
  page.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) return (drag = null);
      if (Math.abs(dx) < 12 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      drag.on = true; drag.x += Math.sign(dx) * 12; drag.t = e.timeStamp;
      try { page.setPointerCapture(e.pointerId); } catch {}     // the finger may just have been lifted
    }
    const d = e.clientX - drag.x, can = Boolean(beside(d));
    drag.dx = can ? d : d * 0.15;                               // nothing on that side: it barely gives
    page.style.translate = `${drag.dx}px`;
    drop.drag(can ? ORDER.indexOf(beside(d)) : null, Math.min(0.9, Math.abs(d) / innerWidth));
  });
  const beside = (d) => ORDER[ORDER.indexOf(here()) - Math.sign(d)];      // the tab you're swiping to
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { on, dx, t } = drag;
    drag = null;
    if (!on) return;
    addEventListener("click", stop, { capture: true, once: true });   // the end of a swipe is no tap
    setTimeout(() => removeEventListener("click", stop, { capture: true }), 50);
    const can = dx && beside(dx), speed = Math.abs(dx) / Math.max(e.timeStamp - t, 1);
    if (e.type === "pointerup" && can && (Math.abs(dx) > innerWidth / 5 || (speed > 0.4 && Math.abs(dx) > 24))) return slide(can, dx);
    page.style.translate = "";
    page.animate({ translate: [`${dx}px`, "0px"] }, { duration: 280, easing: "cubic-bezier(.16, .8, .2, 1)" });
    drop.back();
  };
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  page.addEventListener("pointerup", release);
  page.addEventListener("pointercancel", release);
  // ---------------------------------------------------------------- start
  // The tab in the address. Without anything in it (you just opened the page) that's Wrapped the first time,
  // when no list is remembered on this device yet, and the Top 2000 from then on. The lists always say list=t2k or own.
  const opens = T2kLink.known() ? "t2k" : "story";
  const wanted = () => { const q = new URLSearchParams(location.search); q.delete("now"); q.delete("embed"); return q.size ? q.get("list") : opens; };
  const asked = () => (!tabs.hidden && VIEWS.includes(wanted()) ? wanted() : null);
  function readAddress() {
    const q = new URLSearchParams(location.search), k = q.get("list") === "own" && !tabs.hidden ? "own" : "t2k";
    if (k !== kind) { keep(); take(k); mark(); }
    const y = Number(q.get("year")), c = Number(q.get("since"));
    year = T.years.includes(y) ? y : T.years.at(-1);
    since = q.get("since") === "none" ? null : T.years.includes(c) && c < year ? c : before(year);
    const known = (k) => (Engine.t2k.artists(T).has(k) ? k : null), only = known(q.get("only")), song = q.get("song");
    artist = known(q.get("artist"));
    const p = crowd()?.people.find((x) => x.initials === q.get("voter"));
    filter = p && votedBy(p.name).length ? { voter: p.name } : releasedIn(Number(q.get("released"))).length ? { released: Number(q.get("released")) } : Object.hasOwn(LABEL, q.get("label")) ? { label: q.get("label") } : only ? { artist: only } : /^\d+$/.test(song) && T.songs[song] ? { song: Number(song) } : null;
  }
  (async () => {
    const wait = ["own", ...VIEWS].includes(wanted());
    if (VIEWS.includes(wanted())) document.body.classList.add("view");      // no list on screen while it loads
    await Engine.t2k.ready();
    T = Engine.t2k.data();
    if (!T) {
      $("#problem").textContent = "The Top 2000 lists didn't load. Check your connection and reload the page.";
      $("#problem").hidden = false; bar.hidden = true;
      document.body.classList.remove("view");
      return;
    }
    history.scrollRestoration = "auto";
    simulate();
    year = T.years.at(-1); since = before(year);                // also when the address opens your own list
    // Your own list first, the Top 2000 shows who voted. On a slow connection it comes a moment later.
    const own = T2kLink.first(), origins = wait ? Engine.t2k.origins() : own.then((l) => l && Engine.t2k.origins());      // for the map in Wrapped
    const list = await Promise.race([own, new Promise((r) => setTimeout(r, wait ? 6000 : 800))]);
    if (list && wait) await Promise.race([origins, new Promise((r) => setTimeout(r, 3000))]);
    if (list) offer(list);
    const v = asked();
    readAddress();
    const inTop = async (f) => { if (here() !== "t2k") await slide("t2k"); if (here() === "t2k") f(); };
    T2kMini.start({ top: () => under() - 10, foot: () => (tabs.hidden ? innerHeight : tabs.getBoundingClientRect().top),
      liked: (s) => likes.has(likeKey(s)), like: liked,
      label: (k) => say(LABEL[k][0], LABEL[k][1].replace("the edition before", top().years.at(-2)).replace("250", top().jump)),
      go: (id) => { if (filter || artist) visit("t2k", id); }, live, artist: (k) => inTop(() => openArtist(k)), voter: (n) => inTop(() => { filter = null; showVoter(n); }),
      song() {
        const l = airing();
        if (!l) return null;
        const L = top(), yi = L.years.indexOf(l.year), s = L.songs[playing(l)], own = lists().own, keys = Engine.t2k.who(s.a), names = Engine.t2k.artists(L), c = change(s, yi, yi - 1, L.years), labels = Engine.t2k.labels(s, yi, L).filter((k) => LABEL[k] && k !== c.type);
        return { song: s, pos: s.p[yi], year: l.year, change: c.html, plot: (el, text) => plotIn(el, text, s, L), html: `<h2><button type="button" class="to" title="To the song in the list">${esc(s.t)}</button></h2>
          <div class="by">${keys.map((k) => `<button type="button" class="bubble" data-artist="${esc(k)}">${esc(keys.length > 1 ? names.get(k).name : s.a)}</button>`).join(" ")}${s.y ? `<span>${s.y}</span>` : ""}${labels.map((k) => `<button type="button" class="label" data-label="${k}">${icon(LABEL[k][2])}<span>${LABEL[k][0]}</span></button>`).join("")}${circles(s.id, (own?.top || own)?.voters.get(s.id) ?? null)}</div>
          <p class="reads">${caption(s, L)}</p><div class="plot"></div>` };
      } });
    if (v) { keep(); look(v); } else { document.body.classList.remove("view"); mark(); draw(); }      // a list is drawn when you go there
    T2kRadio.start({ pi: radio, clock: clockNow, over: () => { const hs = airHours(Engine.t2k.data().years.at(-1)); return !hs || clockNow() > hs[0].t + 36e5; }, poll: listen, draw: () => T && onAir(), say });
    T2kRing.start({ pi: radio, votes: ringing, over: () => { const hs = airHours(Engine.t2k.data().years.at(-1)); return !radio || !hs || clockNow() > hs[0].t + 36e5; } });
    if (location.hash === "#live") live();
    T2kLink.start({ kind: () => kind, year: () => year, lists, replace, open: visit, say });
    // The first time (no list on this device): the password. Then straight to Wrapped.
    if (!list) own.then((l) => (l ? replace(l, true) : !T2kLink.known() && T2kLink.gate(async (x) => {
      await Promise.race([Engine.t2k.origins(), new Promise((r) => setTimeout(r, 3000))]);
      offer(x); keep(); look("story"); T2kLink.rematch();
    })));
  })();
  if ("serviceWorker" in navigator && location.hostname !== "localhost") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
