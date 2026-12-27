// The Top 2000 lists and what can be asked about them (window.Engine.t2k, at the bottom): matching of artists and titles, labels, who
// a duet counts for, searching, your own list from vote lists, where artists come from. No page of its own: js/t2k*.js draw it.
// (Split off from js/engine-top2000.js of Scrobble Studio, 2026-12-23, without everything about scrobbles.)
(() => {
  // data/top2000.json: every song that was ever in the list, with its position in each edition (0 = not in it).
  // Source: nl.wikipedia.org "Lijst van Radio 2-Top 2000's" (brought in on the PC, outside this app).
  const T2K = { data: null, loading: null, byBase: null };
  // data/top2000_flags.json (top2000-tools/forecast.py): per edition the places of songs that stayed in although they were expected to drop out
  // (escape), and of those expected to drop out in the next one (last). Without the file those two labels just aren't there.
  const flags = () => fetch(new URL("data/top2000_flags.json", location.href.replace(/[#?].*$/, ""))).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  function loadT2k() {
    if (T2K.data) return Promise.resolve(T2K.data);
    if (!T2K.loading) {
      T2K.loading = Promise.all([fetch(new URL("data/top2000.json", location.href.replace(/[#?].*$/, "")))
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }), flags()])
        .then(([d, f]) => {
          const songs = d.songs.map(([a, t, y, p], id) => ({ id, a, t, y, p }));
          const byYear = d.years.map((_, yi) => {             // per edition: position-1 -> song id
            const list = new Int32Array(2000).fill(-1);
            for (const s of songs) if (s.p[yi]) list[s.p[yi] - 1] = s.id;
            return list;
          });
          return (T2K.data = { name: "Top 2000", size: 2000, jump: 250, years: d.years, songs, byYear, hours: d.hours || {}, seconds: d.seconds || {}, flags: d.years.map((y) => ({ escape: new Set(f[y]?.escape), last: new Set(f[y]?.last) })) });   // hours: see top2000.json in DEVELOPING.md
        })
        .catch((e) => { T2K.loading = null; throw new Error("Couldn't load the Top 2000 lists (" + e.message + ")."); });
    }
    return T2K.loading;
  }
  // Matching: lower case, no accents, "&" = "and" (also Axwell Λ Ingrosso's "Λ" and "/\"), no punctuation, no
  // leading "the". Letters that aren't "a letter + accent" are written out (BLØF = Blof, Æ = ae, ß = ss).
  const LETTERS = { ø: "o", Ø: "o", æ: "ae", Æ: "ae", œ: "oe", Œ: "oe", ß: "ss", ł: "l", Ł: "l", đ: "d", Đ: "d", ı: "i" };
  const PLAIN = /^[ -~]*$/;                                     // nothing but letters, digits and marks of a plain keyboard: most names, and much quicker
  const folded = new Map();                                     // every name and title comes by a few times
  function fold(s) {
    s = String(s);
    let f = folded.get(s);
    if (f === undefined) folded.set(s, (f = foldNew(s)));
    return f;
  }
  function foldNew(s) {
    if (PLAIN.test(s) && !s.includes("/\\")) return s.toLowerCase().replace(/&/g, " and ").replace(/['`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    return s.replace(/\s*(?:Λ|\/\\|∧)\s*/g, " & ").replace(/[øØæÆœŒßłŁđĐı]/g, (c) => LETTERS[c]).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ")
      .replace(/['’‘`´]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  const foldArtist = (a) => fold(a).replace(/^the /, "");
  // "Queen & David Bowie", "Santana feat. Rob Thomas" -> its separate artists (for duets and features).
  const artistParts = (a) => String(a).toLowerCase().split(/\s*(?:&|,|\/|\+|\band\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bmet\b|\bvs\.?|\ben\b|\bx\b)\s*/)
    .map(foldArtist).filter((p) => p.length >= 2);
  // Ways to write a title for matching: without " - 2011 Remaster", without or with what's in (…) / […], and
  // without a leading "The" / "De" / "Het" / "A" ("De Dodenrit" = "Dodenrit", "Someone Somewhere (In Summertime)").
  const noArticle = (s) => s.replace(/^(the|de|het|a|an|een) (?=\S)/, "");
  function titleKeys(t) {
    const cut = String(t).replace(/\s+-\s+.*$/, "");
    const keys = [fold(cut.replace(/\([^)]*\)|\[[^\]]*\]/g, " ")), fold(cut), fold(t)].filter(Boolean).map(noArticle);
    return [...new Set(keys)];
  }
  // An index for matching: every way to write each title -> the items with that title. Each item gets fa (artist
  // folded), parts (its separate artists) and ft (title folded).
  function titleIndex(items, artistOf, titleOf) {
    const byBase = new Map(), byArtist = new Map();
    for (const it of items) {
      const keys = titleKeys(titleOf(it));
      for (const k of keys) {
        if (!byBase.has(k)) byBase.set(k, []);
        if (!byBase.get(k).includes(it)) byBase.get(k).push(it);
      }
      it.fa = foldArtist(artistOf(it)); it.parts = artistParts(artistOf(it)); it.ft = fold(titleOf(it));
      it.tk = keys[0] || "";
      if (!byArtist.has(it.fa)) byArtist.set(it.fa, []);
      byArtist.get(it.fa).push(it);
    }
    byBase.byArtist = byArtist;
    return byBase;
  }
  // The item in the index for this artist + title: same title (in any of its forms) and the same artist, or one
  // of the artists of a duet / feature. Exact title + artist wins.
  function findIn(byBase, artist, title) {
    const cands = [...new Set(titleKeys(title).flatMap((k) => byBase.get(k) || []))];
    if (!cands.length) return null;
    const fa = foldArtist(artist), parts = artistParts(artist), ft = fold(title);
    const ok = cands.filter((c) => c.fa === fa || c.parts.some((p) => p === fa || parts.includes(p)));
    return ok.find((c) => c.ft === ft && c.fa === fa) || ok.find((c) => c.ft === ft) || ok.find((c) => c.fa === fa) || ok[0] || null;
  }
  const t2kIndex = () => T2K.byBase || (T2K.byBase = titleIndex(T2K.data.songs, (s) => s.a, (s) => s.t));
  // Typing slips for hand-typed lists: two names (folded) that differ by at most 1 letter (2 from 12 letters
  // on, none under 5): "Charlotte Wessel" = "Charlotte Wessels", "London Grammer" = "London Grammar".
  function near(a, b) {
    a = a.replace(/ /g, ""); b = b.replace(/ /g, "");
    if (a === b) return true;
    const max = Math.min(a.length, b.length) >= 12 ? 2 : Math.min(a.length, b.length) >= 5 ? 1 : 0;
    if (!max || Math.abs(a.length - b.length) > max) return false;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {                     // edit distance, row by row; stop once over max
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return false;
      prev = cur;
    }
    return prev[b.length] <= max;
  }
  // Looser than findIn, for vote lists only: the same title by an artist
  // with a typing slip, or the same artist with a slip in a longer title.
  function findLoose(byBase, artist, title) {
    const fa = foldArtist(artist), parts = artistParts(artist), tk = titleKeys(title)[0] || "";
    const cands = [...new Set(titleKeys(title).flatMap((k) => byBase.get(k) || []))];
    const artistSlip = cands.filter((c) => near(fa, c.fa) || c.parts.some((p) => parts.some((q) => q.length >= 5 && near(q, p))));
    if (artistSlip.length) return artistSlip[0];
    if (tk.length < 8) return null;
    const theirs = byBase.byArtist?.get(fa) || [], slip = theirs.filter((c) => near(tk, c.tk));
    if (slip.length) return slip[0];
    const longer = tk.includes(" ") ? theirs.filter((c) => c.tk.startsWith(tk + " ")) : [];      // "Wish You Were" = "Wish You Were Here", if it's their only one
    return longer.length === 1 ? longer[0] : null;
  }
  // Vote lists are typed by people: exact first, then typing slips, then artist and title the wrong way round.
  const findTyped = (ix, artist, title) => findIn(ix, artist, title) || findLoose(ix, artist, title) || findIn(ix, title, artist);
  // Any artist + title (e.g. from a vote list): its Top 2000 song, when found.
  function pair(artist, title) {
    const t = T2K.data ? findTyped(t2kIndex(), artist, title) : null;
    return { t2k: t ? t2kFacts(t.id) : null };
  }

  // Short facts about one Top 2000 song: where it is in the latest edition, its best, how many editions.
  function t2kFacts(id) {
    const T = T2K.data, s = T.songs[id], last = T.years.length - 1;
    let best = 0, bestYear = null, n = 0, first = null, lastIn = null;
    s.p.forEach((p, i) => { if (!p) return; n++; if (first === null) first = T.years[i]; lastIn = T.years[i]; if (!best || p < best) { best = p; bestYear = T.years[i]; } });
    return { id, artist: s.a, title: s.t, released: s.y, latestYear: T.years[last], latest: s.p[last] || null, best, bestYear, editions: n, first, last: lastIn };
  }

  // Labels per song per edition, always compared with the edition before it (so they mean the same thing
  // whatever you compare with). A song can have several. Not given in the first edition (1999).
  // T: the Top 2000, or a list made by ownList() below: there "big" is an eighth of the list too, and with only a few
  // editions "record" and "in every edition" would be on nearly every song, so they're left out.
  function t2kLabels(s, yi, T = T2K.data) {
    if (yi <= 0) return [];
    const p = s.p, now = p[yi], was = p[yi - 1], year = T.years[yi], young = T.years.length < 5, L = [];
    if (!now) return was ? ["out"] : [];
    const before = p.slice(0, yi).filter(Boolean);
    if (!before.length) L.push("new");
    else if (!was) {
      let last = yi - 1; while (!p[last]) last--;
      L.push(yi - last - 1 >= 5 ? "comeback" : "back");          // away 5+ editions = comeback, else "back"
    }
    if (!young && before.length && now < Math.min(...before)) L.push("record");
    if (now <= 10 && !before.some((x) => x <= 10)) L.push("top10");
    else if (now <= 100 && !before.some((x) => x <= 100)) L.push("top100");
    if (was && was - now >= T.jump) L.push("climber");
    if (was && now - was >= T.jump) L.push("crash");
    const r = yi >= 3 ? p.slice(yi - 3, yi + 1) : [];
    if (r.length === 4 && r.every(Boolean)) {
      if (r[0] > r[1] && r[1] > r[2] && r[2] > r[3]) L.push("rising");
      if (r[0] < r[1] && r[1] < r[2] && r[2] < r[3]) L.push("falling");
    }
    if (!young && p.slice(0, yi + 1).every(Boolean)) L.push("evergreen");
    if (s.y && s.y >= year - 1) L.push("fresh");
    for (const k of ["escape", "last"]) if (T.flags?.[yi][k].has(now)) L.push(k);
    return L;
  }

  // Who a Top 2000 song counts for. A duet ("Queen & David Bowie") counts for each artist that also has songs
  // under their own name; a band name with "&" ("Simon & Garfunkel", "Earth, Wind & Fire") stays one artist.
  function t2kWho(a) {
    const T = T2K.data;
    if (!T.solo) T.solo = new Set(T.songs.map((s) => foldArtist(s.a)));
    const parts = [...new Set(artistParts(a))].filter((p) => T.solo.has(p));
    return parts.length >= 2 || (parts.length === 1 && parts[0] === foldArtist(a)) ? parts : [foldArtist(a)];
  }
  // Every artist in the lists: key (folded name) -> { key, name, songs }. Duets count for both.
  function t2kArtists(T = T2K.data) {
    if (!T.artists) {
      T.artists = new Map();
      for (const s of T.songs) for (const k of t2kWho(s.a)) {
        let e = T.artists.get(k);
        if (!e) T.artists.set(k, (e = { key: k, songs: 0, names: new Map() }));
        e.songs++;
        if (foldArtist(s.a) === k) e.names.set(s.a, (e.names.get(s.a) || 0) + 1);
      }
      for (const e of T.artists.values()) e.name = [...e.names].sort((a, b) => b[1] - a[1])[0]?.[0] || e.key.replace(/\b\w/g, (c) => c.toUpperCase());
    }
    return T.artists;
  }
  // Artists and songs (over all editions) for the search box. Artists: every word in the name, names starting with it first,
  // then most songs in the list. Songs: every word in title + artist.
  function suggestIn(text, T) {
    const words = fold(text || "").split(" ").filter(Boolean);
    if (!words.length) return { artists: [], songs: [] };
    t2kArtists(T);
    const qs = words.join(" ");
    const artists = [...T.artists.values()].filter((e) => words.every((w) => e.key.includes(w)))
      .sort((a, b) => (b.key.startsWith(qs) - a.key.startsWith(qs)) || b.songs - a.songs).slice(0, 6)
      .map((e) => ({ key: e.key, name: e.name, songs: e.songs }));
    if (T.found !== true) { T.found = true; for (const s of T.songs) { s.ft = fold(s.t); s.find = fold(s.t + " " + s.a); s.best = Math.min(...s.p.filter(Boolean)); } }      // only once you search
    const first = (s) => s.ft.startsWith(qs);
    const songs = T.songs.filter((s) => words.every((w) => s.find.includes(w)))
      .sort((a, b) => first(b) - first(a) || a.best - b.best).slice(0, 8)
      .map((s) => ({ id: s.id, title: s.t, artist: s.a, best: s.best }));
    return { artists, songs };
  }

  // ------------------------------------------------------------------ voters: a circle per name
  const PALETTE = ["#d51007", "#2f6fdf", "#1a9e48", "#e8a317", "#8e44ad", "#16a3a3", "#e0567a", "#6b8e23",
    "#c0662b", "#4a5bd4", "#b03aa0", "#2c8c6c", "#a07a10", "#5d6d7e", "#d14f2a", "#3b9bd9"];
  // Two letters per person, different for everyone: "Anne-Fleur" -> "AF", "Karel" -> "Ka", else a later letter.
  function initials(names) {
    const out = new Map(), used = new Set();
    for (const n of names) {
      const parts = n.split(/[-\s]+/).filter(Boolean);
      const tries = [parts.length > 1 ? parts[0][0] + parts[1][0] : "", n.slice(0, 2),
        ...[...n.slice(2)].filter((c) => /[a-z]/i.test(c)).map((c) => n[0] + c)]
        .filter((x) => x.length === 2).map((x) => x[0].toUpperCase() + x[1].toLowerCase());
      const pick = tries.find((x) => !used.has(x.toLowerCase())) || n.slice(0, 2);
      used.add(pick.toLowerCase());
      out.set(n, pick.length === 2 && parts.length > 1 ? pick.toUpperCase() : pick);
    }
    return out;
  }

  // All names -> the same circle everywhere: { name, initials, color }.
  const peopleOf = (all) => {
    const names = [...all].sort((a, b) => a.localeCompare(b)), ini = initials(names);
    return names.map((name, i) => ({ name, initials: ini.get(name), color: PALETTE[i % PALETTE.length] }));
  };

  // Your own list from vote lists, in the same shape as the Top 2000 (data()), so a page can show either one.
  // { name, people, lists: [{ who, year, tracks: [[artist, title, free, Spotify id, cover, not in the Top 2000 (looked at by hand), Apple's clip], …] }] } (the last five may be left out; people: Engine.people(names)): one vote per song per list. The edition of a year counts all
  // votes up to and including that year. Most votes first; equal votes like ballot() in top2000-tools/page/shares.js: the order of
  // that year's Top 2000, then the best position ever, then the title.
  // more: lists of other years that only count for that person's own numbers (js/t2kyou.js), never for this list. They come back
  // as `more`: name -> Map(song id -> years), with the songs that aren't in the list in `extra` (their ids go on after songs).
  function ownList({ name, people, lists, more = [] }) {
    const R = T2K.data, ix = t2kIndex(), years = [...new Set(lists.map((l) => l.year))].sort((a, b) => a - b), byKey = new Map();
    for (const l of lists) {
      const seen = new Set();
      for (const [a, t, , track, cover, no, clip] of l.tracks) {
        const hit = no ? null : findTyped(ix, a, t), key = hit ? hit.id : foldArtist(a) + "|" + titleKeys(t)[0];
        if (seen.has(key)) continue;
        seen.add(key);
        if (!byKey.has(key)) byKey.set(key, { a: hit ? hit.a : a, t: hit ? hit.t : t, y: hit ? hit.y : null, real: hit, votes: years.map(() => 0), by: new Map() });
        if (track) byKey.get(key).spotify ||= [track, cover];
        if (clip) byKey.get(key).clip ||= clip;
        years.forEach((y, yi) => { if (l.year <= y) byKey.get(key).votes[yi]++; });
        const by = byKey.get(key).by;
        by.has(l.who) ? by.get(l.who).push(l.year) : by.set(l.who, [l.year]);
      }
    }
    const apart = new Map(), own = new Map(), keys = [...byKey.keys()];
    for (const l of more) {
      const mine = own.get(l.who) || own.set(l.who, new Map()).get(l.who), seen = new Set();
      for (const [a, t, , track, cover, no, clip] of l.tracks) {
        const hit = no ? null : findTyped(ix, a, t), key = hit ? hit.id : foldArtist(a) + "|" + titleKeys(t)[0];
        if (seen.has(key)) continue;
        seen.add(key);
        if (!byKey.has(key) && !apart.has(key)) apart.set(key, { a: hit ? hit.a : a, t: hit ? hit.t : t, y: hit ? hit.y : null, real: hit });
        if (track) (byKey.get(key) || apart.get(key)).spotify ||= [track, cover];
        if (clip) (byKey.get(key) || apart.get(key)).clip ||= clip;
        mine.has(key) ? mine.get(key).push(l.year) : mine.set(key, [l.year]);
      }
    }
    const idOf = new Map([...keys, ...apart.keys()].map((k, i) => [k, i]));
    const extra = [...apart.values()].map((s, i) => ({ ...s, id: keys.length + i, p: years.map(() => 0), by: [] }));
    const songs = [...byKey.values()].map((s, id) => ({ id, a: s.a, t: s.t, y: s.y, p: years.map(() => 0), votes: s.votes, real: s.real, by: s.by, spotify: s.spotify, clip: s.clip }));
    const byYear = years.map((y, yi) => {
      const ri = R.years.findLastIndex((x) => x <= y), now = (s) => (s.real ? s.real.p[ri] || 1e5 : 1e6), best = (s) => (s.real ? Math.min(...s.real.p.filter(Boolean)) : 1e6);
      const list = songs.filter((s) => s.votes[yi]).sort((a, b) => b.votes[yi] - a.votes[yi] || now(a) - now(b) || best(a) - best(b) || a.t.localeCompare(b.t));
      list.forEach((s, i) => (s.p[yi] = i + 1));
      return list.map((s) => s.id);
    });
    const size = Math.max(...byYear.map((l) => l.length));
    // Per song who voted: [{ name, initials, color, years }], over all lists; most votes first. voters: the same by Top 2000 song id.
    for (const s of songs) {
      s.by = people.filter((p) => s.by.has(p.name)).map((p) => ({ ...p, years: s.by.get(p.name).sort((a, b) => a - b) }))
        .sort((a, b) => b.years.length - a.years.length);
    }
    const voters = new Map(songs.filter((s) => s.real).map((s) => [s.real.id, s.by]));
    return { name, size, jump: Math.round(size / 8), years, songs, byYear, voters, people, hours: {}, extra,
      more: new Map([...own].map(([who, m]) => [who, new Map([...m].map(([k, ys]) => [idOf.get(k), ys]))])) };
  }

  // data/top2000_artists.json: where the artists of the Top 2000 come from (made with top2000-tools/artist_origins.py).
  // by = an artist as the list spells it -> its artists (a duet has more). Only fetched when something asks for it.
  let originsLoading = null, origin = null;                     // origin: once it's there
  function loadOrigins() {
    originsLoading ||= fetch(new URL("data/top2000_artists.json", location.href.replace(/[#?].*$/, "")))
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        const artists = d.artists.map(([name, person, country, place, placeCountry, lat, lon, how, mbid]) => ({ name, person: !!person, country, place, placeCountry, lat, lon, how, mbid }));
        const by = new Map(Object.entries(d.by).map(([a, ids]) => [fold(a), ids.map((i) => artists[i])])), one = new Map();
        for (const [a, list] of by) if (list.length === 1) one.set(a.replace(/^the /, ""), list);
        for (const a of artists) if (!one.has(foldArtist(a.name))) one.set(foldArtist(a.name), [a]);
        return (origin = { source: d.source, countries: d.countries, artists, by, one });      // one: without "the", for the separate artists of a duet the list doesn't have
      })
      .catch((e) => { originsLoading = null; throw new Error("Couldn't load where the artists come from (" + e.message + ")."); });
    return originsLoading;
  }
  // The countries an artist belongs to, each once: two for a duet across a border. Empty: not known (an artist who was never in the Top 2000), or not loaded yet.
  function countries(a) {
    const who = !origin ? [] : origin.by.get(fold(a)) || origin.one.get(foldArtist(a)) || artistParts(a).flatMap((p) => origin.one.get(p) || []);
    return [...new Set(who.map((x) => x.country).filter(Boolean))];
  }
  window.Engine = { people: peopleOf, t2k: {
    ready: () => loadT2k().catch((e) => { console.warn(e.message); return null; }),
    data: () => T2K.data,                                      // { years, songs: [{ a, t, y, p: [position per edition] }] } once loaded
    pair,                                                      // (artist, title) -> { t2k }
    near,                                                      // (a, b) -> a typing slip apart? Folded names; js/t2klink.js uses it too
    labels: t2kLabels,                                         // (song from data(), edition index) -> ["record", …]
    own: ownList,                                              // vote lists -> the same shape as data(); labels, artists and suggest take it as last argument
    suggest: suggestIn,                                        // (text, list) -> { artists, songs }
    who: t2kWho, artists: t2kArtists,                          // "Queen & David Bowie" -> ["queen", "david bowie"]; key -> { name, songs }
    countries, origins: () => loadOrigins().catch((e) => { console.warn(e.message); return null; }),      // countries(artist) -> ["GB"], once origins() is there
  } };
})();
