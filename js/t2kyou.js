// The tabs "Stats" (you) and "Wrapped" (story) of the page: one voter of your own list, compared with both lists and the other voters.
//   facts(me)  everything we know, worked out once per voter; both tabs only show it
//   STATS      the panes of "Stats", from top to bottom: (facts) -> html, or "" to leave it out
//   STORY      the cards of "Wrapped", which is all in Dutch: (facts, fresh) -> { title, value, unit, text, list, all, song } (the last one: sum, art) or null to leave it out
// A new statistic = a value in facts() and one entry in either array. t2klist.js calls show() and hide().
window.T2kYou = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n).toLocaleString("en-GB"), pct = (x) => `${Math.round(x * 100)}%`;
  const many = (n, one, more = one + "s") => `${fmt(n)} ${n === 1 ? one : more}`;
  const num = (n) => Number(n).toLocaleString("nl-NL"), telt = (n, een, meer) => `${num(n)} ${n === 1 ? een : meer}`;      // the same two in Dutch, for Wrapped
  const ME = "t2k-me", SOUND = "t2k-story-sound";              // who you are, and whether Wrapped plays along ("0" = no); on this device only
  let hooks = null, view = null, seen = null;                   // seen: the observer of the page you're at
  let cache = null;                                             // { own, f: Map of "name|year" -> facts }
  let wrapped = null;                                           // the year Wrapped is about (null: the latest)

  // Which buttons share a line: as few lines as possible, then evenly filled, then as close to their own order as possible.
  function pack(wide, room, gap) {                              // widths -> lines of indexes; tries every combination, so many buttons go in pieces
    if (wide.length > 13) return [...pack(wide.slice(0, 12), room, gap), ...pack(wide.slice(12), room, gap).map((l) => l.map((i) => i + 12))];
    const all = (1 << wide.length) - 1, best = [[0, 0, 0]];     // set of buttons -> [lines, cost, the line with its first button]
    const long = new Float64Array(all + 1).fill(-gap), many = new Uint8Array(all + 1), end = new Uint8Array(all + 1);      // of every set as one line: its width, how many, the last one
    for (let set = 1; set <= all; set++) { const top = 31 - Math.clz32(set), less = set ^ (1 << top); long[set] = long[less] + wide[top] + gap; many[set] = many[less] + 1; end[set] = top; }
    for (let set = 1; set <= all; set++) {
      const first = set & -set, rest = set ^ first;
      for (let more = rest; ; more = (more - 1) & rest) {
        const line = first | more, was = best[set ^ line], w = long[line], n = many[line], last = end[line];
        if (w <= room || n === 1) {
          const jumps = last - (31 - Math.clz32(first)) + 1 - n, cost = was[1] + ((room - w) / room) ** 2 + jumps * .004;
          if (!best[set] || was[0] + 1 < best[set][0] || (was[0] + 1 === best[set][0] && cost < best[set][1])) best[set] = [was[0] + 1, cost, line];
        }
        if (!more) break;
      }
    }
    const lines = [];
    for (let set = all; set; set ^= best[set][2]) lines.push(wide.map((_, i) => i).filter((i) => best[set][2] >> i & 1));
    return lines;
  }
  const packed = new Map();                                     // the same widths again: the same lines
  function lines(box, gap = 5) {                                // a box of buttons: in lines that fill its width, and again when that changes
    const all = [...box.children];
    let room = 0;
    const place = () => {
      if (!box.clientWidth || box.clientWidth === room) return;
      room = box.clientWidth;
      const row = (list) => { const d = document.createElement("div"); d.append(...list); return d; }, loose = row(all);
      loose.className = "loose"; box.replaceChildren(loose);
      const wide = all.map((c) => Math.ceil(c.getBoundingClientRect().width)), key = `${room}:${wide}`;
      if (!packed.has(key)) packed.set(key, pack(wide, room, gap));
      box.replaceChildren(...packed.get(key).map((l) => row(l.map((i) => all[i]))));
    };
    place(); new ResizeObserver(place).observe(box);
  }

  // ---------------------------------------------------------------- the facts
  const voters = (O) => O.people.filter((p) => O.songs.some((s) => s.by.some((b) => b.name === p.name)));
  const closest = (a, b) => b.shared.length - a.shared.length || b.match - a.match;      // the most songs in common first; then the share of the shorter list
  function me() {
    const O = hooks.lists().own, name = localStorage.getItem(ME);
    return voters(O).find((p) => p.name === name) || null;
  }
  // As the list was in an earlier year: only the votes up to then.
  const upTo = (O, y) => ({ ...O, years: O.years.filter((x) => x <= y), songs: O.songs.map((s) => {
    const by = s.by.map((b) => ({ ...b, years: b.years.filter((x) => x <= y) })).filter((b) => b.years.length);
    return by.length ? { ...s, by } : null;
  }).filter(Boolean) });
  // The list as it is for one person: with their votes of the years that aren't in it (own.more). Its years and places stay the list's.
  const withMore = (O, name) => {
    const m = O.more?.get(name);
    if (!m) return O;
    const p = O.people.find((x) => x.name === name);
    return { ...O, songs: [...O.songs, ...O.extra].map((s) => {
      const ys = m.get(s.id), had = s.by.find((b) => b.name === name);
      return ys ? { ...s, by: [...s.by.filter((b) => b !== had), { ...p, years: [...(had?.years || []), ...ys].sort((a, b) => a - b) }] } : s;
    }).filter((s) => s.by.length) };
  };
  const mixed = (s) => [...s.t + s.a].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
  // O: the list with all your own votes. G: the list as everybody sees it; what compares you with the group goes by that one.
  function facts(who, y = null) {
    const { own: whole, t2k: R } = hooks.lists(), key = `${who.name}|${y}`;
    if (cache?.own !== whole) cache = { own: whole, f: new Map() };
    if (cache.f.has(key)) return cache.f.get(key);
    const G = y ? upTo(whole, y) : whole, wide = withMore(whole, who.name), O = wide === whole ? G : y ? upTo(wide, y) : wide;
    const oi = O.years.length - 1, year = y ?? O.years[oi], ri = R.years.includes(year) ? R.years.indexOf(year) : R.years.length - 1;
    const nl = (s) => s.real?.p[ri] || 0, was = (s) => (ri ? s.real?.p[ri - 1] || 0 : 0);      // place in the Top 2000, now and one edition before
    const by = (s, name) => s.by.find((b) => b.name === name);
    const of = (name) => O.songs.filter((s) => by(s, name)).sort((a, b) => (a.p[oi] || 1e6) - (b.p[oi] || 1e6));      // (0: only in your own lists)
    const mine = of(who.name), years = [...new Set(mine.flatMap((s) => by(s, who.name).years))].sort();
    const all = G.songs, top = R.songs.filter((s) => s && s.p[ri]);
    const decades = (list) => {                                 // share per decade, of the songs whose year we know
      const known = list.filter((s) => s.y), n = new Map();
      for (const s of known) { const d = Math.floor(s.y / 10) * 10; n.set(d, (n.get(d) || 0) + 1 / known.length); }
      return n;
    };
    const ours = all.filter((s) => by(s, who.name)).sort((a, b) => a.p[oi] - b.p[oi]);
    const others = voters(G).filter((p) => p.name !== who.name).map((p) => {
      const theirs = of(p.name), shared = ours.filter((s) => by(s, p.name));
      return { ...p, shared, match: shared.length / Math.max(1, Math.min(ours.length, theirs.length)) };   // share of the shorter list
    }).sort(closest);
    // For "Your votes": its place in the Top 2000 of a year (null: the latest), and how it got there.
    const edition = (y) => (y ? Math.max(0, R.years.findLastIndex((x) => x <= y)) : ri), place = (s, y) => s.real?.p[edition(y)] || 0;
    const fate = (s, y) => {
      const i = edition(y), p = s.real?.p || [], now = p[i], then = i ? p[i - 1] : 0, ever = p.slice(0, i).some(Boolean);
      return now ? (then ? (now < then ? "up" : now > then ? "down" : "same") : ever ? "back" : "new") : ever ? "out" : "wild";
    };
    const listed = mine.filter(nl).sort((a, b) => nl(a) - nl(b));
    // For Story. Places won or lost in the Top 2000 since the edition before, of songs that were in both.
    const step = (s) => (nl(s) && was(s) ? was(s) - nl(s) : 0);
    const sum = (list, way) => list.reduce((n, s) => n + Math.max(0, way * step(s)), 0);
    const count = (s) => by(s, who.name).years.length, rank = (s) => nl(s) || 1e5;
    // What is about the Top 2000 of this year only counts the votes of this year, for you and for the others.
    const now = (list, name) => list.filter((s) => by(s, name).years.includes(year)), fresh = now(mine, who.name), voted = all.filter((s) => s.by.some((b) => b.years.includes(year)));
    const more = () => {
      const group = voters(G), lists = group.map((p) => now(of(p.name), p.name)).filter((l) => l.length), mean = (way) => lists.reduce((n, l) => n + sum(l, way), 0) / Math.max(1, lists.length);
      const most = Math.max(0, ...mine.map(count)), dated = fresh.filter((s) => s.y);
      const perDecade = new Map();
      for (const s of dated) { const d = Math.floor(s.y / 10) * 10; perDecade.set(d, (perDecade.get(d) || 0) + 1); }
      const high = (s) => { const pos = Math.min(...s.real.p.filter(Boolean)); return { pos, year: R.years[s.real.p.indexOf(pos)] }; };
      return {
        group: group.length, step, count, rank, high,
        first: mine.filter((s) => count(s) === most).sort((a, b) => rank(a) - rank(b)),
        up: fresh.filter((s) => step(s) > 0).sort((a, b) => step(b) - step(a)), down: fresh.filter((s) => step(s) < 0).sort((a, b) => step(a) - step(b)),
        entered: ri ? fresh.filter((s) => nl(s) && !s.real.p.slice(0, ri).some(Boolean)).sort((a, b) => nl(a) - nl(b)) : [],      // never in it before
        // What the country did, in the whole Top 2000: { t, a, pos, by: places up or (negative) down }. Null: the first edition.
        country: ri ? (() => {
          const moved = top.filter((s) => s.p[ri - 1]).map((s) => ({ id: s.id, t: s.t, a: s.a, pos: s.p[ri], by: s.p[ri - 1] - s.p[ri] })).sort((a, b) => b.by - a.by), fresh = top.filter((s) => !s.p.slice(0, ri).some(Boolean)).sort((a, b) => a.p[ri] - b.p[ri])[0];
          return { up: moved[0], down: moved.at(-1), entered: fresh && { id: fresh.id, t: fresh.t, a: fresh.a, pos: fresh.p[ri] } };
        })() : null,
        won: sum(fresh, 1), lost: sum(fresh, -1), meanWon: mean(1), meanLost: mean(-1),
        fresh, made: fresh.filter(nl).sort((a, b) => nl(a) - nl(b)), groupMade: voted.filter(nl).length / Math.max(1, voted.length),
        // The countries this year's votes went to, the most first (then the most of all years, then the best place in the list): [code, votes, songs]. A duet across a border counts for both.
        lands: () => {                                          // (not kept: where artists come from may load later than this)
          const n = new Map();
          for (const [list, i] of [[fresh, 0], [mine, 1]]) for (const s of list) for (const c of Engine.t2k.countries(s.real?.a || s.a)) {
            if (!n.has(c)) { if (i) continue; n.set(c, [0, 0, 1e6, []]); }
            const x = n.get(c); x[i] += i ? count(s) : 1; if (!i) { x[2] = Math.min(x[2], rank(s)); x[3].push(s); }
          }
          return [...n].sort(([, a], [, b]) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2]).map(([c, x]) => [c, x[0], x[3]]);
        },
        fell: fresh.filter((s) => was(s) && !nl(s)).sort((a, b) => was(a) - was(b)),      // in the edition before this one, not in this one
        age: dated.length ? Math.round(dated.reduce((n, s) => n + s.y, 0) / dated.length) : null, dated,
        fav: [...perDecade].sort((a, b) => b[1] - a[1])[0] || null,
        ownNow: fresh.filter((s) => s.by.length === 1 && !nl(s)).length,
        // This year's that aren't in the Top 2000, but that others voted for this year too: [song, those others]; the most of them first, then in no order (but always the same one).
        nearly: fresh.filter((s) => !nl(s)).map((s) => [s, s.by.filter((b) => b.name !== who.name && b.years.includes(year))]).filter(([, w]) => w.length).sort((a, b) => b[1].length - a[1].length || mixed(a[0]) - mixed(b[0])),
        ...(() => {                                             // for Prijsschieten: everybody who voted this year, with only those votes; and every two of them, the best match first
          const souls = group.map((p) => {
            const list = now(of(p.name), p.name), dated = list.filter((s) => s.y).sort((a, b) => b.y - a.y || rank(a) - rank(b));
            return { ...p, list, dated, made: list.filter(nl), born: dated.length ? dated.reduce((n, s) => n + s.y, 0) / dated.length : null, won: sum(list, 1), lost: sum(list, -1),
              again: whole.songs.some((s) => by(s, p.name)?.years.includes(year - 1)) ? list.filter((s) => by(s, p.name).years.includes(year - 1)) : null };      // chosen the year before too; null: no list then
          }).filter((p) => p.list.length);
          for (const p of souls) {                              // with: how many of the others chose it too, this year
            p.with = new Map(p.list.map((s) => [s, souls.filter((q) => q !== p && q.list.includes(s)).length]));
            p.alone = p.list.filter((s) => !p.with.get(s));
          }
          return { souls };
        })(),
        theirs: (name) => now(of(name), name).filter((s) => nl(s) && !by(s, who.name)).sort((a, b) => nl(a) - nl(b)),      // this year, in the Top 2000, never chosen by you
        pairs: group.filter((p) => p.name !== who.name).map((p) => {      // Wrapped: only this year's lists, of those who voted this year
          const theirs = now(of(p.name), p.name), shared = fresh.filter((s) => by(s, p.name)?.years.includes(year));
          return { ...p, theirs, shared, match: shared.length / Math.max(1, Math.min(fresh.length, theirs.length)) };
        }).filter((p) => p.theirs.length).sort(closest),
      };
    };
    const f = {
      who, year, years, wraps: years, mine, nl, oi, place, fate, in: (s, y) => by(s, who.name).years.includes(y), others, list: O.name,
      votes: mine.reduce((n, s) => n + by(s, who.name).years.length, 0),
      listed,
      share: listed.length / Math.max(1, mine.length),
      decades: { you: decades(mine), all: decades(all), top: decades(top) },
      artists: [...new Set(mine.flatMap((s) => Engine.t2k.who(s.a)))],
      loyal: years.length > 1 ? mine.filter((s) => by(s, who.name).years.length === years.length) : [],
      solo: mine.filter((s) => s.by.length === 1),
      ...more(),
    };
    f.apart = f.souls.length < 2;                               // nobody else voted that year: nothing about the others
    cache.f.set(key, f);
    return f;
  }

  // A list that scrolls fades out at the bottom, until you're at its end; the bar beside it says where you are.
  function goesOn(r) {
    const bar = document.createElement("i");
    bar.className = "slider"; r.after(bar);
    const fade = () => {
      const all = r.scrollHeight, seen = r.clientHeight, long = all > seen + 4, END = 14, way = seen - 2 * END, h = Math.max(20, (way * seen) / all);      // END: clear of the box's round corners
      r.classList.toggle("fades", long && r.scrollTop + seen < all - 4);
      bar.hidden = !long;
      if (long) { bar.style.height = h + "px"; bar.style.top = r.offsetTop + END + "px"; bar.style.translate = `0 ${Math.max(0, Math.min(1, r.scrollTop / (all - seen))) * (way - h)}px`; }
    };
    r.addEventListener("scroll", fade, { passive: true }); new ResizeObserver(fade).observe(r);
    if (r.scrollHeight > r.clientHeight + 4) r.classList.add("long");
  }

  // ---------------------------------------------------------------- "Stats"
  const row = (s, right, sub = s.a) => `<li><button type="button" class="srow" data-own="${s.id}"><span><b>${esc(s.t)}</b><small>${esc(sub)}</small></span><em>${right}</em></button></li>`;
  const pane = (title, html) => `<section class="pane"><h2>${title}</h2>${html}</section>`;
  const signed = (n) => `<span class="chg ${n > 0 ? "up" : "down"}"><span class="sr">${n > 0 ? "omhoog" : "omlaag"}</span>${num(Math.abs(n))}</span>`;
  // "Your votes": a ring of how the songs you voted for do in the Top 2000, and the songs; a part of the ring or a year filters them.
  // A year: the votes of that year, next to the Top 2000 of that year. All years: every vote, next to the latest Top 2000.
  const FATES = [["up", "Rising", "#2fa866"], ["new", "New in list", "#3f8ae0"], ["back", "Back in list", "#c98a12"], ["same", "Unchanged", "#fff"],
    ["down", "Dropping", "#e0343a"], ["out", "Out of list", "#9a63d8"], ["wild", "Wildcard", "#7c7c85"]];
  let cut = {};                                                 // { f, year (null: all), fate (null: all), song (the open one), at (where you were, when you leave for a song) }
  function votes(f) {
    if (cut.f !== f) cut = { f, year: null, fate: null, song: null };      // someone else, or new lists
    const y = cut.year, n = (s) => (y ? 1 : f.count(s)), mine = y ? f.mine.filter((s) => f.in(s, y)) : f.mine;
    const parts = FATES.map(([key, name, color]) => ({ key, name, color, n: mine.filter((s) => f.fate(s, y) === key).reduce((t, s) => t + n(s), 0) })).filter((p) => p.n);
    if (!parts.some((p) => p.key === cut.fate)) cut.fate = null;
    const all = parts.reduce((t, p) => t + p.n, 0), on = parts.find((p) => p.key === cut.fate), shown = on ? on.n : all;
    const R = 66, GAP = parts.length > 1 ? 1.2 / R : 0, pt = (a) => `${(80 + R * Math.sin(a)).toFixed(2)} ${(80 - R * Math.cos(a)).toFixed(2)}`;
    let turn = 0;
    const ring = parts.map((p) => {
      const from = turn + GAP, to = (turn += (p.n / all) * 2 * Math.PI) - GAP, half = (from + to) / 2;      // in two halves: an arc can't go all the way round
      return `<path class="${on && on !== p ? "dim" : ""}" data-fate="${p.key}" stroke="${p.color}" d="M${pt(from)}A${R} ${R} 0 0 1 ${pt(half)}A${R} ${R} 0 0 1 ${pt(to)}"><title>${p.name}: ${many(p.n, "vote")} (${pct(p.n / all)})</title></path>`;
    }).join("");
    const place = (s) => f.place(s, y) || 1e5, list = mine.filter((s) => !on || f.fate(s, y) === on.key).sort((a, b) => f.count(b) - f.count(a) || place(a) - place(b));      // the most votes by you (of all years) first, then by the Top 2000; not in it: after those that are
    return `<section class="pane votes"><div class="head"><h2>Your votes</h2><div class="years" role="group" aria-label="Year">${[null, ...[...f.years].reverse()].map((x) =>
      `<button type="button" data-year="${x || ""}" aria-pressed="${x === y}">${x || "All"}</button>`).join("")}</div></div>
      <div class="split"><svg class="ring" viewBox="0 0 160 160" aria-hidden="true">${ring}<text x="80" y="88">${fmt(shown)}</text><text class="of" x="80" y="106">${shown === 1 ? "vote" : "votes"}</text></svg>
      <ul class="fates">${parts.map((p) => `<li><button type="button" data-fate="${p.key}" aria-pressed="${p === on}"${on && on !== p ? ` class="dim"` : ""}><i style="--c:${p.color}"></i><span>${p.name}</span><b>${fmt(p.n)}</b></button></li>`).join("")}</ul></div>
      <div class="cols" aria-hidden="true"><span>Song</span><span>Votes</span><span>Top 2000</span></div>
      <ul class="rows ten">${list.map((s) => `<li${s.id === cut.song ? ` class="unfolded"` : ""}><button type="button" class="srow" data-song="${s.id}" aria-expanded="${s.id === cut.song}"><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span><em><span class="sr">${many(f.count(s), "vote")}, </span><i aria-hidden="true">${f.count(s)}</i>${f.place(s, y) ? `#${fmt(f.place(s, y))}` : "–"}</em></button>${s.id === cut.song ? about(f, s) : ""}</li>`).join("")}</ul></section>`;
  }
  const spans = (ys) => ys.reduce((out, y, i) => (y - 1 === ys[i - 1] ? (out[out.length - 1][1] = y, out) : [...out, [y, y]]), [])      // 2020 2021 2022 2025 -> "2020–2022 · 2025"
    .map(([a, b]) => (a === b ? a : b === a + 1 ? `${a} · ${b}` : `${a}–${b}`)).join(" · ");
  function about(f, s) {                                        // what unfolds under a song of the list
    const high = s.real && f.high(s), rest = s.by.filter((p) => p.name !== f.who.name), votes = rest.reduce((n, p) => n + p.years.length, 0);
    const fact = (value, label) => `<div><b>${value}</b><small>${label}</small></div>`;
    return `<div class="about"><div class="facts">${fact(f.count(s), `${f.count(s) === 1 ? "vote by you" : "votes by you"}</small><small class="when">${spans(s.by.find((p) => p.name === f.who.name).years)}`)}${fact(s.y || "–", s.y ? "released" : "year unknown")}${high ? fact(`#${fmt(high.pos)}`, `highest, in ${high.year}`) : fact("–", "never in the list")}</div>
      <div class="rest">${fact(votes, `${votes === 1 ? "vote" : "votes"} by others`)}<div class="dots">${rest.map((p) => `<span class="dot" role="img" style="--c:${p.color}" title="${esc(p.name)}" aria-label="${esc(`${p.name}: ${many(p.years.length, "vote")}`)}">${esc(p.initials)}<sup>${p.years.length}</sup></span>`).join("")}</div></div>
      ${s.real ? `<button type="button" class="small" data-top="${s.real.id}">Show in Top 2000</button>` : ""}</div>`;
  }
  function unfold(b) {                                          // a song of the list opens, the one that was open closes
    const list = b.closest(".ten"), li = b.parentNode, id = Number(b.dataset.song), old = list.querySelector("li.unfolded"), top = b.getBoundingClientRect().top;
    if (old) {
      old.classList.remove("unfolded"); old.querySelector(".about").remove(); old.firstElementChild.setAttribute("aria-expanded", false);
      list.scrollTop += b.getBoundingClientRect().top - top;    // one above it closed: what you tapped stays under your finger
    }
    cut.song = old === li ? null : id;
    if (cut.song !== null) {
      const f = facts(me());
      li.classList.add("unfolded"); li.insertAdjacentHTML("beforeend", about(f, f.mine.find((s) => s.id === id))); b.setAttribute("aria-expanded", true);
      const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", box = list.getBoundingClientRect(), r = li.getBoundingClientRect();
      const inside = Math.max(0, Math.min(r.bottom - box.bottom, r.top - box.top));      // all of it in the list, and then above the tabs
      if (r.top < box.top) list.scrollBy({ top: r.top - box.top, behavior }); else if (inside) list.scrollBy({ top: inside, behavior });
      const below = Math.min(r.bottom - inside - (innerHeight - 150), r.top - inside - 12);
      if (below > 0) scrollBy({ top: below, behavior });
    }
    list.dispatchEvent(new Event("scroll"));                    // the bar beside it
  }
  function filterVotes(b) {                                     // a year or a part of the ring; the same part again: all of them
    if (b.dataset.fate) cut.fate = cut.fate === b.dataset.fate ? null : b.dataset.fate; else cut.year = Number(b.dataset.year) || null;
    cut.song = null;
    const same = b.tagName === "BUTTON" && (b.dataset.fate ? `[data-fate="${b.dataset.fate}"]` : `[data-year="${b.dataset.year}"]`);
    const left = $(".votes .years").scrollLeft;
    $(".votes").outerHTML = votes(facts(me()));
    goesOn($(".votes .ten"));
    $(".votes .years").scrollLeft = left;                       // many years scroll sideways: they stay where you were
    if (same) $(`.votes button${same}`)?.focus({ preventScroll: true });
  }
  const STATS = [
    (f) => `<div class="tiles">${[[f.mine.length, f.mine.length === 1 ? "song" : "songs"], [f.artists.length, f.artists.length === 1 ? "artist" : "artists"], [pct(f.share).replace("%", "<i>%</i>"), "made it to the Top 2000"], [f.solo.length, `${f.solo.length === 1 ? "song" : "songs"} only you chose`]]
      .map(([n, t]) => `<div class="pane"><b>${n}</b><span>${t}</span></div>`).join("")}</div>`,
    (f) => votes(f),
    (f) => {
      const { you, all, top } = f.decades, ds = [...new Set([...you.keys(), ...all.keys(), ...top.keys()])].sort(), max = Math.max(...[you, all, top].flatMap((m) => [...m.values()]));
      if (!you.size) return "";
      const bar = (c, v) => `<i class="${c}" style="--v:${(v || 0) / max}"></i>`;
      return pane("By decade", `<div class="decades" role="img" aria-label="${esc(ds.map((d) => `${d}s: you ${pct(you.get(d) || 0)}, ${f.list} ${pct(all.get(d) || 0)}, Top 2000 ${pct(top.get(d) || 0)}`).join("; "))}">${ds.map((d) =>
        `<div title="${esc(`${d}s: you ${pct(you.get(d) || 0)}, ${f.list} ${pct(all.get(d) || 0)}, Top 2000 ${pct(top.get(d) || 0)}`)}"><b>${you.get(d) ? pct(you.get(d)) : ""}</b><span>${bar("a", you.get(d))}${bar("b", all.get(d))}${bar("c", top.get(d))}</span><small>${String(d).slice(2)}s</small></div>`).join("")}</div>
        <ul class="key"><li><i class="a"></i>You</li><li><i class="b"></i>${esc(f.list)}</li><li><i class="c"></i>Top 2000</li></ul>`);
    },
    (f) => (f.others.length ? pane("You and the others", f.others.map((o) => `<details class="match"><summary><span class="dot" style="--c:${o.color}">${esc(o.initials)}</span><span class="tx"><b>${esc(o.name)}</b><i style="--v:${o.match}"></i></span><em>${pct(o.match)}<small>${many(o.shared.length, "song")}</small></em></summary>
      ${o.shared.length ? `<ul class="rows">${o.shared.map((s) => row(s, `#${fmt(s.p[f.oi])}`)).join("")}</ul>` : "<p>Nothing in common yet.</p>"}</details>`).join("")) : ""),
  ];
  const picker = (who, ask = "Who are you?") => `<div class="pickme" role="group" aria-label="${ask}">${voters(hooks.lists().own).map((p) => `<button type="button" class="hit chip${p.name === who?.name ? " on" : ""}" data-me="${esc(p.name)}" aria-pressed="${p.name === who?.name}">${esc(p.name)}</button>`).join("")}</div>`;
  function drawYou() {
    const who = me();
    $("#extra").innerHTML = `<div class="you"><h1><span class="fit">${who ? esc(who.name) : "Who are you?"}</span></h1>${picker(who)}${who ? STATS.map((p) => p(facts(who))).join("") : ""}</div>`;
    const names = $(".you .pickme"); names.classList.add("lines"); lines(names);
    if (who) { goesOn($(".votes .ten")); const y = $(".votes .years"), on = y.querySelector("[aria-pressed=true]"); y.scrollLeft = on.offsetLeft + on.offsetWidth - y.clientWidth; }      // the year you chose in view
  }

  // ---------------------------------------------------------------- "Wrapped" (in the code: story), in Dutch
  // list: [song, what's on the right]; it scrolls after five rows, unless all = true. song: what plays at this card.
  // Which votes count: all years in Stemmen and Trouw; everywhere else
  // only those of this year. Muzikale match and Smaken verschillen: only those who voted this year. "This year" is the one Wrapped is about.
  // fresh(list): the first song of it that no card before it plays (or just the first; the first card picks last); fresh(list, true): any of those, by chance.
  const at = (f) => (s) => [s, f.nl(s) ? `#${num(f.nl(s))}` : "–"];
  // Your friends who voted this year, for the wheel that looks for one of them (js/t2kcrew.js): in the order of the list, not of the matches. Nobody to choose from: no wheel.
  const crewOf = (f, o) => { const all = hooks.lists().own.people.map((p) => p.name).filter((n) => f.pairs.some((p) => p.name === n)); return all.length > 1 ? { all: all.map(esc), to: all.indexOf(o.name) } : null; };
  const ranked = (f, list) => [...list].sort((a, b) => f.rank(a) - f.rank(b));          // by place in the Top 2000, the others last
  const STORY = [
    (f, fresh) => ({ title: "Stemmen", value: num(f.votes), unit: `in ${num(f.years.length)} jaar`, text: `Op ${telt(f.mine.length, "nummer", "nummers")}. ${f.first.length === 1 ? "Je nummer één:" : `${num(f.first.length)} daarvan kregen evenveel stemmen:`}`,
      list: f.first.map(at(f)), song: fresh(f.first, true), wall: f.fresh, hear: fresh(f.fresh, true) }),      // with Spotify: the covers of this year's votes instead, see walled(), and any of them to hear (hear); picked last (pages())
    (f, fresh) => f.fresh.length > 0 && { sift: true, song: fresh(f.made, true) },      // only with Spotify: the same covers again, which of them made the list (sift())
    // Only with Spotify too, instead of the two after them (flat): the covers become a wheel, that stops at the one that rose the most, the highest new
    // one and the one that fell the most (wheel()). Without a riser or a faller that round is left out, without a new one it says so.
    (f) => f.country && f.up.length > 0 && { spin: true, of: "up", song: f.up[0], mine: "Jouw grootste stijger", every: "Al jouw stijgers", call: "Swipe voor de rest van de winst", list: f.up, big: `+${num(f.step(f.up[0]))}`, spot: `naar plek ${num(f.nl(f.up[0]))}` },
    (f) => { const n = f.entered[0]; return f.country?.entered && f.made.length > 0 && { spin: true, of: "entered", song: n, mine: "Jouw hoogste nieuwkomer", every: "Al jouw nieuwkomers", call: "Swipe voor al je nieuwkomers", list: f.entered,
      ...(n ? { big: "Binnen!", spot: `op plek ${num(f.nl(n))}` } : { big: "Helaas!", spot: "Geen van jouw stemmen zorgde voor een binnenkomer" }) }; },      // always: without one the wheel stops at nothing
    (f) => f.country && f.down.length > 0 && { spin: true, of: "down", song: f.down[0], mine: "Jouw grootste daler", every: "Al jouw dalers", call: "Swipe voor de rest van de schade", list: f.down, big: `−${num(-f.step(f.down[0]))}`, spot: `naar plek ${num(f.nl(f.down[0]))}` },
    (f) => f.up.length > 0 && { flat: true, title: "In de lift", value: num(f.won), text: `plaatsen gewonnen door ${telt(f.up.length, "nummer", "nummers")}, dankzij jouw bijdrage.${f.apart ? "" : ` Het groepsgemiddelde is ${num(Math.round(f.meanWon))}.`}`,
      list: f.up.map((s) => [s, signed(f.step(s))]), song: f.up[0] },
    (f) => f.down.length > 0 && { flat: true, title: "Bergafwaarts", value: num(f.lost), text: `plaatsen verloren door ${telt(f.down.length, "nummer", "nummers")}, ondanks jouw bijdrage.${f.apart ? "" : ` Het groepsgemiddelde is ${num(Math.round(f.meanLost))}.`}`,
      list: f.down.map((s) => [s, signed(f.step(s))]), song: f.down[0] },
    (f) => { const s = tried(f); return s && { tried: true, kind: "you tried", song: s }; },      // only if a song you voted for fell out of the list since the edition before: the one that was highest then
    (f, fresh) => { const l = f.nearly.slice(0, BARS); return l.length > 0 && { missed: true, kind: "niet gehaald", list: l, song: fresh(l.map(([s]) => s), true) }; },      // see missed() in drawStory()
    (f, fresh) => {
      if (!f.age) return null;
      const d = f.fav[0], far = (s) => Math.abs(s.y - f.age);
      return { aged: aged(f), kind: "Muzikale leeftijd", title: "Je muzikale leeftijd is...", value: String(f.year - f.age), unit: "jaar!", text: `De ${tens(d)}s zijn je favoriet`,
        list: (aged(f) ? [...f.dated] : f.dated.filter((s) => tenOf(s.y) === d)).sort((a, b) => (aged(f) ? b.y - a.y : a.y - b.y) || f.rank(a) - f.rank(b)).map((s) => [s, s.y]), song: fresh([...f.dated].sort((a, b) => far(a) - far(b) || f.rank(a) - f.rank(b))) };
    },
    // The searchlight over the world (js/t2kworld.js) counts down your five countries: past number five and four quickly, longer at three and two. Fewer than five: chance picks
    // the others, where the light only stands still for a moment, without a word or a colour.
    (f) => {
      const l = f.lands().slice(0, 5); if (!window.T2kWorld || !l.length) return null;
      const more = ELSEWHERE.filter((c) => !l.some((x) => x[0] === c)).map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => [c, 0]);
      return { world: { top: [...l, ...more].slice(0, 5).map(([code, votes], i) => ({ code, votes, won: i < 3 && votes > 0, ink: !votes ? null : MEDALS[i] || "#b3262f", look: !votes ? 690 : [0, 1550, 1350][i] || 1030, haste: !votes || i > 2 ? .8 : [1, .85, .85][i] })).reverse(), list: ranked(f, l[0][2]).map((s) => [s]) }, kind: "wereldkaart" };
    },
    (f, fresh) => {                                             // Eregalerij (js/t2khall.js): all the prizes in one reel, each with its own song
      const used = new Set(), other = (list) => { const l = list.filter((s) => !used.has(s.id)), s = fresh(l.length ? l : list); if (s) used.add(s.id); return s; };
      const all = ["young", "old", "climbs", "drops", "hip", "world", "fan", "alone"].map((key) => prize(key, f, other)).filter(Boolean);
      return all.length > 1 && { kind: "Eregalerij", hall: all };
    },
    (f, fresh) => { const o = f.pairs[0]; return o?.shared.length > 0 && { title: "Muzikale match", value: esc(o.name), text: `${telt(o.shared.length, "nummer", "nummers")} gemeen, de beste match.`, crew: crewOf(f, o), list: ranked(f, o.shared).map(at(f)), song: fresh(o.shared, true) }; },
    (f, fresh) => {
      if (f.pairs.length < 2) return null;
      const o = f.pairs.at(-1), s = fresh(f.theirs(o.name)), him = ["hem", "haar", "hen"].includes(o.him) ? ` van ${o.him}` : "";      // him: filled in by hand in the yearly tool, never guessed from a name
      return { title: "Smaken verschillen", value: esc(o.name), crew: crewOf(f, o), text: `Jullie hebben ${o.shared.length ? "maar " : ""}${telt(o.shared.length, "nummer", "nummers")} gemeen!${s ? ` Maar deze favoriet${him} ken je vast!` : ""}`, song: s, plays: true };
    },
    // The last one: everything in short, over the cover of your number one.
    (f) => ({ kind: "in het kort", title: `Jouw ${f.year} in het kort`, value: esc(f.who.name), art: f.first[0], sum: [
      ["Stemmen", num(f.fresh.length)], f.fresh.length && ["Haalde de Top 2000", `${f.made.length} van ${f.fresh.length}`], f.fresh.length && ["Plaatsen gewonnen", num(f.won)], f.fresh.length && ["Plaatsen verloren", num(f.lost)],
      f.age && ["Muzikale leeftijd", String(f.year - f.age)], f.fresh.length && !f.apart && ["Alleen jij koos", telt(f.ownNow, "nummer", "nummers")], f.pairs[0]?.shared.length && ["Muzikale match", esc(f.pairs[0].name)]].filter(Boolean) }),
  ];
  const ELSEWHERE = ["AU", "BR", "JP", "ZA", "IS", "CA", "MX", "NO", "IT", "ES", "EG", "IN", "AR", "NZ"], MEDALS = ["#eebc3f", "#c3cad3", "#c47c48"];      // gold, silver and bronze
  // The prizes of the hall of fame, in the group, about the votes of this year. Everybody who voted is a target at the booth; they're shot down one by one, the furthest from the
  // prize first, until who wins it is left (two or three when they're exactly even). score: the lowest wins (null: doesn't take part); say, song: about the winner; you: about you, when it's someone else; bare: only its song, no list below it.
  // Its song is the best one for the prize that no page before it plays; the words above it say whether that's really the first (what, or what it says of the song) or one after it (also).
  const oldAs = (f, p) => f.year - Math.round(p.born), PRIZES = {
    young: { title: "Jong van geest", bare: true, ask: "Wie heeft de jongste smaak?", score: (p) => p.born && -p.born, say: (p, f) => `Muzikale leeftijd: <b>${oldAs(f, p)} jaar</b>!`, you: (p, f) => p.born && `Jouw muzikale leeftijd is ${oldAs(f, p)}`, song: (p, f, best) => best(p.dated.filter((s) => s.y === p.dated[0].y), "Jongste stem", "", (s) => s.y) },
    old: { title: "Oudste ziel", bare: true, ask: "Wie heeft de oudste smaak?", score: (p) => p.born, say: (p, f) => `Muzikale leeftijd: <b>${oldAs(f, p)} jaar</b>!`, you: (p, f) => p.born && `Jouw muzikale leeftijd is ${oldAs(f, p)}`, song: (p, f, best) => best(p.dated.filter((s) => s.y === p.dated.at(-1).y), "Oudste stem", "", (s) => s.y) },
    climbs: { title: "Koploper", ask: "Wie won de meeste plekken?", score: (p) => -p.won, none: (p) => !p.won, say: (p) => `<b>${telt(p.won, "plek", "plekken")}</b> gestegen!`, you: (p) => `Jij won ${telt(p.won, "plek", "plekken")}`, song: (p, f, best) => best(p.list.filter((s) => f.step(s) > 0).sort((a, b) => f.step(b) - f.step(a)), "Grootste stijger", "Ook flink gestegen", (s) => `+${num(f.step(s))}`) },
    drops: { title: "Achterblijver", ask: "Wie ging er het hardst onderuit?", score: (p) => -p.lost, none: (p) => !p.lost, say: (p) => `<b>${telt(p.lost, "plek", "plekken")}</b> gezakt...`, you: (p) => `Jij verloor ${telt(p.lost, "plek", "plekken")}`, song: (p, f, best) => best(p.list.filter((s) => f.step(s) < 0).sort((a, b) => f.step(a) - f.step(b)), "Grootste daler", "Ook flink gezakt", (s) => `−${num(-f.step(s))}`) },
    hip: { title: "Hipster", bare: true, ask: "Wie is te cool voor de Top 2000?", score: (p) => p.made.length, none: (p) => p.made.length === p.list.length, say: (p) => (p.made.length ? `Maar <b>${p.made.length} van de ${p.list.length}</b> stemmen ${p.made.length === 1 ? "haalde" : "haalden"} de lijst!` : "<b>Geen enkele</b> stem haalde de lijst!"),
      you: (p) => `Bij jou ${p.made.length === 1 ? "haalde" : "haalden"} ${p.made.length} van de ${p.list.length} de lijst`, song: (p, f, best) => best(p.list.filter((s) => !f.nl(s)).sort((a, b) => a.by.length - b.by.length || mixed(a) - mixed(b)), "Haalde de lijst niet") },
    world: { title: "Wereldreiziger", bare: true, ask: "Wie stemde de hele wereld rond?", score: (p) => -lands(p).size || null, none: (p) => lands(p).size < 2, say: (p) => `Muziek uit <b>${lands(p).size} landen</b>!`, you: (p) => lands(p).size > 0 && `Jij kwam in ${telt(lands(p).size, "land", "landen")}`,
      song: (p, f, best) => {                                   // from the country the fewest votes of the group went to
        const n = new Map(); for (const q of f.souls) for (const [c, l] of lands(q)) n.set(c, (n.get(c) || 0) + l.length);
        const far = (s) => landsOf(s).sort((a, b) => n.get(a) - n.get(b))[0];
        return best([...new Set([...lands(p).values()].flat())].sort((a, b) => n.get(far(a)) - n.get(far(b)) || f.rank(a) - f.rank(b)), (s) => `Helemaal uit ${landName(far(s))}`, (s) => `Uit ${landName(far(s))}`);
      } },
    fan: { title: "Trouwste fan", ask: "Wie bleef zichzelf het meest trouw?", score: (p) => p.again && -p.again.length, none: (p) => !p.again.length, say: (p) => `<b>${telt(p.again.length, "nummer", "nummers")}</b> opnieuw gekozen!`, you: (p) => p.again && `Jij koos er ${p.again.length || "geen"} opnieuw`,
      song: (p, f, best) => best([...p.again].sort((a, b) => f.rank(a) - f.rank(b)), "Weer gekozen", "", null, ranked2k(f)) },
    alone: { title: "Einzelgänger", bare: true, ask: "Wie koos wat niemand anders koos?", score: (p) => -p.alone.length, none: (p) => !p.alone.length, say: (p) => `<b>${telt(p.alone.length, "stem", "stemmen")}</b> zonder overlap`, you: (p) => `Jij koos er ${p.alone.length || "geen"} in je eentje`,
      song: (p, f, best) => best([...p.alone].sort((a, b) => f.rank(a) - f.rank(b)), "Koos verder niemand", "", null, ranked2k(f)) },
  };
  const ranked2k = (f) => (s) => (f.nl(s) ? `#${num(f.nl(s))}` : ""), landsOf = (s) => [...Engine.t2k.countries(s.real?.a || s.a)], landName = (c) => T2kWorld.name(c);
  const lands = (p) => { const n = new Map(); for (const s of p.list) for (const c of landsOf(s)) n.set(c, [...(n.get(c) || []), s]); return n; };      // (not kept: where artists come from may load later)
  function prize(key, f, fresh) {
    const z = PRIZES[key], line = f.souls.filter((p) => z.score(p, f) !== null).sort((a, b) => z.score(a, f) - z.score(b, f) || b.list.length - a.list.length);      // the winners first
    if (line.length < 2 || z.none?.(line[0], f)) return null;
    const even = line.filter((p) => z.score(p, f) === z.score(line[0], f)).length; if (even === line.length) return null;
    const won = line.slice(0, even < 4 ? even : 1), mine = f.souls.find((p) => p.name === f.who.name), all = new Map();      // all: the songs it's about, with what's said of them
    const [song, what, right] = z.song(won[0], f, (list, what, also, right) => { const s = fresh(list); const says = s === list[0] || !also ? what : also; return [s, s && typeof says === "function" ? says(s) : says, s && right ? right(s) : ""]; });
    if (!z.bare) for (const p of won) z.song(p, f, (list, what, also, right) => { for (const s of list) if (!all.has(s)) all.set(s, right ? right(s) : ""); return []; });
    return { title: z.title, ask: z.ask, say: z.say(won[0], f), you: won.includes(mine) ? (won.length > 1 ? "Jij hoort erbij!" : "Dat ben jij!") : (mine && z.you?.(mine, f)) || "", who: won.map((p) => [p.name, f.souls.indexOf(p)]), what, right, song, list: [...all] };
  }
  // The page .missed: the songs slide in one by one, then the words below them, then the names of who voted along are stamped on (glass.css).
  const BARS = 7, IN = 500, NEXT = 380, STAMP = 320;            // how many at most; ms: the first song, from one to the next, from one stamp to the next
  const missing = (list) => { const words = IN + list.length * NEXT + 500, names = words + 1000; return { words, names, all: names + list.reduce((n, [, w]) => n + w.length, 0) * STAMP + 200 }; };
  const TILT = [-7, 5, -4, 8, -9, 4, -6, 7];                    // degrees
  // While we're building: on localhost who lost no song gets this one (it's still in the list, so it's never a real one). TAKE OUT before a release.
  const SAMPLE = T2kDev.on && location.hostname === "localhost" ? { a: "Linkin Park", t: "In the End" } : null;
  function sample() {
    const real = SAMPLE && hooks.lists().t2k.songs.find((s) => s?.a === SAMPLE.a && s.t === SAMPLE.t);
    return real ? songs().find((s) => s?.real?.id === real.id) || { ...SAMPLE, id: "sample", y: real.y, real, by: [] } : null;
  }
  const tried = (f) => f.fell[0] || (f.country && sample());      // (nothing to fall from in the first edition)
  // Its way through the list, on the page .tried: a line that you follow year by year. The dot stays where it is, the years scroll by below
  // it. At every year the line is at its real place; in between it dives towards the edge of the list a few times (DODGES, years before the
  // end) and gets away, only for show. In the last year it's nearly out twice, and then it is. SPAN: no more years than this.
  const SPAN = 12, DODGES = [2, 4, 7], WAIT = 300, YEAR = 330, LAST = 2700, FALLS = .8;      // ms: the chart comes up (the words follow half a second after it starts, in glass.css), a year, the last one; the part of it after which it goes under
  function course(f, s) {
    const R = hooks.lists().t2k, end = R.years.includes(f.year) ? R.years.indexOf(f.year) : R.years.length - 1, from = Math.max(0, end - SPAN, Math.min(end - 4, s.real.p.findIndex(Boolean) - 1));
    const p = s.real.p.slice(from, end), years = R.years.slice(from, end + 1), n = p.length, OUT = 1.3, top = Math.min(1200, ...p.filter(Boolean));      // 0: its best place, 1: the edge of the list
    const v = [...p.map((x) => (x ? (x - top) / (2000 - top) : OUT)), OUT], ease = (a, b, u) => a + (b - a) * (1 - Math.cos(Math.PI * u)) / 2, NEAR = .6, END = [[0, v[n - 1]], ...(v[n - 1] > NEAR ? [[.14, .45]] : []), [.28, .94], [.44, .66], [.6, .95], [.72, .82], [1, OUT]];
    const at = (t) => {
      const i = Math.min(n - 1, Math.floor(t)), u = Math.min(1, t - i);
      if (i === n - 1) { const k = Math.max(1, END.findIndex(([x]) => u <= x)), [a, x] = END[k - 1], [b, y] = END[k]; return ease(x, y, (u - a) / (b - a)); }
      const base = ease(v[i], v[i + 1], u);
      return DODGES.includes(n - i) && p[i] && p[i + 1] ? base + ((Math.max(v[i], v[i + 1]) > NEAR ? .3 : .94) - base) * Math.sin(Math.PI * u) ** 2 : base;      // NEAR the edge already: a jump away from it instead
    };
    // ms on its way -> how many years far. It gets going, rolls on, slows down bit by bit until it's in the last year, goes on slowly there
    // and comes to rest: [ms, the speed at the start, at the end], without a jolt from one to the next.
    const v0 = 1 / YEAR, v1 = 1 / LAST, far = ([d, a, b]) => d * (a + b) / 2, brake = Math.min(1900, (n - 1) / (v0 + v1) * 1.6), slow = [brake, v0, v1], start = [350, 0, v0], rest = [900, v1, 0];
    const into = .12, cruise = Math.max(0, (n - 1 + into - far(start) - far(slow)) / v0), left = n - far(start) - cruise * v0 - far(slow) - far(rest), parts = [start, [cruise, v0, v0], slow, [left / v1, v1, v1], rest];
    const when = (ms) => { let t = 0; for (const [d, a, b] of parts) { const s = d ? Math.min(1, ms / d) : 1; t += d * (a * s + (b - a) * (s ** 3 - s ** 4 / 2)); ms -= d; if (ms <= 0) break; } return Math.min(n, t); };
    const all = parts.reduce((x, [d]) => x + d, 0); let falls = 0; while (falls < all && when(falls) < n - 1 + FALLS) falls += 20;
    return { p, years, n, at, when, all, falls };
  }
  // Where it all goes in a box of W by H: the dot at X, a year GAP wide, the edge of the list at y(1).
  const chart = (W, H) => ({ X: W * .54, GAP: Math.max(58, Math.min(76, W * .16)), y: (v) => 9 + (v / 1.3) * (H - 42), axis: H - 7 });
  const trace = (c, { GAP, y }) => Array.from({ length: c.n * 24 + 1 }, (_, i) => [(i / 24) * GAP, y(c.at(i / 24))]);
  function graphs(leaf, ms) {                                   // the chart after ms on its way
    const box = leaf.querySelector(".graph"), W = box.clientWidth, H = box.clientHeight, c = (box.course ??= course(told.f, song(leaf.dataset.cover))), g = chart(W, H), edge = g.y(1);
    if (box.size !== `${W} ${H}`) {
      box.size = `${W} ${H}`;
      box.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><clipPath id="sofar"><rect width="${g.X}" height="${H}"/></clipPath><path class="edge" d="M0 ${edge}H${W}"/><text class="edge" x="28" y="${edge + 17}">plek ${num(2000)}</text>
        <g clip-path="url(#sofar)"><path class="line" d="M${trace(c, g).map((q) => q.map((x) => x.toFixed(1)).join(" ")).join("L")}"/></g><g class="when">${c.years.map((x, i) => `<text x="${i * g.GAP}" y="${g.axis}">${x}</text>`).join("")}</g><circle r="6.5" cx="${g.X}"/></svg><p class="now"><b></b><small>laatste plek in ${c.years[c.n - 1]}</small></p>`;
    }
    const t = c.when(ms), y = g.y(c.at(t)), i = Math.min(c.n - 1, Math.round(t)), move = `translate(${(g.X - t * g.GAP).toFixed(1)} 0)`, now = box.querySelector(".now");
    box.querySelector(".line").setAttribute("transform", move); box.querySelector(".when").setAttribute("transform", move); box.querySelector("circle").setAttribute("cy", y.toFixed(1));
    box.querySelectorAll(".when text").forEach((el, k) => el.classList.toggle("on", k === Math.round(t)));
    now.style.translate = `${g.X + 16}px ${Math.max(0, Math.min(edge - 50, y - 14)).toFixed(1)}px`;
    now.firstChild.textContent = c.p[i] ? `#${num(c.p[i])}` : "";
    box.classList.toggle("last", t >= c.n - 1); leaf.classList.toggle("out", ms >= c.falls); leaf.done = ms >= c.all;
    return ms >= c.all;
  }
  const laps = (f, s) => { const c = course(f, s); return `Laatste plek: ${num(c.p[c.n - 1])} in ${c.years[c.n - 1]}, in ${c.years[c.n]} uit de lijst`; };
  // The page .aged: your votes along a line. First the oldest: its cover, its year, its title. Then the line shoots up and slows down, and the newest
  // comes the same way; the decades show as the line passes them. Back down: a dot for each vote between them. A light looks for the average year: how old you are, and that stays
  // marked. Then it grows over your decade and the list comes. Any decade can be tapped, or slide along the line (choosing()): the list is always the votes of that one.
  // Fewer votes, or all of about the same year: a card like the others.
  const AGE = { ball: 300, line: 2100, hit: 3900, young: 3800, dots: 5500, down: 6900, lamp: 7300, still: 9900, best: 11300, list: 12000, all: 12800 }, BALL = 26, SWEEP = [[0, 0], [.42, 1], [.82, "over"], [1, "at"]];      // ms, each from the start; px; where the light is: 1 the newest
  const tenOf = (y) => Math.floor(y / 10) * 10, tens = (d) => `'${String(d).slice(2)}`;
  const aged = (f) => f.dated.length > 4 && Math.max(...f.dated.map((s) => s.y)) - Math.min(...f.dated.map((s) => s.y)) >= 10;
  function ages(f, H) {                                         // where it all goes in a height of H: { y(year), dots: [{ s, x, y, q }], q: how far up }
    const all = [...f.dated].sort((a, b) => a.y - b.y || f.rank(a) - f.rank(b)), old = all[0], young = all.filter((s) => s.y === all.at(-1).y)[0], X = 62, low = H - 2 * BALL - 14, high = 2 * BALL + 14;
    const q = (year) => (year - old.y) / (young.y - old.y), y = (year) => low - q(year) * (low - high), dots = [];
    for (const s of all) {
      if (s === old || s === young) continue;
      const at = y(s.y), x = [0, 9, -9, 18, -18, 27, -27].find((dx) => !dots.some((d) => Math.hypot(d.x - X - dx, d.y - at) < 8.6)) ?? 0;      // the same year: beside each other
      dots.push({ s, x: X + x, y: at, q: q(s.y) });
    }
    // The decades: { d, n votes, at: where its first year is (or your oldest song), from, to: the part of the line that's its own }
    const decades = []; for (let d = tenOf(old.y); d <= young.y; d += 10) decades.push({ d, n: all.filter((s) => tenOf(s.y) === d).length, at: y(Math.max(d, old.y)), from: d + 10 > young.y ? 0 : y(d + 10), to: d <= old.y ? H : y(d) });
    decades.forEach((x, i) => { x.name = i > 0 || !decades[1] || x.at - decades[1].at >= 18; });      // the first may have hardly any room
    return { old, young, X, y, q, dots, decades, decade: f.fav[0] };
  }
  const bandOf = (g, d) => [tenOf(g.young.y) === d ? -4 : g.y(d + 9) - 9, tenOf(g.old.y) === d ? g.y(g.old.y) + 14 + 2 * BALL + 4 : g.y(d) + 9];      // a decade on the line: [top, bottom], with the cover if that's one of it
  const said = (f, d) => (d === f.fav[0] ? `De <b>${tens(d)}s</b> zijn je favoriet` : `Dit koos je uit de <b>${tens(d)}s</b>`);
  const light = (box, y0, y1, r) => { for (const el of box.querySelectorAll("mask rect, .glow, .gloss")) for (const [key, v] of Object.entries({ x: box.g.X - 32, y: y0, width: 64, height: Math.max(12, y1 - y0), rx: r })) el.setAttribute(key, v.toFixed(1)); };
  function marked(box, d) {                                     // everything that's of decade d
    box.now = d;
    for (const b of box.querySelectorAll(".tens button")) b.setAttribute("aria-pressed", Number(b.dataset.ten) === d);
    box.querySelectorAll(".lit circle").forEach((c, i) => c.classList.toggle("mine", tenOf(box.g.dots[i].s.y) === d));
    let n = 0; for (const li of box.querySelectorAll(".rows li")) { const mine = tenOf(Number(li.querySelector("em").textContent)) === d; li.classList.toggle("mine", mine); li.toggleAttribute("data-first", mine && !n++); }
    box.querySelector(".best .say").innerHTML = said(told.f, d);
  }
  function sized(box) {                                         // the list from its start, and whether there's more of it than you see
    const rows = box.querySelector(".rows"); rows.scrollTop = 0;
    rows.classList.toggle("long", rows.scrollHeight > rows.clientHeight + 4); rows.dispatchEvent(new Event("scroll"));
  }
  function pickTen(box, d) {                                    // another decade: the light goes there, and the list is of that one
    box.picked = true;
    if (!box.g || box.now === d) return;
    const [a0, a1] = box.band, [b0, b1] = bandOf(box.g, d), t0 = performance.now(), run = (box.run = (box.run || 0) + 1), quick = matchMedia("(prefers-reduced-motion: reduce)").matches;
    marked(box, d); sized(box);
    if (!quick) box.querySelector(".rows").animate([{ opacity: 0 }, { opacity: 1 }], 260);
    const step = (now) => { if (box.run !== run) return; const k = quick ? 1 : soft(part(now - t0, 0, 260)); box.band = [mid(a0, b0, k), mid(a1, b1, k)]; light(box, ...box.band, 16); if (k < 1) requestAnimationFrame(step); };
    step(t0);
  }
  // The sign that you can choose another decade: the names light up one after the other, and the light leans towards the one beside it, and back. Until you've chosen one yourself.
  const BECKON = 3300;                                          // ms: from one to the next
  function beckon(box) {
    const ds = box.g.decades.filter((x) => x.n), i = ds.findIndex((x) => x.d === box.now); if (i < 0 || ds.length < 2) return;
    const next = ds[box.signs % 2 ? i - 1 : i + 1] || ds[i + 1] || ds[i - 1], [a0, a1] = box.band, [b0, b1] = bandOf(box.g, next.d), run = box.run, t0 = performance.now();
    const step = (now) => { if (box.run !== run || !box.isConnected) return; const t = part(now - t0, 0, 1050), k = t < 1 ? .5 * Math.sin(Math.PI * t) ** 2 : 0; box.band = [mid(a0, b0, k), mid(a1, b1, k)]; light(box, ...box.band, 16); if (t < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
    [...box.querySelectorAll(".tens button:not(:disabled) span:not([hidden])")].forEach((el, j) => el.animate([{ scale: 1 }, { scale: 1.45, color: "#fff", offset: .4 }, { scale: 1 }], { duration: 520, delay: j * 85, easing: "ease-in-out" }));
  }
  function choosing(box) {                                      // the decades of .aged: tap one, or slide along the line; that never turns the page
    const bar = box.querySelector(".tens"); let on = false;
    const at = (e) => { const y = e.clientY - box.getBoundingClientRect().top, far = (x) => Math.max(x.from - y, y - x.to, 0), x = box.g.decades.filter((x) => x.n).sort((a, b) => far(a) - far(b))[0]; pickTen(box, x.d); };
    bar.addEventListener("pointerdown", (e) => { if (e.button) return; on = true; e.target.setPointerCapture(e.pointerId); at(e); });
    bar.addEventListener("pointermove", (e) => { if (on) at(e); });
    for (const t of ["pointerup", "pointercancel"]) bar.addEventListener(t, () => { on = false; });
    for (const t of ["touchstart", "touchmove", "touchend"]) bar.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    bar.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b && !e.detail) pickTen(box, Number(b.dataset.ten)); });      // with the keys
  }
  function grows(leaf, ms) {                                    // the page after ms
    const box = leaf.querySelector(".ages"), f = told.f, H = box.clientHeight, W = box.clientWidth, tells = box.querySelector(".tells"), rows = box.querySelector(".rows");
    if (!H) return false;
    const fresh = box.size !== `${W} ${H}`;
    if (fresh) {
      box.size = `${W} ${H}`; box.run = (box.run || 0) + 1;
      const g = (box.g = ages(f, H)), dot = (d) => `<circle cx="${d.x}" cy="${d.y.toFixed(1)}" r="3.6"/>`, line = `<path class="line" d="M${g.X} ${H - BALL}V${BALL}" pathLength="1"/>`, at = g.y(f.age).toFixed(1);
      box.querySelector("svg").innerHTML = `<mask id="lamp" maskUnits="userSpaceOnUse" x="0" y="-8" width="110" height="${H + 16}"><rect fill="#fff" filter="url(#soft)"/></mask><filter id="soft" filterUnits="userSpaceOnUse" x="0" y="-30" width="124" height="${H + 60}"><feGaussianBlur stdDeviation="4"/></filter><filter id="sheer" filterUnits="userSpaceOnUse" x="0" y="-30" width="124" height="${H + 60}"><feGaussianBlur stdDeviation="1.3"/></filter><linearGradient id="body" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff" stop-opacity=".26"/><stop offset=".35" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity=".17"/></linearGradient><linearGradient id="rim" x1="0" x2=".5" y1="0" y2="1"><stop stop-color="#fff" stop-opacity=".62"/><stop offset=".4" stop-color="#fff" stop-opacity=".06"/><stop offset=".75" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#fff" stop-opacity=".34"/></linearGradient><rect class="glow"/><rect class="gloss"/>${g.decades.map((x) => `<path class="ten" d="M${g.X - 26} ${x.at.toFixed(1)}h16"/>`).join("")}<g class="dim">${line}${g.dots.map(dot).join("")}</g><g class="lit" mask="url(#lamp)">${line}${g.dots.map(dot).join("")}</g><g class="mean"><path d="M${g.X - 24} ${at}H${g.X + 25}"/><circle cx="${g.X}" cy="${at}" r="6"/></g>`;
      box.querySelector(".tens").innerHTML = g.decades.map((x) => `<button type="button" data-ten="${x.d}" aria-label="De jaren ${tens(x.d)}" style="top:${x.from.toFixed(1)}px;height:${(x.to - x.from).toFixed(1)}px"${x.n ? "" : " disabled"}><span style="top:${(x.at - x.from).toFixed(1)}px"${x.name ? "" : " hidden"}>${tens(x.d)}s</span></button>`).join("");
      const say = box.querySelector(".best .say"), now = box.now ?? g.decade; say.style.minHeight = ""; marked(box, g.decade); say.style.minHeight = say.offsetHeight + "px";      // your favourite has the longest line: the list stays where it is
      const wide = getComputedStyle(tells).display === "grid", first = tells.querySelector(".first"), best = tells.querySelector(".best"), room = H - 4 * BALL - 20;      // the list: four lines, or as many whole ones as there's room for
      rows.style.maxHeight = ""; const other = (wide ? 0 : first.offsetHeight) + best.offsetHeight - rows.offsetHeight;
      rows.style.minHeight = 0; rows.style.maxHeight = `${44 * Math.max(1, Math.min(4, Math.floor((room - other) / 44)))}px`; 
      const top = 2 * BALL + 10, down = (h) => Math.max(top, Math.min(H - top - h, g.y(f.age) - first.offsetHeight / 2));
      box.from = down(first.offsetHeight); box.to = Math.min(box.from, mid(top, H - top - tells.offsetHeight, .3));      // with the list it goes up, for some air below
      marked(box, now); sized(box);
    }
    const g = box.g, el = (q, all) => (all ? box.querySelectorAll(q) : box.querySelector(q)), pop = (t, c = 1.7, d = 280) => { const x = part(ms, t, t + d) - 1; return Math.max(0, 1 + (c + 1) * x ** 3 + c * x ** 2); };      // c: how far past its size
    const up = 1 - (1 - part(ms, AGE.line, AGE.hit)) ** 4, when = (y) => mid(AGE.dots, AGE.down, Math.max(0, Math.min(1, (y - g.y(g.young.y)) / (g.y(g.old.y) - g.y(g.young.y)))));      // it shoots out and slows down, past the decades; the dots: from the top down
    for (const p of el(".line", true)) { p.style.strokeDasharray = 1; p.style.strokeDashoffset = 1 - up; p.style.visibility = up ? "" : "hidden"; }
    const n = g.dots.length; el(".dim circle, .lit circle", true).forEach((c, i) => c.setAttribute("r", (3.6 * pop(when(g.dots[i % n].y), 4, 380)).toFixed(2)));
    const quiet = 1 - .4 * part(ms, AGE.still, AGE.still + 400);
    for (const [q, t] of [["old", AGE.ball], ["young", AGE.young]]) {      // the cover, the year, the title: one after the other
      const x = soft(part(ms, t, t + 550)); el(`.ball.${q}`).style.opacity = x; el(`.ball.${q}`).style.scale = mid(.7, 1, x).toFixed(3);
      el(`.year.${q}`).style.opacity = part(ms, t + 550, t + 900) * quiet; el(`.vote.${q}`).style.opacity = part(ms, t + 1000, t + 1400) * quiet;
    }
    const names = el(".tens span", true), marks = el(".ten", true); g.decades.forEach((x, i) => { const from = AGE.line + (1 - (1 - Math.min(1, (H - BALL - x.at) / (H - 2 * BALL))) ** .25) * (AGE.hit - AGE.line), v = part(ms, from, from + 350); names[i].style.opacity = v; marks[i].style.opacity = v * .45; });
    // The light: up over the line, back down, a bit past the year and to it. Then it grows over the decade.
    const t = part(ms, AGE.lamp, AGE.still), a = g.q(f.age), to = (v) => (v === "at" ? a : v === "over" ? Math.max(0, a - .07) : v), k = Math.max(1, SWEEP.findIndex(([x]) => t <= x)), [t0, v0] = SWEEP[k - 1], [t1, v1] = SWEEP[k];
    const at = mid(g.y(g.old.y), g.y(g.young.y), mid(to(v0), to(v1), soft((t - t0) / (t1 - t0)))), wide = soft(part(ms, AGE.best, AGE.best + 600)), [b0, b1] = bandOf(g, box.now), on = part(ms, AGE.lamp - 250, AGE.lamp + 150);
    if (fresh || !leaf.done) { box.band = [mid(at - 32, b0, wide), mid(at + 32, b1, wide)]; light(box, ...box.band, mid(32, 16, wide)); }
    el(".glow").style.opacity = on; el(".gloss").style.opacity = on; el(".lit").style.opacity = on; el(".dim").style.opacity = 1 - .68 * on; box.classList.toggle("decade", ms >= AGE.best); box.classList.toggle("choice", ms >= AGE.list);
    const mark = pop(AGE.still - 60); el(".mean").style.opacity = Math.min(1, mark); el(".mean").style.scale = `${mark.toFixed(3)} 1`;
    const tell = soft(part(ms, AGE.still - 100, AGE.still + 450)), list = soft(part(ms, AGE.list, AGE.list + 700)), rise = soft(part(ms, AGE.best, AGE.list)), first = el(".first"), best = el(".best");
    tells.style.translate = `0 ${mid(box.from, box.to, rise).toFixed(1)}px`; first.style.opacity = tell; first.style.scale = mid(.8, 1, tell); best.style.opacity = list; best.style.visibility = list ? "" : "hidden"; best.style.translate = `0 ${((1 - list) * 14).toFixed(1)}px`;
    return (leaf.done = ms >= AGE.all);
  }
  const RUNS = ".tried, .aged, .crewed", drawn = (l) => (l.matches(".aged") ? grows : l.matches(".crewed") ? T2kCrew.shine : graphs);      // the pages that are drawn from moment to moment
  let falling = null;                                           // the page where it's on its way
  function falls(leaf) {
    if (falling === leaf) return;
    falling = leaf; const draws = drawn(leaf);
    if (leaf.matches(".calm") || matchMedia("(prefers-reduced-motion: reduce)").matches) { draws(leaf, 1e6); return; }
    let ms = -WAIT, before = performance.now();
    const step = (now) => {
      if (falling !== leaf || !leaf.isConnected) return;
      ms += Math.max(0, now - before) * pace(); before = now;
      if (!draws(leaf, leaf.matches(".calm") ? 1e6 : Math.max(0, ms))) requestAnimationFrame(step);
    };
    draws(leaf, 0); requestAnimationFrame(step);
  }
  function pages(f) {
    // Taken from the start: the songs of the pages that are about one song. The others play something else.
    const played = new Set([opening().id, f.up[0]?.id, f.entered[0]?.id, f.down[0]?.id, tried(f)?.id]);
    const fresh = (list, any) => { const l = list.filter((s) => !played.has(s.id)), from = l.length ? l : list; return from[any ? Math.floor(Math.random() * from.length) : 0] || null; };
    const cards = STORY.map((p, i) => { if (!i) return null; const c = p(f, fresh); for (const s of [c?.song, c?.art, ...(c?.hall || []).map((p) => p.song)]) if (s) played.add(s.id); return c; });
    cards[0] = STORY[0](f, fresh);                              // the first card picks last: by chance, one that's nowhere else
    return cards.filter(Boolean);
  }
  // No song twice: marks the cards (quiet) whose song you've heard by then; what plays goes on there. Those where
  // the wheel stops always play their own song.
  function noRepeats(cards, pair) {
    const which = (s) => (s.top ?? s.real?.id) ?? `own ${s.id}`, heard = new Set([which(opening())]), again = (s) => { const k = which(s), was = heard.has(k); heard.add(k); return was; };
    for (const c of cards) {
      const s = (pair && c.hear) || c.song;
      c.quiet = Boolean(s && again(s) && !c.spin);
      for (const p of c.hall || []) p.quiet = Boolean(p.song && again(p.song));
    }
  }
  const SHARE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5v7h14v-7"/></svg>`;
  const sound = () => (location.hostname !== "localhost" && !dev()) || (localStorage.getItem(SOUND) ?? (location.hostname === "localhost" ? "0" : "1")) !== "0";      // always on; only in dev mode there's a switch for it, and on localhost it starts off
  // The page after the cover: the days of the year in one column, with the names of the months in between, roll by slower and
  // slower until the week of the Top 2000; then the words below it, and it goes on to the first card by itself. It stands
  // still in a background tab. Its song is OPEN, for everyone.
  const OPEN = { a: "The Pogues & Kirsty MacColl", t: "Fairytale Of New York" };
  const SETTLED = 1.06, KICK = 800, ROLL = 5000, WORDS = 6200, NAME = 7700, FADE = 900, END = NAME + FADE;      // ms: the wheel is pulled back a little, then until that week, the words, the name below them, how long those fade in
  // How fast the animations of Wrapped go: 1 (very slow) to 10 (very fast), 5 = as they were made. One for everything (all) and one
  // for each page by its name (kindOf()), on top of that. While we're building there's a slider for both at the top; what's chosen
  // in the end goes in LOCKED, like { all: 5, kalender: 6.2 }.
  const TEMPO = "t2k-tempo", TEMPOS = "t2k-tempos", LOCKED = { all: 5, "lijst gehaald": 6, "jij stijgt": 7, "jij nieuw": 7, "jij daalt": 7, wereldkaart: 5.8, Eregalerij: 5.2 };
  const tempos = () => { try { return (TRIAL && JSON.parse(localStorage.getItem(TEMPOS))) || {}; } catch { return {}; } };
  const tempo = (k = "all") => (k === "all" ? TRIAL && Number(localStorage.getItem(TEMPO)) : tempos()[k]) || LOCKED[k] || 5;
  const pace = (i = told.at) => locks()[told.kinds?.[i]]?.pace || 2 ** ((tempo() - 5 + (told.kinds?.[i] ? tempo(told.kinds[i]) - 5 : 0)) / 2);
  // A page with its lock closed (the button at the bottom) keeps its speed and its autoplay, whatever the sliders say: { pace, wait } by its name.
  const LOCKS = "t2k-locks";
  const locks = () => { try { return (TRIAL && JSON.parse(localStorage.getItem(LOCKS))) || {}; } catch { return {}; } };
  function lock() {
    const k = told.kinds[told.at], all = locks(), was = all[k], round = (x, by) => Math.round(x * by) / by;
    if (was) {                                                  // open again: the sliders are where they were, so nothing jumps
      delete all[k];
      localStorage.setItem(TEMPOS, JSON.stringify({ ...tempos(), [k]: round(10 + 2 * Math.log2(was.pace) - tempo(), 10) || .1 })); localStorage.setItem(WAITS, JSON.stringify({ ...waits(), [k]: was.wait }));
    } else all[k] = { pace: round(pace(), 1000), wait: waitOf(k) };
    localStorage.setItem(LOCKS, JSON.stringify(all)); mark();
  }
  // How long the animation of page i takes at speed 5, in ms: [what doesn't change with the speed (the wheel that brakes), what does].
  function lasts(i) {
    const k = told.kinds[i], f = told.f, first = i === told.kinds.findIndex((x) => Object.values(YOURS).includes(x));
    if (!i) return [0, 0];
    if (k === "kalender") return [0, END];
    if (k === "lijst gehaald") { const n = f.made.length, beat = Math.min(1, 15 / n); return [0, 7550 + THEN + 8250 + f.made.reduce((t, _, j) => t + beat * (260 + 400 * (j / n) ** 2), 0) + (told.touched ? 0 : showing(f.fresh.length))]; }      // as measured: sift() rounds its many short pauses up
    if (Object.values(YOURS).includes(k)) return [(i === told.at && $(".stage")?.wheel?.stop) || T2kRad.country() + rad("rem") + (first ? rad("draai") : 0), rad("bubbel")];
    if (k === "niet gehaald") return [0, missing(f.nearly.slice(0, BARS)).all];
    if (k === "wereldkaart") return [0, T2kWorld.lasts(tour())];
    if (k === "Muzikale leeftijd" && aged(f)) return [0, WAIT + AGE.all];
    if (k === "you tried") return [0, WAIT + course(f, tried(f)).all];
    if ((k === "Muzikale match" || k === "Smaken verschillen") && f.pairs.length > 1) return [0, WAIT + T2kCrew.lasts(f.pairs.length)];
    return [0, 1200];
  }
  const takes = (i) => { const [still, ms] = lasts(i); return (still + ms / pace(i)) / 1000; };
  // Every page goes on by itself, this many seconds after its animation (below 0: it doesn't, with that time kept for when it's on again); how long is there by its name, like the speeds.
  // The slider at the bottom changes it while we're building (t2k-waits); what's chosen in the end goes in AUTO.
  const WAITS = "t2k-waits", AUTO = { all: 5, geluid: 2.5, kalender: 1, "lijst gehaald": 6, "jij stijgt": 3, "jij nieuw": 3, "jij daalt": 3, "niet gehaald": 4, "Muzikale leeftijd": 7.5, wereldkaart: 5, "Muzikale match": 5, "Smaken verschillen": 5 };
  const waits = () => { try { return (TRIAL && JSON.parse(localStorage.getItem(WAITS))) || {}; } catch { return {}; } };
  const waitOf = (k) => locks()[k]?.wait ?? ((waits()[k] ?? AUTO[k] ?? AUTO.all) || -AUTO.all);
  const sec = (v) => (v > 0 ? `${(v < 20 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString("nl-NL")} s` : "uit");
  let scaling = "page";                                         // what the slider is about: this page, or all of them
  const YOURS = { up: "jij stijgt", entered: "jij nieuw", down: "jij daalt" };
  const kindOf = (c, pair) => (pair && c.wall ? "lijst gehaald" : c.spin ? YOURS[c.of] : c.kind || c.title);
  // The number of each page while we're building: always the same one, also when you don't get some of the pages before it. A new page goes in here
  // at its place (the one about the sound is 1b, so the others kept theirs). Without Spotify another page can stand in for one (second list); who didn't vote has a page without a number.
  const ORDER = ["begin", "kalender", "lijst gehaald", YOURS.up, YOURS.entered, YOURS.down, "you tried", "niet gehaald", "Muzikale leeftijd", "wereldkaart", "Eregalerij", "Muzikale match", "Smaken verschillen", "in het kort"];
  const nrOf = (k) => (k === "geluid" ? "1b" : 0) || ORDER.indexOf({ Stemmen: "lijst gehaald", "In de lift": YOURS.up, Bergafwaarts: YOURS.down }[k] || k) + 1 || "–";
  function mark() {                                             // the speeds, on the pages and at the slider
    document.querySelectorAll(".leaf").forEach((l, i) => l.style.setProperty("--pace", pace(i)));
    $(".stage")?.style.setProperty("--pace", pace());
    const bar = $(".tempo"), k = told.kinds?.[told.at], w = $(".waits");
    if (w && k) {
      const v = waitOf(k), shut = Boolean(locks()[k]), [on, range] = w.querySelectorAll("input"), b = w.querySelector("[data-lock]");
      on.checked = v > 0; range.value = Math.abs(v); w.querySelector("b").textContent = sec(v); on.disabled = shut; range.disabled = shut || v < 0;
      w.classList.toggle("shut", shut); b.setAttribute("aria-pressed", shut); b.title = shut ? "Slide staat vast: tik om hem weer aan te passen" : "Zet de tijden van deze slide vast";
    }
    if (!bar || !k) return;
    for (const b of bar.querySelectorAll("button")) { b.setAttribute("aria-pressed", b.dataset.scale === scaling); b.lastChild.textContent = b.dataset.scale === "all" ? sec(told.kinds.reduce((n, _, i) => n + takes(i), 0)) : told.at ? sec(takes(told.at)) : "–"; }      // all: of all the pages together
    const range = bar.querySelector("input"); range.value = 11 - tempo(scaling === "all" ? "all" : k); range.disabled = scaling !== "all" && Boolean(locks()[k]);      // to the left: shorter, so faster
  }
  function setTempo(at) {                                       // at: where the slider is, 1 (short) to 10 (long)
    const v = Math.round((11 - at) * 10) / 10;
    if (scaling === "all") localStorage.setItem(TEMPO, v);
    else localStorage.setItem(TEMPOS, JSON.stringify({ ...tempos(), [told.kinds[told.at]]: v }));
    mark();
  }
  // All that was changed in dev mode, the wheel and the hall of fame too, as one text to paste where it's needed.
  const copyAll = () => T2kDev.copy({ snelheid: Object.fromEntries(Object.entries({ all: tempo(), ...tempos() }).filter(([k, v]) => v !== (LOCKED[k] || 5))), autoplay: Object.fromEntries(Object.entries(waits()).filter(([k, v]) => v !== (AUTO[k] ?? AUTO.all))), slot: locks(), rad: T2kRad.changed(), galerij: T2kHall.changed(),
    landing: { ...(landing !== "rad" && { soort: landing }), ...(yearly && { jaarrad: true }) } }, hooks.say);
  let intro = null;                                             // the one that's running
  function opening() {                                          // its song, as one of the own list if it's there
    const { own, t2k } = hooks.lists(), top = t2k.songs.find((s) => s?.t.toLowerCase() === OPEN.t.toLowerCase()), mine = top && own?.songs.find((s) => s.real?.id === top.id);
    return { ...OPEN, opens: true, id: mine ? mine.id : "opening", top: top?.id };
  }
  const calendar = (year) => `<section class="leaf intro"><div class="strip" aria-hidden="true">${Array.from({ length: 12 }, (_, m) => new Date(year, m, 1).toLocaleDateString("nl-NL", { month: "long" })).map((name, m) => `<b style="--len:${name.length}">${name}</b>${
    Array.from({ length: new Date(year, m + 1, 0).getDate() }, (_, d) => `<span${m === 11 && d > 23 ? ` class="onair"` : ""}>${d + 1}</span>`).join("")}`).join("")}</div><p><span>het is weer bijna tijd voor ...</span><strong>de Top2000</strong></p></section>`;
  // The calendar as it is after t ms: the days lie around a wheel that you see from the side it turns to. Its middle is the
  // middle of the red week; nothing comes after that, so there's room for the words below it.
  function place(el, t) {
    const days = el.firstChild, words = el.lastChild, H = el.clientHeight, part = (from, ms) => Math.max(0, Math.min(1, (t - from) / ms));
    if (el.wheel?.H !== H || el.wheel.W !== el.clientWidth) {   // where everything lies, measured once
      const week = days.querySelectorAll(".onair"), from = week[0].offsetTop, tall = week[6].offsetTop + week[6].offsetHeight - from, gap = 36;
      const top = Math.max(16, (H - 60 - tall - gap - words.offsetHeight) / 2);      // the week and the words: together in the middle
      const all = [...days.children].map((d) => ({ d, at: d.offsetTop + d.offsetHeight / 2 }));
      el.wheel = { H, W: el.clientWidth, all, mid: top + tall / 2, R: Math.max(tall * .72, top + tall / 2 - 8), start: all[0].at, end: from + tall / 2 };
      words.style.top = `${top + tall + gap - 6}px`;
    }
    const { all, mid, R, start, end } = el.wheel, back = 95, ease = (x) => x * x * (3 - 2 * x);
    const spin = (x) => (x < .08 ? (x * x) / .16 : x - .04) / .96;      // let go: up to speed in no time
    const over = (x) => (x > .74 && x < SETTLED ? 12 * Math.sin((Math.PI * (x - .74)) / (SETTLED - .74)) ** 2 : 0);      // px: at the end a little too far, and back
    const where = (t) => { const x = (t - KICK) / ROLL; return over(x) + (x <= 0 ? start - back * ease(Math.max(0, Math.min(1, (t - 200) / (KICK - 200)))) : end - (end - start + back) * (1 - spin(Math.min(1, x))) ** 4); };
    const now = where(t), speed = (Math.abs(where(t + 4) - where(t - 4)) / 8) * pace();      // px per ms
    const streak = (px) => ({ px, ink: `rgba(255, 255, 255, ${(1 - px / 42).toFixed(2)})`, shade: px < 1 ? "none" : [1, 2, 3, 4, 5, 6].map((n) => n / 6).flatMap((k) => [-1, 1].map((w) => `0 ${(w * k * px).toFixed(1)}px rgba(255, 255, 255, ${(.36 - k * .28).toFixed(2)})`)).join(", ") });
    const day = streak(Math.min(30, speed * 7)), month = streak(Math.min(9, speed * 3));      // fast: it blurs into streaks, the months less, so that you can read them
    for (const { d, at } of all) {
      const a = (at - now) / R, on = Math.abs(a) < 1.5, c = Math.cos(a);
      if (!on) { if (d.style.visibility) d.style.visibility = ""; continue; }
      d.style.visibility = "visible"; d.style.opacity = Math.min(1, c * 1.25).toFixed(3); const { px, ink, shade } = d.tagName === "B" ? month : day;
      d.style.textShadow = shade; d.style.color = ink;
      d.style.transform = `translateY(${(mid + R * Math.sin(a) - at).toFixed(2)}px) scale(${(.72 + .28 * c).toFixed(3)}, ${(c * (.72 + .28 * c) * (1 + px / 60)).toFixed(3)})`;
    }
    words.firstChild.style.opacity = part(WORDS, FADE);
    words.lastChild.style.opacity = part(NAME, FADE);
  }
  function roll(el) {                                           // done: it stands still, all the words are there
    const mine = (intro = {});
    el.done = el.matches(".calm");
    if (el.done) return place(el, END);                         // seen before: how it ends
    let t = matchMedia("(prefers-reduced-motion: reduce)").matches ? KICK + ROLL * SETTLED : 0, last = null;
    const step = (now) => {
      if (intro !== mine || !el.isConnected) return;
      t += Math.min(50, now - (last ?? now)) * pace(); last = now;       // a hitch doesn't make it jump
      place(el, t);
      if (t < END) requestAnimationFrame(step); else el.done = true;
    };
    requestAnimationFrame(step);
  }
  // The first cards share one stage (when there are covers: they come with the list, or from Spotify when that is linked), one that stays put while you go from one to the other (.pair in glass.css).
  // The first (.mosaic): two lines, then the covers of all your votes of this year pop up one by one (each album once); they're
  // looked up while the calendar rolls. A second later (THEN) on the same page (.made): which of them made the list.
  // Then (.spin) those that did become a wheel.
  const plus = (n) => `${n > 0 ? "+" : "−"}${num(Math.abs(n))}`;
  const named = (x) => `<b>${esc(x.a)}</b> met <b>${esc(x.t)}</b>`, moved = (x) => `<em><i class="${x.by > 0 ? "up" : "down"}">${plus(x.by)}</i> naar plek ${num(x.pos)}</em>`;
  function chose(of) {                                          // the country's own biggest climber, highest new one or biggest faller
    const x = told.f.country[of];
    if (!x) return "";
    return `<h3>Nederland koos...</h3><p>${named(x)} ${of === "down" ? `werd op z’n plek gezet ${moved(x)}` : of === "up" ? `${moved(x)} als hoogste stijger` : `als hoogste binnenkomer <em>op <i class="entered">plek ${num(x.pos)}</i></em>`}</p>`;
  }
  const staged = (c) => c.wall || c.sift || c.spin;
  function walled(cards, tune) {
    const { wall } = cards[0], top = cards.some((c) => c.spin) && told.f.country;
    return `<div class="pair" style="--n:${cards.length}"><div class="stage walled"><div><div class="head"><p><span class="total">${told.f.apart ? "Miljoenen" : "Ruim 6.000.000"} stemmen</span><span class="yours">${wall.length === 1 ? "En eentje daarvan?<br>Die is" : `En ${num(wall.length)} daarvan?<br>Die zijn`} van jou!</span></p><p class="ask">Maar wie heeft<br>de lijst gehaald?</p><button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding" hidden>${SHARE}</button></div><div class="lower"><div class="wall"><i class="shine"></i></div><p class="which"></p></div></div>${top ? `<div class="disc"></div><div class="duel"><div></div><div></div></div><button type="button" class="call" hidden></button><div class="lists"></div>` : ""}</div>
      ${cards.map((c, i) => `<section class="leaf ${c.wall ? "mosaic made" : "spin"}" style="grid-row:${i + 1}">${tune(c.quiet ? null : c.hear || c.song)}</section>`).join("")}</div>`;
  }
  function covers() {                                           // -> [[address, song]], in any order; the same one until you start again
    return (told.covers ||= (async () => {
      const list = told.f.fresh.map((s) => [Math.random(), s]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), found = new Map(), later = [], queue = [...list];
      const one = async (s, again) => { const url = await T2kLink.sleeve(s); if (url) found.set(s, url); else if (again) later.push(s); };
      await Promise.all([0, 1].map(async () => { while (queue.length) await one(queue.shift(), true); }));      // two at a time: Spotify refuses more
      if (later.length) await wait(1500);
      for (const s of later) await one(s);
      const by = new Map();                                     // two songs of one album: the higher one
      for (const s of list) { const url = found.get(s); if (url && (!by.has(url) || told.f.rank(s) < told.f.rank(by.get(url)))) by.set(url, s); }
      told.shown = new Map(list.filter((s) => found.has(s)).map((s) => [s.id, by.get(found.get(s)).id]));      // whose cover stands for which song
      return [...by].map(([url, s]) => [url.replace("ab67616d0000b273", "ab67616d00001e02"), s]);      // 300 px is plenty
    })());
  }
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  function tiled(n, w, h, gap) {                                // n squares in w x h, as big as they can be -> { cols, size }
    let best = { cols: 1, size: 0 };
    for (let cols = 1; cols <= n; cols++) { const rows = Math.ceil(n / cols), size = Math.min((w - (cols - 1) * gap) / cols, (h - (rows - 1) * gap) / rows); if (size > best.size) best = { cols, size }; }
    return best;
  }
  // Going over the covers with the mouse or your finger, in any direction and at once: that song below them. Only a flick up or down
  // turns the page. A tap shows the song too; none of them
  // leads out of the story. The one you're at gives light: the further away, the darker the others.
  function browse(wall, which) {
    let on = null, go = null;                                   // the cover you're at, the finger that's down: { x, y, t }
    const shine = wall.querySelector(".shine");
    const light = () => {
      const all = [...wall.querySelectorAll("button")], mid = (b) => [b.offsetLeft + b.offsetWidth / 2, b.offsetTop + b.offsetHeight / 2];
      shine.classList.toggle("on", Boolean(on));
      if (!on) { for (const b of all) b.style.setProperty("--dark", b.low || 0); return; }
      const [x, y] = mid(on), far = Math.hypot(wall.offsetWidth, wall.offsetHeight) * .62;
      shine.style.translate = `${x}px ${y}px`;
      for (const b of all) { const [u, v] = mid(b); b.style.setProperty("--dark", b === on ? 0 : Math.max(b.low || 0, Math.min(.74, .16 + .62 * (Math.hypot(u - x, v - y) / far) ** .8)).toFixed(2)); }
    };
    const pick = (b, own = true) => {                           // own: it's your finger, not the one that shows how (invite())
      if (b && own) told.touched = true;
      if (b === on || (b && wall.matches(".busy"))) return;
      on?.classList.remove("at"); on = b; on?.classList.add("at"); light(); write();
      if (b && own) { wall.dispatchEvent(new Event("looked", { bubbles: true })); }      // the page doesn't go on by itself for a moment
    };
    const write = () => {
      const s = on && song(on.dataset.vote), f = told.f, how = !s || !wall.closest(".asked") ? "" : !f.nl(s) ? "missed" : f.fate(s, f.year) === "new" ? "debut" : "made";      // which of them made the list: red, yellow (new) or green, and its place
      which.dataset.how = how;
      which.innerHTML = s ? `<b>${how === "debut" ? "⭐ " : ""}${esc(s.t)}</b><span>${esc(s.a)}</span>${how && how !== "missed" ? `<em>#${num(f.nl(s))}</em>` : ""}` : wall.answer || "";
      for (const el of which.children) { const k = el.clientWidth / el.scrollWidth; if (k < 1) el.style.fontSize = `${Math.max(.6, k * .99) * parseFloat(getComputedStyle(el).fontSize)}px`; }      // a long one gets smaller
    };
    wall.clear = () => { pick(null); write(); }; wall.show = (b) => pick(b, false);
    const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest(".wall button");
    wall.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" || wall.matches(".busy")) return;
      e.stopPropagation(); go = { x: e.clientX, y: e.clientY, t: e.timeStamp }; pick(e.target.closest("button") || on);
    });
    wall.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") return pick(under(e) || on);
      if (go) { e.stopPropagation(); pick(under(e) || on); }    // no other tab
    });
    wall.addEventListener("touchmove", (e) => { if (go) e.stopPropagation(); }, { passive: true });      // no other page
    wall.addEventListener("contextmenu", (e) => e.preventDefault());      // holding your finger still is looking too
    wall.addEventListener("pointerup", (e) => {
      if (!go) return;
      const dx = e.clientX - go.x, dy = e.clientY - go.y, ms = Math.max(1, e.timeStamp - go.t);
      if (ms < 350 && Math.abs(dy) > 45 && Math.abs(dy) > 1.3 * Math.abs(dx) && Math.abs(dy) / ms > .35) { pick(null); const way = dy < 0 ? 1 : -1; if (!slips(way)) turn(way); }
    });
    wall.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") pick(null); });
    wall.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) pick(e.target); });
    for (const t of ["pointerup", "pointercancel"]) wall.addEventListener(t, () => { setTimeout(() => (go = null)); });      // after the touch events of the same moment
  }
  const popUp = (leaf) => (leaf.up ||= poppingUp(leaf, leaf.previousElementSibling));
  async function poppingUp(leaf, stage) {
    const head = stage.querySelector(".head"), wall = stage.querySelector(".wall"), [total, yours] = stage.querySelectorAll(".head span");
    const art = covers(), calm = () => leaf.matches(".calm"), pause = async (ms) => { for (let t = 0; t < ms / pace() && !calm(); t += 50) await wait(50); };      // calm: seen before, also if you left halfway
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { leaf.classList.add("calm"); stage.classList.add("calm"); }
    await pause(350);
    total.classList.add("on"); await pause(1500);
    yours.classList.add("on"); await pause(1500);
    const imgs = (await Promise.all((await art).map(async ([url, s]) => {
      const img = new Image();
      img.draggable = false; img.crossOrigin = "anonymous"; img.alt = `${s.t} - ${s.a}`; img.src = url;      // crossOrigin: so that it may go in the image you share
      try { await img.decode(); return [img, s]; } catch { return null; }
    }))).filter(Boolean);
    if (!leaf.isConnected) return;
    if (!imgs.length) { told.plain = true; told.at = Math.min(told.at, told.cal + 1); told.seen = new Set([...told.seen].filter((i) => i <= told.cal)); return draw(); }      // no covers to be had (offline, or Spotify has none): the cards of who has no Spotify
    const css = getComputedStyle(stage), size = () => {
      const room = stage.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - head.offsetHeight - 30 - stage.querySelector(".which").offsetHeight, t = tiled(imgs.length, stage.firstChild.clientWidth, room, 4);
      wall.style.setProperty("--size", `${Math.floor(t.size * 10) / 10}px`); wall.style.width = `${t.cols * (Math.floor(t.size * 10) / 10 + 4)}px`;
    };
    const was = head.getBoundingClientRect().top;
    wall.append(...imgs.map(([img, s]) => { const b = document.createElement("button"); b.type = "button"; b.dataset.vote = s.id; b.append(img); return b; }));
    size(); new ResizeObserver(() => { if (stage.isConnected) { size(); stage.again?.(); } }).observe(stage);
    browse(wall, stage.querySelector(".which"));
    popped(leaf, stage, was);
    stage.querySelector(".share").hidden = false;
  }
  function popped(leaf, stage, was) {                           // the covers are on the wall: they pop up one by one. was: where the lines above it were
    const head = stage.querySelector(".head"), calm = leaf.matches(".calm");
    if (!calm) head.animate({ translate: [`0 ${was - head.getBoundingClientRect().top}px`, "0 0"] }, { duration: 600 / pace(), easing: "cubic-bezier(.3, .7, .2, 1)" });      // from the middle to above the covers
    const order = [...stage.querySelectorAll(".wall button")].sort(() => Math.random() - .5);
    for (const [i, b] of order.entries()) {
      b.style.setProperty("--turn", `${Math.round(Math.random() * 50 - 25)}deg`);
      b.style.animationDelay = `${(450 + i * Math.min(90, 3200 / order.length)) / pace()}ms`;
    }
    leaf.popped = calm ? 0 : performance.now() + 4200 / pace();      // when they're all there
  }
  // Its page once more, from the start, with the covers that are there already.
  const popAgain = (leaf) => (leaf.up = poppingAgain(leaf, leaf.previousElementSibling, leaf.up));
  async function poppingAgain(leaf, stage, first) {
    const wall = stage.querySelector(".wall"), head = stage.querySelector(".head"), lines = stage.querySelectorAll(".head span"), both = [leaf, stage], calm = () => leaf.matches(".calm"), pause = async (ms) => { for (let t = 0; t < ms / pace() && !calm(); t += 50) await wait(50); };
    wall.style.visibility = "hidden"; for (const el of both) el.classList.add("calm");      // calm: what was still on its way ends at once
    await first;
    leaf.popped = undefined; wall.style.visibility = "";
    if (!leaf.isConnected) return;
    if (leafAt(told.at) !== leaf || matchMedia("(prefers-reduced-motion: reduce)").matches) return void (leaf.popped = 0);      // gone again
    const all = [...wall.children]; wall.replaceChildren(); for (const el of lines) el.classList.remove("on");
    void stage.offsetWidth; for (const el of both) el.classList.remove("calm");
    await pause(350);
    for (const el of lines) { el.classList.add("on"); await pause(1500); }
    if (!leaf.isConnected) return;
    const was = head.getBoundingClientRect().top; wall.append(...all); popped(leaf, stage, was);
  }
  // After the answer: a finger goes over a few covers side by side, each with its song below it, to say that yours can too. Then the answer is back.
  // Not any more once you touched them; the page goes on by itself only after it (.showing).
  const SHOWS = { read: 1700, each: 800, most: 5 }, showing = (n) => SHOWS.read + (Math.min(SHOWS.most, n) + .5) * SHOWS.each;
  async function invite(leaf, stage) {
    const wall = stage.querySelector(".wall"), all = [...wall.querySelectorAll("button")], mine = (stage.asks = {});
    if (told.touched || all.length < 2 || !stage.matches(".asked") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const over = () => stage.asks !== mine || !stage.isConnected || told.touched || leafAt(told.at) !== leaf || wall.matches(".busy"), pause = async (ms) => { for (let t = 0; t < ms / pace() && !over(); t += 50) await wait(50); };
    const rows = [...new Set(all.map((b) => b.offsetTop))].map((y) => all.filter((b) => b.offsetTop === y)), n = Math.min(SHOWS.most, Math.max(...rows.map((r) => r.length)));
    const runs = rows.flatMap((r) => r.slice(0, Math.max(0, r.length - n + 1)).map((_, i) => r.slice(i, i + n))), lit = (l) => l.filter((b) => !b.low).length, run = runs.sort((p, q) => lit(q) - lit(p))[0];      // where the most of them made the list
    const finger = document.createElement("i"), at = (b) => (finger.style.translate = `${b.offsetLeft + b.offsetWidth * .5}px ${b.offsetTop + b.offsetHeight * .62}px`); finger.className = "vinger"; finger.style.setProperty("--ms", `${SHOWS.each * .55 / pace()}ms`);
    wall.classList.add("showing");
    await pause(SHOWS.read);
    if (!over()) { at(run[0]); wall.append(finger); void finger.offsetWidth; finger.classList.add("on"); }
    for (const b of run) { if (over()) break; at(b); await pause(SHOWS.each * .3); if (over()) break; wall.show(b); await pause(SHOWS.each * .7); }
    finger.classList.remove("on"); if (!over()) await pause(SHOWS.each / 2);
    finger.remove(); wall.classList.remove("showing"); if (!told.touched) wall.clear();
  }
  // Which of the covers made the list of that year: they all go dark and the question comes up; a light jumps around, faster and faster,
  // and then the ones that made it stay lit, one by one, slower and slower.
  function answer({ made, fresh }) {                            // under the covers when it's done, until you look at one
    const p = made.length / fresh.length;
    return [`${num(made.length)} van de ${num(fresh.length)}`, p < .25 ? "De mainstream pakt jou mooi niet!" : p < .35 ? "Je hebt een duidelijk eigen smaak!" : p < .5 ? "Bijna de helft!" : p < .8 ? "Lekker bezig!" : "Dus jij bent die gemiddelde Nederlander ;)"];
  }
  let sifting = null;                                           // the one that's running
  const LOST = .92;                                             // a vote that didn't make it
  const dim = (b, v) => { b.low = v; b.style.setProperty("--dark", v); };
  function sifted(stage, on = true) {                           // how it ends; on = false: all of them light again
    stage.classList.toggle("asked", on); stage.classList.remove("seeking", "hush", "wheeled", "spun", "calls"); stage.again = null;
    const wall = stage.querySelector(".wall"), [b, span] = answer(told.f);
    wall.answer = on ? `<b class="told">${b}</b><span class="told">${span}</span>` : "";
    wall.classList.remove("busy"); wall.clear?.();
    for (const b of stage.querySelectorAll(".wall button")) { b.classList.remove("hi"); dim(b, on && !told.f.nl(song(b.dataset.vote)) ? LOST : 0); }
  }
  const THEN = 1000;                                            // ms: the covers are all there, before the light starts to look
  async function mosaic(leaf, stage, seen) {
    const mine = (sifting = {}), over = () => sifting !== mine || !leaf.isConnected, pause = async (ms) => { for (let t = 0; t < ms && !over(); t += 50) await wait(50); };
    if (!seen) sifted(stage, false);
    await (leaf.up && !seen ? popAgain(leaf) : popUp(leaf));
    if (over() || !stage.querySelector(".wall button")) return;
    if (seen) return sifted(stage);
    if (leaf.popped) await pause(leaf.popped - performance.now() + THEN / pace());
    if (over()) return;
    await sift(leaf, stage); invite(leaf, stage);
  }
  async function sift(leaf, stage) {
    const mine = (sifting = {}), wall = stage.querySelector(".wall"), over = () => sifting !== mine || !stage.isConnected;
    const pause = async (ms) => { for (let t = 0; t < ms / pace() && !over(); t += 30) await wait(30); };
    stage.classList.remove("asked", "wheeled", "spun", "calls"); stage.classList.add("seeking"); stage.again = null; wall.answer = ""; wall.clear?.();
    if (!leaf.matches(".calm")) for (const b of wall.querySelectorAll("button")) { b.classList.remove("hi"); dim(b, 0); }      // from the start: all of them light
    await popUp(leaf);
    if (over()) return;
    if (leaf.matches(".calm") || matchMedia("(prefers-reduced-motion: reduce)").matches) return sifted(stage);
    const all = [...wall.querySelectorAll("button")], mix = (l) => l.map((b) => [Math.random(), b]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const made = mix(all.filter((b) => told.f.nl(song(b.dataset.vote)))), stay = new Set();
    const seek = (part) => mix(all.filter((b) => !stay.has(b))).forEach((b, j, l) => { const on = j < l.length * part; b.classList.toggle("hi", on); dim(b, on ? 0 : LOST); });
    wall.classList.add("busy");                                 // no looking at the covers now
    stage.classList.add("asked");                               // the question comes up, and leads to the dark
    await pause(650);
    if (over()) return;
    stage.classList.add("hush"); for (const b of all) dim(b, LOST);      // the lights go out, slowly
    await pause(1750);
    stage.classList.remove("hush");
    for (let e = 0; e < 2800 && !over();) {                     // the time to read it; at full speed after 2 seconds
      seek(.2);
      const ms = 75 + 420 * (1 - Math.min(1, e / 2000)) ** 2;
      await pause(ms); e += ms;
    }
    const beat = Math.min(1, 15 / made.length), gaps = made.map((_, i) => beat * (260 + 400 * (i / made.length) ** 2)), END = gaps.reduce((n, ms) => n + ms, 0) + 700;
    for (let e = 0, i = 0, lock = 300, next = 0; e < END && !over();) {
      if (e >= next) { seek(.2 * (1 - e / END)); for (const b of stay) b.classList.remove("hi"); next = e + 90 + 330 * (e / END) ** 2; }
      if (i < made.length && e >= lock) { const b = made[i]; stay.add(b); b.classList.add("hi"); dim(b, 0); lock = e + gaps[i++]; }
      const ms = Math.max(30, Math.min(next, i < made.length ? lock : next) - e);
      await pause(ms); e += ms;
    }
    if (!over()) sifted(stage);
  }
  // The covers that made the list close up to a new wall, which drops off the page; then a wheel of fortune of them pops up, only its top. It turns
  // while you read who rose the most in the whole country (chose()), a few seconds, then slows down and stops at your biggest climber (.spin). The same for the highest new one and the biggest faller. A while later a bubble asks you to swipe to the list of all of them.
  // When what happens: js/t2krad.js, with a panel for it in dev mode.
  const { get: rad } = T2kRad;
  const part = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from))), soft = (x) => x * x * (3 - 2 * x), mid = (a, b, k) => a + (b - a) * k;
  // From here (at, at this speed) to the next time that song is on top, at least a third of a turn away: { stop: when, where(t) }. way: about this far instead (see paced()).
  function brakes(at, speed, song, way0) {
    const HASTE = rad("aanzet"), FULL = T2kRad.full(), long = rad("rem");
    if (long >= 1500) {                                         // it has to take this long: as many rounds as come closest to the speed it has
      const near = 2.4 + ((((song - at - 2.4) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)), slow = Math.max(500, long - HASTE), fast = (way) => (3 * way - 1.5 * HASTE * speed) / (slow + 1.5 * HASTE);
      const TURN = 2 * Math.PI, off = way0 && (song - at - way0) % TURN, way = way0 ? way0 + off - TURN * Math.round(off / TURN) : [0, 1, 2, 3, 4, 5, 6].map((n) => near + n * 2 * Math.PI).filter((w) => fast(w) > 0).sort((a, b) => Math.abs(Math.log(fast(a) / (FULL * 1.3))) - Math.abs(Math.log(fast(b) / (FULL * 1.3))))[0], top = fast(way), on = (HASTE * (speed + top)) / 2;
      return { stop: HASTE + slow, where: (t) => at + (t < HASTE ? speed * t + ((top - speed) * t * t) / (2 * HASTE) : t < HASTE + slow ? on + ((top * slow) / 3) * (1 - (1 - (t - HASTE) / slow) ** 3) : way) };
    }
    const round = 2 * Math.PI, way = 3.8 + ((((song - at - 3.8) % round) + round) % round), top = FULL + .0023 * ((way - 3.8) / round), on = (HASTE * (speed + top)) / 2, slow = (3 * (way - on)) / top;
    return { stop: HASTE + slow, where: (t) => at + (t < HASTE ? speed * t + ((top - speed) * t * t) / (2 * HASTE) : t < HASTE + slow ? on + ((top * slow) / 3) * (1 - (1 - (t - HASTE) / slow) ** 3) : way) };
  }
  function ring(W, H, n) {                                      // the wheel on a page of W x H: { R: its radius, D: a cover, y: its middle, S: the cover it stops at }
    const w = Math.min(W / 3.2, H * .2, 200), D = w * 1.9, R = w / (2 * Math.sin(Math.PI / n));      // w: a piece at the rim; three of them and a bit of two more, down to the tabs
    const top = H - 66 - D, sinks = Math.max(0, Math.min(.6 * H - top, (760 - H) * .5));      // a low page (a browser with its bars): it sinks, which leaves the words more room
    return { R, D, y: top + sinks + R, S: 2 * R * Math.sin((3 * Math.PI) / n) };
  }
  function piece(k, R, D, n, wide = 0) {                                  // the outline of a cover, in parts of it: k = 0 the whole square, 1 a piece of the wheel; wide = 1: over the pieces beside it too
    const half = mid(Math.PI / n + .4 / R, (3 * Math.PI) / n, wide), all = [], at = (far, x, y, j) => { const a = half * j; all.push([mid(x, .5 + (far * Math.sin(a)) / D, k), mid(y, (R - far * Math.cos(a)) / D, k)]); };      // .4: no hairlines in between
    for (let j = -4; j <= 4; j++) at(R, .5 + j / 8, 0, j / 4);
    for (let j = 1; j >= -1; j--) at(Math.max(0, R - D), .5 + j / 2, 1, j);
    return all;
  }
  // It turns for T ms before it brakes: how fast, so that this song is just far enough away by then for a short, even stop (the last bit 1.3 times as fast). { c: its speed, way: how far is left when it brakes }
  function paced(at, v0, song, T) {
    const HASTE = rad("aanzet"), UP = Math.min(rad("optrek"), T), slow = Math.max(500, rad("rem") - HASTE), left = (1.3 * (slow + 1.5 * HASTE) + 1.5 * HASTE) / 3, FULL = T2kRad.full();
    const all = [...Array(12).keys()].map((n) => ((((song - at) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) + n * 2 * Math.PI - (v0 * UP) / 2) / (T - UP / 2 + left)).filter((c) => c > FULL * .4);
    const c = all.sort((a, b) => Math.abs(a - FULL) - Math.abs(b - FULL))[0];
    return { c, way: c * left, speed: (t) => v0 + (c - v0) * Math.min(1, t / UP) };
  }
  const spins = () => told.cards.filter((c) => c.spin);
  function disc(stage) {                                        // its covers, from where they are on the wall
    const box = stage.querySelector(".disc"), wall = stage.querySelector(".wall"), acts = spins(), shown = (c) => String(told.shown.get(c.song.id));
    const all = [...wall.querySelectorAll("button")], cx = wall.offsetWidth / 2, cy = wall.offsetHeight / 2;
    let kept = all.filter((b) => told.f.nl(song(b.dataset.vote))).map((b) => ({ b, x: b.offsetLeft + b.offsetWidth / 2, y: b.offsetTop + b.offsetHeight / 2, s: b.offsetWidth }));
    for (const b of all) b.classList.toggle("kept", kept.some((k) => k.b === b));
    for (const c of acts) if (c.song && !kept.some((k) => k.b?.dataset.vote === shown(c))) kept.push({ b: null, c, x: cx, y: cy, s: 0 });      // no cover of it: its name
    const t = tiled(kept.length, wall.offsetWidth, wall.offsetHeight, 4), size = Math.min(t.size, 2 * all[0].offsetWidth), rows = Math.ceil(kept.length / t.cols);
    kept.forEach((k, i) => {                                    // its place on the new wall, the last row in the middle too
      const row = Math.floor(i / t.cols), many = Math.min(t.cols, kept.length - row * t.cols);
      Object.assign(k, { gx: cx + (i % t.cols - (many - 1) / 2) * (size + 4), gy: cy + (row - (rows - 1) / 2) * (size + 4), gs: size });
    });
    kept.sort((p, q) => Math.atan2(p.gx - cx, cy - p.gy) - Math.atan2(q.gx - cx, cy - q.gy));      // each goes to its own side of the wheel
    [...kept].sort((p, q) => q.gy - p.gy || p.gx - q.gx).forEach((k, i, l) => { k.late = i / l.length; });      // from the bottom row up, each from left to right
    const n = kept.length * Math.ceil(14 / kept.length);        // a few songs: more than once, or the wheel is bare
    const list = Array.from({ length: n }, (_, i) => {
      const k = kept[i % kept.length], el = document.createElement("i");
      if (k.b) el.append(k.b.querySelector("img").cloneNode()); else el.innerHTML = `<b>${esc(k.c.song.t)}</b>`;
      return { el, x: wall.offsetLeft + k.x, y: wall.offsetTop + k.y, s: k.s, gx: wall.offsetLeft + k.gx, gy: wall.offsetTop + k.gy, gs: k.gs, late: k.late };
    });
    const wins = acts.map((c) => c.song ? kept.findIndex((k) => (k.b ? k.b.dataset.vote === shown(c) : k.c === c)) : -1);
    const hub = document.createElement("u");
    box.replaceChildren(...list.map((c) => c.el), hub);
    for (const w of wins.filter((w) => w >= 0)) {                                     // the ones that get big: a sharper copy
      const img = list[w].el.firstChild, sharp = new Image();
      if (!img.src?.includes("ab67616d00001e02")) continue;
      sharp.crossOrigin = "anonymous"; sharp.src = img.src.replace("ab67616d00001e02", "ab67616d0000b273"); sharp.decode().then(() => (img.src = sharp.src), () => {});
    }
    return { list, wins, hub };
  }
  function wheelAt(stage, d, m, t) {                            // m: what it does on this page, see wheel(); at time t
    const W = stage.clientWidth, H = stage.clientHeight, n = d.list.length, { first, page, stop } = m;
    const OUT = rad("rad"), DROP = rad("val"), SPREAD = rad("spreid"), PEEKS = rad("bubbel");
    const close = part(t, rad("vorm"), rad("vorm") + rad("vormt")), wall = first && t < OUT, x = first ? part(t, OUT, OUT + rad("radt")) - 1 : 0, wins = soft(part(t, stop + rad("groei"), stop + rad("groei") + rad("groeit"))), sheds = m.sheds === null ? 0 : 1 - soft(part(t, 0, 450)), light = Math.max(wins, sheds), star = d.wins[sheds ? m.sheds : page];
    const { R, D, y: rest, S } = ring(W, H, n), y = rest + (R - rest + H + 40) * -(2.4 * x ** 3 + 1.4 * x ** 2), shape = (k, lit) => `polygon(${piece(k, R, mid(D, S, lit), n, lit).map(([u, v]) => `${(u * 100).toFixed(2)}% ${(v * 100).toFixed(2)}%`).join()})`, whole = shape(1, 0);
    const at = m.at - .5 * x ** 2;
    d.list.forEach((c, i) => {
      const a = (i / n) * 2 * Math.PI + at, angle = Math.atan2(Math.sin(a), Math.cos(a)), lit = i === star ? light : 0;
      const B = i === star ? S : D * 1.25, size = wall ? mid(c.s, c.gs, soft(close)) : mid(D, S, lit), far = R - size / 2;
      const f = wall ? Math.max(0, t - DROP - SPREAD * c.late) : 0, down = Math.min(3 * H, (.0045 * f - .32) * f * (H / 915));      // a hop of a few pixels, then straight down
      const px = wall ? mid(c.x, c.gx, soft(close)) : W / 2 + far * Math.sin(angle), py = wall ? mid(c.y, c.gy, soft(close)) + down : y - far * Math.cos(angle), tilt = wall ? 0 : angle;
      c.el.classList.toggle("best", i === star);
      c.el.style.cssText = py - size > H ? "visibility:hidden" : `width:${B}px;height:${B}px;transform:translate(${px - B / 2}px,${py - B / 2}px) rotate(${tilt}rad) scale(${size / B});opacity:${i === star ? 1 : 1 - .62 * light}`;
      const cut = wall ? "none" : lit ? shape(1, lit) : whole;
      if (c.cut !== cut) c.el.firstChild.style.clipPath = c.cut = cut;
    });
    const dark = R - .04 * D;                                   // towards its middle the wheel fades into the dark
    d.hub.style.cssText = `left:${W / 2 - dark}px;top:${y - dark}px;width:${2 * dark}px;height:${2 * dark}px;--in:${((100 * (R - D)) / dark).toFixed(1)}%;--on:${wall ? 0 : 1}`;
    const [asks, tells] = stage.querySelectorAll(".duel > div"), head = stage.querySelector(".head");
    const says = sheds ? m.sheds : page;                       // first the words of the page before go
    if (tells.said !== says) { const c = spins()[says]; tells.said = says; tells.innerHTML = `<p class="mine">${c.mine}</p><strong class="${c.of}" style="--len:${Math.max(4, c.big.length)}">${c.big}</strong><em>${c.spot}</em>${c.song ? `<b>${esc(c.song.t)}</b><span>${esc(c.song.a)}</span>` : ""}`; }
    tells.style.opacity = sheds || 1;
    stage.querySelector(".duel").style.top = `${head.offsetTop}px`; tells.firstChild.style.height = `${head.offsetHeight}px`;
    const room = rest - R - 14 - head.offsetTop;                // the words stay above the wheel: too many for a low page (a browser with its bars), and they get smaller
    if (asks.said !== page) { asks.said = page; asks.innerHTML = chose(spins()[page].of); }
    for (const el of [asks, tells]) {
      const key = `${el.said} ${W} ${H} ${head.offsetTop}`; if (el.fits === key) continue;
      el.fits = key; el.style.width = el.style.scale = ""; el.small = Math.max(.5, Math.min(1, room / Math.max(1, el.offsetHeight)));
      if (el.small < 1) { el.style.width = `${100 / el.small}%`; el.style.scale = el.small; el.style.transformOrigin = "0 0"; }
    }
    asks.style.opacity = 1 - soft(part(t, stop, stop + rad("wegt")));
    [...asks.children].forEach((el, i) => { const from = m.from + rad("tekst") + i * rad("regel"); el.style.opacity = part(t, from, from + rad("fade")); });
    [...tells.children].forEach((el, i) => { const from = stop + T2kRad.words()[i], k = sheds ? 1 : soft(part(t, from, from + rad("fade2"))); el.style.opacity = k; el.style.translate = `0 ${(1 - k) * 18}px`; });
    stage.classList.toggle("spun", t >= stop); stage.classList.toggle("none", !spins()[page].song); stage.classList.toggle("calls", t >= stop + PEEKS);
    stage.querySelector(".lists").style.bottom = `${H - rest + R + 14}px`;      // clear of the wheel
    if (t >= stop + PEEKS) {                                             // the bubble: between the words and the wheel, or on the wheel when there's no room
      const call = stage.querySelector(".call"), low = rest - R - 34, free = low - call.offsetHeight - 10 > head.offsetTop + tells.offsetHeight * tells.small;
      call.style.bottom = free ? `${H - low}px` : "calc(104px + env(safe-area-inset-bottom))";
    }
  }
  async function wheel(leaf, stage, plays) {                    // plays: starts the song of the page, not before you see which one it is
    const page = [...document.querySelectorAll(".leaf.spin")].indexOf(leaf);
    const mine = (sifting = {}), still = matchMedia("(prefers-reduced-motion: reduce)").matches, calm = still || leaf.matches(".calm"), over = () => sifting !== mine || !stage.isConnected;
    await popUp(stage.nextElementSibling);
    if (over() || !stage.querySelector(".wall button")) return;
    const was = stage.matches(".wheeled") ? stage.wheel : null, sheds = stage.matches(".spun") && was.page !== page ? was.page : null;      // what it did on the page you come from
    if (!was) sifted(stage);
    let d = disc(stage), last = null, t = 0;
    const m = (stage.wheel = { page, first: !calm && !was, at: was?.at || 0, speed: was?.speed || 0, sheds });
    const song = -Math.max(0, d.wins[page]) * ((2 * Math.PI) / d.list.length), FROM = (m.from = m.first ? rad("draai") : 0);      // from: first it comes up; brake: then it turns for as long as you read what the country chose
    m.brake = calm ? 0 : FROM + (told.f.country[spins()[page].of] ? T2kRad.country() : 0); m.stop = calm ? 0 : m.brake + (rad("rem") < 1500 ? 6000 : rad("rem"));
    const pre = m.brake > FROM && rad("rem") >= 1500 ? paced(m.at, m.speed, song, m.brake - FROM) : null, FULL = T2kRad.full();
    let plan = calm ? { stop: 0, where: () => song } : null;
    m.t = 0; const ends = () => m.stop + T2kRad.last();
    if (calm) { t = ends(); m.at = song; m.sheds = null; }
    stage.classList.remove("asked"); stage.classList.add("wheeled", "right"); stage.spin = page;
    const lists = stage.querySelector(".lists");
    lists.innerHTML = `<p class="mine" style="height:${stage.querySelector(".head").offsetHeight}px">${spins()[page].every}</p><div class="slab"><ul class="rows" tabindex="0">${spins()[page].list.map((s) => { const n = told.f.step(s), spot = `plek ${num(told.f.nl(s))}`; return `<li><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span><em>${n ? `<i class="${n > 0 ? "up" : "down"}">${plus(n)}</i><small>naar ${spot}</small>` : `<i class="entered">${spot}</i>`}</em></li>`; }).join("")}</ul></div>`;
    lists.style.top = `${stage.querySelector(".head").offsetTop}px`; goesOn(lists.querySelector(".rows"));
    const call = stage.querySelector(".call"); stage.classList.remove("calls");
    call.hidden = true; void stage.offsetWidth; call.innerHTML = `<i class="wijs" aria-hidden="true"></i>${spins()[page].call}`; call.hidden = spins()[page].list.length < 2;      // one song: you've just seen it
    stage.again = () => { d = disc(stage); wheelAt(stage, d, m, t); };
    const step = (now) => {
      if (over()) return;
      const ms = Math.min(50, now - (last ?? now)); last = now; m.t = t += t < m.stop ? ms : ms * pace();      // the slider is about the words: the wheel itself always turns and brakes at the same speed
      if (t >= m.brake) {
        if (!plan) { plan = brakes(m.at, m.speed, song, pre?.way); m.brake = t; m.stop = t + plan.stop; }
        const at = plan.where(t - m.brake); if (ms) m.speed = Math.max(0, (at - m.at) / ms); m.at = at;
      } else if (t >= FROM) { m.speed = pre ? pre.speed(t - FROM) : Math.min(FULL, m.speed + (FULL * ms) / rad("optrek")); m.at += m.speed * ms; }
      wheelAt(stage, d, m, t); m.turns = t >= FROM && t < m.stop;
      if (plays && t >= m.brake + rad("muziek2")) { plays(); plays = null; }
      if (t < ends()) requestAnimationFrame(step);
    };
    wheelAt(stage, d, m, t); requestAnimationFrame(step);
  }
  // On a page where the wheel stopped, all of them (climbers, or whatever it's about) are beside it: a swipe brings them, from the side your finger comes from (.right; a bubble says
  // so, .call), and one to either side takes them away. With a mouse: a click. No other tab from there.
  function listed(stage, on) {
    if (on === stage.matches(".listed")) return;
    stage.classList.toggle("listed", on);
  }
  function sideways(box, stage) {
    const lists = stage.querySelector(".lists"), here = () => box.querySelectorAll(".leaf")[told.at]?.matches(".spin");
    let go = null, swiped = false;                              // the finger that's down: { x, y, t, dx: how far to the side }
    if (!lists) return;
    box.addEventListener("pointerdown", (e) => { swiped = false; go = null; if (!here() || e.pointerType === "mouse") return; e.stopPropagation(); if (stage.matches(".spun:not(.none)")) go = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0 }; });
    box.addEventListener("pointermove", (e) => {
      if (!go || e.pointerId !== go.id) return;
      const dx = e.clientX - go.x, dy = e.clientY - go.y;
      if (!go.dx) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx)) return (go = null);
        swiped = true; stage.classList.add("drags"); go.way = Math.sign(dx); stage.classList.toggle("right", stage.matches(".listed") ? dx > 0 : dx < 0);
      }
      go.dx = dx;
      stage.style.setProperty("--open", Math.max(0, Math.min(1, stage.matches(".listed") ? 1 - Math.abs(dx) / stage.clientWidth : (dx * go.way) / stage.clientWidth)));      // 0: away, 1: there
    });
    const end = (e) => {
      if (!go || e.pointerId !== go.id) return;
      const { dx, t, way } = go, open = stage.matches(".listed"), far = Math.abs(dx) > stage.clientWidth / 5 || (Math.abs(dx) > 24 && Math.abs(dx) / Math.max(1, e.timeStamp - t) > .4);
      go = null;
      if (!dx) return;
      stage.classList.remove("drags"); void lists.offsetWidth; stage.style.removeProperty("--open");
      if (far && (open || dx * way > 0)) listed(stage, !open);
    };
    for (const t of ["pointerup", "pointercancel"]) box.addEventListener(t, end);
    let x = 0, y = 0;                                           // on the list itself too, before the browser takes the finger for scrolling
    lists.addEventListener("touchstart", (e) => { ({ clientX: x, clientY: y } = e.touches[0]); }, { passive: true });
    lists.addEventListener("touchmove", (e) => { const f = e.touches[0]; if (e.cancelable && (go?.dx || Math.abs(f.clientX - x) > Math.abs(f.clientY - y))) e.preventDefault(); }, { passive: false });
    stage.addEventListener("click", (e) => { if (!swiped && stage.matches(".spun:not(.none)") && !e.target.closest(".share") && !(stage.matches(".listed") && e.target.closest(".rows"))) listed(stage, !stage.matches(".listed")); });
    box.addEventListener("keydown", (e) => { if (["ArrowLeft", "ArrowRight"].includes(e.key) && stage.matches(".spun:not(.none)")) listed(stage, e.key === "ArrowLeft"); });
  }
  // The dots are a quick scroller: drag along them (or tap one) and the page follows; nothing plays until you let go.
  let scrub = false;
  function scrubBy(dots, arrive) {
    const to = (e) => {
      const r = dots.getBoundingClientRect(), n = dots.children.length, i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientY - r.top - 10) / (r.height - 20)) * n)));      // 10: its padding
      if (i !== told.at) { told.at = i; $("#leaves").scrollTop = leafAt(i).offsetTop; [...dots.children].forEach((d, j) => d.classList.toggle("on", j === i)); }
    };
    dots.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();                  // no swipe to another tab
      halt(); aim = null; bend(null, 0); scrub = true; dots.setPointerCapture(e.pointerId);
      $("#leaves").classList.add("scrub"); dots.classList.add("held"); $("#leaves").style.scrollSnapType = "none";
      to(e);
    });
    dots.addEventListener("pointermove", (e) => { if (scrub) to(e); });
    for (const t of ["pointerup", "pointercancel"]) dots.addEventListener(t, () => {
      if (!scrub) return;
      scrub = false;
      $("#leaves").scrollTop = leafAt(told.at).offsetTop; $("#leaves").classList.remove("scrub"); dots.classList.remove("held"); $("#leaves").style.scrollSnapType = "";
      arrive(told.at);
    });
  }
  const TRIAL = T2kDev.on;                                       // while we're building: on every page the speed, once more and all over (js/t2kdev.js has the switch)
  // The small switch at the bottom left shows all of that (.dev on the body, glass.css); without it you see Wrapped as it's meant to be. What was
  // set with it on this device stays set.
  const DEV = "t2k-dev", dev = () => TRIAL && localStorage.getItem(DEV) === "1";
  function showDev() { document.body.classList.toggle("dev", dev()); const b = $(".devs"); b?.setAttribute("aria-checked", dev()); }
  let told = {};                                                // the story you're in: its facts, cards (chance picks their songs only once) and where you are
  let lamp = null;                                              // the searchlight that's on
  const land = () => told.cards.find((c) => c.world).world, tour = () => land().top.map((x) => [x.code, x.ink, x.look, x.haste]);      // { top: number five to one, list: the songs of the winner }
  const gave = (c) => telt(c.votes, "stem", "stemmen");
  function shine(leaf, how) {                                    // how: "end" as it ends
    if (how === "end" && lamp?.leaf === leaf) return lamp.end();
    lamp?.stop();
    const name = T2kWorld.name(land().top.at(-1).code), el = leaf.querySelector("strong"); el.textContent = name; el.style.setProperty("--len", Math.max(...name.split(" ").map((x) => x.length), 6));
    leaf.querySelector(".home p span").textContent = gave(land().top.at(-1));
    leaf.classList.remove("pinned"); leaf.querySelector(".rows").scrollTop = 0;
    const canvas = leaf.querySelector("canvas"), spot = leaf.querySelector(".spot"); let on = -1;
    const at = (i, x, y) => {                                   // the bubble at the country the light is on
      if (i !== on) { spot.classList.toggle("on", i >= 0); if (i >= 0) { const c = land().top[i]; spot.style.setProperty("--ink", c.ink); spot.classList.toggle("won", c.won); spot.innerHTML = `<b>${esc(T2kWorld.name(c.code))}</b><small>${gave(c)}</small>`; } on = i; }
      if (i < 0) return;
      const half = spot.offsetWidth / 2 + 12, mid = Math.max(half, Math.min(canvas.clientWidth - half, x));
      spot.style.translate = `${(mid - half + 12).toFixed(1)}px ${Math.max(spot.nextElementSibling.offsetTop + leaf.querySelector(".name").offsetHeight + 28, canvas.offsetTop + y - spot.offsetHeight - 14).toFixed(1)}px`; spot.style.setProperty("--tip", `${(x - mid).toFixed(1)}px`);
    };
    lamp = T2kWorld.search(canvas, { tour: tour(), pace, at, found: () => leaf.classList.add("pinned") }); lamp.leaf = leaf; lamp.ready.then(mark);      // how long it takes is known by then
    if (how === "end" || leaf.matches(".calm")) lamp.end();
  }
  // The colour of each page: black, red or dark red (.t-black, .t-red, .t-wine), never the same twice in a row. Some have their own (TONE); the
  // pages that share the stage aren't in here: the covers are on black, the wheel on dark red (glass.css).
  const TONE = (c) => (c.tried || c.world || c.aged ? "black" : c.missed || c.hall ? "wine" : null), TONES = ["red", "black", "wine"];
  function tones(cards, before) {
    let last = before, k = 0;
    for (const [i, c] of cards.entries()) {
      const next = cards[i + 1] && TONE(cards[i + 1]);
      if (!(c.tone = TONE(c))) { while (TONES[k % 3] === last || TONES[k % 3] === next) k++; c.tone = TONES[k++ % 3]; }
      last = c.tone;
    }
  }
  // The first page asks who you are; which year comes up a bit later. While we're choosing there are a few ways to answer (WAYS).
  const WAYS = { rad: "Rad", plaat: "Plaat", biljet: "Stembiljet", knoppen: "Knoppen" };
  let yearly = false, yearAt = null;                             // the year on a wheel of its own, beside the names (only with the way "rad"); where that one is
  let landing = "rad", asked = "", reelAt = null, disk = null;               // asked: for whom the year is on the screen already; reelAt: where the reel is, counted in names; disk: where the record is drawn, and its speed
  function choose(name) { localStorage.setItem(ME, name); wrapped = null; draw(); T2kRing.sync(); }
  const PULL = 110;                                             // the record: px you drag from one name to the next
  function asks(who) {
    const all = voters(hooks.lists().own), on = (p) => p.name === who?.name, b = (p, more = "") => `<button type="button" data-me="${esc(p.name)}" aria-pressed="${on(p)}"${more}><span>${esc(p.name)}</span></button>`, begin = who ? "" : `<li class="none"><b>Draai...</b></li>`;
    if (landing === "rad") return `<div class="reel drum" role="group" aria-label="Wie ben je?"><ul>${begin}${all.map((p) => `<li>${b(p)}</li>`).join("")}</ul></div>`;
    if (landing === "plaat") return `<div class="reel plate" role="group" aria-label="Wie ben je?"><div class="track" style="--n:${all.length + (who ? 0 : 1)};--pull:${PULL}px">${"<i></i>".repeat(all.length + (who ? 0 : 1))}</div><div class="deck"><ul>${begin}${all.map((p) => `<li>${b(p)}</li>`).join("")}</ul></div></div>`;
    if (landing === "biljet") return `<div class="ballot${asked === who?.name ? " there" : ""}" role="group" aria-label="Wie ben je?"><b>Stembiljet</b><div class="${all.length > 6 ? "two" : ""}">${all.map((p) => b(p).replace("<span>", `<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="11"/><path d="M7 19 16 7 9 23 22 8 13 24 24 14 18 24"/></svg><span>`)).join("")}</div></div>`;
    return picker(who, "Wie ben je?");
  }
  // The lines of a wheel that stands at x (counted in lines), bent as if they lie on something round.
  const drumUp = (items, x, h) => items.forEach((l, k) => { const a = Math.max(-85, Math.min(85, (k - x) * 25)), r = a * Math.PI / 180; l.firstChild.style.transform = `translateY(${(2.35 * h * Math.sin(r) - (k - x) * h).toFixed(1)}px) perspective(600px) rotateX(${(-a).toFixed(1)}deg)`; l.style.opacity = Math.max(0, Math.cos(r) ** 2.2).toFixed(2); });
  function yearWheel(el) {                                      // the year it stops at is the one you get
    const items = [...el.querySelectorAll("li")], now = items.findIndex((l) => l.firstChild.getAttribute("aria-pressed") === "true"), h = items[0].offsetHeight, key = items.map((l) => l.textContent).join(), was = yearAt?.key === key ? yearAt.x : now;
    let touching = false, timer = 0, near = now;
    const show = () => { const x = el.scrollTop / h, i = Math.max(0, Math.min(items.length - 1, Math.round(x))); drumUp(items, x, h); if (i !== near && touching && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6); near = i; items.forEach((l, k) => l.classList.toggle("at", k === i)); yearAt = { key, x }; };
    const stop = () => { if (el.isConnected && !touching && near !== now && Math.abs(el.scrollTop / h - near) < .1) items[near].firstChild.click(); }, later = () => { clearTimeout(timer); timer = setTimeout(stop, 160); };
    el.scrollTo({ top: was * h, behavior: "instant" }); show();
    if (Math.abs(was - now) > .02) el.scrollTo({ top: now * h, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });      // you tapped a year: it turns to it
    el.addEventListener("scroll", () => { show(); later(); }, { passive: true });
    for (const t of ["pointerdown", "touchstart", "touchmove", "touchend", "touchcancel", "wheel"]) el.addEventListener(t, (e) => { e.stopPropagation(); if (t === "touchstart") touching = true; if (t === "touchend" || t === "touchcancel") { touching = t === "touchend" && e.touches.length > 0; later(); } }, { passive: true });
  }
  // The wheel and the record: a list that scrolls and snaps by itself, drawn as something round. The name it stops at is you.
  function reel(el, who) {                                      // (what bends is inside the lines: the browser snaps to where the lines themselves are)
    const drum = el.matches(".drum"), items = [...el.querySelectorAll("li")], off = who ? 0 : 1, last = items.length - 1, now = who ? items.findIndex((l) => l.firstChild.dataset.me === who.name) : 0, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = () => (drum ? items[0].offsetHeight : PULL), at = () => (drum ? el.scrollTop : el.scrollLeft) / step(), to = (i, behavior = "instant") => el.scrollTo({ [drum ? "top" : "left"]: i * step(), behavior });
    let touching = false, timer = 0, near = -1, grooves = [], tall = 0;
    // The names of the record lie along its grooves, each a bit further in than the one before: grooves = [{ r: how far from the middle, a: degrees }].
    const press = () => {
      const R = el.querySelector("ul").offsetWidth / 2, rim = 58, deep = Math.min(30, (el.clientHeight * .84 - 22 - rim) / Math.max(1, last - off)); let a = 0;
      tall = el.clientHeight;
      grooves = items.map((l, k) => {
        const r = R - rim - Math.max(0, k - off) * deep, up = R - r; if (k) a += (138 / r) * 180 / Math.PI;      // 138: px from one name to the next, along the groove
        const box = l.firstChild, name = box.dataset.me ?? box.textContent; box.style.top = `${up - 36}px`;
        box.innerHTML = `<svg viewBox="0 0 130 48" aria-hidden="true"><path id="groove${k}" d="M${65 - r} ${36 + r}a${r} ${r} 0 0 1 ${2 * r} 0"/><text><textPath href="#groove${k}" startOffset="50%">${esc(name)}</textPath></text></svg>`;
        if (box.dataset.me) box.setAttribute("aria-label", name);
        const text = box.querySelector("text"), wide = text.getComputedTextLength() / parseFloat(getComputedStyle(text).fontSize);      // in ems; a long one gets smaller
        text.style.setProperty("--most", `${(Math.min(210, 1.5 * r) / wide).toFixed(1)}px`); text.style.setProperty("--less", `${(125 / wide).toFixed(1)}px`);
        return { r, a, up };
      });
      const from = grooves[off].a; for (const g of grooves) g.a -= from;      // the first name is straight up and in the first groove, also when "Draai..." is before it: so nothing jumps once that's gone
      const lines = grooves.slice(off).map(({ r }) => { const y = r + (deep + 19) / 2; return `transparent ${y - 1}px, rgba(0, 0, 0, .55) ${y}px ${y + 1}px, transparent ${y + 2}px`; }).reverse();      // 19: how high the letters are; as much room above them as below
      el.querySelector("ul").style.setProperty("--lines", `radial-gradient(circle, ${lines.join()})`);
    };
    // The record holds on to a name a little: it turns slowly near one and faster in between, and swings a bit past it before it lies still.
    let swings = false, then = 0;
    const put = () => {
      const x = disk.x + off, u = Math.max(0, Math.min(last, x)), p = grooves[Math.floor(u)], q = grooves[Math.ceil(u)], on = (k) => p[k] + (q[k] - p[k]) * (u % 1), over = (x - u) * 25;      // over: past the first or the last one
      el.querySelector("ul").style.rotate = `${(-on("a") - over).toFixed(2)}deg`; el.style.setProperty("--in", `${on("up").toFixed(1)}px`);      // the needle goes in with them
      items.forEach((l, k) => { l.style.rotate = `${grooves[k].a.toFixed(2)}deg`; l.style.opacity = Math.max(0, 1 - Math.abs(k - x) * .3).toFixed(2); });
    };
    const swing = (now) => {
      if (!el.isConnected) return;
      const x = at() - off, d = x - Math.round(x), aim = x - (.75 * Math.sin(2 * Math.PI * d)) / (2 * Math.PI);
      for (let ms = Math.min(50, now - then); ms > 0; ms -= 4) { const t = Math.min(4, ms) / 1000; disk.v += ((aim - disk.x) * 700 - disk.v * 17) * t; disk.x += disk.v * t; }      // a spring
      then = now;
      if (Math.abs(aim - disk.x) < .001 && Math.abs(disk.v) < .01) { disk = { x: aim, v: 0 }; swings = false; } else requestAnimationFrame(swing);
      put();
    };
    const show = () => {
      const x = at(), i = Math.max(0, Math.min(last, Math.round(x)));
      if (drum) drumUp(items, x, step());
      else {
        if (tall !== el.clientHeight) press();
        if (still || !disk) { disk = { x: x - off, v: 0 }; put(); } else if (!swings) { swings = true; then = performance.now(); requestAnimationFrame(swing); }
      }
      if (i !== near) { if (near >= 0 && touching && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6); items.forEach((l, k) => l.classList.toggle("at", k === i)); near = i; }
      reelAt = x - off;
    };
    const stop = () => {                                        // it stands still, on a name
      if (!el.isConnected || touching) return;
      const name = items[near]?.querySelector("[data-me]")?.dataset.me;
      if (Math.abs(at() - near) < .1 && name && name !== who?.name) choose(name);
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(stop, 160); };
    const was = reelAt; if (was === null) disk = null; to(was === null ? now : was + off); show(); if (!drum && disk) put();
    if (was !== null && who && Math.abs(was - now) > .02) to(now, still ? "instant" : "smooth");      // you tapped a name: it turns to it
    el.addEventListener("scroll", () => { show(); later(); }, { passive: true });
    if (!drum) new ResizeObserver(() => { if (el.isConnected && tall !== el.clientHeight) show(); }).observe(el);
    for (const t of ["pointerdown", "touchstart", "touchmove", "touchend", "wheel"]) el.addEventListener(t, (e) => {      // it's the reel that turns, not the page
      e.stopPropagation(); if (t === "touchstart") touching = true; if (t === "touchend") { touching = e.touches.length > 0; later(); }
      if (t === "wheel" && !drum && !e.deltaX) el.scrollBy({ left: Math.sign(e.deltaY) * PULL, behavior: "smooth" });
    }, { passive: true });
    el.addEventListener("touchcancel", () => { touching = false; later(); }, { passive: true });
  }
  const HORN = `<svg viewBox="0 0 120 120" aria-hidden="true"><path class="box" d="M22 47h17l25-21v68L39 73H22a5 5 0 0 1-5-5V52a5 5 0 0 1 5-5z"/><path style="--i:0" d="M76 47a18 18 0 0 1 0 26"/><path style="--i:1" d="M86 36a34 34 0 0 1 0 48"/><path style="--i:2" d="M96 25a50 50 0 0 1 0 70"/></svg>`;
  function drawStory() {
    const who = me(); if (wrapped && !(who && facts(who).wraps.includes(wrapped))) wrapped = null;      // someone else, or another list, without that year
    const f = who && facts(who, wrapped), on = T2kEmbed.on() || T2kLink.linked();
    const other = who ? facts(who).wraps.filter((y) => y !== f.year).reverse() : [], latest = hooks.lists().own.years.at(-1);      // the latest first
    const skipped = who && !f.fresh.length, go = (y) => (y === latest ? "" : y);
    if (!T2kEmbed.on()) T2kEmbed.stop();                        // Spotify was linked just now
    const cal = on ? 2 : 1;                                     // where the calendar is: the page about the sound comes before it, if there's any
    if (told.f !== f) told = { f, cards: f && !skipped ? pages(f) : [], at: 0, seen: new Set(told.seen?.has(told.cal) ? [...Array(cal)].map((_, i) => i + 1) : []) }; told.cal = cal;      // seen: the pages you've been at, without animations from then on
    const pair = (T2kLink.linked() || T2kLink.came()) && !told.plain && told.cards[0]?.wall && told.cards[1]?.sift, list = told.cards.filter((c) => (pair ? !c.flat && !c.sift : c.wall || !staged(c))).map((c) => (pair && c.wall ? { ...c, hear: told.cards[1].song || c.hear } : c)), acts = pair ? list.filter(staged) : [];
    noRepeats(list, pair); tones(list.slice(acts.length), acts.some((c) => c.spin) ? "wine" : "black");
    told.kinds = ["begin", ...(on ? ["geluid"] : []), "kalender", ...(skipped ? ["niet gestemd"] : list.map((c) => kindOf(c, pair)))];
    const big = (t, unit) => `<h2 style="--len:${Math.max(String(t).replace(/&[^;]+;/g, "x").length, 3)}"><span class="fit">${t}</span>${unit ? ` <small>${unit}</small>` : ""}</h2>`;
    const all = who ? [...new Set([latest, f.year, ...other])].sort((a, b) => b - a) : [];
    const there = who && asked === who.name ? " there" : ""; asked = who?.name || "";      // it's there already: no coming up again
    const again = $(".leaf.cover.in") ? " in" : "";             // the cover is on screen already: it doesn't slide in once more
    const twin = yearly && landing === "rad", turns = twin && all.length > 1 ? `<div class="drum spinner${there}" role="group" aria-label="Welke Wrapped wil je zien?"><ul>${all.map((y) => `<li><button type="button" data-wrapped="${go(y)}" aria-pressed="${y === f.year}"><span>${y}</span></button></li>`).join("")}</ul></div>` : "";
    const editions = twin ? "" : all.length < 2 ? `<div class="edition"></div>` : `<div class="edition${there}"><p>Welke Wrapped wil je zien?</p><details><summary>${f.year}</summary><div role="group" aria-label="Welk jaar?">${all.map((y) => `<button type="button" class="hit chip${y === f.year ? " on" : ""}" data-wrapped="${go(y)}" aria-pressed="${y === f.year}">${y}</button>`).join("")}</div></details></div>`;      // the latest first
    const trying = !TRIAL ? "" : `<details class="trying"><summary>Kies de landing</summary><div>${Object.entries(WAYS).map(([k, t]) => `<button type="button" class="hit chip${k === landing ? " on" : ""}" data-way="${k}" aria-pressed="${k === landing}">${t}</button>`).join("")}</div>${landing === "rad" ? `<div><button type="button" class="hit chip${yearly ? " on" : ""}" data-yearly aria-pressed="${yearly}">Rad voor het jaar</button></div>` : ""}<div><button type="button" class="hit chip" data-copy>Kopieer alles</button></div></details>`;
    const cover = `<section class="leaf cover${again}"><div><p class="query">Wie ben je?</p>${twin ? `<div class="twin">${asks(who)}${turns}</div>` : asks(who)}${editions}${!on ? `<div class="link${there}"${who ? "" : " hidden"}><button type="button" class="small" id="joinSp">Koppel Spotify</button></div>` : ""}${trying}</div>${who ? `<i class="swipe" aria-hidden="true"></i>` : ""}${T2kApp.html()}</section>`;
    const loud = `<section class="leaf loud t-wine"><div><i class="horn">${HORN}</i><p class="query">Zet je geluid aan</p><label class="switch"><span>Muziek speelt mee</span><input type="checkbox" role="switch" id="along"${sound() ? " checked" : ""}></label></div></section>`;      // only when there's something to hear
    const years = `<div class="end whens">${other.map((y) => `<button type="button" class="small" data-wrapped="${go(y)}">${y}</button>`).join("")}</div>`;
    const skip = `<section class="leaf skip"><div><h3>Maar jij hebt helaas niet gestemd...</h3><h3>Volgend jaar beter?</h3>${other.length ? `<p>Zie hier je Wrapped van andere jaren</p>${years}` : ""}</div></section>`;      // instead of all the cards
    const tune = (s) => s ? `<i class="tune" data-tune="${s.id}" hidden></i>` : "";      // the song that plays along; nothing to see
    const fallen = ({ quiet, song: s }) => `<section class="leaf tried" data-cover="${s.id}"><div><p class="name"><span lang="en">you tried so hard...</span><button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding">${SHARE}</button></p>
      <h3 style="--len:${Math.max(...s.t.split(/\s+/).map((w) => w.length))};--most:${s.t.length > 28 ? 9 : s.t.length > 16 ? 10.5 : 14}vw">${esc(s.t)}</h3><p class="by">${esc(s.a)}</p><div class="graph" role="img" aria-label="${esc(laps(f, s))}"></div><p class="name"><span lang="en">it didn't even matter...</span></p><p class="say">Ondanks jouw stem viel deze topper dit jaar uit de lijst</p></div>${tune(quiet ? null : s)}</section>`;
    const missed = ({ quiet, list, song: s }) => {
      const t = missing(list); let n = 0;
      return `<section class="leaf missed" style="--words:${t.words}ms;--names:${t.names}ms;--next:${NEXT}ms;--stamp:${STAMP}ms;--first:${IN}ms"><div><p class="name"><span>${list.length > 1 ? "Deze stemmen haalden" : "Deze stem haalde"} de lijst niet...</span><button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding">${SHARE}</button></p>
      <ul class="beams">${list.map(([x, w], i) => `<li style="--i:${i}"><div class="beam" data-own="${x.id}"><span><b>${esc(x.t)}</b><small>${esc(x.a)}</small></span></div><div class="stamps${w.length > 2 ? " many" : ""}">${w.map((p) => `<em style="--j:${n};--tilt:${TILT[n++ % TILT.length]}deg">${esc(p.name)}</em>`).join("")}</div></li>`).join("")}</ul>
      <p class="name also">Maar je vrienden stemden wel mee!</p></div>${tune(quiet ? null : s)}</section>`;
    };
    const globe = () => {
      return `<section class="leaf world"><canvas aria-hidden="true"></canvas><aside class="spot" aria-live="polite"></aside><div><p class="name"><span>Welk land is jouw favoriet?</span></p><div class="home" aria-live="polite"><strong></strong><p style="--ink:${land().top.at(-1).ink}"><span></span></p></div>${slab(land().list)}</div></section>`;
    };
    const age = ({ title, value, unit, list, quiet, song: s }) => {
      const { old, young } = ages(f, 600), vote = (x, at) => `<i class="ball ${at}" data-own="${x.id}"></i><span class="year ${at}">${tens(x.y)}</span><p class="vote ${at}"><b>${esc(x.t)}</b><small>${esc(x.a)}</small></p>`;
      return `<section class="leaf aged"><div><p class="name"><span>${title}</span><button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding">${SHARE}</button></p>
      <div class="ages"><svg aria-hidden="true"></svg><div class="tens"></div>${vote(young, "young")}${vote(old, "old")}<div class="tells"><div class="first"><small>${f.age}</small><h2>${value} <small>${unit}</small></h2></div><div class="best"><p class="say">${said(f, f.fav[0])}</p>${slab(list)}</div></div></div></div>${tune(quiet ? null : s)}</section>`;
    };
    const slab = (list, all, s) => `<div class="slab"><ul class="rows${all ? " all" : ""}"${all ? "" : ' tabindex="0"'}>${list.map(([x, r]) => `<li><div class="srow${x === s ? " on" : ""}" data-own="${x.id}"><span><b>${esc(x.t)}</b> <small>${esc(x.a)}</small></span>${r ? `<em>${r}</em>` : ""}</div></li>`).join("")}</ul></div>`;
    const leaf = ({ title, value, unit, text, list, all, sum, art, quiet, plays, crew, song: s }) => `<section class="leaf${crew ? " crewed" : ""}"${s || art ? ` data-cover="${(s || art).id}"` : ""}><div><p class="name"><span>${title}</span>${sum ? "" : `<button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding">${SHARE}</button>`}</p>${crew ? T2kCrew.html(crew.all, crew.to) : ""}${big(value, unit)}${text ? `<p class="say">${text}</p>` : ""}${sum ? `<div class="slab"><ul class="rows sum" tabindex="0">${sum.map(([k, v]) => `<li><span>${k}</span><em>${v}</em></li>`).join("")}</ul></div><div class="end"><button type="button" class="do" data-share>${SHARE}Delen</button><button type="button" class="small" data-again>Opnieuw</button>${other.length ? `<label class="small jaren"><select data-other aria-label="Je Wrapped van een ander jaar"><option value="-" selected disabled hidden>Ander jaar</option>${other.map((y) => `<option value="${go(y)}">${y}</option>`).join("")}</select></label>` : ""}</div>` : ""}${sum || plays ? `<p class="plays" aria-live="off"><i><u></u><u></u><u></u></i><span></span></p>` : ""}${list ? slab(list, all, s) : ""}</div>${tune(quiet ? null : s)}</section>`;
    document.body.classList.toggle("dress", Boolean(on));      // (for glass.css. Asking there with body:has(...) made the browser go through all 2,000 rows again whenever anything on the page was added)
    $("#extra").innerHTML = `<div class="story${on ? " dressed" : ""}" id="leaves" tabindex="0" aria-label="Wrapped, veeg omhoog voor de volgende pagina">${cover}${who && on ? loud : ""}${who ? calendar(f.year) : ""}${skipped ? skip : ""}${pair ? walled(acts, tune) : ""}${list.slice(acts.length).map((c) => (c.tried ? fallen(c) : c.missed ? missed(c) : c.aged ? age(c) : c.world ? globe() : c.hall ? T2kHall.page(c.hall, (told.hung ||= new Set()), `<button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding">${SHARE}</button>`, TRIAL) : leaf(c)).replace('class="leaf', `class="leaf t-${c.tone}`)).join("")}</div>${who ? `<div class="dotsv" aria-hidden="true">${"<i></i>".repeat(told.kinds.length)}</div>` : ""}${who ? `<i class="swipe goon" aria-hidden="true"></i><i class="fills" aria-hidden="true"><b></b></i>` : ""}${TRIAL && who ? `<b class="nr" aria-hidden="true"></b><div class="waits" role="group" aria-label="Autoplay van deze slide"><label><input type="checkbox">Autoplay</label><input type="range" min="0.5" max="15" step="0.5" aria-label="Autoplay in seconden"><b></b><button type="button" data-lock aria-label="Slide op slot"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5"/></svg></button><button type="button" class="alles" data-copy aria-label="Kopieer alle instellingen" title="Kopieer alle instellingen"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11.5" height="11.5" rx="2.5"/><path d="M5.500 15H5a1.500 1.500 0 0 1-1.500-1.500V5A1.500 1.500 0 0 1 5 3.500h8.500A1.500 1.500 0 0 1 15 5v.5"/></svg></button></div>` : ""}${TRIAL && pair ? T2kRad.html() : ""}${TRIAL && who ? `<div class="tempo" role="group" aria-label="Snelheid van de animaties"><button type="button" data-scale="page">Slide <b></b></button><button type="button" data-scale="all">Alles <b></b></button><input type="range" min="1" max="10" step="0.1" aria-label="Snelheid"></div><button type="button" class="reset replay" data-replay aria-label="Speel deze pagina opnieuw af" title="Speel deze pagina opnieuw af"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg></button><button type="button" class="reset" data-again aria-label="Terug naar het begin" title="Terug naar het begin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2.3 6.2M4 5.5V11h5.5"/></svg></button>` : ""}`;
    if (TRIAL) $("#extra").insertAdjacentHTML("beforeend", `<button type="button" class="devs" role="switch" aria-label="Dev-modus" title="Dev-modus"><i></i></button>`);
    showDev();
    for (const el of document.querySelectorAll(".tempo, .waits")) el.addEventListener("pointerdown", (e) => e.stopPropagation());      // no swipe to another tab
    halt(); aim = bent = null; held = false;
    seen?.disconnect();
    const leaves = [...document.querySelectorAll(".leaf")], dots = [...document.querySelectorAll(".dotsv i")];
    let here = null, since = 0;                                 // the page you're at, and from when
    const stage = $(".stage"), gallery = $(".leaf.hall");
    if (gallery) T2kHall.start(gallery, { prizes: told.cards.find((c) => c.hall).hall, open: told.hung, sound, song: (s) => T2kEmbed.on() && T2kEmbed.card(s, sound, true), dress: (l) => dress(l), lists: (l) => l.querySelectorAll(".rows").forEach(goesOn) });
    const calm = (i) => {
      const l = leaves[i]; l.classList.add("calm");
      if (l.matches(".intro")) place(l, END); else if (l.matches(".mosaic")) { stage.classList.add("calm"); if (l.up && stage.querySelector(".wall button")) sifted(stage); }
      else if (l.matches(".tried")) graphs(l, 1e6); else if (l.matches(".aged, .crewed")) drawn(l)(l, 1e6); else if (l.matches(".world")) shine(l, "end");
    };      // as it ends, also while it slides in
    // A page you left before it had shown everything starts all over when you come back; only what you saw to its end stands still from then on.
    const played = (l) => (l.matches(".cover") ? performance.now() - since > 1000 : l.matches(".spin") ? stage.matches(".calls") : shown(l));
    const rewind = (l) => {
      l.classList.remove("calm", "pinned");
      if (l.matches(".intro")) { intro = null; place(l, 0); } else if (l.matches(RUNS)) { falling = null; drawn(l)(l, 0); }
    };
    told.over = () => here !== null && (told.seen.has(here) || played(leaves[here]));
    const arrive = (i) => {
      if (here === i) return;
      if (here !== null) { if (played(leaves[here])) { told.seen.add(here); calm(here); } else if (!told.seen.has(here)) rewind(leaves[here]); }
      const first = here === null, onward = !first && here < i;
      here = told.at = i; since = performance.now(); mark(); free = 0; rest(); auto = first || onward;
      document.body.classList.toggle("bare", i > 0 && i < leaves.length - 1);      // no tabs in between (glass.css)
      if ($(".nr")) $(".nr").textContent = nrOf(told.kinds[i]);
      const leaf = leaves[i], cal = leaf.matches(".intro");
      for (const l of leaves.slice(i, i + 3)) dress(l);         // this one and the two to come
      falling = null; if (leaf.matches(RUNS)) falls(leaf);
      if (gallery) { if (leaf === gallery) gallery.hall.arrive(); else gallery.hall.close(); }
      if (leaf.matches(".world")) { if (lamp?.leaf !== leaf) shine(leaf); } else if (lamp && !lamp.done) { lamp.stop(); lamp = null; }
      intro = null; if (cal) roll(leaf);
      sifting = null; if (stage) listed(stage, false);
      if (leaf.matches(".mosaic")) mosaic(leaf, stage, told.seen.has(i));
      else if (leaf.matches(".spin")) { stage.nextElementSibling.classList.add("calm"); stage.classList.add("calm"); wheel(leaf, stage, spun(leaf)); }
      else if (cal && stage) covers();
      const turning = leaf.matches(".spin"); $(".afstel")?.here?.(turning);
      T2kEmbed.mix(turning ? { rise: rad("op") / 1000, out: rad("uit"), loud: rad("volume") / 100 } : {});
      if (turning) { hear(null); T2kEmbed.ready(heardAt(leaf)); } else play();
    };
    // The song of a page with the wheel, and what puts it on: at once, the moment is up to js/t2krad.js.
    const heardAt = (leaf) => { const el = leaf.querySelector("[data-tune]"); return el && song(el.dataset.tune); };
    const spun = (leaf) => () => { T2kEmbed.mix({ rise: rad("op") / 1000, out: rad("uit"), loud: rad("volume") / 100 }); hear(heardAt(leaf), leaf, true); };
    // The panel plays the page once more, as you'd get it: with the song and the turning of the page before it.
    const once = async () => {
      const i = here, leaf = leaves[i], before = leaves[i - 1], gone = () => here !== i || !leaf.isConnected;
      if (!leaf.matches(".spin") || !stage.querySelector(".wall button")) return;
      told.seen.delete(i); listed(stage, false); stage.classList.remove("spun", "calls");
      const first = heardAt(before); if (first) hear(first, before, true);
      if (before.matches(".mosaic")) { sifting = null; stage.classList.remove("wheeled"); stage.wheel = null; sifted(stage); }
      else { before.classList.add("calm"); wheel(before, stage, null); }
      const mine = (told.once = {}); await wait(1200);
      if (gone() || told.once !== mine) return;
      leaf.classList.remove("calm"); wheel(leaf, stage, spun(leaf));
    };
    if ($(".afstel")) T2kRad.wire($(".afstel"), { now: () => (stage?.wheel ? stage.wheel : null), play: once, copy: copyAll });
    told.arrive = arrive; told.play = () => play();
    // You do nothing for a while and the page has nothing more to show: a sign that there's more. The wheel gives a little hop, elsewhere
    // the arrow of the cover comes up. The pages go on by themselves once their animation is over (waitOf()), unless you went back to them; a bar
    // fills up meanwhile (.fills). Touch the page, or look at another cover, and it starts again after QUIET.
    let idle = 0, auto = false, from = 0, free = 0;              // from: since when the bar fills; free: not before then
    const urge = (on) => { const w = on && leaves[here].matches(".spin") && !matchMedia("(prefers-reduced-motion: reduce)").matches; stage?.classList.toggle("bounces", Boolean(w)); $(".goon")?.classList.toggle("on", on && !w); };
    const fill = (ms) => { const el = $(".fills"); from = ms ? performance.now() : 0; el?.style.setProperty("--for", `${ms}ms`); el?.classList.toggle("on", ms > 0); };
    const by = () => (auto && here > 0 && leaves[here + 1] ? Math.max(0, 1000 * waitOf(told.kinds?.[here])) : 0);
    const rest = () => { idle = 0; urge(false); if (from) fill(0); }, touched = () => { free = performance.now() + QUIET; rest(); };
    const shown = (l) => (l.matches(".cover") ? false : l.matches(".intro") ? Boolean(l.done) : l.matches(".mosaic") ? stage.matches(".asked") && Boolean(stage.querySelector(".wall").answer) && !stage.querySelector(".showing") : l.matches(".spin") ? stage.matches(".calls:not(.listed)") : l.matches(RUNS) ? Boolean(l.done) : l.matches(".world") ? Boolean(lamp?.done) : l.matches(".missed") ? performance.now() - since > missing(told.f.nearly.slice(0, BARS)).all / pace() : l.matches(".hall") ? l.hall.done() : performance.now() - since > 1200 / pace());
    clearInterval(waiting);
    waiting = setInterval(() => {
      if (!leaves[0].isConnected) return clearInterval(waiting);
      const el = here !== null && leaves[here].querySelector(".plays");      // a bubble with what plays; on a page with a song of its own only that one
      if (el) {
        const now = sound() && T2kEmbed.on() ? T2kEmbed.song() : null, its = leaves[here].querySelector("[data-tune]"), s = now && (!its || String(now.id) === its.dataset.tune) ? now : null;
        if (el.song !== s) { el.song = s; el.classList.toggle("on", Boolean(s)); if (s) el.querySelector("span").innerHTML = `<b>${esc(s.t)}</b> ${esc(s.a)}`; }
      }
      const ten = here !== null && leaves[here].done && leaves[here].querySelector(".ages");
      if (ten && !ten.picked && !document.hidden && !sliding && (ten.signs || 0) < 4 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const now = performance.now(); ten.sign ??= now + 700; if (now >= ten.sign) { ten.signs = (ten.signs || 0) + 1; ten.sign = now + BECKON; beckon(ten); }
      }
      if (here === null || !leaves[here + 1]) return;
      if (document.hidden || sliding || held || scrub || (T2kRad.busy() && dev() && leaves[here].matches(".spin")) || document.querySelector("dialog[open], .settings[open]") || !(shown(leaves[here]) || (leaves[here].closest(".pair") && performance.now() - since > 2e4))) return rest();      // 20 s: Spotify gave no covers, so nothing comes
      const ms = by(), now = performance.now();
      if (ms) {
        if (now < free) return;
        if (!from) fill(ms); else if (now - from >= ms) { auto = false; rest(); drove = now; settle(here + 1, { w: CALM }); }
        return;
      }
      idle += 100;
      if (idle === URGE) urge(true);
    }, 100);
    for (const t of ["pointerdown", "pointerup", "touchmove", "touchend", "wheel", "keydown", "looked"]) $("#leaves").addEventListener(t, touched, { capture: true, passive: true });
    $("#leaves").addEventListener("pointermove", () => { if (!by()) rest(); }, { capture: true, passive: true });
    $(".waits")?.addEventListener("input", () => { const [on, range] = document.querySelectorAll(".waits input"); localStorage.setItem(WAITS, JSON.stringify({ ...waits(), [told.kinds[here]]: Number(range.value) * (on.checked ? 1 : -1) })); mark(); rest(); auto = true; free = performance.now() + 500; });
    const hear = (s, el, soon) => (T2kEmbed.on() ? T2kEmbed.card(s, sound, soon) : T2kLink.along(sound() ? s : null, el));
    const play = () => {
      const leaf = leaves[here], tune = leaf.querySelector("[data-tune]"), cal = leaf.matches(".intro");
      if (cal || leaf.matches(".loud")) hear(opening(), document.body); else      // it starts with the page about the sound: then you hear whether it's on
        hear(tune && song(tune.dataset.tune), tune);
    };
    seen = new IntersectionObserver((es) => {
      for (const e of es) {
        const i = leaves.indexOf(e.target);
        e.target.classList.toggle("in", e.isIntersecting);
        if (!scrub) dots[i]?.classList.toggle("on", e.isIntersecting);
        if (!e.isIntersecting) continue;
        if (!scrub) arrive(i);
      }
    }, { root: $("#leaves"), threshold: 0.6 });
    T2kEmbed.ahead(who && !skipped ? leaves.flatMap((l) => {      // the songs of this Wrapped in the order you'll hear them (js/t2kembed.js)
      const t = l.querySelector("[data-tune]"), its = t && song(t.dataset.tune);
      if (l === gallery) return told.cards.find((c) => c.hall).hall.map((p) => !p.quiet && p.song);
      return l.matches(".intro") ? [opening()] : [its];
    }).filter(Boolean) : []);
    if (dots.length) scrubBy($(".dotsv"), arrive);
    if ($(".reel")) reel($(".reel"), who);
    if ($(".spinner")) yearWheel($(".spinner"));
    if ($(".intro")) place($(".intro"), 0);
    for (const i of told.seen) if (leaves[i]) { calm(i); if (leaves[i].matches(".mosaic")) popUp(leaves[i]); }
    if (told.at) $("#leaves").scrollTop = told.at * $("#leaves").clientHeight;      // back from a song: the card you were at
    leaves.forEach((l) => seen.observe(l));
    T2kLink.drawn();
    for (const by of [turnByTouch, turnByWheel, turnByKey]) by($("#leaves"));
    if (stage) sideways($("#leaves"), stage);
    for (const r of document.querySelectorAll(".leaf .rows")) goesOn(r);
    if ($(".ages")) choosing($(".ages"));
  }

  // The cover of the album behind the lower part of a card, once it has arrived.
  async function dress(leaf) {
    for (const b of leaf.querySelectorAll(".beam:not(.has)")) {  // the covers in the bars of .missed
      b.classList.add("has");
      T2kLink.sleeve(song(b.dataset.own)).then(async (url) => {
        b.classList.toggle("none", !url);                      // no cover: the words take its place
        if (!url) return b.classList.remove("has");
        const img = new Image(); img.crossOrigin = "anonymous"; img.alt = ""; img.src = url;
        await img.decode(); b.prepend(img);
      }).catch(() => {});
    }
    for (const b of leaf.querySelectorAll(".ball:not(.has)")) {  // the oldest and the newest vote of .aged
      b.classList.add("has");
      T2kLink.sleeve(song(b.dataset.own)).then(async (url) => { if (!url) return b.classList.remove("has"); const img = new Image(); img.crossOrigin = "anonymous"; img.alt = ""; img.src = url; await img.decode(); b.replaceChildren(img); }).catch(() => {});
    }
    if (!leaf.dataset.cover || leaf.dataset.dress) return;
    leaf.dataset.dress = "1";
    const url = await T2kLink.sleeve(song(leaf.dataset.cover));
    if (!url) { delete leaf.dataset.dress; return; }
    const img = new Image();
    img.crossOrigin = "anonymous";                              // so that it may go in the image you share
    img.alt = ""; img.src = url;
    try { await img.decode(); } catch { return; }
    if (!leaf.isConnected) return;
    const box = document.createElement("i");
    box.className = "sleeve";
    box.append(img);
    leaf.prepend(box);
  }

  // ---------------------------------------------------------------- a card as an image (1080 × 1920), for WhatsApp
  // Drawn from what's on the card, without the buttons. A list: its first five. KEEP IN STEP with .sleeve in glass.css.
  const VEIL = [[.16, 0], [.27, .1], [.42, .38], [.6, .76], [.78, 1]], DARK = [[0, .3], [.35, .4], [.55, .6], [.74, .84], [.88, .96], [1, 1]];
  async function picture(leaf) {
    const W = 412, H = 732.44, L = 26, R = W - L, c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = 1080; c.height = 1920; g.scale(1080 / W, 1080 / W);
    const css = getComputedStyle(leaf), clear = css.backgroundColor === "rgba(0, 0, 0, 0)", ink = css.color, white = ink === "rgb(10, 10, 11)";
    const tones = (grad, list, rgb) => { for (const [at, a] of list) grad.addColorStop(at, `rgba(${rgb}, ${a})`); return grad; };
    g.fillStyle = clear ? "#0a0a0b" : css.backgroundColor; g.fillRect(0, 0, W, H);
    const img = leaf.querySelector(".sleeve img");
    if (img) {
      const o = document.createElement("canvas"), h = H * .84, side = Math.max(W, h), x = o.getContext("2d");
      o.width = W * 3; o.height = h * 3; x.scale(3, 3);
      x.drawImage(img, (W - side) / 2, (h - side) / 2 + h * .16, side, side);
      x.fillStyle = tones(x.createLinearGradient(0, 0, 0, h), DARK, "6, 6, 7"); x.fillRect(0, 0, W, h);
      x.globalCompositeOperation = "destination-in";
      x.fillStyle = tones(x.createLinearGradient(0, 0, 0, h), VEIL, "0, 0, 0"); x.fillRect(0, 0, W, h);
      g.drawImage(o, 0, H - h, W, h);
    }
    const FACE = getComputedStyle(document.body).fontFamily, font = (size, weight) => (g.font = `${weight} ${size}px ${FACE}`), wide = (t) => g.measureText(t).width;
    const put = (t, x, y, align = "left", color = ink) => { g.textAlign = align; g.fillStyle = color; g.fillText(t, x, y); };
    const clip = (t, w) => { if (wide(t) <= w) return t; while (t && wide(t + "…") > w) t = t.slice(0, -1); return t.trimEnd() + "…"; };
    const wrap = (t, w) => t.split(/\s+/).reduce((l, word) => { const s = l.length ? `${l.at(-1)} ${word}` : word; l.length && wide(s) <= w ? (l[l.length - 1] = s) : l.push(word); return l; }, []);
    const glass = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = white ? "#fff" : "rgba(14, 14, 16, .5)"; g.fill(); g.lineWidth = 1; g.strokeStyle = white ? "rgba(0, 0, 0, .14)" : "rgba(255, 255, 255, .24)"; g.stroke(); };
    const text = (sel, from = leaf) => from.querySelector(sel)?.textContent.trim() || "";
    if (leaf.matches(".spun")) {
      const d = disc(leaf), win = d.wins[leaf.spin], n = d.list.length, { R: far, D, y, S } = ring(W, H, n), at = (i) => ((i - win) / n) * 2 * Math.PI, jump = text(".duel strong");
      leaf.again();                                             // disc() started it over
      for (const i of [...d.list.keys()].filter((i) => i !== win).concat(win)) {
        const img = d.list[i].el.firstChild, size = i === win ? S : D, r = far - size / 2;
        if (Math.cos(at(i)) < 0 || !img.src) continue;
        g.save(); g.translate(W / 2 + r * Math.sin(at(i)), y - r * Math.cos(at(i))); g.rotate(Math.atan2(Math.sin(at(i)), Math.cos(at(i)))); g.globalAlpha = i === win ? 1 : .38;
        g.beginPath(); for (const [u, v] of piece(1, far, size, n, Number(i === win))) g.lineTo((u - .5) * size, (v - .5) * size); g.clip();
        g.drawImage(img, -size / 2, -size / 2, size, size); g.restore();
      }
      const dark = far - .04 * D, core = Math.max(0, far - D) / dark, round = (x, list, rgb) => { x.fillStyle = tones(x.createRadialGradient(W / 2, y, 0, W / 2, y, dark), list, rgb); x.fillRect(0, 0, W, H); };
      if ("filter" in g) for (const [blur, to] of [[3.5, 1], [10, .85]]) {      // out of focus towards its middle, as on the page
        const o = document.createElement("canvas"), x = o.getContext("2d");
        o.width = c.width; o.height = c.height; x.filter = `blur(${blur * c.width / W}px) saturate(1.4)`; x.drawImage(c, 0, 0);
        x.filter = "none"; x.scale(c.width / W, c.width / W); x.globalCompositeOperation = "destination-in";
        round(x, [[0, 1], [mid(core, 1, to * .15), 1], [mid(core, 1, to), 0], [1, 0]], "0, 0, 0"); g.drawImage(o, 0, 0, W, H);
      }
      round(g, [[0, .96], [core, .9], [mid(core, 1, .5), .26], [1, 0]], css.backgroundColor.match(/\d+/g).slice(0, 3).join(", "));
      const spin = spins()[leaf.spin], color = getComputedStyle(leaf.querySelector(".duel strong")).color;
      font(24, 700); put(spin.mine, L, 54);
      const big = font(120, 800) && Math.min(120, (120 * (R - L)) / wide(jump));
      font(big, 800); put(jump, L - 4, 80 + big * .8, "left", color);
      font(26, 700); put(spin.spot, L, 118 + big * .8);
      font(30, 800); const name = wrap(text(".duel strong ~ b"), R - L).slice(0, 2); name.forEach((l, i) => put(clip(l, R - L), L, 164 + big * .8 + i * 34));
      font(21, 500); put(clip(text(".duel strong ~ span"), R - L), L, 192 + big * .8 + (name.length - 1) * 34);
      font(14, 600); g.globalAlpha = .75; put(clip(`${told.f.who.name} · ${hooks.lists().own.name}`, R - L), L, H - 16);
      return c;
    }
    if (leaf.matches(".stage")) {
      const asked = leaf.matches(".asked");
      const said = asked ? ["Maar wie heeft", "de lijst gehaald?"] : [text(".total"), ...text(".yours").split(/(?<=\?)\s*/)];
      font(25, 800); said.forEach((l, i) => put(l, L, 48 + i * 32));
      const all = [...leaf.querySelectorAll(".wall img")], top = 34 + said.length * 32, room = H - (asked ? 104 : 44) - top, t = tiled(all.length, R - L + 12, room, 4), rows = Math.ceil(all.length / t.cols), y0 = top + (room - rows * (t.size + 4) + 4) / 2;
      all.forEach((img, i) => {
        const row = Math.floor(i / t.cols), n = Math.min(t.cols, all.length - row * t.cols);      // the last row in the middle too
        g.drawImage(img, (W - n * (t.size + 4) + 4) / 2 + (i % t.cols) * (t.size + 4), y0 + row * (t.size + 4), t.size, t.size);
        if (asked && !told.f.nl(song(img.parentNode.dataset.vote))) { g.fillStyle = `rgba(0, 0, 0, ${LOST})`; g.fillRect((W - n * (t.size + 4) + 4) / 2 + (i % t.cols) * (t.size + 4), y0 + row * (t.size + 4), t.size, t.size); }
      });
      if (asked) { const [a, b] = answer(told.f); font(24, 800); put(a, L, H - 66); font(15, 600); put(b, L, H - 44); }
      font(14, 600); g.globalAlpha = .75; put(clip(`${told.f.who.name} · ${hooks.lists().own.name}`, R - L), L, H - 16);
      return c;
    }
    if (leaf.matches(".aged")) {                                // KEEP IN STEP with grows() and .ages in glass.css
      const top = 74, h = H - top - 48, d = ages(told.f, h), x0 = L + d.X - 4, C = L + 98, [b0, b1] = bandOf(d, leaf.querySelector(".ages").now ?? d.decade), ten = leaf.querySelector(".ages").now ?? d.decade, red = getComputedStyle(document.documentElement).getPropertyValue("--red") || "#d9151b", ROW = 40;
      font(26, 800); put(text(".name span"), L, 48);
      g.save(); g.translate(x0 - d.X, top); g.strokeStyle = "rgba(255, 255, 255, .32)"; g.lineWidth = 2; g.beginPath(); g.moveTo(d.X, BALL); g.lineTo(d.X, h - BALL); g.stroke();
      g.fillStyle = "rgba(255, 255, 255, .13)"; g.beginPath(); g.roundRect(d.X - 32, b0, 64, b1 - b0, 16); g.fill();
      for (const o of d.dots) { g.fillStyle = tenOf(o.s.y) === ten ? "#fff" : "rgba(255, 255, 255, .42)"; g.beginPath(); g.arc(o.x, o.y, 3.6, 0, 7); g.fill(); }
      for (const [q, y] of [["young", BALL], ["old", h - BALL]]) { const img = leaf.querySelector(`.ball.${q} img`); g.save(); g.beginPath(); g.arc(d.X, y, img ? BALL : 9, 0, 7); if (img) { g.clip(); g.drawImage(img, d.X - BALL, y - BALL, 2 * BALL, 2 * BALL); } else { g.fillStyle = "#fff"; g.fill(); } g.restore(); }
      for (const x of d.decades) { g.fillStyle = "rgba(255, 255, 255, .22)"; g.fillRect(d.X - 26, x.at - 1, 16, 2); if (x.name) { font(13, x.d === ten ? 800 : 500); g.globalAlpha = x.d === ten ? 1 : .6; put(`${tens(x.d)}s`, d.X - 32, x.at + 4.5, "right"); g.globalAlpha = 1; } }
      g.fillStyle = red; g.fillRect(d.X - 24, d.y(told.f.age) - 1.5, 49, 3); g.beginPath(); g.arc(d.X, d.y(told.f.age), 6, 0, 7); g.fill();
      for (const [q, y] of [["young", BALL], ["old", h - BALL]]) { font(16, 800); put(text(`.year.${q}`), d.X - 32, y + 6, "right"); }
      g.restore();
      for (const [q, y] of [["young", top + BALL], ["old", top + h - BALL]]) { font(16, 700); put(clip(text(`.vote.${q} b`), R - C), C, y - 1); font(14, 500); put(clip(text(`.vote.${q} small`), R - C), C, y + 17); }
      const all = [...leaf.querySelectorAll(".rows li.mine")], rows = all.slice(0, 4), rest = all.length - rows.length, E = R - 28;      // E: where the list ends
      const tall = 20 + 92 + 18 + 30 + 10 + rows.length * ROW + (rest ? 28 : 0);
      let y = top + Math.max(66, Math.min(66 + (h - 132 - tall) * .3, d.y(told.f.age) - 70));
      font(17, 700); put(text(".first small"), C, y + 14); const [n, u] = text(".first h2").split(" "); font(96, 800); put(n, C - 4, y + 96, "left", red); const nw = wide(n); font(40, 800); put(u, C + nw + 6, y + 96, "left", red); y += 130;
      let x = C; for (const part of leaf.querySelector(".best .say").childNodes) { const hot = part.nodeName === "B"; hot ? font(24, 800) : font(17, 600); put(part.textContent, x, y + 22, "left", hot ? red : "#fff"); x += wide(part.textContent); } y += 40;
      glass(C - 6, y, E - C + 12, rows.length * ROW + (rest ? 28 : 0), 20);
      rows.forEach((li, i) => { const base = y + i * ROW + 25; if (i) { g.fillStyle = "rgba(255, 255, 255, .2)"; g.fillRect(C + 6, y + i * ROW, E - C - 12, .8); } font(15, 700); const yr = text("em", li), rw = wide(yr); put(yr, E - 6, base, "right"); put(clip(text("b", li), E - C - 24 - rw), C + 6, base); });
      if (rest) { font(14, 400); put(`en nog ${num(rest)}`, C + 6, y + rows.length * ROW + 18); }
      font(14, 600); g.globalAlpha = .75; put(clip(`${told.f.who.name} · ${hooks.lists().own.name}`, R - L), L, H - 16);
      return c;
    }
    if (leaf.matches(".hall")) {
      font(42, 800); put(text(".name span"), L, 62);
      await T2kHall.picture(g, told.cards.find((x) => x.hall).hall, told.hung, { L, R, y: 86, H: H - 86 - 34, font, put, clip });
      font(14, 600); g.globalAlpha = .75; put(clip(`${told.f.who.name} · ${hooks.lists().own.name}`, R - L), L, H - 16);
      return c;
    }
    const parts = [];                                           // from top to bottom: [height, (y) => draw]
    const lines = (t, size, weight, lh) => { font(size, weight); const l = wrap(t, R - L); parts.push([l.length * lh, (y) => { font(size, weight); l.forEach((s, i) => put(s, L, y + size + i * lh)); }]); };
    const way = (top, h) => {                                   // KEEP IN STEP with graphs() and .graph in glass.css
      const k = course(told.f, song(leaf.dataset.cover)), q = chart(W, h), left = q.X - k.n * q.GAP, edge = top + q.y(1), end = top + q.y(k.at(k.n)), tag = top + Math.max(0, Math.min(q.y(1) - 50, q.y(k.at(k.n)) - 14));
      g.save(); g.strokeStyle = g.fillStyle = ink; g.lineJoin = g.lineCap = "round";
      g.globalAlpha = .6; g.lineWidth = 1.5; g.setLineDash([2, 6]); g.beginPath(); g.moveTo(0, edge); g.lineTo(W, edge); g.stroke(); g.setLineDash([]);
      g.globalAlpha = .75; font(13, 600); put(`plek ${num(2000)}`, L, edge + 17);
      k.years.forEach((x, i) => { g.globalAlpha = i === k.n ? 1 : .6; font(14, i === k.n ? 800 : 600); put(String(x), left + i * q.GAP, top + q.axis, "center"); });
      g.globalAlpha = 1; g.lineWidth = 3.5; g.beginPath(); for (const [x, y] of trace(k, q)) g.lineTo(left + x, top + y); g.stroke();
      g.beginPath(); g.arc(q.X, end, 6.5, 0, 7); g.fill();
      font(26, 800); put(`#${num(k.p[k.n - 1])}`, q.X + 16, tag + 22); font(13, 600); put(`laatste plek in ${k.years[k.n - 1]}`, q.X + 16, tag + 40);
      g.restore();
    };
    if (leaf.matches(".tried")) {
      const gap = (h) => parts.push([h, () => {}]), [a, b] = leaf.querySelectorAll(".name span");
      lines(a.textContent, 30, 700, 36); gap(26); const long = text("h3").length, size = long > 28 ? 38 : long > 16 ? 44 : 56; lines(text("h3"), size, 800, size + 4); gap(6); lines(text(".by"), 24, 600, 30); gap(14); parts.push([190, (y) => way(y, 190)]); gap(18);
      lines(b.textContent, 30, 700, 36); gap(14); lines(text(".say"), 17, 600, 23);
    } else if (leaf.matches(".missed")) {                       // KEEP IN STEP with .beams in glass.css
      const all = [...leaf.querySelectorAll(".beams li")], h = all.length > 5 ? 64 : 72, X = L - 8, wide2 = R - L + 16, GAP = 10;
      lines(text(".name span"), 28, 800, 34); parts.push([18, () => {}]);
      parts.push([all.length * (h + GAP), (y) => all.forEach((li, i) => {
        const top = y + i * (h + GAP), img = li.querySelector("img"), box = () => { g.beginPath(); g.roundRect(X, top, wide2, h, 20); };
        g.save(); box(); g.fillStyle = "#101012"; g.fill(); g.clip();
        if (img) {
          const w = wide2 * .62, cut = img.naturalWidth * (h / w), a = g.createLinearGradient(X, 0, X + w, 0);
          g.drawImage(img, 0, (img.naturalHeight - cut) / 2, img.naturalWidth, cut, X, top, w, h);
          for (const [at, o] of [[0, 0], [.1, 0], [.27, .58], [.6, .74], [1, 1]]) a.addColorStop(at, `rgba(16, 16, 18, ${o})`);
          g.fillStyle = a; g.fillRect(X, top, w + 1, h);
        }
        g.restore(); box(); g.lineWidth = 1; g.strokeStyle = "rgba(255, 255, 255, .24)"; g.stroke();
        font(16, 700); const left = img ? 60 : 22, at = X + left, room = wide2 - left - (li.querySelector(".many") ? 146 : 112), name = wrap(text("b", li), room), t = name.length > 2 ? [name[0], name.slice(1).join(" ")] : name, mid2 = top + h / 2 - (t.length * 19 + 18) / 2;
        t.forEach((l, k) => put(clip(l, room), at, mid2 + 15 + k * 19));
        font(14, 400); put(clip(text("small", li), room), at, mid2 + t.length * 19 + 14);
      }), 1]);
      parts.push([10, () => {}]); lines(text(".also"), 22, 700, 28);
      parts.stamps = (y) => all.forEach((li, i) => { const ems = [...li.querySelectorAll("em")]; ems.forEach((em, j) => {
        const many = ems.length > 2; font(many ? 12 : 14, 800); const red = getComputedStyle(em).backgroundColor, pad = many ? 14 : 20, t = clip(em.textContent, (many ? 74 : j % 2 ? 92 : 100) - pad), w = wide(t) + pad, x = R + 2 - w / 2 - (many ? (j % 2 ? 66 : 0) : j % 2 ? 16 : 0), cy = y + i * (h + GAP) + h / 2 + (many ? (j >> 1) - ((ems.length - 1) >> 1) / 2 : j - (ems.length - 1) / 2) * 27;      // more than two: side by side
        g.save(); g.translate(x, cy); g.rotate(parseFloat(em.style.getPropertyValue("--tilt")) * Math.PI / 180);
        g.beginPath(); g.roundRect(-w / 2, -14, w, 28, 6); g.fillStyle = red; g.fill(); const c = getComputedStyle(em).color; g.strokeStyle = c; g.globalAlpha = .55; g.beginPath(); g.roundRect(-w / 2 + 2.5, -11.5, w - 5, 23, 4); g.stroke(); g.globalAlpha = 1; put(t, 0, 5, "center", c); g.restore();
      }); });
    } else lines(text(".name span"), 24, 700, 29);
    if (text(".fit")) {
      const value = text(".fit"), unit = text("h2 small");
      let size = font(120, 800) && Math.min(120, (120 * (R - L)) / wide(value));
      font(size, 800);
      const vw = wide(value), uw = unit && font(24, 700) && wide(unit), beside = !unit || vw + 12 + uw <= R - L;
      parts.push([size * 1.12 + (beside ? 4 : 34), (y) => { font(size, 800); put(value, L - size * .04, y + size * .93); if (unit) { font(24, 700); beside ? put(unit, L + vw + 12, y + size * .93) : put(unit, L, y + size * 1.12 + 24); } }]);
    }
    if (text(".say") && !leaf.matches(".tried")) lines(text(".say"), 19, 600, 25);
    const all = [...leaf.querySelectorAll(".rows li")], rows = leaf.querySelector(".sum") ? all : all.slice(0, 5), rest = all.length - rows.length, ROW = 42;
    if (rows.length) parts.push([16 + rows.length * ROW + 4 + (rest ? 28 : 0), (y) => {
      y += 16; glass(L - 6, y, R - L + 12, rows.length * ROW + 4 + (rest ? 28 : 0), 22);
      rows.forEach((li, i) => {
        const top = y + 2 + i * ROW, base = top + ROW / 2 + 5.5, em = li.querySelector("em"), chg = em.querySelector(".chg"), up = chg?.classList.contains("up");
        if (i) { g.fillStyle = white ? "rgba(0, 0, 0, .16)" : "rgba(255, 255, 255, .2)"; g.fillRect(L + 8, top, R - L - 16, .8); }
        font(16, 700);
        const right = clip([...em.childNodes].map((n) => (n === chg ? n.lastChild.textContent : n.textContent)).join("").trim(), 190), rw = wide(right) + (chg ? 17 : 0);
        put(right, R - 8, base, "right");
        if (chg) {
          const x = R - 8 - rw, m = base - 5.5, d = up ? -4.5 : 4.5;
          g.beginPath(); g.moveTo(x, m - d); g.lineTo(x + 11, m - d); g.lineTo(x + 5.5, m + d); g.closePath();
          g.fillStyle = getComputedStyle(chg, "::before").backgroundColor; g.fill();
        }
        const room = R - L - 16 - (right ? rw + 12 : 0), name = li.querySelector("b");
        if (!name) { font(16, 400); return put(text("span", li), L + 8, base); }
        const t = clip(name.textContent, room), tw = wide(t), sub = text("span small", li);
        put(t, L + 8, base);
        font(14, 400);
        if (room - tw > 40) put(clip(sub, room - tw - 6), L + 8 + tw + 6, base);
      });
      if (rest) { font(14, 400); put(`en nog ${num(rest)}`, L + 8, y + 2 + rows.length * ROW + 17); }
    }]);
    let y = Math.max(22, (H - 44 - parts.reduce((n, p) => n + p[0], 0)) / 2);
    for (const [h, draw, bars] of parts) { draw(y); if (bars) parts.stamps(y); y += h; }
    font(14, 600); g.globalAlpha = .75;
    put(clip(leaf.querySelector(".sum") ? hooks.lists().own.name : `${told.f.who.name} · ${hooks.lists().own.name}`, R - L), L, H - 22);
    return c;
  }
  // To WhatsApp and the like by the phone's own share menu; where there's none (most computers) the image is downloaded.
  async function share(leaf, b) {
    b.disabled = true;
    try {
      const pic = await picture(leaf), blob = await new Promise((done, no) => pic.toBlob((x) => (x ? done(x) : no(new Error("no image"))), "image/jpeg", 0.93));
      const file = new File([blob], `wrapped-${told.f.year}-${told.at}.jpg`, { type: "image/jpeg" });
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === "AbortError") return; }      // closed without sharing
      }
      const a = document.createElement("a"), url = URL.createObjectURL(blob);
      a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      hooks.say("Afbeelding bewaard", "Hij staat bij je downloads.");
    } catch (e) { console.warn(e); hooks.say("Geen afbeelding", "Het maken is mislukt. Probeer het nog eens."); }
    finally { b.disabled = false; }
  }

  // Turning the page, all done here (.story doesn't scroll by itself). The page stays under your finger; let go and it goes on or back
  // from there on a spring, at the speed your finger had: a flick, or past FAR of the page. You can catch it while it moves. One page at
  // a time. The pages that share a stage don't move, so there the stage gives along a bit (bend()), like the first and last page at
  // their end. A list in a card keeps you there: a swipe that scrolls it never turns the page, only a new one at its end (or start).
  // The wheel of a mouse takes two notches, after a list also a short rest.
  const QUIET = 3000;                                           // ms: a page doesn't go on by itself before you've left it alone for this long
  const FLICK = .3, FAR = .28, SPRING = .0115, CALM = .0062, URGE = 4500;      // px per ms; part of the page; how tight the spring is, by hand and by itself; ms until the sign that there's more
  const ended = (r, way) => (way > 0 ? r.scrollTop + r.clientHeight >= r.scrollHeight - 2 : r.scrollTop <= 1);
  const leafAt = (i) => document.querySelectorAll(".leaf")[i];
  const joined = (i, j) => Boolean(leafAt(i)?.closest(".pair") && leafAt(j)?.closest(".pair"));      // on the same stage
  // You swipe just after the page went on by itself: that was meant for the page before, so once it stays where it is.
  const LATE = 1500; let drove = -1e4;                          // ms; when it went on by itself
  // The wheel (page i) is still busy: a swipe doesn't go on yet, or you'd skip what it stops at. Back always goes, and so do the dots.
  const spinning = (i) => {
    const l = leafAt(i), stage = $(".stage");
    return Boolean(l?.matches(".spin:not(.calm)") && !told.seen.has(i) && stage.querySelector(".wall button") && !matchMedia("(prefers-reduced-motion: reduce)").matches
      && !(stage.matches(".calls") && document.querySelectorAll(".leaf.spin")[stage.wheel?.page] === l));
  };
  const slips = (way, at = performance.now(), i = told.at) => { const yes = way > 0 && (at - drove < LATE || spinning(i)); if (way) drove = -1e4; return yes; };
  let sliding = 0, aim = null, pushed = 0, held = false, waiting = 0, bent = null;      // the animation that's running, the page it goes to, its speed, a finger is down, the clock of urge(), what gives along: { el, px }
  function halt() { cancelAnimationFrame(sliding); sliding = 0; }
  function bend(el, px) {
    if (bent && bent.el !== el) bent.el.style.translate = "";
    bent = el && px ? { el, px } : null;
    if (el) el.style.translate = px ? `0 ${px.toFixed(1)}px` : "";
  }
  const give = (d) => -Math.sign(d) * 70 * (1 - Math.exp(-Math.abs(d) / 160));      // the further, the less it gives
  const gives = (i, way) => (!leafAt(i + way) ? (leafAt(i).closest(".pair") ? $(".stage") : leafAt(i)) : joined(i, i + way) ? $(".stage") : null);
  function lean(i, d) {                                         // page i, d px on its way to the one after it (or before it: < 0)
    const box = $("#leaves"), H = box.clientHeight, way = Math.sign(d), stuck = way > 0 && spinning(i), el = stuck ? $(".stage") : way && gives(i, way), next = !stuck && way && leafAt(i + way);
    halt(); box.style.scrollSnapType = "none";
    bend(el || null, el ? give(d) : 0);
    box.scrollTop = leafAt(i).offsetTop + (next ? Math.max(-H, Math.min(H, d)) : 0);
    if (next && Math.abs(d) > .12 * H) next.classList.add("in");      // its words come up while you pull it in
  }
  // To page i on a spring, from wherever it is now. v: the speed it has (px per ms), w: how tight, off: stay this far from it.
  function settle(i, { v = sliding ? pushed : 0, w = SPRING, off = 0 } = {}) {
    const box = $("#leaves"), to = leafAt(i).offsetTop + off, A = box.scrollTop - to, most = w * Math.abs(A), way = Math.sign(off), el = (off && gives(i, way)) || bent?.el, B0 = off && gives(i, way) ? give(off) : 0;
    const B = (bent && bent.el === el ? bent.px : 0) - B0, begin = performance.now(), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    v = Math.max(-most, Math.min(most, v));                     // never past it
    halt(); aim = i; box.style.scrollSnapType = "none";
    if (i !== told.at) { if (joined(told.at, i)) told.arrive?.(i); else leafAt(i).classList.add("in"); }      // nothing slides in on a stage: it starts at once
    const step = (now) => {
      if (!box.isConnected) return;
      const t = Math.max(0, now - begin), e = still ? 0 : Math.exp(-w * t), x = (A + (v + w * A) * t) * e, y = B * (1 + w * t) * e;
      pushed = (v - w * (v + w * A) * t) * e;
      if (!still && (t < 60 || Math.abs(x) > 1 || Math.abs(y) > .5)) { box.scrollTop = to + x; if (el) bend(el, B0 + y); return void (sliding = requestAnimationFrame(step)); }
      box.scrollTop = to; bend(el || null, B0); sliding = 0; aim = null;
      if (off) return;
      box.style.scrollSnapType = "";
      told.arrive?.(i);
      document.querySelectorAll(".leaf").forEach((l, j) => l.classList.toggle("in", j === i));
    };
    sliding = requestAnimationFrame(step);
  }
  const turn = (way) => { if (leafAt(told.at + way)) settle(told.at + way); };
  const reeling = (i, way) => { const h = !sliding && leafAt(i)?.hall; return h && h.can(way) ? h : null; };      // the hall of fame goes sideways first, until its end
  function turnByTouch(box) {
    let across = null, r = null, x = 0, y = 0, from = 0, home = 0, start = 0, d = 0, down = 0, done = true, leaning = false, trail = [];      // r: the list your finger is on; home: the page it's about, start: how far that was; trail: where your finger was
    const back = () => { across?.step(0); across = null; if (leaning) { leaning = false; settle(home, { v: 0 }); } };
    box.addEventListener("touchstart", (e) => {
      held = true;
      if (e.touches.length > 1) { done = true; return back(); }
      down = performance.now();
      ({ clientX: x, clientY: y } = e.touches[0]);
      r = e.target.closest(".rows.long"); from = r?.scrollTop; done = false; leaning = Boolean(sliding); home = sliding ? aim : told.at; trail = [[e.timeStamp, y]];
      if (sliding) { halt(); start = d = box.scrollTop - leafAt(home).offsetTop; r = null; } else start = d = 0;      // caught while it moves
      across = null;
    }, { passive: true });
    box.addEventListener("touchmove", (e) => {
      if (done) return;
      const t = e.changedTouches[0], far = y - t.clientY;
      if (r && Math.abs(r.scrollTop - from) > 2) { done = true; return back(); }       // this swipe scrolls the list
      if (!leaning) {
        const side = Math.abs(t.clientX - x);
        if (Math.max(side, Math.abs(far)) < 10) return;         // a tap
        if (side > Math.abs(far)) return void (done = true);    // to another tab
        if (r && !ended(r, Math.sign(far))) return;
        leaning = true; y = t.clientY; trail = [];              // from here, so it doesn't jump
      }
      trail.push([e.timeStamp, t.clientY]); while (trail.length > 2 && e.timeStamp - trail[0][0] > 90) trail.shift();
      d = start + y - t.clientY;
      if (r && !ended(r, Math.sign(d))) d = 0;
      if (!start && !across && d) { across = reeling(home, Math.sign(d)); if (across) lean(home, 0); }
      if (across) return across.pull(d);
      lean(home, d);
    }, { passive: true });
    box.addEventListener("touchend", (e) => {
      held = e.touches.length > 0;
      if (done || !leaning) return void (done = true);
      done = true; leaning = false;
      const recent = trail.filter(([t]) => e.timeStamp - t < 90), [a, b] = [recent[0], recent.at(-1)], v = recent.length > 1 && b[0] > a[0] ? (a[1] - b[1]) / (b[0] - a[0]) : 0, H = box.clientHeight;
      if (d === start && !v) { across?.step(0); return settle(home, { v: 0 }); }     // only a touch
      const way = Math.abs(v) > FLICK ? (Math.sign(v) === Math.sign(d) || Math.abs(d) < FAR * H ? Math.sign(v) : 0) : Math.abs(d) > FAR * H ? Math.sign(d) : 0;
      if (across) { across.step(slips(way, down) ? 0 : way); return settle(home, { v: 0 }); }
      if (slips(way || Math.sign(d - start), down, home)) return settle(home, { v: 0 });      // (also when it only got as far as the page that was coming)
      settle(leafAt(home + way) ? home + way : home, { v });
    }, { passive: true });
    box.addEventListener("touchcancel", () => { held = false; done = true; back(); }, { passive: true });
  }
  function turnByWheel(box) {
    let rest = 0, sum = 0, at = -1e4, scrolled = -1e4, last = -1e4;        // when: the page turned, a list scrolled, the wheel moved
    box.addEventListener("wheel", (e) => {
      const way = Math.sign(e.deltaY), r = e.target.closest(".rows.long");
      if (!way || e.ctrlKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && e.target.closest(".strook")) return;      // the reel does that itself
      if (r && !ended(r, way)) { sum = 0; scrolled = e.timeStamp; return; }
      e.preventDefault();
      if (r && e.timeStamp - scrolled < 400) return void (scrolled = e.timeStamp);      // still the same scroll
      if (e.timeStamp - last > 800) sum = 0;
      last = e.timeStamp;
      if (e.timeStamp - at < 700) return;                       // the rest of the same turn of the wheel
      const n = e.deltaY * (e.deltaMode ? 40 : 1);              // some browsers count in lines
      sum = Math.sign(sum) === way ? sum + n : n;
      clearTimeout(rest);
      const h = reeling(told.at, way);
      if (h) { if (Math.abs(sum) < 180) { h.pull(sum * .5); rest = setTimeout(() => { sum = 0; h.step(0); }, 400); } else { sum = 0; at = e.timeStamp; h.step(slips(way) ? 0 : way); } return; }
      if (Math.abs(sum) >= 180 && leafAt(told.at + way)) { sum = 0; at = e.timeStamp; const on = sliding && aim !== null ? aim : told.at; return slips(way, undefined, on) ? settle(on) : turn(way); }
      settle(told.at, { off: Math.max(-90, Math.min(90, sum * .5)), w: .02 });
      rest = setTimeout(() => { sum = 0; if (box.isConnected) settle(told.at); }, 400);
    }, { passive: false });
  }
  function turnByKey(box) {
    box.addEventListener("keydown", (e) => {
      if (e.target !== box) return;                             // in a list or on a button the keys do what they always do
      const way = { ArrowDown: 1, PageDown: 1, " ": e.shiftKey ? -1 : 1, ArrowUp: -1, PageUp: -1 }[e.key];
      const to = e.key === "Home" ? 0 : e.key === "End" ? document.querySelectorAll(".leaf").length - 1 : way ? (sliding ? aim : told.at) + way : null;      // also while it still moves
      if (to === null) return;
      e.preventDefault();
      const h = way && reeling(told.at, way); if (h) return e.repeat ? undefined : h.step(way);
      if (!(sliding && e.repeat) && leafAt(to) && !slips(way || 0, undefined, to - (way || 0))) settle(to);
    });
  }

  // ---------------------------------------------------------------- both
  const songs = () => { const { own } = hooks.lists(); return [...own.songs, ...(own.extra || [])]; };
  const song = (id) => (id === "sample" ? sample() : songs()[id]);
  const draw = () => { $("#extra").lang = view === "story" ? "nl" : "en"; view === "story" ? drawStory() : drawYou(); fit(); };
  // The big values never break: one that's wider than the page gets a font that's just small enough (--fit in glass.css).
  function fit() {
    const all = [...document.querySelectorAll("#extra .fit")];
    for (const el of all) el.parentNode.style.removeProperty("--fit");
    const k = all.map((el) => { const c = getComputedStyle(el.parentNode); return (el.parentNode.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) / el.offsetWidth; });
    all.forEach((el, i) => { if (k[i] < 1) el.parentNode.style.setProperty("--fit", (k[i] * 0.99).toFixed(3)); });
  }
  addEventListener("resize", () => { if (view) fit(); const el = $(".intro"); if (el && !intro) place(el, el.matches(".calm") ? END : 0); const l = $(".tried"); if (l?.matches(".calm, .out")) graphs(l, 1e6); const a = $(".aged"); if (a?.done) grows(a, 1e6); for (const c of document.querySelectorAll(".crewed")) if (c.done) T2kCrew.shine(c, 1e6); });
  function wire() {
    $("#extra").addEventListener("click", (e) => {
      const part = e.target.closest(".votes [data-fate], .votes [data-year]");
      if (part) return filterVotes(part);
      const one = e.target.closest(".votes [data-song]"), top = e.target.closest(".votes [data-top]");
      if (one) return unfold(one);
      if (top) return leave("t2k", top.dataset.top);
      const pick = e.target.closest("[data-me]"), s = e.target.closest(".you [data-own]");      // (only in Stats: the songs in Wrapped lead nowhere)
      if (pick) return choose(pick.dataset.me);
      const way = e.target.closest("[data-way]");              // the first page to try
      if (way) { landing = way.dataset.way; reelAt = null; asked = ""; return draw(); }
      if (e.target.closest("[data-yearly]")) { yearly = !yearly; yearAt = null; return draw(); }
      const year = e.target.closest("[data-wrapped]");
      if (year) { wrapped = Number(year.dataset.wrapped) || null; told = {}; return draw(); }      // Wrapped of another year, from its cover
      if (s) return leave("own", s.dataset.own);
      const out = e.target.closest("[data-share]");
      if (out) return share(out.closest(".leaf, .stage"), out);
      if (e.target.closest("[data-replay]")) { told.seen.delete(told.at); if (told.kinds[told.at] === "Eregalerij") told.hung.clear(), told.hung.at = 0; return draw(); }      // while we're building: this page once more
      if (e.target.closest("[data-again]")) { told = {}; return draw(); }      // from the top, with other songs where chance picks them
      const scale = e.target.closest("[data-scale]");
      if (scale) { scaling = scale.dataset.scale; return mark(); }
      if (e.target.closest("[data-copy]")) return copyAll();
      if (e.target.closest("[data-lock]")) return lock();
      if (e.target.closest("#joinSp")) T2kLink.settings();
      if (e.target.closest(".devs")) {
        const was = sound(); localStorage.setItem(DEV, dev() ? "0" : "1"); showDev(); dispatchEvent(new Event("resize"));
        const along = $("#along"); if (along) along.checked = sound();
        if (sound() !== was && T2kEmbed.on()) { if (sound()) { T2kRadio.stop(); told.play?.(); } else T2kEmbed.stop(); }
      }
    });
    $("#extra").addEventListener("input", (e) => { if (e.target.closest(".tempo")) { setTempo(e.target.value); } });
    $("#extra").addEventListener("change", (e) => {
      if (e.target.matches("[data-other]")) { wrapped = Number(e.target.value) || null; told = {}; return draw(); }      // Wrapped of another year, from its last page
      if (e.target.closest(".tempo")) { told.seen.delete(told.at); return draw(); }      // this page again, at the new speed
      if (e.target.id === "along") { localStorage.setItem(SOUND, e.target.checked ? "1" : "0"); if (T2kEmbed.on()) { if (sound()) T2kEmbed.card(null, sound); else T2kEmbed.stop(); } } });
  }
  function leave(list, id) {                                    // to a song in one of the lists; back leads to where you were on Stats
    if (view === "you") cut.at = { page: scrollY, list: $(".votes .ten").scrollTop };
    hooks.open(list, Number(id));
  }
  // h: { lists() -> { t2k, own }, open(kind, song), say(name, text) }. Gives how far down the page starts.
  function show(v, h) {
    if (!hooks) { hooks = h; wire(); }
    seen?.disconnect();
    if (view === "story" && v !== view) T2kEmbed.stop();        // to Stats: nobody sees the player, so no music there
    view = v; document.body.classList.remove("bare");
    draw();
    const at = v === "you" && $(".votes") && cut.at;
    if (!at) return 0;
    cut.at = null; $(".votes .ten").scrollTop = at.list;
    return at.page;
  }
  function hide() { asked = ""; reelAt = yearAt = null; document.body.classList.remove("bare"); if (view === "story" && told.over?.()) told.seen.add(told.at); intro = null; clearInterval(waiting); halt(); T2kEmbed.stop(); seen?.disconnect(); seen = null; view = null; $("#extra").innerHTML = ""; }
  return { show, hide, lines, redraw: () => view && draw() };
})();
