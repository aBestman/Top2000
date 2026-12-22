# Working on Friends2000

Two looks on one website, with the same storage on the device:
```
index.html            the first page: the password, and the original look (share.css, share.js, themes.css, demo.js)
top2000.html          the new look (glass.css): Wrapped, the Top 2000, your friends' list, Stats
js/lists.js           the lists and what can be asked about them (Engine.t2k): matching, labels, countries
js/t2klist.js         the lists on screen, tabs, search     js/t2klink.js   settings: lists and Spotify
js/t2kyou.js          Stats and Wrapped                     js/t2kembed.js  the player that nobody sees     js/t2kworld.js  the map
lists/<id>.json       the encrypted lists, made by the Top 2000 tools; never kept by sw.js
data/                 top2000.json (all editions), top2000_artists.json (where artists come from), world.json (the map, tools/world.py)
sw.js                 opens without internet                tools/release.ps1  checks and raises the version
```
It was split off from Scrobble Studio on 2026-12-23 and shares no code with it any more. Two things they still share, because both
are at abestman.github.io: the browser's storage (that's why remembered lists and Spotify kept working; keys start with `friends2000-` or
`t2k-`, Scrobble Studio's with `ss-`) and the caches (ours start with `top2000-`). Never touch the others.

## Release
1. Look at every page that changed at 412 × 915, and at both looks. For a release also: a small phone, desktop, without Spotify, the images to share.
2. `powershell -File tools\release.ps1` (`-Check`: only the checks), commit, push `main`. GitHub Pages does the rest.
3. Commits: author `aBestman <aBestman@users.noreply.github.com>`. No names of voters or groups and no songs of vote lists in code, commits or this file.

## The lists
A list is `{ v, cipher, iv, data }` in `lists/<id>.json`: songs with who voted in which year, Top 2000 facts and Spotify links, encrypted with a
password. One PBKDF2-SHA256 step (600k, fixed salt) gives 64 bytes: a hash of the first half is the file name, the second half the AES-GCM
key. So **each password opens its own list**, and the file names give nothing away. `shareKey()` in the tools' page/shares.js, in share.js and
in js/t2klink.js must stay the same, salt included. Taking a list offline = removing its file.
For testing there is `data/own-test.json` (localhost only, in .gitignore, **never commit it**: it has names and votes in it):
`{ name, people: [names], lists: [{ who, year, tracks: [[artist, title], ...] }] }`.
- Where artists come from (`data/top2000_artists.json`, made with `top2000-tools/artist_origins.py`): `{ source, countries: { code: [Dutch
  name, English name] }, artists: [[name,
  person 0/1, country, place, place's country, lat, lon, "formed" | "born" | "based", MusicBrainz id]], by: { "artist as in
  top2000.json": [index in artists] } }`; a duet has more than one. Wrapped's map counts this year's votes per country with `Engine.t2k.countries(artist)`. Artists that only got votes and never were in the Top 2000 are NOT in it (that
  would show the votes): those are in `votes-db/artist_origins.json`, outside this repository.

## The new look
- **New look**: glass.css (rules at the top), so far only on top2000.html + js/t2klist.js.
  Long lists go in groups of 50 with `content-visibility` on the group: per row it scrolled much slower.
- **Broadcast hours** (`hours` in data/top2000.json, per edition): `last` = the last hour on air (Dutch time), `from` =
  the first position of each hour, one hour back each time. Read from the headings on nporadio2.nl/top2000 (2021-2026;
  25 Dec 00:00 to 31 Dec 24:00, 168 hours each; NPO has none for 2020 and 2010). They come along when the Top 2000 tools read the list from nporadio2.nl; NPO's spreadsheet doesn't have them. Shown unless turned off in Settings (`t2k-broadcast`).
- **Live button** (top2000.html) only shows during the broadcast. On localhost it's pretended to be 28 Dec 14:30;
  `?now=2026-12-30T08:15` = another moment, `?now=real` = the real time. Anywhere else it's always the real time.
