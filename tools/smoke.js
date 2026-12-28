// The checks of tools/test.py, which opens the page in a browser without a window and runs one of these: see JOBS there. To do one by hand,
// in the console of a page of that kind (a test server, never the live site):  (await import("./tools/smoke.js")).start("lists").all()
// A new check = one line with ok(). They only look at what somebody sees or can do, so a different way to build it doesn't break them.
const $ = (s, from = document) => from.querySelector(s), $$ = (s, from = document) => [...from.querySelectorAll(s)];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let checks = [], events = [], resume = null, wake = null, expected = [];
const ok = (what, yes, why = "") => checks.push([what, Boolean(yes), yes ? "" : String(typeof why === "function" ? why() : why)]);
const same = (what, got, want) => ok(what, JSON.stringify(got) === JSON.stringify(want), () => `${JSON.stringify(got)} instead of ${JSON.stringify(want)}`);
async function until(what, yes, ms = 8000) {                    // waits for it; a check only when it doesn't come
  for (const t0 = performance.now(); performance.now() - t0 < ms; await wait(20)) { const v = yes(); if (v) return v; }
  ok(what, false, `not after ${ms / 1000} s`);
  return null;
}
const tell = (e) => { events.push(e); wake?.(); };
const ask = (e) => new Promise((done) => { resume = done; tell(e); });      // something only tools/test.py can do
const click = (s, from) => { const el = typeof s === "string" ? $(s, from) : s; if (!el) throw new Error(`nothing to click: ${s}`); el.click(); return el; };
const type = (el, text) => { el.focus(); el.value = text; el.dispatchEvent(new Event("input", { bubbles: true })); };
const key = (el, k, o = {}) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o }));
const q = (k) => new URLSearchParams(location.search).get(k);
const rows = () => $$("#songs .song"), T = () => Engine.t2k.data();
const ready = () => until("the page is there", () => $(".song, .leaf, .you") && !$("#tabs").hidden, 15000);
const tab = async (k) => { click(`[data-list=${k}]`); await until(`tab ${k}`, () => $(`[data-list=${k}]`).ariaSelected === "true" && !$("#page").getAnimations().length && (k === "story" ? $(".leaf") : k === "you" ? $(".you") : $("#title").textContent)); await wait(60); };
const BAD = /undefined|NaN|\[object/;
const back = async () => { history.back(); await new Promise((done) => addEventListener("popstate", done, { once: true })); await wait(60); };

async function seal(password, snap) {                          // a list, encrypted as the tools do it, on the test server
  const enc = new TextEncoder(), b64 = (u) => btoa(String.fromCharCode(...u));
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode("scrobblestudio-share-v1"), iterations: 600000, hash: "SHA-256" }, base, 512));
  const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bits.slice(0, 32))).slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join(""), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await crypto.subtle.importKey("raw", bits.slice(32), { name: "AES-GCM" }, false, ["encrypt"]), enc.encode(JSON.stringify(snap))));
  await fetch(`/lists/${id}.json`, { method: "POST", body: JSON.stringify({ v: 1, cipher: "AES-256-GCM", iv: b64(iv), data: b64(data) }) });
}