- **Two lists** (top2000.html): tabs at the bottom or swiping; `?list=own` is your own list, made by `Engine.t2k.own()` in
  the same shape as the Top 2000 (most votes first; the edition of a year counts all votes up to that year). It
  opens the encrypted lists (js/t2klink.js, same localStorage as the share page, so switching there = switching here).
  With none remembered it reads `data/own-test.json`, only on localhost: `{ name, people: [names], lists: [{ who, year, tracks: [[artist, title], ...] }] }`, with the
  names of voters in it. **Never commit that file** (the repo is public; it's in .git/info/exclude). Without it there are no tabs.
- **Stats and Wrapped** (js/t2kyou.js; Wrapped is called `story` in the code and the address, and is all in Dutch: `num()` and `telt()` instead of `fmt()` and `many()`. After the cover comes `calendar()`, the days of the year in one column that `roll()` moves to the week of the Top 2000, with the song `OPEN`. With Spotify linked the first cards are `walled()`, one stage that stays put (`.pair`): the covers of this year's votes, popping up one by one (`popUp()`), which of them made the list (`sift()`), then those as a wheel that stops at your biggest climber, your highest new one (if any) and the one that fell the most, each time after a page of its own with what that was in the whole country, where it keeps turning (`wheel()`; `wheelAt()` draws it at any moment; a swipe to the side there gives the whole list, `sideways()`, and the bubble `.call` asks for it); without it the cards "Stemmen", "In de lift" and "Bergafwaarts" (`flat`). The addresses of the covers are kept in `t2k-spotify-covers`): two tabs about one voter of the own list. Speeds: one for all of Wrapped (`t2k-tempo`) and one per page by its name on top of that (`t2k-tempos`, `kindOf()`); "Kopieer snelheden" on the cover copies them, to put in `LOCKED`. Pages follow your finger and go on or back on a spring (`lean()`, `settle()`); a tap on the turning wheel goes on too. A page with nothing to look at goes on by itself (`auto` on its card, ms), only if you came from the one before and touched nothing; the others give a sign after `URGE` ms (`urge()`: the arrow, or the wheel hops). `facts()` works everything out once; `STATS` (panes) and `STORY`
  (pages) only show it, so something new is one entry there. The page opens on Wrapped when nothing is in the address; the lists say `list=t2k` or `list=own`. Who you are is kept on the device (`t2k-me`). Wrapped plays its songs in a player that nobody sees (js/t2kembed.js), for now with a link too (`INSTEAD`; false = in the Spotify app): whole songs with fades by the Web Playback SDK for who linked with Premium and the permission "streaming", otherwise samples of 30 seconds by the embedded player (never more than that on a phone; `HOW` in js/t2kyou.js says at the names what you hear and what to do), if the list came with Spotify's addresses (`t2k-story-sound` = "0": not) (which years count on which card: above `STORY`). `facts(who, year)` gives the list as it was in that year (only the votes up to then); Wrapped can show any year the voter voted in (`wrapped`), and someone who didn't vote in the latest year gets the cover, the calendar and a page (`skip`) with the way to an earlier year. Matches go by songs in common first, then by share; Wrapped's `pairs` only compare that year's lists. `picture()` draws a card as a 1080 × 1920 image to share; it reads the card itself, so a change in the design (glass.css) may need one there too. Wrapped shows the songs' covers
  (`T2kLink.sleeve()`, never stored). On Stats, `votes()` draws the ring and its list (`FATES`: rising, new, back, unchanged, dropping, out, wildcard; `cut` = what's chosen), `about()` what unfolds under a song;
  `lines()` puts buttons in lines that fill the width (the names here, the badges of both lists). Tabs in general: `ORDER`, `slide()` and `look()` in js/t2klist.js.
- **Old or new look**: `friends2000-look` = "new" makes index.html send you to top2000.html (if a list is remembered); a switch in the settings
  of both pages. The original is what you get without it.
- **Badges as a filter**: the button next to the search box (`drawSort()`), `{ label }` or `{ voter }` in `filter`, `?label=record` in the address.
- **Spotify on top2000.html** (js/t2klink.js): one tap with the Client ID in that file (public by design, no
  secret). Spotify allows the app's owner (needs Premium) + 5 people, added in the Dashboard under User Management; others can log
  in but get a 403, and the page tells them. Or with their own Client ID. Login with `state=t2k` through the first page (index.html hands it over). On DEV the Redirect URI is `http://127.0.0.1:<port>/`: Spotify refuses "localhost".
  The play button in an opened song uses the address that came with your list, else looks the song
  up (remembered in `t2k-spotify-tracks`) and plays it on the open Spotify app: needs Premium and two more scopes, which logins of before don't have
  ("Connect again"). The button beside the search, "Play songs when I tap them" (`t2k-play-open`, off by default), does the same for a song you tap; while it's on the lists have no play buttons. The song that's playing is a pill at the bottom with its position; its cover pauses and plays, its text = go there. Test only with a mocked fetch.
- **"you tried so hard..."** (`tried()` in js/t2kyou.js): only for who voted for a song that was in the edition before and is out now; the one that was highest. The line below it (`course()`, `draws()`) is real at every year; the dives in between are for show. On localhost
  everybody else gets the song in `SAMPLE`: **take `SAMPLE` out before a release**.
- **Testing while building**: only the pages of Wrapped that changed, with the ones next to them, at phone size (412 × 915), with `tools/slide.js`. The complete check (every page, a small phone, desktop, without Spotify, the images to share, the smoke test) is for a release.

## The original look
- The share page ranks the list itself from the votes (same rules as `ballot()` in the tools' page/shares.js), so its year
  chips work. Friends can tick "Remember on this device" (keeps the derived key, never the password, in localStorage
  `friends2000-share` as `{ cur, lists: [{ id, key, title }] }`; the older `{ id, key }` is read as one list). Several
  lists can be kept: Settings (gear) → "Lists on this device" switches or forgets them, "+ Open another list" shows
  the lock screen again (with "Back" and the other remembered lists). The red X still removes everything.
- Colour-scheme tests: `?theme=name` loads `themes.css` (the original's crisp black/white/red with a neutral palette: mono, neutraal, messing, staal, inkt) for that
  visit only; `?demo` opens a made-up list (`demo.js`, built from top2000.json; never touches the
  remembered lists) with a bar to flip schemes. share.css takes
  every colour from `:root` variables, so adopting a scheme = copying its values into `:root`.
- Three views (#lijst, #stemmers, #stats): a bottom tab bar on phones, a rail on the left from 760px. De lijst = cards
  + the list in its own scroll window (10 songs high, at most 70% of the screen); Stemmers = one voter in depth (or
  everyone); Stats = the list against the real Top 2000, from `data/top2000.json` (public, loaded when Stats
  opens). Our songs are matched to it exactly by where they stood (latest position in its year, else the best).
  Tapping a song in De lijst opens Vergelijk (Stats) with that song in "Zoek een nummer".
- Settings (the gear) links Spotify: paste a Client ID (PKCE login, scope `user-read-currently-playing`, Redirect URI
  = the share page's own address, `state=f2k`) or a temporary access token. Stored in localStorage
  `friends2000-spotify` (the red X forgets it). While linked it polls `me/player/currently-playing` every 10 s (only
  while visible); a new song matching our list (title + artist, remaster/feat. stripped), else the Top2000, becomes
  the song in Zoek een nummer, shown with a "Nu op Spotify" bar. Test only with a mocked fetch.
- Testing without a real password: build a snapshot in the console, encrypt it with a throwaway password the same
  way, and answer the page's fetch of `<id>.json` from memory (nothing written to lists/).