const JOBS = {
  // ---------------------------------------------------------------- the play button: the right recording, or else a filled-in search
  async spotify() {
    await ready(); await tab("t2k");
    const all = await (await fetch("data/top2000_spotify.json")).json(), year = T().years.length - 1, came = (s) => T2kLink.address(s)?.startsWith("spotify:track:test"), list = [...T().byYear[year]].map((id) => T().songs[id]).filter((s) => !came(s));      // not those of the made-up list: its own address goes first
    const sure = list.find((s) => all[`${s.a}|${s.t}`]), not = list.find((s) => all[`${s.a}|${s.t}`] === ""), opened = [], asked = [], real = window.fetch;
    let found = []; ok("a song of each kind", sure && not);
    window.open = (u) => { opened.push(u); return null; };
    window.fetch = (u, o) => { const url = String(u?.url || u); if (!url.startsWith("https://api.spotify.com/")) return real(u, o); asked.push(`${o?.method || "GET"} ${url} ${o?.body || ""}`); return Promise.resolve(new Response(JSON.stringify(url.includes("/search?") ? { tracks: { items: found } } : {}), { status: 200 })); };
    await until("the addresses are there", () => T2kLink.address(sure));
    const press = async (s) => { opened.length = asked.length = 0; const b = document.createElement("button"); await T2kLink.play(s, b); };
    same("proven: that recording", await T2kLink.look(sure), "spotify:track:" + all[`${sure.a}|${sure.t}`]);
    await press(sure); ok("it plays, without a search", asked.some((x) => x.startsWith("PUT ") && x.includes(all[`${sure.a}|${sure.t}`])) && !asked.some((x) => x.includes("/search?")) && !opened.length, () => JSON.stringify([asked, opened]));
    same("a song of your own list: the address that came with it", [...T().byYear[year]].some((id) => came(T().songs[id])), true);
    await press(not); same("not sure: Spotify's search, filled in", opened, [`https://open.spotify.com/search/${encodeURIComponent(`${not.t} ${not.a}`)}`]); ok("and nothing is guessed", !asked.some((x) => x.includes("/search?") || x.startsWith("PUT ")), () => asked.join());
    const hit = (name, album) => ({ name, uri: "spotify:track:" + name.length, artists: [{ name: "De Verzonnen Band" }], album: { name: album, images: [] } }), song = (t) => ({ a: "De Verzonnen Band", t });
    found = [hit("Een liedje", "Live in Carré"), hit("Een liedje - Live", "Het album")]; same("only live ones: none of them", await T2kLink.look(song("Een liedje")), null);
    await press(song("Een liedje")); ok("but a link to the search", /open\.spotify\.com\/search\//.test($("#toast, .toast, [role=status]")?.innerHTML || document.body.innerHTML), "no link");
    found = [hit("Nog een liedje", "Unplugged"), hit("Nog een liedje", "Het album")]; same("the studio one before a live one", await T2kLink.look(song("Nog een liedje")), "spotify:track:14");
    window.fetch = real;
  },
  // ---------------------------------------------------------------- the engine: matching, labels, own lists. No page needed.
  async engine() {
    await Engine.t2k.ready(); await Engine.t2k.origins();
    const { songs, years, byYear, hours } = T(), E = Engine.t2k, find = (a, t) => { const x = E.pair(a, t).t2k; return x && `${x.artist} - ${x.title}`; };
    ok("every edition has 2,000 places, each once", byYear.every((l) => l.every((id) => id >= 0) && new Set(l).size === 2000), () => years.filter((_, i) => byYear[i].some((id) => id < 0)));
    ok("places in the songs and the editions agree", byYear.every((l, i) => l.every((id, p) => songs[id].p[i] === p + 1)));
    ok("broadcast hours start at 1 and go up", Object.values(hours).every((h) => h.from[0] === 1 && h.from.every((x, i) => !i || x > h.from[i - 1]) && h.from.at(-1) <= 2000));
    const QUEEN = "Queen - Bohemian Rhapsody";
    for (const [a, t] of [["Queen", "Bohemian Rhapsody"], ["queen", "BOHEMIAN RHAPSODY"], ["Queen", "Bohemian Rhapsody - 2011 Remaster"], ["Queen", "Bohemian Rhapsody (live)"], ["Queeen", "Bohemian Rhapsody"], ["Queen", "Bohemian Rapsody"], ["Bohemian Rhapsody", "Queen"]]) same(`found: ${a} / ${t}`, find(a, t), QUEEN);
    ok("the, & and accents don't matter", find("Beatles", "Hey Jude") && find("Simon and Garfunkel", "The Boxer") && find("Blof", "Zoutelande"), () => [find("Beatles", "Hey Jude"), find("Simon and Garfunkel", "The Boxer"), find("Blof", "Zoutelande")]);
    same("a made-up song isn't found", find("De Verzonnen Band", "Een liedje dat niet bestaat"), null);
    let own = 0; for (const s of songs) { const x = E.pair(s.a, s.t).t2k; if (x && songs[x.id].a === s.a && songs[x.id].t === s.t) own++; }
    ok("nearly every song finds itself", own / songs.length > .998, `${own} of ${songs.length}`);
    ok("near: a slip, not another word", E.near("queen", "queeen") && !E.near("abba", "abby") && !E.near("queen", "quiet"));
    same("a duet is two artists, a band name one", [E.who("Queen & David Bowie"), E.who("Simon & Garfunkel")], [["queen", "david bowie"], ["simon and garfunkel"]]);
    // labels, worked out here once more from the places
    const last = years.length - 1, count = (k, i) => byYear[i].filter((id) => E.labels(songs[id], i).includes(k)).length;
    same("label new", count("new", last), songs.filter((s) => s.p[last] && !s.p.slice(0, last).some(Boolean)).length);
    same("label evergreen", count("evergreen", last), songs.filter((s) => s.p.every(Boolean)).length);
    same("label climber", count("climber", last), songs.filter((s) => s.p[last] && s.p[last - 1] - s.p[last] >= 250).length);
    same("no labels in the first edition", E.labels(songs[0], 0), []);
    { const f = await (await fetch("data/top2000_flags.json")).json(), y = years[last]; same("Great Escape and Last Call", [count("escape", last), count("last", last)], [f[y].escape.length, f[y].last.length]); ok("an escape was a last call the edition before", years.every((_, i) => !i || byYear[i].every((id) => !E.labels(songs[id], i).includes("escape") || i < 2 || E.labels(songs[id], i - 1).includes("last")))); }
    // an own list
    const L = E.own({ name: "X", people: Engine.people(["Appel", "Banaan"]), lists: [
      { who: "Appel", year: 2024, tracks: [["Queen", "Bohemian Rhapsody"], ["Queeen", "Bohemian Rhapsody"], ["De Verzonnen Band", "Niets"]] },
      { who: "Banaan", year: 2025, tracks: [["De Verzonnen Band", "Niets"], ["Eagles", "Hotel California", 0, "id", "cover"]] }] });
    same("own list: years, and one vote per song per list", [L.years, L.songs.map((s) => s.votes)], [[2024, 2025], [[1, 1], [1, 2], [0, 1]]]);
    same("own list: the most votes first", L.byYear[1].map((id) => L.songs[id].t), ["Niets", "Bohemian Rhapsody", "Hotel California"]);
    same("own list: who voted, and Spotify's address", [L.songs[1].by.map((b) => b.name), L.songs[2].spotify], [["Appel", "Banaan"], ["id", "cover"]]);
    ok("circles differ for everybody", new Set(Engine.people(["Anna", "Anne", "Anton", "An", "Hans-Kees"]).map((p) => p.initials.toLowerCase())).size === 5, () => Engine.people(["Anna", "Anne", "Anton", "An", "Hans-Kees"]).map((p) => p.initials));
    same("countries, also of a duet", [E.countries("Queen"), E.countries("Queen & David Bowie"), E.countries("Eagles"), E.countries("De Verzonnen Band")], [["GB"], ["GB"], ["US"], []]);
    const s = E.suggest("queen", T()); ok("search: the artist first, songs too", s.artists[0].name === "Queen" && s.songs.length === 8, () => JSON.stringify(s.artists));
    const w = await T2kWorld.load(); ok("the map has every country of an artist", (await (await fetch("data/top2000_artists.json")).json()).artists.every((a) => !a[2] || w.land[a[2]]), "a country without land");
  },

  // ---------------------------------------------------------------- the lists on screen
  async lists() {
    await ready();
    const { songs, years } = T(), last = years.at(-1), yi = years.length - 1;
    same("2,000 songs", rows().length, 2000);
    ok("in order", rows().every((li, i) => parseInt($(".pos", li).textContent) === i + 1));
    ok("no undefined anywhere", !BAD.test($("#songs").textContent));
    ok("voted songs have their colour", $(".song.voted"));
    ok("nothing sticks out sideways", document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollWidth);
    // a song: chart, artist, back to the same place
    const li = rows()[30]; click(".open", li); await wait(350);
    ok("a song opens with its chart", li.matches(".on") && $(".plot path.line", li).getAttribute("d"));
    click(".open", li); await wait(480); ok("and closes", !li.matches(".on") && !$(".more", li));
    { const far = (s) => { const p = s.p.filter(Boolean); return p.length > 2 ? Math.max(...p) - Math.min(...p) : 0; }, row = (f) => rows().find((r) => f(far(songs[r.dataset.id]))), at = (r, c) => Math.round(+$(".plot " + c, r).getAttribute("cy"));
      const ends = (r) => { const p = songs[r.dataset.id].p.filter(Boolean); return p.length > 1 ? [Math.min(...p), Math.max(...p)] : [0, 0]; }, by = (f) => rows().find((r) => f(...ends(r)));
      const wide = by((a, z) => a && a < 500 && z > 1500), part = by((a, z) => a > 0 && a < 500 && z > 600 && z < 1000), flat = row((f) => f >= 10 && f <= 250); click(".open", wide); await wait(350); ok("a song that was in every block of 500: no magnifier", !$(".zoom", wide));
      click(".open", part); await wait(350); click(".zoom", part); await wait(420); { const [a, z] = ends(part), y = (p) => Math.round(36 + (p - 1) / 999 * 128); same("never below 1,000: the magnifier shows #1 to #1,000", [at(part, ".best"), at(part, ".worst"), $(".more p", part).textContent], [y(a), y(z), "From #1 to #1,000"]); } click(".open", flat); await wait(350);
      const b = $(".zoom", flat), was = [at(flat, ".best"), at(flat, ".worst")], high = flat.offsetHeight; click(b); await wait(420); same("a nearly flat one: the magnifier fills the height, the card stays as big", [at(flat, ".best"), [99, 138].includes(at(flat, ".worst")), b.getAttribute("aria-label"), flat.offsetHeight], [36, true, "Zoom out", high]);
      click(b); await wait(420); same("and back to #1 to #2000", [at(flat, ".best"), at(flat, ".worst"), b.getAttribute("aria-label")], [...was, "Zoom in"]); click(".open", flat); await wait(480); }
    li.scrollIntoView(); click(".open", li); await wait(100); const at = Math.round(li.getBoundingClientRect().top), id = li.dataset.id;
    click(".bubble", li); await wait(60);
    ok("its artist: bars and only their songs", $("#artist svg g") && rows().length < 100 && q("artist"));
    ok("an artist by itself: nothing undefined", !BAD.test($("#page").textContent));
    await back(); const again = $(`.song[data-id="${id}"]`);
    ok("back: the same song, open, in the same place", again.matches(".on") && Math.abs(again.getBoundingClientRect().top - at) < 3, () => `${at} -> ${again.getBoundingClientRect().top}`);
    // search
    type($("#q"), "queen"); ok("search shows results", $$("#hits .hit").length > 3);
    key($("#q"), "ArrowDown"); key($("#q"), "Enter"); await wait(60);
    ok("an artist filters the list", q("only") === "queen" && rows().length < 100 && $("#found h1").textContent === "Queen");
    click("#clear"); same("clear: the whole list again", rows().length, 2000);
    const gone = songs.find((s) => !s.p[yi] && s.p[yi - 1]); type($("#q"), `${gone.t} ${gone.a}`); click(`#hits [data-song="${gone.id}"]`); await wait(60);
    ok("a song that isn't in this edition says so", $(".song.absent .go"));
    click(".song.absent .go"); await wait(600); ok("and leads to the edition it was in", q("year") && $(".song.on")?.dataset.id === String(gone.id), location.search);
    click("#year"); click(`#menu [data-year="${last}"]`); await wait(60); ok("back to the latest edition", !q("year"));
    for (const text of ["137", "#137"]) { type($("#q"), text); ok(`${text}: the song at that position on top`, $("#hits .hit .ic")?.textContent === "137"); } click("#hits .hit"); await until("and it opens in the list", () => $(".song.on")?.dataset.id === String(songs.find((s) => s.p[yi] === 137).id));
    type($("#q"), "#2001"); ok("no such position", /Nothing found/.test($("#hits").textContent));
    type($("#q"), "zzzzqq"); ok("nothing found says so", /Nothing found/.test($("#hits").textContent)); key($("#q"), "Escape"); ok("Escape closes the results", $("#hits").hidden);
    type($("#q"), "1975"); click('#hits [data-released="1975"]'); await wait(60);
    same("released in a year", $$(".song:not(.absent)").length, songs.filter((s) => s.y === 1975 && s.p[yi]).length); click("#clear");
    type($("#q"), "<b>&\""); ok("odd characters are only text", !$("#hits b:not(.tx b)")); key($("#q"), "Escape"); type($("#q"), ""); key($("#q"), "Escape");
    // change since, badges, hours
    click("#cmp"); click('#menu [data-year="none"]'); await wait(60); ok("changes off", q("since") === "none" && !$(".songs .chg:not(#mini *)"));
    click("#cmp"); click(`#menu [data-year="${last - 5}"]`); await wait(60); ok("changes since another edition", q("since") === String(last - 5) && $(".chg"));
    click("#cmp"); click(`#menu [data-year="${last - 1}"]`); await wait(60);
    // A finger lands on what's on top there, and click() doesn't notice that something lies over it (the bar was dead in v42 and v43 with the filter open).
    const under = (...all) => all.flatMap((s) => $$(s)).filter((e) => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return r.width && y > 0 && y < innerHeight && x > 0 && x < innerWidth && !e.contains(document.elementFromPoint(x, y)); }).map((e) => e.id || e.textContent.trim() || e.className);
    same("nothing lies over the bar and the tabs", under("#bar button", "#q", "#tabs button"), []); click("#sort"); await wait(500); same("nor with the filter open", under("#bar button", "#q", "#tabs button", "#badges .badge"), []); click("#gear"); await wait(700); same("nor over the settings", under("#closeSet", "#addBtn"), []); $("#settings").close(); await wait(400); click("#sort"); await wait(300);
    click("#sort"); const b = $('[data-has="new"]'), n = Number($("small", b).textContent.replace(/\D/g, "")); click(b); await wait(60);
    same("a badge filters, with the number it says", rows().length, n); ok("and is in the address", q("label") === "new");
    click('[data-has="new"]'); click("#sort"); await wait(60);
    ok("broadcast hours are there", $(".hour > h2 b"));
    { const can = (e) => getComputedStyle(e).userSelect; ok("words on the page can't be selected, what you type can", can($(".song")) === "none" && can($("#title")) === "none" && can($("#q")) === "text"); }
    click("#gear"); ok("settings open", $("#settings").open); same("the parts of it", $$("#settings section:not([hidden]) h3").map((x) => x.textContent).filter((x) => !/^(Combine|Notif)/.test(x)), ["Lists", "Connections"]); ok("Connections folded, and says who's connected", !$("#conn").open && /^(None yet|.* connected)$/.test($("#connText").textContent) && !$("#spOn").offsetWidth); click("#conn summary"); await wait(30); ok("and opens", $("#conn").open && $("#spText").offsetWidth); click("#closeSet");
    { const h = (i) => $$(".heart")[i], id = (i) => rows()[i].dataset.id, two = [id(3), id(7)]; ok("no song is liked yet", !$('.heart[aria-pressed="true"]'));
      click(h(3)); click(h(7)); click(h(9)); click(h(9)); ok("a heart marks the song, and off again", $$('.heart[aria-pressed="true"]').length === 2 && !$(".song.on")); click("#sort"); same("the filter knows how many", $('[data-has="liked"] small').textContent, "2");
      click('[data-has="liked"]'); await wait(60); same("only the liked ones", rows().map((r) => r.dataset.id), two); same("in the address", q("label"), "liked"); same("kept on this device", JSON.parse(localStorage["t2k-likes"]).length, 2); click('[data-has="liked"]'); click("#sort"); await wait(60); }
    // live (on localhost it's always the 28th of December)
    ok("no bar while the radio is off", $("#drop").hidden);
    ok("the live button", !$("#live").hidden); click("#live"); await wait(150); const h = $(".hour > h2.now");
    { const li = $(".song.airs")?.getBoundingClientRect(), top = h?.getBoundingClientRect().top, bar = $("#bar").getBoundingClientRect().bottom;      // the heading: at the bar, or right above the song when that's the first of its hour
      ok("brings you to the song on air, in the middle", li && Math.abs((li.top + li.bottom) / 2 - innerHeight / 2) < 60, () => JSON.stringify(li)); ok("under the heading of its hour", li && top > bar - 5 && top < li.top, () => `${top}, the bar ends at ${bar}`); }
    const airs = $(".song.airs"), box = airs?.getBoundingClientRect(), airId = Number(airs?.dataset.id), airPos = T().byYear.at(-1).indexOf(airId) + 1;
    ok("and to one song, in the middle of the page", $$(".song.airs").length === 1 && box.top > $("#bar").getBoundingClientRect().bottom + 40 && box.bottom < innerHeight, () => box?.top);
    ok("a song of that hour", h.parentNode.contains(airs) && airPos > 0, airPos); ok("a link to what Radio 2 played", $("em a", h)?.href === "https://www.nporadio2.nl/gedraaid");
    ok("the length of every song", T().seconds[last].length === 2000 && T().seconds[last].every((x) => x >= 80 && x <= 1600));
    scrollTo(0, 3000); await wait(80); ok("the button to the top", !$("#top").hidden);
    // the own list
    await tab("own"); const own = rows().length; ok("the own list, with who voted", own > 10 && rows().every((li) => $("[data-voter]", li)));
    ok("nothing undefined in it", !BAD.test($("#page").textContent));
    const v = $("[data-voter]"), name = v.dataset.voter; click(v); await wait(60);
    ok("a voter's own votes", q("voter") && rows().every((li) => $$("[data-voter]", li).some((x) => x.dataset.voter === name)) && $("#found h1").textContent.startsWith(name)); ok("no name in the address", !decodeURIComponent(location.search).includes(name), location.search);
    await back(); same("back: all of them", rows().length, own);
    ok("only their own places in the rows", !$(".song .nl")); const nl = $$(".song").find((li) => { click(".open", li); if ($("button.nl", li)) return true; click(".open", li); }), top = $(".nl", nl).dataset.top; ok("opened: the Top 2000 by name", /^\d+Position in the Top 2000/.test($(".nl", nl).textContent.trim())); { const r = (x) => $(x, nl).getBoundingClientRect(), mid = (x) => (x.left + x.right) / 2, d = $(".nl .chg", nl); ok("under the title, in line with its own place and change", r(".nl").top >= r("h2").bottom && r(".nl").bottom <= r(".who").top && Math.abs(mid(r(".nl b")) - mid(r(".pos"))) < 1.5 && (!d || Math.abs(d.getBoundingClientRect().right - $(".chg:not(.nl *)", nl).getBoundingClientRect().right) < 1.5)); } await wait(300); click(".nl", nl); await wait(1500);
    ok("its place in the Top 2000 leads there", q("list") === "t2k" && $(".song.on")?.dataset.id === top); await back(); ok("and back", q("list") === "own");
    // what's in the address, also nonsense
    for (const [a, yes] of [[`?list=t2k&year=2005&song=0`, () => $(".song").dataset.id === "0" && rows().length === 1], ["?list=t2k&label=record", () => $("#found h1").textContent === "Record"], ["?list=t2k&year=1&since=x&artist=zz&song=length&label=constructor&released=0", () => rows().length === 2000], ["?list=t2k&artist=queen&year=1999", () => $("#title").textContent === "Queen"]]) {
      history.pushState({}, "", a); dispatchEvent(new PopStateEvent("popstate", { state: null })); await wait(80); ok(`address ${a}`, yes(), location.search);
    }
  },

  async editions() {                                            // every edition of the Top 2000, with and without changes
    await ready();
    for (const y of T().years) {
      history.pushState({}, "", `?list=t2k&year=${y}`); dispatchEvent(new PopStateEvent("popstate", { state: null })); await wait(10);
      const text = $("#songs").textContent, i = T().years.indexOf(y);
      ok(`edition ${y}`, rows().length === 2000 && !BAD.test(text) && $("#year b").textContent === String(y) && Boolean($(".songs .chg:not(#mini *)")) === i > 0 && Boolean($(".hour")) === Boolean(T().hours[y]));
    }
  },

  // ---------------------------------------------------------------- the tabs and Stats, for every voter
  async tabs({ shots }) {
    await ready();
    await tab("own"); if (shots) await ask({ shot: "own" });
    await tab("t2k"); if (shots) await ask({ shot: "t2k" });
    await tab("you");
    const names = $$(".you [data-me]").map((b) => b.dataset.me); ok("Stats asks who you are", names.length > 1);
    for (const [i, name] of names.entries()) {
      click($$(".you [data-me]").find((b) => b.dataset.me === name)); await wait(40);
      const y = $(".you"), all = Number($(".ring text").textContent);
      ok(`Stats of voter ${i + 1}`, $("h1", y).textContent === name && !BAD.test(y.textContent) && $$(".pane", y).length >= 5, () => y.textContent.match(BAD) || $$(".pane", y).length);
      ok(`nothing sticks out (voter ${i + 1})`, document.documentElement.scrollWidth <= innerWidth);
      same(`the ring adds up (voter ${i + 1})`, $$(".fates b").reduce((n, b) => n + Number(b.textContent), 0), all);
      const rank = $$(".ten em").map((e) => [Number($("i", e).textContent), Number(e.lastChild.textContent.replace(/\D/g, "")) || 1e5]); ok(`the most votes first, then the Top 2000 (voter ${i + 1})`, rank.every(([v, p], k) => !k || v < rank[k - 1][0] || (v === rank[k - 1][0] && p >= rank[k - 1][1])), () => JSON.stringify(rank.slice(0, 9)));
      let n = 0; for (const year of $$(".votes .years [data-year]").map((b) => b.dataset.year).filter(Boolean)) { click(`.votes .years [data-year="${year}"]`); n += Number($(".ring text").textContent); }
      same(`its years add up too (voter ${i + 1})`, n, all);
      const ys = $$(".votes .years [data-year]").map((b) => Number(b.dataset.year)); ok("All first, then the newest year", !ys[0] && ys.slice(1).every((y, i, a) => !i || y < a[i - 1]));
      click('.votes .years [data-year=""]'); click(".fates button"); const part = Number($(".ring text").textContent); same(`a part of the ring (voter ${i + 1})`, part, Number($(".fates [aria-pressed=true] b").textContent));
      click('.votes [data-song]'); ok(`a song unfolds (voter ${i + 1})`, $(".about .facts") && !BAD.test($(".about").textContent));
      for (const d of $$(".match")) d.open = true; ok(`the others (voter ${i + 1})`, !BAD.test(y.textContent));
      if (shots) { for (const d of $$(".match")) d.open = false; click(".fates button"); scrollTo(0, 0); await wait(300); await ask({ shot: `stats-${i + 1}` }); }
    }
    const b = $(".about [data-top]"); if (b) { click(b); await wait(1500); ok("from Stats to the Top 2000", q("list") === "t2k" && $(".song.on")); await back(); ok("and back to Stats", q("list") === "you" && $(".you")); }
    for (const k of ["story", "you", "t2k", "own", "story"]) { await tab(k); same(`tab ${k} is in the address`, q("list"), k); }
    ok("no list below Wrapped", document.body.matches(".view.tale") && !$("#extra").hidden);
  },

  // ---------------------------------------------------------------- every page of Wrapped, for every voter and year, as it ends
  async pages({ shots, share, linked, part: [part, parts] }) {
    await ready();
    document.head.insertAdjacentHTML("beforeend", "<style>*, *::before, *::after { transition: none !important; animation: none !important } .fills, .goon { display: none !important }</style>");
    let canvas = null; const blob = HTMLCanvasElement.prototype.toBlob, load = HTMLAnchorElement.prototype.click;
    HTMLCanvasElement.prototype.toBlob = function (...a) { canvas = this; return blob.apply(this, a); }; HTMLAnchorElement.prototype.click = function () { if (!this.download) load.call(this); };
    navigator.share = async () => {};                           // the phone's own menu would wait for a finger
    await tab("story");
    const names = $$(".cover [data-me]").map((b) => b.dataset.me), kinds = new Set(); let alone = 0; ok("Wrapped asks who you are", names.length > 1);
    for (const [i, name] of names.entries()) {
      if (i % parts !== part) continue;
      window.again?.();                                         // chance starts over for each voter, so the pictures are the same however the work is divided
      click($$(".cover [data-me]").find((b) => b.dataset.me === name)); await wait(30);
      const years = $$(".cover [data-wrapped]").map((b) => b.dataset.wrapped); if (!years.length) years.push(null);
      for (const year of years) {
        window.again?.(); if (year !== null) { click(`.cover [data-wrapped="${year}"]`); await wait(30); }
        let box = $("#leaves"), leaves = $$(".leaf"); const who = `voter ${i + 1}${year ? " " + year : ""}`;
        ok(`${who}: enough pages`, leaves.length > 2); if (year && Number(year) < T().years.at(-1) - 2) { alone++; ok(`${who}: a year apart, nothing about the others`, !$(".leaf.hall, .leaf.missed") && !/groep|Muzikale match|Smaken|Alleen jij|vrienden/.test($("#leaves").textContent)); } { const t = $$(".leaf [data-tune]").map((el) => el.dataset.tune); ok(`${who}: no song plays twice`, new Set(t).size === t.length, t.join()); } ok(`${who}: dots for all of them`, $$(".dotsv i").length === leaves.length);
        for (let n = 0; n < leaves.length; n++) {
          let leaf = leaves[n];
          if (n) key(box, "ArrowDown");
          const kind = leaf.className.replace(/\b(leaf|in|calm|out|pinned|close|busy|crewed|landed|t-\w+)\b/g, "").trim() || leaf.querySelector(".name span")?.textContent || "page", where = `${who}, page ${n} (${kind})`;
          kinds.add(kind);
          if (!(await until(`${where} comes up`, () => leaf.matches(".in") || leaf.closest(".pair") && Math.abs(leaf.getBoundingClientRect().top) < 2))) continue;
          let stage = leaf.closest(".pair") && $(".stage");
          await until(`${where} is ready`, () => (!leaf.isConnected ? true : leaf.matches(".made") ? stage.matches(".asked") && $(".wall").answer : leaf.matches(".spin") ? stage.matches(".calls") && $$(".leaf.spin")[stage.wheel.page] === leaf : leaf.matches(".world") ? leaf.matches(".pinned") : leaf.matches(".tried, .aged, .crewed") ? leaf.done : true));
          if (!leaf.isConnected) { leaves = $$(".leaf"); box = $("#leaves"); leaf = leaves[n]; stage = null; ok(`${where}: without covers the cards of who has no Spotify`, !$(".stage") && $$(".dotsv i").length === leaves.length); await wait(60); }
          if (leaf.matches(".hall")) {                          // the reel: a cloth, a tap, who won it, on to the next; at the end all of them
            const reel = $(".strook", leaf), all = !window.walked, songs = [], P = $$(".paneel:not(.zaal)", leaf), last = P.length - 1, was = localStorage.getItem("t2k-hall"), fits = (el) => { const d = $(":scope > div", el), r = d.getBoundingClientRect(), b = $(".bolletjes", leaf).getBoundingClientRect().top; return r.top >= -1 && r.bottom <= b + 2 && d.scrollHeight <= d.clientHeight + 2 && [...d.children, ...$$(".takes > *", d)].every((x) => { const q = x.getBoundingClientRect(); return !q.height || (q.bottom <= b + 2 && q.left >= -1 && q.right <= innerWidth + 1); }); };
            localStorage.setItem("t2k-hall", JSON.stringify({ roffel: .5, verder: 0 })); window.walked = true;      // the first one who comes by: every prize; the others: the first and the last
            const at = async (i) => { reel.scrollTo({ left: i * reel.clientWidth, behavior: "instant" }); await wait(260); };
            ok(`${where}: nobody has a name yet`, P.length > 1 && P.length < 9 && !P.some((el) => el.matches(".unveiled")) && !$(".work.open", leaf));
            for (let k = 0; k <= last; k += all ? 1 : last) {
              const el = P[k], what = el.dataset.prize; await at(k); ok(`${where}: ${what}: nothing given away`, $$(".takes > *", el).every((x) => getComputedStyle(x).opacity === "0") && getComputedStyle($(".face", el)).visibility === "hidden"); $(".tik", el).click(); await wait(1500);
              const won = $$("strong span", el).map((x) => x.textContent.replace(/^& /, "")); ok(`${where}: ${what}: who won`, el.matches(".unveiled") && won.length === new Set(won).size && won.length > 0 && won.length < 4 && $$(".stand .frame", el).length === won.length && $$(".takes > *", el).every((x) => getComputedStyle(x).opacity === "1"), won.length); songs.push($(".beam", el)?.dataset.own);
              ok(`${where}: ${what}: it fits`, fits(el), () => { const d = $(":scope > div", el); return `${d.scrollHeight} in ${d.clientHeight}; ${[...d.children, ...$$(".takes > *", d)].map((x) => `${x.className || x.tagName} ${Math.round(x.getBoundingClientRect().bottom)}`)} dots ${$(".bolletjes", leaf).getBoundingClientRect().top}`; });
              const ids = $$(".rows [data-own]", el).map((x) => x.dataset.own); ok(`${where}: ${what}: its songs, each once`, new Set(ids).size === ids.length && !ids.includes(songs.at(-1)) && (!/Jong van|Oudste|Hipster|Wereld|Einzel/.test(what) || !ids.length));
            }
            ok(`${where}: every prize its own song`, songs.every(Boolean) && new Set(songs).size === songs.length, songs.join());
            await at(P.length); ok(`${where}: at the end the winners side by side`, leaf.hall.done() && $$(".work.open", leaf).length === (all ? P.length : 2) && fits($(".zaal", leaf)) && $$(".work", leaf)[0].getBoundingClientRect().top === $$(".work", leaf)[1].getBoundingClientRect().top); if (all) ok(`${where}: the wall is full`, $(".zaal .ask", leaf).textContent.includes("vol"));
            was === null ? localStorage.removeItem("t2k-hall") : localStorage.setItem("t2k-hall", was);
          }
          if (leaf.matches(".made")) {                          // the words below the covers: green, red or yellow
            const T = Engine.t2k.data(), at = year ? T.years.indexOf(Number(year)) : T.years.length - 1, wrong = [];
            for (const b of $$(".wall button")) {
              b.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse", clientX: b.getBoundingClientRect().x + b.offsetWidth / 2, clientY: b.getBoundingClientRect().y + b.offsetHeight / 2 }));
              const t = $(".which b").textContent.replace("⭐ ", ""), a = $(".which span").textContent, hit = Engine.t2k.pair(a, t).t2k, p = hit == null ? [] : T.songs[hit.id].p, want = !p[at] ? "missed" : p.slice(0, at).some(Boolean) ? "made" : "debut";
              if ($(".which").dataset.how !== want || ($(".which b").textContent.startsWith("⭐") !== (want === "debut")) || Boolean($(".which em")) !== (want !== "missed")) wrong.push(`${t}: ${$(".which").dataset.how}, not ${want}`);
            }
            $(".wall").clear(); ok(`${where}: each cover says whether it made the list`, !wrong.length, () => wrong.join("; "));
          }
          if (leaf.matches(".aged")) {
            const box = $(".ages", leaf), rows = $(".rows", leaf), on = () => $$('.tens [aria-pressed="true"]', box).map((b) => b.dataset.ten).join(), was = on(), other = $$(".tens button:not(:disabled)", box).find((b) => b.dataset.ten !== was), ten = (li) => String(Math.floor($("em", li).textContent / 10) * 10);
            const under = [...$$(".tens button:not(:disabled)", box), $("li.mine .srow", rows)].filter(Boolean).filter((el) => { const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2); return !el.contains(hit); });
            ok(`${where}: nothing lies on top of the decades and the list`, !under.length, () => under.map((el) => el.textContent).join(", "));
            ok(`${where}: the list is at your decade`, $$("li.mine", rows).length && $$("li.mine", rows).every((li) => ten(li) === was), was);
            if (other) {
              click(other); await wait(400); const seen = $$("li", rows).filter((li) => li.offsetHeight);
              ok(`${where}: another decade, and only its votes`, on() === other.dataset.ten && seen.length && seen.length === $$("li.mine", rows).length && seen.every((li) => ten(li) === on()), () => `${on()}: ${seen.map(ten)}`);
              rows.scrollTop = 1e4; await wait(60); ok(`${where}: scrolling the list leaves the decade alone`, on() === other.dataset.ten, on());
              click(`.tens [data-ten="${was}"]`, box); await wait(400); ok(`${where}: and back`, on() === was);
            }
          }
          ok(`${where}: no song leads away from Wrapped`, !$("button[data-own], a", leaf));
          if (leaf.matches(".crewed")) {
            const n = Number($("h2 + .say", leaf).textContent.match(/\d+/)?.[0]), all = new Set($$(".crew li", leaf).map((el) => el.textContent)), name = $("h2 .fit", leaf).textContent, m = all.size, end = Math.round(T2kCrew.turned(1e6, m)), all2 = [...Array(120).keys()].map((i) => T2kCrew.turned(i * T2kCrew.stops(m) / 119, m));
            const list = await fetch("data/own-test.json").then((r) => r.json());
            ok(`${where}: the wheel stops at who it's about, and that's the title`, $(".crew .it", leaf).textContent === name && $$(".crew li", leaf).indexOf($(".crew .it", leaf)) === end + T2kCrew.PAD && $$(".crew li", leaf)[T2kCrew.PAD].textContent !== name && leaf.matches(".landed") && getComputedStyle($("h2", leaf)).visibility === "visible" && getComputedStyle($(".crew", leaf)).display === "none", name);
            ok(`${where}: it stands still first, is pulled back, goes too far and springs back`, all2[4] === 0 && Math.min(...all2) < -1 && Math.max(...all2) > end + .3 && Math.max(...all2) < end + .5 && all2.at(-1) === end);
            ok(`${where}: every friend, and not you`, m > 1 && !all.has(who) && [...all].every((x) => list.people.includes(x)), [...all].join());
            ok(`${where}: says how many you share`, Number.isFinite(n) && (!$(".rows", leaf) || n === $$(".rows li", leaf).length), $(".say", leaf).textContent);
          }
          if (/Smaken verschillen/.test(leaf.textContent) && /favoriet/.test(leaf.textContent)) {
            const list = await fetch("data/own-test.json").then((r) => r.json()), him = list.him?.[$("h2 .fit", leaf).textContent], as = ["hem", "haar", "hen"].includes(him) ? ` van ${him}` : "";
            ok(`${where}: whose favourite it is`, $(".say", leaf).textContent.includes(`Maar deze favoriet${as} ken je vast!`), $(".say", leaf).textContent);
          }
          const cover = leaf.dataset.cover && linked; if (cover) await wait(60);
          await wait(30);
          const seen = stage || leaf, text = seen.innerText, div = leaf.matches(".intro") ? null : seen.firstElementChild?.matches(".sleeve") ? seen.children[1] : seen.querySelector(":scope > div");
          ok(`${where}: nothing undefined`, !BAD.test(text), text.match(BAD));
          if (leaf.matches(".cover")) ok(`${where}: clear of the tabs`, Math.max(...[...div.children].map((el) => el.getBoundingClientRect().bottom)) <= $("#tabs").getBoundingClientRect().top, "it runs on below them");
          else if (leaf.matches(".spin") && $(".stage .disc .best")) { const words = $(".duel > :last-child").getBoundingClientRect(), rim = $(".stage .disc .best").getBoundingClientRect().top; ok(`${where}: the words stay above the wheel`, words.bottom <= rim, `${words.bottom} ${rim}`); }
          else if (div && $(".sum", leaf)) { const l = $(".sum", leaf), e = $(".end", leaf); ok(`${where}: every line in sight, the buttons too`, l.scrollHeight <= l.clientHeight + 2 && e.getBoundingClientRect().bottom <= $("#tabs").getBoundingClientRect().top && $$("*", e).every((x) => x.getBoundingClientRect().right <= innerWidth - 20), `${l.scrollHeight} in ${l.clientHeight}, ${e.getBoundingClientRect().bottom}`); }
          else if (div && !stage && !leaf.matches(".hall")) ok(`${where}: it all fits`, div.scrollHeight <= div.clientHeight + 4 && div.scrollWidth <= div.clientWidth + 26, () => `${div.scrollWidth} × ${div.scrollHeight} in ${div.clientWidth} × ${div.clientHeight}`);
          const out = $$("h2, h3, p, b, strong, small, em, button", seen).filter((el) => !el.closest(".lists, .disc, .graph, .strip, .rows, .paneel:not(.zaal), [hidden]") && getComputedStyle(el).visibility !== "hidden").filter((el) => { const r = el.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); });
          ok(`${where}: nothing sticks out`, !out.length, () => out.map((el) => `${el.tagName}.${el.className} "${el.textContent.slice(0, 30)}"`).join(", "));
          if (!leaf.matches(".skip")) ok(`${where}: has a number (ORDER in js/t2kyou.js)`, /^\d+b?$/.test($(".nr").textContent), $(".nr").textContent);
          if (shots) await ask({ shot: `${i + 1}-${year || "now"}-${String(n).padStart(2, "0")}` });
          const b = $$(".share, [data-share]", seen).find((x) => !x.hidden && getComputedStyle(x).visibility !== "hidden");
          if (share && b) {
            canvas = null; click(b); await until(`${where}: an image to share`, () => canvas && !b.disabled);
            if (canvas) {
              const g = canvas.getContext("2d").getImageData(0, 0, 1080, 1920).data, tones = new Set(); for (let k = 0; k < g.length; k += 4 * 997) tones.add(`${g[k]},${g[k + 1]},${g[k + 2]}`);
              ok(`${where}: the image isn't empty`, canvas.width === 1080 && canvas.height === 1920 && tones.size > 2, tones.size);
              if (shots) await ask({ shot: `${i + 1}-${year || "now"}-${String(n).padStart(2, "0")}-image`, data: canvas.toDataURL() });
            }
          }
        }
        key(box, "Home"); await until("back to the cover", () => leaves[0].matches(".in"));
      }
    }
    ok("most kinds of pages came by", kinds.size >= 10, [...kinds].join(", "));
  },

  // ---------------------------------------------------------------- Wrapped with its animations: it plays from the first to the last page by itself
  async moving() {
    localStorage.setItem("t2k-tempo", "10"); await ready(); await tab("story");
    click(".cover [data-me]"); await wait(100);
    const leaves = $$(".leaf"), box = $("#leaves"), here = () => leaves.findIndex((l) => l.closest(".pair") ? Math.abs(l.getBoundingClientRect().top) < 2 : l.matches(".in") && Math.abs(l.getBoundingClientRect().top) < 2);
    key(box, "ArrowDown");
    for (let i = 1; i < leaves.length; i++) {
      const kind = leaves[i].className.replace("leaf ", "");
      if (!(await until(`page ${i} (${kind}) comes by itself`, () => here() === i, 25000))) return;
      ok(`page ${i}: tabs only at the ends`, document.body.matches(".bare") === (i < leaves.length - 1));
      const r = $(".waits [type=range]"); r.value = .5; r.dispatchEvent(new Event("input", { bubbles: true }));
      if (leaves[i].matches(".spin")) { await until(`page ${i}: the wheel stops`, () => $(".stage").matches(".spun"), 15000); const b = $(".stage .disc .best"); ok(`page ${i}: at its song`, !$(".stage").matches(".none") ? b && Math.abs(b.getBoundingClientRect().left + b.getBoundingClientRect().width / 2 - innerWidth / 2) < 3 : true, () => b?.getBoundingClientRect().left); }
    }
    ok("the last page is everything in short", $(".leaf.in .sum"));
    click(".leaf.in [data-again]"); await wait(200); ok("Opnieuw: from the start", $(".leaf.cover").matches(".in") || $("#leaves").scrollTop === 0);
  },

  // ---------------------------------------------------------------- Wrapped without dev mode, on a phone where things were changed before
  async real() {
    Object.assign(localStorage, { "t2k-dev": "1", "t2k-tempo": "9", "t2k-tempos": '{"kalender":9}', "t2k-waits": '{"kalender":-5}', "t2k-locks": '{"kalender":{"pace":4,"wait":-5}}', "t2k-wheel": '{"kop":900}', "t2k-hall": '{"lijst":"goud","roffel":3}' });
    await ask({ reload: "?list=story&dev=0", then: "real2", checks: checks.splice(0) });
  },
  async real2() {
    await ready(); await tab("story"); click(".cover [data-me]"); await wait(100);
    const gone = () => $$(".devs, .waits, .tempo, .reset, .nr, .trying, .afstel, [data-copy]"), box = $("#leaves");
    ok("no switch and no controls", !gone().length && !document.body.matches(".dev"), () => gone().map((el) => el.className).join()); ok("what was changed doesn't count", T2kRad.get("kop") === 250 && !Object.keys(T2kHall.changed()).length);
    ok("the pages are all there", $$(".leaf").length > 10 && $(".leaf.hall").dataset.lijst === "glas");
    key(box, "ArrowDown"); await until("the sound", () => $(".leaf.loud.in")); ok("without a switch", !$("#along").getClientRects().length);
    await until("on by itself: the calendar", () => $(".leaf.intro.in"), 9000); await until("and the mosaic", () => $(".mosaic").getBoundingClientRect().top < 2, 25000);
    ok("still nothing to set", !gone().length);
  },

  // ---------------------------------------------------------------- the first page in all its versions, the page about the sound, and the five countries
  async landing() {
    await ready(); await tab("story"); const me = () => localStorage["t2k-me"], names = $$(".cover [data-me]").map((b) => b.dataset.me);
    const pick = async (what, el, to, i) => { el.scrollTo({ ...to, behavior: "smooth" }); await until(`${what}: stops at a name, and that's you`, () => me() === names[i], 5000); await wait(300); ok(`${what}: it's still in the middle`, $(".reel .at [data-me]")?.dataset.me === names[i]); };
    ok("nobody yet", !me() && $(".drum .at.none")); await pick("the wheel", $(".drum"), { top: 3 * $(".drum li").offsetHeight }, 2);
    await pick("the wheel once more", $(".drum"), { top: 4 * $(".drum li").offsetHeight }, 4);
    click("[data-way=plaat]"); await wait(200); await pick("the record", $(".plate"), { left: 110 }, 1);
    { const deep = $$(".plate li > *").map((x) => parseFloat(x.style.top)); ok("each name further in than the one before, along the groove", deep.every((y, i) => !i || y > deep[i - 1]) && $$(".plate textPath").length === names.length, deep.join()); }
    for (const way of ["biljet", "knoppen", "plaat", "rad"]) { click(`[data-way=${way}]`); await wait(100); click($$(".cover [data-me]")[0]); await until(`${way}: a tap on a name`, () => me() === names[0]); await wait(900); }
    ok("and the wheel turned to it", $(".drum .at [data-me]")?.dataset.me === names[0]);
    ok("without a wheel for the years: the list of them", !$(".spinner") && $(".edition summary")); click("[data-yearly]"); await wait(100);
    { const w = () => $(".spinner"), n = $$(".spinner li").length, year = () => $(".spinner [aria-pressed=true]").textContent, first = year(); ok("the years on a wheel beside it", n > 1 && w().getBoundingClientRect().top === $(".reel").getBoundingClientRect().top && $(".spinner .at").textContent === first);
      w().scrollTo({ top: $(".spinner li").offsetHeight, behavior: "smooth" }); await until("it stops at another year", () => year() !== first, 5000); await wait(300); ok("which is in the middle", $(".spinner .at").textContent === year() && $(".reel .at [data-me]")?.dataset.me === names[0]);
      click($$(".spinner button")[0]); await until("a tap: back to the first", () => year() === first); await until("and it turns to it", () => $(".spinner .at").textContent === first && w().scrollTop < 1, 3000);
      click("[data-yearly]"); await wait(100); ok("without that wheel: the list of years", !w() && $(".edition summary")); }
    click(".edition [data-wrapped]:not(.on)"); await wait(200); ok("another year", $(".edition summary").textContent !== $$(".edition [data-wrapped]")[0].textContent);
    const bar = () => $$(".nr, .tempo, .reset, .trying").some((el) => el.getClientRects().length), box = $("#leaves"), seen = new Set();
    ok("dev mode: the controls", bar()); click(".devs"); await wait(50); ok("and without it none, but the switch", !bar() && $(".devs").getClientRects().length); click(".devs"); ok("back again", bar());
    key(box, "ArrowDown"); await until("then the sound", () => $(".leaf.loud.in")); await until("which goes on by itself", () => $(".leaf.intro.in"), 12000);
    key($("#leaves"), "End"); await until("the last page", () => $(".leaf.in .sum")); await wait(1200); ok("the countries come right after your age", $(".world").previousElementSibling.matches(".aged")); $("#leaves").scrollTop = $(".world").offsetTop;
    await until("the countries, then the songs of the first", () => { const b = $(".spot.on"); if (b) seen.add(b.innerText); return $(".leaf.world.pinned"); }, 25000);
    ok("counted down, only those with votes", seen.size > 1 && seen.size < 5 && [...seen].every((x) => /\n[1-9]\d* stem/.test(x)), () => [...seen].join(" | ")); ok("its list, without places", $$(".world .rows li").length > 0 && !$(".world .rows em"));
  },

  // ---------------------------------------------------------------- turning the pages by hand: finger, wheel, dots, sideways
  async hands() {
    localStorage.setItem("t2k-tempo", "10"); localStorage.setItem("t2k-waits", JSON.stringify(Object.fromEntries(["kalender", "lijst gehaald", "land stijgt", "jij stijgt", "land nieuw", "jij nieuw", "land daalt", "jij daalt"].map((k) => [k, -5]))));
    await ready(); await tab("story"); click(".cover [data-me]"); await wait(300);
    const box = $("#leaves"), at = () => $$(".dotsv i").findIndex((d) => d.matches(".on")), still = async () => { for (let y = -1; y !== box.scrollTop || box.style.scrollSnapType; await wait(60)) y = box.scrollTop; await wait(250); };
    const swipe = async (from, to, x0 = 200, x1 = x0, target = box, steps = 8) => {
      const el = target, touch = (t, x, y) => { const f = new Touch({ identifier: 1, target: el, clientX: x, clientY: y }), up = t === "touchend"; el.dispatchEvent(new TouchEvent(t, { bubbles: true, cancelable: true, touches: up ? [] : [f], targetTouches: up ? [] : [f], changedTouches: [f] })); };
      const point = (t, x, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 7, isPrimary: true, clientX: x, clientY: y }));
      point("pointerdown", x0, from); touch("touchstart", x0, from);
      for (let i = 1; i <= steps; i++) { await wait(16); const x = x0 + (x1 - x0) * i / steps, y = from + (to - from) * i / steps; point("pointermove", x, y); touch("touchmove", x, y); }
      point("pointerup", x1, to); touch("touchend", x1, to); await still();
    };
    await swipe(700, 350); same("a flick up: the next page", at(), 1);
    await swipe(300, 700); same("and down: back", at(), 0);
    await swipe(500, 470, 200, 200, box, 30); same("a little pull: it stays", at(), 0);
    for (let i = 0; i < 2; i++) { box.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true })); await wait(30); } await still(); same("two notches of the wheel", at(), 1);
    key(box, "End"); await still(); same("End: the last page", at(), $$(".leaf").length - 1); key(box, "Home"); await still(); same("Home", at(), 0);
    const spin = $$(".leaf").findIndex((l) => l.matches(".spin")), dots = $(".dotsv"), r = dots.getBoundingClientRect(), y = r.top + 10 + (r.height - 20) * (spin + .5) / dots.children.length;
    dots.setPointerCapture = () => {}; for (const t of ["pointerdown", "pointermove", "pointerup"]) dots.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 9, clientX: r.left + 10, clientY: y }));
    const stage = $(".stage"), first = await until("the wheel turns with what the country chose", () => stage.wheel?.turns && !stage.matches(".spun") && Number(getComputedStyle($(".duel > div", stage).lastChild).opacity) === 1 && performance.now(), 25000); ok("that's what it says", /^Nederland koos/.test($(".duel > div", stage).textContent));
    await swipe(500, 200, 200, 200, box, 10); same("a swipe up while it turns: it stays", at(), spin); key(box, "ArrowDown"); await wait(300); same("an arrow too", at(), spin);
    await until("then it goes", () => Number(getComputedStyle($(".duel > div", stage)).opacity) < .9); ok("two seconds to read it, and while it brakes", performance.now() - first > 2900 && performance.now() - first < 4300, performance.now() - first);
    await until("the dots lead to the wheel, and it stops", () => stage.matches(".calls"), 25000);
    same("the page of that dot", at(), spin);
    await swipe(500, 505, 60, 330, stage); ok("a swipe to the right: all of them", stage.matches(".listed") && $$(".lists li").length > 1);
    await swipe(500, 505, 330, 60, stage); ok("and away", !stage.matches(".listed")); await wait(400);
    await swipe(500, 505, 330, 60, stage); await wait(400); ok("a swipe to the left, where the arrow points: too, from the right", stage.matches(".listed.right") && $(".lists").getBoundingClientRect().left >= 0 && $(".lists").getBoundingClientRect().right <= innerWidth); await swipe(500, 505, 60, 330, stage); ok("and away again", !stage.matches(".listed")); same("no other tab from there", q("list"), "story");
    const s = $(".tempo input"); s.value = 6; s.dispatchEvent(new Event("input", { bubbles: true })); ok("the speed slider", Object.keys(JSON.parse(localStorage["t2k-tempos"])).length === 1);
    click("[data-lock]"); ok("a page on its lock", $(".waits.shut") && $(".waits [type=range]").disabled); click("[data-lock]"); ok("and open again", !$(".waits.shut"));
    // one button for everything that was changed
    { let text = ""; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { text = t; } } }); const was = localStorage["t2k-hall"]; localStorage["t2k-hall"] = '{"roffel":3,"lijst":"glas"}'; T2kRad.set("kop", 500);
      click(".waits [data-copy]"); await wait(50); const all = JSON.parse(text.slice(text.indexOf("{"))); same("copied: the wheel and the hall", [all.rad, all.galerij], [{ kop: 500 }, { roffel: 3 }]); ok("the speeds and the autoplay", all.snelheid && all.autoplay, text);
      T2kRad.set("kop", 250); if (was) localStorage["t2k-hall"] = was; else delete localStorage["t2k-hall"]; }
    // the panel for the wheel, in dev mode
    { const el = $(".afstel"), was = localStorage["t2k-wheel"], go = (k, v) => { const r = $(`[data-k="${k}"] input`, el); r.value = v; r.dispatchEvent(new Event("input", { bubbles: true })); };
      ok("the wheel has a panel", el && !el.hidden && el.dataset.mode === "shut"); click(".hendel", el); ok("it opens at the sliders of the page", el.dataset.mode === "open" && !$('.lade[data-of="jij"]', el).hidden);
      go("rem", 3000); go("kop", 500); same("it keeps what differs", localStorage["t2k-wheel"], '{"rem":3000,"kop":500}'); click('[data-do="play"]', el); ok("while it plays only the bar", el.dataset.mode === "folded");
      await until("it turns again", () => !stage.matches(".spun") && stage.wheel?.turns); ok("and brakes in the time you chose: three seconds", Math.abs(stage.wheel.stop - 3000 - stage.wheel.brake) < 1, stage.wheel.stop);
      await until("it stops", () => stage.matches(".spun")); ok("the words wait for it", Number(getComputedStyle($$(".duel > div", stage)[1].firstChild).opacity) < .1); await until("the bubble", () => stage.matches(".calls")); ok("the bar shows it", $$(".lanes i", el).length > 8);
      click('[data-do="fold"]', el); click('[data-do="reset"]', el); ok("everything as it was", !localStorage["t2k-wheel"] && $('[data-k="kop"] input', el).value === "250"); click('[data-do="shut"]', el); if (was) localStorage["t2k-wheel"] = was; }
    // the covers under your finger
    $$("[data-again]").at(-1).click(); await wait(300); key(box.isConnected ? box : $("#leaves"), "ArrowDown"); await wait(900); key($("#leaves"), "ArrowDown"); await wait(900); key($("#leaves"), "ArrowDown");
    const wall = await until("the covers", () => $(".wall button") && $(".mosaic").popped && $(".stage").matches(".asked") && $(".wall").answer && $(".wall"), 30000); await wait(300);
    const b = $$("button", wall)[3], c = b.getBoundingClientRect(), o = { bubbles: true, pointerType: "touch", pointerId: 4, clientX: c.x + c.width / 2, clientY: c.y + c.height / 2 };
    b.dispatchEvent(new PointerEvent("pointerdown", o)); ok("a cover tells its song", $(".which b")?.textContent && b.matches(".at")); b.dispatchEvent(new PointerEvent("pointerup", o));
    // sideways: another tab
    key($("#leaves"), "Home"); await wait(900); const page = $("#page"); page.setPointerCapture = () => {};
    for (const [t, x] of [["pointerdown", 350], ["pointermove", 300], ["pointermove", 150], ["pointerup", 100]]) { $(".cover").dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 5, isPrimary: true, clientX: x, clientY: 500 })); await wait(20); }
    await until("a swipe sideways: the Top 2000", () => q("list") === "t2k" && rows().length);
  },

  // ---------------------------------------------------------------- a swipe just after the page went on by itself, and pages you left before they were done
  async again() {
    localStorage.setItem("t2k-tempo", "8"); localStorage.setItem("t2k-waits", JSON.stringify({ kalender: .5 }));
    await ready(); await tab("story"); click(".cover [data-me]"); await wait(300);
    const box = $("#leaves"), leaves = $$(".leaf"), at = () => { const y = box.scrollTop, H = box.clientHeight; return Math.round(y / H); }, still = async () => { for (let y = -1; y !== box.scrollTop || box.style.scrollSnapType; await wait(60)) y = box.scrollTop; await wait(120); };
    const swipe = async (way) => {
      const touch = (t, y) => { const f = new Touch({ identifier: 1, target: box, clientX: 200, clientY: y }), up = t === "touchend"; box.dispatchEvent(new TouchEvent(t, { bubbles: true, cancelable: true, touches: up ? [] : [f], targetTouches: up ? [] : [f], changedTouches: [f] })); };
      touch("touchstart", 500); for (let i = 1; i <= 6; i++) { await wait(16); touch("touchmove", 500 - way * 50 * i); } touch("touchend", 500 - way * 300); await still();
    };
    const goTo = async (i) => { box.scrollTop = leaves[i].offsetTop; await until(`page ${i}`, () => $$(".dotsv i")[i].matches(".on") && at() === i); await wait(150); };
    const cal = leaves.findIndex((l) => l.matches(".intro")), off = () => localStorage.setItem("t2k-waits", JSON.stringify(Object.fromEntries(["lijst gehaald", "Eregalerij", "Muzikale leeftijd", "niet gehaald", "wereldkaart"].map((k) => [k, -5]))));
    // by itself from the calendar to the covers; a swipe in that same moment doesn't go on to the next, a second one does
    box.scrollTop = 0; await wait(200); for (let i = 1; i <= cal; i++) { key(box, "ArrowDown"); await still(); }
    off(); localStorage.setItem("t2k-waits", JSON.stringify({ ...JSON.parse(localStorage["t2k-waits"]), kalender: .5 }));
    await until("the calendar goes on by itself", () => box.scrollTop > leaves[cal].offsetTop + 200, 15000);
    await swipe(1); same("a swipe just after it: once it stays", at(), cal + 1);
    await swipe(1); same("and the next one turns the page", at(), cal + 2);
    await swipe(-1); same("back always works", at(), cal + 1);
    // the covers: left before they were all there, so they start again
    const mosaic = leaves[cal + 1]; ok("the covers start again", !mosaic.matches(".calm") || $(".wall").style.visibility === "hidden"); await until("and pop up once more", () => mosaic.popped && performance.now() > mosaic.popped && $$(".wall button").length && $$(".head .on").length === 2, 15000); ok("and then a moment before the light starts to look", !$(".stage").matches(".seeking, .asked")); await until("which made the list", () => $(".stage").matches(".asked") && $(".wall").answer, 30000);
    { const songs = new Set(); await until("a finger goes over the covers", () => { const b = $(".showing .at"); if (b && $(".vinger")) songs.add($(".which b").textContent); return songs.size > 2; }, 9000); await until("and the answer is back", () => !$(".showing, .vinger, .wall .at") && $(".which .told"), 9000); }
    await swipe(1); await swipe(-1); ok("seen to the end: they stand still", mosaic.matches(".calm") && $$(".wall button").length);
    // a page of its own: the booth, your age, the world
    for (const [name, until2] of [[".aged", (l) => l.done], [".crewed", (l) => l.done], [".world", (l) => l.matches(".pinned")]]) {
      const i = leaves.findIndex((l) => l.matches(name)), l = leaves[i];
      await goTo(i); await goTo(i + 1); ok(`${name}: left too soon, so not at its end`, !l.matches(".calm") && !until2(l));
      await goTo(i); ok(`${name}: starts again`, !l.matches(".calm") && !until2(l)); await until(`${name}: to its end`, () => until2(l), 20000); await wait(2600);
      await goTo(i + 1); await goTo(i); ok(`${name}: and then stands still`, l.matches(".calm") && until2(l));
    }
  },

  // ---------------------------------------------------------------- how fast: the middle one of a few times, in ms
  async summer() {
    await ready(); await wait(300);
    ok("not on air: a plain list", !$(".hour") && !document.body.classList.contains("timed") && rows().length === 2000 && $$(".group").length === 40);
    ok("no Live, no player", $("#live").hidden && $("#drop").hidden && !$(".song .mini")); ok("and nothing about it in Settings", !$("#hours"));
  },
  async speed() {
    const ms = async (what, n, f, before = () => {}) => { const all = []; for (let i = 0; i < n; i++) { await before(i); await wait(120); const t0 = performance.now(); await f(i); $("#page").offsetHeight; all.push(performance.now() - t0); } checks.push([what, true, `${Math.round(all.sort((a, b) => a - b)[n >> 1])} ms`]); };
    await ready(); await wait(500);
    const paint = performance.getEntriesByType("paint").at(-1)?.startTime, long = await new Promise((done) => { const l = []; new PerformanceObserver((e) => l.push(...e.getEntries())).observe({ type: "longtask", buffered: true }); setTimeout(() => done(l), 100); });
    checks.push(["opening: first paint", true, `${Math.round(paint)} ms`], ["opening: work in all", true, `${Math.round(long.reduce((n, l) => n + l.duration, 0))} ms`]);
    const go = (a) => { history.pushState({}, "", a); dispatchEvent(new PopStateEvent("popstate", { state: null })); }, years = T().years;
    await ms("another edition", 5, (i) => go(`?list=t2k&year=${years.at(-2 - i)}`)); go("?list=t2k");
    for (const text of ["a", "de", "queen"]) await ms(`search "${text}"`, 5, () => type($("#q"), text)); key($("#q"), "Escape"); type($("#q"), ""); key($("#q"), "Escape");
    await ms("the badges unfold", 3, () => click("#sort"), () => { if (!$("#badges").hidden) click("#sort"); }); click("#sort");
    await ms("a song opens", 5, (i) => click(".open", rows()[i * 3]));
    await tab("own"); await ms("the own list again", 3, () => go("?list=own")); await tab("you"); const names = $$(".you [data-me]").map((b) => b.dataset.me), pick = (i) => click($$("[data-me]").find((b) => b.dataset.me === names[i % names.length]));
    await ms("Stats of somebody", names.length, pick); await ms("Stats of somebody seen before", names.length, pick);
    await tab("story"); await ms("Wrapped of somebody", names.length, pick);
    // frames: how long the browser is busy with each, on the pages that move
    pick(0); await wait(200); const box = $("#leaves"), leaves = $$(".leaf"), stage = $(".stage");
    const frames = async (what, time) => { const all = []; let last = performance.now(), on = true; const step = (t) => { all.push(t - last); last = t; if (on) requestAnimationFrame(step); }; requestAnimationFrame(step); await wait(time); on = false; all.sort((a, b) => a - b); checks.push([`frames: ${what} (middle, slowest twentieth)`, true, `${Math.round(all[all.length >> 1])}, ${Math.round(all[Math.floor(all.length * .95)])} ms`]); };
    key(box, "ArrowDown"); await wait(300); await frames("the calendar", 4000);
    key(box, "ArrowDown"); await until("the covers", () => $(".mosaic").popped, 20000); await until("the light", () => $(".stage").matches(".seeking"), 9000); await frames("which made the list", 4000);
    key(box, "ArrowDown"); await until("the wheel turns", () => stage.wheel?.turns, 20000); await frames("the wheel", 3000);
    key(box, "End"); await wait(1500); key(box, "ArrowUp"); await wait(900); await frames("the searchlight", 4000);
  },

  // ---------------------------------------------------------------- the music: Apple's clips, fetched during the first page and gone afterwards
  async music() {
    const now = () => T2kEmbed.now(), box = () => $("#leaves"), page = async (n) => { box().scrollTop = $$(".leaf")[n].offsetTop; await wait(900); };
    localStorage["t2k-story-sound"] = "1"; await tab("story"); await until("Wrapped", () => $(".cover [data-me]")); ok("nothing fetched before a name", now().kept <= 1, JSON.stringify(now()));
    const offer = $(".appje");
    if (matchMedia("(pointer: coarse)").matches) { let asked = 0; dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: () => asked++, userChoice: Promise.resolve() })); ok("it can: the offer", !offer.hidden); click(".appje .neem"); await wait(50); ok("the browser asks, and the offer goes", asked === 1 && offer.hidden); }
    click(".cover [data-me]"); await wait(100); ok("nothing about where the clips come from", !/iTunes/.test($("#leaves").textContent));
    await until("the songs of this Wrapped", () => now().plan > 2 && now().kept >= now().plan, 8000);
    await page(1); await until("the calendar has music", () => now().playing, 5000); const first = now().loaded;
    const all = $$(".leaf").map((l, i) => [i, l]).filter(([, l]) => l.querySelector("[data-tune]") && !l.closest(".pair")); let other = 0;
    await page($$(".leaf").findIndex((l) => l.matches(".spin"))); await until("the wheel has music of its own", () => now().loaded !== first && now().playing, 25000);
    for (const [i] of all.slice(0, 4)) { await page(i); if (now().loaded !== first && now().playing) other++; }
    ok("other pages have songs of their own", other > 0, String(other)); ok("no player of Spotify", !window.Spotify && !window.SpotifyIframeApi && !$(".dock"));
    { const h = $(".hall"); await page($$(".leaf").indexOf(h)); let hits = 0;      // some of the made-up songs have no clip: then what plays goes on
      for (let k = 0; k < 4; k++) { const was = now().loaded, el = $$(".paneel", h)[k]; $(".strook").scrollTo({ left: k * innerWidth, behavior: "instant" }); await wait(700); ok("the drums: the song waits for a tap", now().loaded === was); $(".tik", el).click(); await wait(1200); if (String(T2kEmbed.song()?.id) === $(".beam", el).dataset.own && now().playing) hits++; }
      ok("then the song of the prize", hits > 1, String(hits)); }
    for (const l of $$(".leaf").filter((x) => x.querySelector(".plays"))) { const el = $(".plays", l); await page($$(".leaf").indexOf(l)); await until("a page with a bubble says what plays", () => el.matches(".on"), 6000); ok("and that's the song you hear", $("span", el).textContent === `${T2kEmbed.song()?.t} ${T2kEmbed.song()?.a}` && T2kEmbed.clip(T2kEmbed.song()) === now().loaded, () => el.textContent); }
    await page(0); click("#along"); await wait(600); ok("the sound off: silent and empty", !now().playing && !now().kept, JSON.stringify(now()));
    click("#along"); await until("and on again", () => now().kept >= now().plan, 8000);
    click($$(".cover [data-me]")[2]); await wait(50); ok("another name: the songs before are gone", now().kept <= 2, JSON.stringify(now()));
    await tab("t2k"); await wait(600); ok("out of Wrapped: nothing left", !now().playing && !now().kept && !now().kind, JSON.stringify(now()));
    ok("nothing of Apple on the device", !Object.values(localStorage).join().includes("mzaf"));
  },

  // ---------------------------------------------------------------- notifications (js/t2kring.js), with a made-up Pi and push service
  async ring() {
    await ready(); const told = [], old = window.fetch; let sub = null, may = "granted", key = "BAEC";
    window.fetch = async (u, o) => { const m = /ts\.net:8443\/(\w*)$/.exec(String(u)); if (!m || !m[1]) return old(u, o); const x = o.body && JSON.parse(o.body); told.push([m[1], x]); return new Response(JSON.stringify(m[1] === "key" ? (key ? { key } : {}) : { ok: true })); };
    const made = () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/made-up", options: { applicationServerKey: Uint8Array.of(4, 1, 2).buffer }, unsubscribe: async () => { sub = null; return true; } });
    Object.defineProperty(navigator.serviceWorker, "ready", { configurable: true, value: Promise.resolve({ active: { postMessage: (x) => told.push(["example", x]) }, pushManager: { getSubscription: async () => sub, subscribe: async (x) => { ok("the key of the Pi", x.userVisibleOnly && String(x.applicationServerKey) === "4,1,2"); return (sub = made()); } } }) });
    window.Notification = class { static get permission() { return may; } static async requestPermission() { return may; } };
    const box = $("#ring"), min = $("#ringMin"), turn = async () => { box.click(); await wait(150); }, minutes = async (v) => { min.value = v; min.dispatchEvent(new Event("change", { bubbles: true })); await wait(100); };
    localStorage.removeItem("t2k-me"); click("#gear"); await wait(60); ok("without a name: choose somebody", !$("#ringing").hidden && box.disabled && /^Choose/.test($("#ringText").textContent)); click("#closeSet");
    await tab("you"); click('[data-me="Appel"]'); await wait(60); click("#gear"); await wait(60); ok("with a name: how many are still to come", !box.disabled && /^\d+ votes of Appel/.test($("#ringText").textContent), $("#ringText").textContent); same("ten minutes, unless you say so", min.value, "10"); same("and you can read it", [min.offsetWidth, min.offsetHeight], [58, 40]);
    may = "denied"; await turn(); ok("blocked: it says so and stays off", !box.checked && /blocks/.test($("#ringMsg").textContent)); may = "granted"; key = ""; await turn(); ok("a Pi that can't: stays off", !box.checked && /right now/.test($("#ringMsg").textContent)); key = "BAEC";
    await minutes("25"); told.length = 0; await turn(); const on = told.find((x) => x[0] === "on")?.[1]; ok("on", box.checked && !$("#ringMsg").textContent);
    ok("the Pi gets places and minutes, no name", on && on.minutes === 25 && on.hello && on.songs.length > 3 && on.songs.every((p) => p >= 1 && p <= 2000) && !JSON.stringify(on).includes("Appel"), JSON.stringify(on));
    { const all = T(), i = all.years.length - 1; ok("places of songs in this edition", on.songs.every((p) => all.songs[all.byYear[i][p - 1]].p[i] === p)); }
    told.length = 0; await minutes("5"); same("other minutes: it hears that", told.map((x) => [x[0], x[1].minutes]), [["on", 5]]); await minutes("500"); same("an hour at most", min.value, "60"); await minutes(""); same("nothing filled in: ten", min.value, "10"); click("#closeSet");
    told.length = 0; click('[data-me="Framboos"]'); await wait(100); same("another name: other songs", told.map((x) => x[0]), ["on"]); await T2kRing.sync(); same("nothing new: nothing sent", told.length, 1);
    click("#gear"); await wait(60); const who = (n) => $(`[data-who="${n}"]`), names = async () => (await (await caches.open("friends2000-ring")).match("ring")).json(); ok("whose votes: everybody in the list, you're on", $$("[data-who]").length > 3 && $$('[data-who][aria-pressed="true"]').length === 1 && who("Framboos").getAttribute("aria-pressed") === "true");
    told.length = 0; who("Appel").click(); await wait(60); ok("one more: it says so", /^\d+ songs? of 2 people/.test($("#ringText").textContent), $("#ringText").textContent); await wait(1200); const two = told.find((x) => x[0] === "on")?.[1], by = await names(); ok("the Pi gets the songs of both, no names", two && two.songs.length === Object.keys(by).length && !/Appel|Framboos/.test(JSON.stringify(two)));
    ok("who it is stays here", Object.values(by).some((l) => l[0] === "you") && Object.values(by).some((l) => l.includes("Appel"))); told.length = 0; click("#ringTry"); await wait(60); ok("an example: the next one", told[0]?.[0] === "example" && two.songs.includes(told[0][1].show[0].place) && told[0][1].show[0].minutes === 10 && told[0][1].show[0].title);
    click('[data-all="0"]'); await wait(60); ok("everybody", $$('[data-who][aria-pressed="false"]').length === 0 && $('[data-all="0"]').textContent === "Nobody"); click('[data-all="0"]'); await wait(60); ok("nobody", !$('[data-who][aria-pressed="true"]') && /^Choose/.test($("#ringText").textContent)); who("Framboos").click(); await wait(1200); ok("only you: as at the start", JSON.parse(localStorage["t2k-ring"]).who === undefined);
    told.length = 0; await turn(); ok("off: the Pi forgets the phone, and so does the browser", !box.checked && told[0]?.[0] === "off" && !sub && !JSON.parse(localStorage["t2k-ring"]).on); click("#closeSet");
    const text = await (await old("sw.js")).text(), page = await (await old("js/t2klist.js")).text(); same("sw.js and the page know the same Pi", /const PI = "(.*?)"/.exec(text)[1], /const RADIO = "(.*?)"/.exec(page)[1]);
  },

  // ---------------------------------------------------------------- Radio 2 in the app and Last.fm (js/t2kradio.js), with a made-up player, Pi and clock
  async radio() {
    await ready(); const told = [], old = window.fetch, real = Date.now; let skew = 0, song = null, more = null, made = null, hum = null, answer = { ok: true }, key = "k".repeat(32);
    window.fetch = async (u, o) => { const m = /ts\.net:8443\/(.*)$/.exec(String(u)) || /pi\.test\/(.*)$/.exec(String(u)); if (!m) return old(u, o); const x = o.body && JSON.parse(o.body); if (m[1]) told.push([m[1], x]); if (answer === null && m[1].startsWith("fm/")) throw new TypeError("offline");
      return new Response(JSON.stringify(!m[1] ? { song, age: 1, ...(more && { played: more }) } : m[1] === "fm" ? { key } : m[1] === "fm/link" ? { sk: "made-up-sk", name: "Appel" } : answer)); };
    Date.now = () => real() + skew;
    window.Audio = class extends EventTarget { constructor(src) { super(); if (src) hum = this; else made = this; this.currentTime = 0; this.readyState = 0; this.paused = true; this.n = 0; } play() { this.paused = false; this.readyState = 4; this.n++; this.currentTime = 0; this.dispatchEvent(new Event("play")); this.dispatchEvent(new Event("playing")); return Promise.resolve(); }
      pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event("pause")); } } load() {} removeAttribute() { this.src = ""; } };
    let spot = null; navigator.mediaSession.setPositionState = (x) => (spot = x); const go = (s, sound = true) => { for (let i = 0; i < s; i += 5) { skew += 5000; if (sound) made.currentTime += 5; made.dispatchEvent(new Event("timeupdate")); } };
    const all = T(), last = all.years.length - 1, year = all.years[last], songOf = (p) => all.songs[all.byYear[last][p - 1]], dutch = (t) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam", dateStyle: "short", timeStyle: "medium" }).format(t);
    const air = () => T2kRadioTest.clock(), next = async (p, ago = 0) => { const from = Math.floor(air() / 1000) * 1000 - ago * 1000; song = { title: songOf(p).t, artist: songOf(p).a, from: dutch(from) }; await T2kRadioTest.poll(); return from; };
    const fm = () => JSON.parse(localStorage["t2k-fm"] || "null"), sent = (w) => told.filter((x) => x[0] === "fm/" + w).map((x) => x[1]), hour = [...document.querySelectorAll(".song.airs")][0], p0 = songOf(1) && all.songs[hour.dataset.id].p[last], long = (p) => all.seconds?.[year]?.[p - 1] || 210;
    const b = $("#miniPlay"); ok("off", b.getAttribute("aria-pressed") === "false" && !made); await next(p0);
    const drop = $("#drop"), card = $("#mini"), s0 = songOf(p0), still = () => !drop.classList.contains("moving"), gone = () => drop.hidden && !T2kMini.seen() && !$("#live").hidden, small = () => !drop.hidden && !T2kMini.seen() && still(), here = () => T2kMini.seen() && drop.hidden, until = async (f) => { for (let i = 0; i < 120 && !f(); i++) await wait(50); return f(); }, away = async (y = 1500) => { scrollBy(0, y); await until(small); };
    scrollTo(0, 0); await until(gone); ok("the radio is off: only Live", gone() && !$("#tune")); click("#live"); ok("that leads to the song: the player", await until(here)); scrollBy(0, 1500); ok("away again: back into Live", await until(() => gone() && still()) && !$("#live").style.opacity && $("#live").offsetWidth > 60); scrollBy(0, -1500); await until(here);
    ok("in the place of its row", card.parentNode === $(".song.airs") && [...card.parentNode.children].every((x) => x === card || !x.offsetHeight) && Math.abs(card.offsetWidth - $(".songs").offsetWidth) < 4 && card.offsetHeight > 340 && card.offsetHeight < 520 && $("#miniSong .plot svg").clientHeight === 190, card.offsetHeight); ok("no Live button when you see it", $("#live").hidden && !card.inert);
    ok("with its title and place", $("#miniSong h2").textContent.trim() === s0.t && $("#miniPlace").textContent === "#" + p0.toLocaleString("en-GB")); ok("with the chart, the artist and Spotify", $("#miniSong .plot svg") && $("#miniSong [data-artist]") && /^https:\/\/open\.spotify\.com\/(album|search)\//.test($("#miniSp").href)); await wait(500); ok("and the cover, on both", /dzcdn|scdn/.test($("#miniArt img")?.src) && /dzcdn|scdn/.test($("#dropArt img")?.src));
    { const head = $("#mini header"), fits = () => head.scrollWidth <= head.clientWidth && $("#miniLike").getBoundingClientRect().right <= card.getBoundingClientRect().right - 8; ok("the play button says it's the radio", $("#miniPlay").textContent.trim() === "Radio 2" && $("#miniPlay").offsetWidth > 95 && fits()); }
    click("#miniPlay"); await wait(50); ok("play: the radio is on, here and in the bar", T2kRadio.on() && ["#miniPlay", "#dropPlay"].every((x) => $(x).getAttribute("aria-pressed") === "true"));
    await away(); { const r = drop.getBoundingClientRect(), dock = $("#tabs").getBoundingClientRect(); same("off screen: a bar as big as the tabs, above them", [Math.round(r.width), Math.round(r.height), Math.round(r.left), r.bottom < dock.top], [Math.round(dock.width), Math.round(dock.height), Math.round(dock.left), true]); }
    ok("one line: place, title, artist and the change", $("#dropText").textContent === `#${p0.toLocaleString("en-GB")}${s0.t} – ${s0.a}` && $("#dropChg").children.length === 1 && $("#dropText").offsetHeight < 30, $("#dropText").textContent); ok("and Live", !$("#live").hidden); { const b = $("#dropText b"), x = b.getBoundingClientRect().left, run = $("#dropText .run > span"), a = run.animate([{ translate: "-60px" }, { translate: "-60px" }], 1000); ok("only title and artist roll, the place stays", b.getBoundingClientRect().left === x && run.getBoundingClientRect().left < $("#dropText .run").getBoundingClientRect().left && !run.contains(b)); a.cancel(); } click("#dropGo"); ok("tap it: to the song", await until(here));
    click("#miniLike"); ok("a heart here is one in the list", $(`.song[data-id="${s0.id}"] .heart`).getAttribute("aria-pressed") === "true"); click("#miniLike");
    await away(); ok("scrolled away: small again, the radio goes on", small() && T2kRadio.on() && card.inert && !$("#live").hidden); scrollBy(0, -1500); ok("and back: the card", await until(here));
    { const rows = [...$$(".song")], up = rows[rows.indexOf(card.parentNode) - 1].querySelector(".open"); await wait(400); scrollBy(0, card.getBoundingClientRect().top - innerHeight * .62); await wait(500); up.click(); ok("the song above it opens and pushes it off screen: small", await until(small)); await wait(500);
      const y = scrollY; up.click(); await wait(700); ok("and closes: the card at once, without scrolling", scrollY === y && T2kMini.seen()); await until(here); }
    { const best = Math.min(...s0.p.filter(Boolean)), d = [...$$("#miniSong .guide")].map((g) => g.getAttribute("d")).join(""); same("the chart: always #1 to #2000", Math.round(+$("#miniSong .best").getAttribute("cy") * 10), Math.round((36 + (best - 1) / 1999 * 128) * 10));
      same("lines at #1, 500, 1000 and 1500 (the bottom one is #2000) and every ten years", [d.match(/H/g).length, d.match(/V/g).length], [4, all.years.filter((v) => v % 10 === 0).length]); ok("the years with it", ["2000", "2010", "2020"].every((v) => [...$$("#miniSong .plot text")].some((x) => x.textContent === v))); }
    await away(-1500); ok("the other way too", small());
    click("#dropPlay"); await wait(50); ok("pause in the bar: it stays, to go on", !T2kRadio.on() && small()); click("#dropPlay"); click("#live"); ok("Live leads to it too", await until(here));
    { const at = card.getBoundingClientRect().top; await next(p0 - 1); ok("the next song: the two run together", $(".climb .goo") && $(".song.airs.climbs")); await until(() => !$(".climb")); ok("and nothing of it stays behind", !$(".climbs") && !$$("#songs [style*=translate]").length && !$$("#songs .song[style*=opacity]").length); ok("in the middle", Math.abs($(".song.airs").getBoundingClientRect().top - Math.max($("#bar").getBoundingClientRect().bottom + $(".hour > h2.now").offsetHeight + 34, (innerHeight - card.offsetHeight) / 2)) < 4); ok("the player is in the row of the next song", here() && $("#miniSong h2").textContent.trim() === songOf(p0 - 1).t && card.closest(".song").dataset.id === String(songOf(p0 - 1).id)); ok("the one before is a row again", $(`.song[data-id="${s0.id}"] .what`).offsetHeight > 20 && $$(".song.airs").length === 1);
      await away(); const row = [...$$(".song")].find((x) => x.getBoundingClientRect().top > 250), y = row.getBoundingClientRect().top; T2kRadioTest.forget(); await next(p0); ok("in the bar too", $("#dropGo > .past")); await until(() => !$(".past")); ok("and off screen: what you're looking at doesn't move", Math.abs(row.getBoundingClientRect().top - y) < 3 && small() && $("#dropText").textContent.includes(s0.t), row.getBoundingClientRect().top - y); }
    click("#live"); await until(here); click("#miniSong [data-artist]"); await wait(100); ok("to the artist", !$("#artist").hidden && $("#songs").contains(card)); click("#miniSong .to"); await wait(100); ok("the title leads back to the whole list", $("#artist").hidden && await until(here));
    for (const k of ["own", "you", "story"]) { await tab(k); await wait(60); same(`the bar on ${k}, with the radio on`, Boolean(drop.offsetWidth), k !== "story"); } await tab("own"); click("#dropPlay"); await wait(60); ok("pause on the friends' list: the bar stays", !T2kRadio.on() && !drop.hidden); click("#dropPlay"); await wait(60); ok("and on again", T2kRadio.on()); click("#dropGo"); ok("and the bar leads to the song in the Top 2000", await until(here) && $('[data-list="t2k"]').getAttribute("aria-selected") === "true");
    ok("on: the stream of Radio 2", b.getAttribute("aria-pressed") === "true" && /^https:\/\/icecast\.omroep\.nl\//.test(made.src)); { const m = navigator.mediaSession.metadata, was = songOf(p0).p[last - 1]; ok("the lock screen has the song and its place", m.title.endsWith(` · ${songOf(p0).t}`) && m.title.startsWith("#" + p0.toLocaleString("en-GB")), m.title); ok("up or down", was === p0 || (was ? m.title.includes((was > p0 ? "▲" : "▼") + Math.abs(was - p0).toLocaleString("en-GB")) : /New|Back/.test(m.title)), m.title); ok("the artist first, then who voted", m.artist === songOf(p0).a || m.artist.startsWith(songOf(p0).a + " · ♥ "), m.artist); same("no bar: you can't move a live stream", spot, null); const src = made.src; made.src = ""; made.dispatchEvent(new Event("seeking")); ok("moved anyway: it tunes in again", made.src === src); }
    go(200); await wait(30); ok("not connected: nothing goes to Last.fm", !told.some((x) => x[0].startsWith("fm/")));
    click("#gear"); await wait(60); ok("Settings: connect", !$("#fm").hidden && !$("#fmOn").hidden && $("#fmOff").hidden); let to = ""; T2kRadio.test((u) => (to = u)); click("#fmOn"); const u = new URL(to || "x:"); ok("to Last.fm, and back here", u.origin === "https://www.last.fm" && u.searchParams.get("api_key") === key && u.searchParams.get("cb") === location.origin + "/" && JSON.parse(localStorage["t2k-fm-wait"]).at > 0, to); click("#closeSet"); localStorage.removeItem("t2k-fm-wait");
    localStorage["t2k-fm"] = JSON.stringify({ sk: "made-up-sk", name: "Appel", sent: 0, queue: [] });
    const p1 = p0 - 1, f1 = await next(p1), half = Math.min(240, long(p1) / 2); go(10); await wait(30); same("a new song: Last.fm hears it's on", sent("now").slice(-1).map((x) => [x.track, x.artist]), [[songOf(p1).t, songOf(p1).a]]);
    go(half - 25); await wait(30); same("less than half: not yet", sent("scrobble").length, 0); go(30, false); await wait(30); same("no sound: that doesn't count", sent("scrobble").length, 0); go(25); await wait(50);
    same("half: scrobbled, with when it started", sent("scrobble"), [{ sk: "made-up-sk", artist: songOf(p1).a, track: songOf(p1).t, long: Math.round(long(p1)), at: Math.floor(f1 / 1000) }]); go(60); await wait(30); same("once", sent("scrobble").length, 1); same("kept: how many", [fm().sent, fm().queue.length], [1, 0]);
    answer = null; const p2 = p0 - 2; await next(p2, 60); go(Math.min(240, long(p2) / 2) + 10); await wait(50); same("the Pi away: it waits", [fm().sent, fm().queue.length], [1, 1]); answer = { ok: true }; skew += 61000; await wait(5300); same("and goes later", [fm().sent, fm().queue.length], [2, 0]);
    { // their page is stuck: the mark goes on, and what they skipped counts as soon as a later song is named
      const p = p2, len = (q) => long(q), t0 = air(); await next(p); const first = song; let n = 0; for (const q of [p, p - 1, p - 2]) { go(len(q)); n += len(q); await T2kRadioTest.poll(); if (q === p) ok("stuck: the mark goes on by itself", all.songs[document.querySelector(".song.airs").dataset.id].p[last] < p); }
      const before = fm().sent; same("a song nobody named doesn't count yet", sent("scrobble").some((x) => x.track === songOf(p - 1).t), false); const f3 = Math.floor(air() / 1000) * 1000; more = [first, { title: songOf(p - 3).t, artist: songOf(p - 3).a, from: dutch(f3) }]; song = more[1]; await T2kRadioTest.poll(); await wait(80);
      same("and then the two they skipped do", sent("scrobble").slice(-2).map((x) => x.track), [songOf(p - 1).t, songOf(p - 2).t]); ok("at about the right time", sent("scrobble").slice(-2).every((x, i) => Math.abs(x.at - (t0 / 1000 + [len(p), len(p) + len(p - 1)][i])) < 60)); same("each once", new Set(sent("scrobble").map((x) => x.track)).size, fm().sent); more = null; }
    T2kRadio.play(); click("#miniPlay"); ok("off", b.getAttribute("aria-pressed") === "false" && !made.src && made.paused); const n = sent("scrobble").length; await next(p0 - 6); go(300); await wait(30); same("off: nothing counts", sent("scrobble").length, n);
    b.click(); await wait(30); const plays = made.n; made.dispatchEvent(new Event("error")); await wait(1200); same("the stream broke: again", made.n, plays + 1); made.pause(); ok("another app plays: off", b.getAttribute("aria-pressed") === "false"); made.play(); ok("and on again when the phone says so", b.getAttribute("aria-pressed") === "true");
    { go(20); const n = made.n; go(15, false); await wait(50); ok("silent without an error: it asks again by itself", made.n > n && T2kRadio.on()); made.dispatchEvent(new Event("waiting")); go(5); made.dispatchEvent(new Event("playing"));
      made.dispatchEvent(new Event("waiting")); ok("ran dry: something plays on that you can't hear", hum && !hum.paused); made.dispatchEvent(new Event("playing")); ok("until the sound is back", hum.paused);
      made.pause(); ok("the phone paused it", !T2kRadio.on()); const m = made.n; document.dispatchEvent(new Event("visibilitychange")); ok("back in the app: it goes on", T2kRadio.on() && made.n > m); T2kRadio.stop("your button"); document.dispatchEvent(new Event("visibilitychange")); ok("but not when you paused it yourself", !T2kRadio.on());
      const l = JSON.parse(localStorage["t2k-radio-log"]).map((x) => x[1]); ok("and why is written down", ["silent", "paused by the phone", "off: your button"].every((x) => l.includes(x)), l.slice(-9)); ok("not on screen unless you ask for it", $("#radioLog").hidden); b.click(); await wait(30); }
    { const was = made; T2kEmbed.card(songOf(1), () => true, true); await wait(60); ok("Wrapped stays quiet for the radio", T2kRadio.on() && !T2kEmbed.song() && made === was); }
    answer = { ok: false, gone: true, again: false }; await next(p0 - 7); go(Math.min(240, long(p0 - 7) / 2) + 10); await wait(50); ok("access taken back: connect again", fm().gone && !fm().sk); click("#gear"); await wait(60); ok("and it says so", /anymore/.test($("#fmText").textContent) && !$("#fmOn").hidden); click("#closeSet"); T2kRadio.stop(); Date.now = real;
    localStorage.removeItem("t2k-fm"); const at = "&radio=https://pi.test/&now=2026-12-28T14:30";
    await ask({ reload: `?list=t2k${at}&token=never-asked-for`, then: "radio2", checks: checks.splice(0) });
  },
  async radio2() {                                              // back from Last.fm: a token this device didn't ask for, and then one it did
    await ready(); await wait(300); ok("a token nobody asked for is ignored", !localStorage["t2k-fm"]);
    localStorage["t2k-fm-wait"] = JSON.stringify({ at: Date.now(), view: "?list=t2k&radio=https://pi.test/&now=2026-12-28T14:30" });
    await ask({ reload: "?radio=https://pi.test/&token=made-up", then: "radio3", checks: checks.splice(0) });
  },
  async radio3() {
    await ready(); await wait(300); same("connected", JSON.parse(localStorage["t2k-fm"] || "null")?.sk, "made-up-sk"); ok("the token is gone from the address, and the view is back", !/token/.test(location.href) && q("list") === "t2k" && !localStorage["t2k-fm-wait"], location.search);
    click("#gear"); await wait(100); ok("Settings says who", !$("#fm").hidden && /^Connected as Appel/.test($("#fmText").textContent) && $("#fmOn").hidden); click("#fmOff"); await wait(100); ok("and it's off again", !localStorage["t2k-fm"]);
  },

  // ---------------------------------------------------------------- two lists on one device, together or apart (Settings)
  async together({ shots }) {
    expected = ["404", "No own list"];
    const all = T() || (await Engine.t2k.ready()), inside = all.byYear.at(-1), y = all.years.at(-1), song = (i, v) => ({ a: all.songs[inside[i]].a, t: all.songs[inside[i]].t, v }), some = (from, n, v) => [...Array(n).keys()].map((i) => song(from + i, v));
    // Appel is in both, with the same ten songs (and one more in the first); Banaan only in the first and Citroen only in the second
    await seal("throwaway-test-pass-rood", { v: 1, title: "Rood fruit", people: Engine.people(["Appel", "Banaan"]), songs: [...some(0, 10, [["Appel", [y]]]), ...some(20, 4, [["Banaan", [y]]]), song(24, [["Appel", [y]], ["Banaan", [y]]])] });
    await seal("throwaway-test-pass-geel", { v: 1, title: "Geel fruit", people: Engine.people(["Appel", "Citroen"]), songs: [...some(0, 9, [["Appel", [y]]]), song(9, [["Appel", [y]], ["Citroen", [y]]]), ...some(40, 7, [["Citroen", [y - 1, y]]])] });
    const red = () => $$(".song.voted").length, names = () => $$(".you [data-me], .cover [data-me]").map((b) => b.dataset.me).sort().join(), use = async (k) => { click("#gear"); click(`[data-use=${k}]`); await wait(250); click("#closeSet"); await wait(100); };
    await until("the password screen", () => $("#gate").open); $("#gatePw").value = "throwaway-test-pass-rood"; click("#gateForm .do"); await until("Wrapped", () => $(".leaf.cover"), 15000);
    click("#gear"); ok("one list: nothing to combine", $("#together").hidden); click("#closeSet"); await tab("t2k"); same("red: the first list", red(), 15); click("#gear");
    click("#addBtn"); $("#pw").value = "throwaway-test-pass-geel"; click("#addForm .do"); await until("the second list", () => !$("#settings").open && $("#title").textContent === "Geel fruit", 15000); await wait(500);
    click("#gear"); ok("two lists: they can be combined, and aren't yet", !$("#together").hidden && !$$("[data-use]").some((b) => b.checked)); if (shots) { $("#together").scrollIntoView({ block: "end" }); await wait(300); await ask({ shot: "settings" }); } click("#closeSet");
    await tab("t2k"); same("red: only the open list", red(), 17);
    await use("top"); same("red: both lists, and you're still there", [red(), q("list")], [22, "t2k"]);
    await tab("own"); same("the friends' list isn't combined", [$("#title").textContent, rows().length], ["Geel fruit", 17]); await tab("you"); same("nor Stats", names(), "Appel,Citroen");
    await use("tale"); same("Stats: everybody", names(), "Appel,Banaan,Citroen"); click('[data-me="Banaan"]'); await wait(100); same("with their own votes", Number($(".tiles b").textContent), 5);
    { const b = $(".you [data-own]"); ok("a song of the other list", b); if (b) { click(b); await until("opens in the Top 2000", () => q("list") === "t2k" && $(".song.on.voted")); await wait(600); } }
    await tab("story"); same("Wrapped too", names(), "Appel,Banaan,Citroen"); click('.cover [data-me="Appel"]'); await wait(200); ok("and it works", $$(".leaf").length > 5 && !BAD.test($("#leaves").textContent));
    await tab("own"); await use("own"); same("the friends' list: all of it", [$("#title").textContent, $("#ownName").textContent, rows().length], ["All lists", "All lists", 22]);
    { const li = rows().find((r) => $$("[data-voter]", r).length === 2); same("a round in both lists counts once", $$("[data-voter] sup", li).map((x) => x.textContent), ["1", "1"]); }
    if (shots) await ask({ shot: "own" });
    await ask({ reload: "?list=t2k", then: "together2", checks: checks.splice(0) });
  },
  async together2() {
    expected = ["404", "No own list"];
    await until("open again", () => rows().length === 2000 && !$("#tabs").hidden, 15000); await until("still combined", () => $$(".song.voted").length === 22); same("the friends' list too", $("#ownName").textContent, "All lists");
    window.confirm = () => true; click("#gear"); click($$("[data-drop]").find((b) => /Rood/.test(b.ariaLabel))); await until("one forgotten: only the other", () => $$(".song.voted").length === 17); ok("nothing left to combine", $("#together").hidden && $("#ownName").textContent === "Geel fruit"); click("#closeSet");
  },

  // ---------------------------------------------------------------- the password: a list that's encrypted here, as the tools do it
  async gate({ shots }) {
    const PASS = "throwaway-test-pass";
    expected = ["404", "No own list", "Nope", "No list for this password"];
    const songs = T() || (await Engine.t2k.ready()), inside = songs.byYear.at(-1), of = (i) => songs.songs[inside[i]], y = songs.years.at(-1);
    const snap = { v: 1, title: "Geheim fruit", people: Engine.people(["Appel", "Banaan"]), songs: [...Array(30).keys()].map((i) => ({ a: of(i * 9).a, t: of(i * 9).t, v: i % 3 ? [["Appel", [y]]] : [["Appel", [y - 1, y]], ["Banaan", [y]]], s: ["testtest", "cover"] })), more: [{ a: of(700).a, t: of(700).t, v: [["Appel", [y - 5]]] }, { a: "De Verzonnen Band", t: "Van vroeger", v: [["Appel", [y - 5]]] }] };
    await seal(PASS, snap);
    await until("the password screen", () => $("#gate").open); if (shots) await ask({ shot: "gate" });
    ok("the list behind it", rows().length === 2000 && $("#tabs").hidden);
    const go = async (text) => { $("#gatePw").value = text; click("#gateForm .do"); await until("an answer", () => !$("#gateForm .do").disabled, 15000); };
    await go("not-the-password"); ok("a wrong password says so", $("#gate").open && /Geen lijst/.test($("#gateMsg").textContent), $("#gateMsg").textContent);
    await go(` ${PASS} `); ok("the right one opens Wrapped", !$("#gate").open && $(".leaf.cover"));
    click(".cover [data-me]"); await wait(100); ok("a page about the sound", $(".leaf.loud")); ok("without Spotify too: the mosaic and the wheel", $(".leaf.mosaic") && $(".leaf.spin")); await tab("own"); same("the list has its name", $("#title").textContent, "Geheim fruit");
    await tab("you"); same("votes of other years count for yourself", Number($(".tiles b").textContent), 32);
    await ask({ reload: "", then: "gate2", checks: checks.splice(0) });
  },
  async gate2() {                                               // the same browser, opened again
    expected = ["404", "No own list", "Nope", "No list for this password"];
    await until("the second time: the Top 2000", () => rows().length === 2000 && !$("#tabs").hidden, 15000); ok("no password asked", !$("#gate").open); ok("not on Wrapped", !$(".leaf") && $('[data-list="t2k"]').getAttribute("aria-selected") === "true"); { const a = $("#thumb path").getBoundingClientRect(), z = $('[data-list="t2k"]').getBoundingClientRect(), far = Math.abs(a.left + a.width / 2 - z.left - z.width / 2); ok("the light in the bar is there too", a.width > 40 && far < 4, far); }
    await tab("t2k"); click("#gear"); ok("the settings know the list", /Geheim fruit/.test($("#lists").textContent));
    window.confirm = () => true; click("[data-drop]"); ok("forget it", !localStorage["friends2000-share"] && $("[data-keep]")); click("[data-keep]"); ok("or remember it after all", localStorage["friends2000-share"]);
    click("#addBtn"); $("#pw").value = "nope-nope"; click("#addForm .do"); await until("another list", () => !$("#addForm .do").disabled, 15000); ok("a wrong password in the settings", /No list/.test($("#listMsg").textContent)); ok("without their password in what's kept", !Object.values(localStorage).join().includes("throwaway")); click("#closeSet");
    // a list of only later (or earlier) years, while Wrapped is about another year
    await tab("story"); { const o = $("[data-other]"), y = o?.options[1]?.value; ok("the last page: the other years in a list", o && o.value === "-" && o.options.length > 1); if (y) { o.value = y; o.dispatchEvent(new Event("change", { bubbles: true })); await wait(60); ok("and one of those", $(".edition summary").textContent === y && !BAD.test($("#leaves").textContent)); } }
    const other = $(".cover [data-wrapped]:not(.on)"); if (other) { click(other); await wait(60); ok("Wrapped of another year", !BAD.test($("#leaves").textContent)); }
  },

  // ---------------------------------------------------------------- without internet
  async offline() {
    expected = ["Failed to fetch", "ERR_", "Couldn't load", "No own list"];
    await navigator.serviceWorker.ready; await until("the service worker takes over", () => navigator.serviceWorker.controller, 15000);
    const key = (await caches.keys()).find((k) => k.startsWith("top2000-v")), sw = await (await fetch("sw.js")).text(); same("one cache, of this version", [key, (await caches.keys()).length], [sw.match(/VERSION = "([^"]+)/)[1], 1]);
    await fetch("tools/smoke.js"); await wait(300);
    await ask({ stop: true });
    ok("the server is off", await fetch("lists/x.json").then(() => false, () => true));
    await ask({ reload: "?list=t2k&year=2010", then: "offline2", checks: checks.splice(0) });
  },
  async offline2() {
    expected = ["Failed to fetch", "ERR_", "No own list", "Can't reach the website"];
    await until("the page opens", () => rows().length === 2000, 15000); same("with what's in the address", $("#year b")?.textContent, "2010");
    ok("where artists come from, and the map", (await Engine.t2k.origins()) && (await T2kWorld.load()));
    await until("the password screen", () => $("#gate").open); $("#gatePw").value = "x"; click("#gateForm .do"); await until("an answer", () => $("#gateMsg").textContent && !$("#gateForm .do").disabled, 15000); ok("it doesn't say that the password is wrong", !/Geen lijst/.test($("#gateMsg").textContent), $("#gateMsg").textContent);
  },
};

export function start(job, args = {}) {
  checks = []; events = []; expected = [];
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) throw new Error("only on a test server");
  JOBS[job](args).catch((e) => ok(`${job} runs to its end`, false, e.stack)).then(() => tell({ checks, expected }));
  return {
    async next() { if (!events.length) await new Promise((done) => (wake = done)); wake = null; return { ...events.shift(), expected }; },
    go() { resume?.(); },
    async all() { for (;;) { const e = await this.next(); if (!e.checks || e.then) { this.go(); continue; } const bad = e.checks.filter((c) => !c[1]); console.table(bad); return `${e.checks.length - bad.length} of ${e.checks.length} OK`; } },
  };
}
