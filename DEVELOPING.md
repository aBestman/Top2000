# Working on Friends2000

One page, no build step:
```
index.html            Wrapped, the Top 2000, your friends' list and Stats, as tabs; the password screen; settings      glass.css  how it looks
js/lists.js           the lists and what can be asked about them (Engine.t2k): matching, labels, countries
js/t2klist.js         the lists on screen, tabs, search     js/t2klink.js   settings: lists and Spotify
js/t2kyou.js          Stats and Wrapped                     js/t2kembed.js  the player that nobody sees     js/t2kworld.js  the map
js/t2khall.js         the hall of fame in Wrapped: the prizes (PRIZES in js/t2kyou.js) in a reel that goes sideways, a portrait (a golden record) to unveil on each panel with its song and list, all the winners on the last one; its looks for dev mode (t2k-hall)
js/t2kcrew.js         your friends' names on a wheel that stops at who the page is about (Muzikale match, Smaken verschillen)
js/t2kdev.js          dev mode in Wrapped: the one switch that takes it out (BUILDING), and "Kopieer alles"
js/t2kapp.js          in the browser: the offer to install the app, on the first page of Wrapped
js/t2krad.js          when what happens at the wheel in Wrapped (sound, words, movement), and the panel to change it in dev mode (t2k-wheel)
lists/<id>.json       the encrypted lists, made by the Top 2000 tools; never kept by sw.js
data/                 top2000.json (all editions), top2000_artists.json (where artists come from), world.json (the map, tools/world.py)
sw.js                 opens without internet                tools/release.ps1  checks and raises the version
tools/test.py         tests everything by itself (the checks are in tools/smoke.js)       tools/live.py  is it live, and all there?
tools/slide.js        one page of Wrapped, quickly             tools/gate.py  everything together, before a release      tools/touch.py  real fingers, radio, update
```
It was split off from Scrobble Studio on 2026-12-23 and shares no code with it any more. It owns the Top 2000 data and the vote lists:
Scrobble Studio has a copy of data/top2000.json and data/top2000_artists.json (its release takes over what changed here) and may read the
lists from here, so keep their shape, or change it there too. A fix in the matching or the labels (js/lists.js) belongs in its
js/engine-top2000.js as well. Two things they share because both
are at abestman.github.io: the browser's storage (that's why remembered lists and Spotify kept working; keys start with `friends2000-` or
`t2k-`, Scrobble Studio's with `ss-`) and the caches (ours start with `top2000-`). Never touch the others.

## Testing
Needs Python and Chrome or Edge, nothing to install. It has its own server, empty browsers without a window and made-up voters ("Fruit2000"), and
everything outside this PC is answered there: nothing is sent to Spotify, and what's kept in your own browser isn't touched.
```
py -I tools/test.py                    everything: every page of Wrapped for six voters, on a phone, a small phone and desktop, with and without
                                       Spotify, the images to share, the lists, search, settings, the password screen, offline (about a minute)
py -I tools/test.py wrapped lists      only these (--list: all of them)
py -I tools/test.py --own              with data/own-test.json instead of the made-up voters
py -I tools/test.py speed              how fast it is, on a slowed-down processor
py -I tools/frames.py                  what every movement costs to draw, as sharp as a phone, and whether the screen is empty or stuck on a slow processor (after a change to something that moves)
py -I tools/touch.py                   what a click() can't see: real fingers, buttons with something over them, sixty random taps, a radio that breaks off, and the update of
                                       a phone that has the version before (about a minute and a half; touch.py radio: only that)
```
**Did a change move anything it shouldn't?** Make pictures before and after, and let it say which pages look different:
```
py -I tools/test.py --shots C:/temp/before      (before the change)
py -I tools/test.py --shots C:/temp/after --against C:/temp/before
```
Pictures are the same every time: no animations and the same "chance" for every voter. A new kind of page needs a number in `ORDER`
(js/t2kyou.js), or the test says so; a new check goes in tools/smoke.js, a new made-up voter in `made_up()` in tools/test.py.

## Release
1. Look at every page that changed at 412 × 915.
2. The gate. What changed in the meantime means: again.
   - **A whole version (v45)**: `py -I tools/gate.py`, about ten minutes: all of test.py (also with the real voters), touch.py, frames.py, names that may not be in the repo, and every page of Wrapped next to
     the last commit.
   - **A small one (v45.1)**: `py -I tools/gate.py --quick`, a minute and a half. Only when the owner asks for a quick fix: more can slip through.
   - Both put the screens of the lists, the menus and the player (radio on and off) next to the last commit. What looks different is in `.git/gate-pictures`: look at every one, then `-Seen` at the release, which refuses without it.
3. `powershell -File tools\release.ps1` (`-Quick` for a small one) raises the version, and refuses if the gate didn't pass with exactly these files. (`-Check`: only the quick checks.)
4. One commit per version, called `Friends2000 vNN` (the version number in it, everything that goes along in it), push `main`, then `py -I tools/live.py`: waits until it's live, compares every file and taps through the site.
5. Something badly wrong online: `powershell -File tools\release.ps1 -Back` puts back the files of the version before, then the quick gate and `-Quick`. With a new number, or phones don't take it.

Whatever slipped through once gets a check of its own, in tools/smoke.js or tools/touch.py; see that it fails on the version with the mistake.

Commits: author `aBestman <aBestman@users.noreply.github.com>`. No names of voters or groups and no songs of vote lists in code, commits or this file.

## The lists
A list is `{ v, cipher, iv, data }` in `lists/<id>.json`: songs with who voted in which year, Top 2000 facts and Spotify and Apple links, encrypted with a
password. One PBKDF2-SHA256 step (600k, fixed salt) gives 64 bytes: a hash of the first half is the file name, the second half the AES-GCM
key. So **each password opens its own list**, and the file names give nothing away. `shareKey()` in the tools' page/shares.js and in js/t2klink.js must stay the same, salt included. Taking a list offline = removing its file.
For testing: `py -I top2000-tools/test_site.py` (in the ScrobblerStudio folder, or "friends2000" in its launch.json) shows this folder at http://localhost:8771/,
with a pretend Spotify link, so the covers, the mosaic and the wheel are there; nothing is ever sent to Spotify. It reads `data/own-test.json` (localhost only, in .gitignore, **never commit it**: it has names and votes in it):
`{ name, people: [names], lists: [{ who, year, tracks: [[artist, title], ...] }] }`.
- Where artists come from (`data/top2000_artists.json`, made with `top2000-tools/artist_origins.py`): `{ source, countries: { code: [Dutch
  name, English name] }, artists: [[name,
  person 0/1, country, place, place's country, lat, lon, "formed" | "born" | "based", MusicBrainz id]], by: { "artist as in
  top2000.json": [index in artists] } }`; a duet has more than one. Wrapped's map counts this year's votes per country with `Engine.t2k.countries(artist)`. Artists that only got votes and never were in the Top 2000 are NOT in it (that
  would show the votes): those are in `votes-db/artist_origins.json`, outside this repository.

## Going live for real, without dev mode
Dev mode is still there for everybody (the small switch at the bottom left). To take it out:
1. "Kopieer alles" on the phone where everything was set, and put it in the code: `snelheid` in LOCKED and `autoplay` in AUTO (js/t2kyou.js; `slot` has both: `pace` is
   the speed as a factor, so 5 + 2 × log2(pace), and `wait` the autoplay), `rad` in SET (js/t2krad.js), `galerij` in LOOKS (the first one counts) and SLIDES (js/t2khall.js), `landing` in `landing` and `yearly` (js/t2kyou.js).
2. Look at it on localhost with `?dev=0`: that's Wrapped without dev mode, and without what's kept on the device.
3. `BUILDING = false` in js/t2kdev.js, and a release. On localhost `?dev=1` brings the controls back.
`tools/test.py real` checks it both before and after. The other checks use the controls, so they open the page with `?dev=1`.

## The page
- **The look**: glass.css (rules at the top), for the whole page.
  No `:has()` on the list or the bar, and never `[hidden]` inside one: the browser then goes through all 2,000 rows whenever anything appears or goes
  (20 ms on a phone, every time). A class set in js does the same for nothing (`taps`, `ranked`, `hosts`, `open`).
  Long lists go in groups of 50 with `content-visibility` on the group: per row it scrolled much slower.
- **Broadcast hours** (`hours` in data/top2000.json, per edition): `last` = the last hour on air (Dutch time), `from` =
  the first position of each hour, one hour back each time. Read from the headings on nporadio2.nl/top2000 (2021-2026;
  25 Dec 00:00 to 31 Dec 24:00, 168 hours each; NPO has none for 2020 and 2010). They come along when the Top 2000 tools read the list from nporadio2.nl; NPO's spreadsheet doesn't have them. Shown while the Top 2000 is on air (`airing()`); the rest of the year it's a plain list.
- **The song on air** (`playing` in js/t2klist.js) is worked out from the list, not read from NPO (their site can't be read from another website): the hour,
  the order in it and `seconds` in data/top2000.json (per edition: the length of #1, #2, …; written by `song_lengths.py <year>` of the yearly tools; without it every song counts the same).
  With a Raspberry Pi (or another computer that's always on) it's the real song: `pi/radio2.py` reads Radio 2's public home page when somebody asks
  (at most every 20 seconds, only 25-31 December) and passes on title, artist and start. `RADIO` in js/t2klist.js is its address (empty: only the
  estimate; sw.js has the same one); no answer for 90 seconds and it's the estimate again. Installing: pi/radio2.service and pi/README.md.
- **Live button** (index.html) goes to that song and only shows during the broadcast. On localhost it's pretended to be 28 Dec 14:30;
  `?now=2026-12-30T08:15` = another moment, `?now=real` = the real time. Anywhere else it's always the real time.
- **Two lists** (index.html): tabs at the bottom or swiping; `?list=own` is your own list, made by `Engine.t2k.own()` in
  the same shape as the Top 2000 (most votes first; the edition of a year counts all votes up to that year). It
  opens the encrypted lists (js/t2klink.js).
  With none remembered it reads `data/own-test.json`, only on localhost: `{ name, people: [names], him: { name: "hem", "haar" or "hen" } (may be left out), lists: [{ who, year, tracks: [[artist, title], ...] }] }`, with the
  names of voters in it. **Never commit that file** (the repo is public; it's in .gitignore). Without it there are no tabs.
- **Radio 2 in the app** (js/t2kradio.js; started with the play button of the player, only during the broadcast): NPO's public stream in an `<audio>`, also with the screen off. While it's on, Wrapped makes no sound; a song on
  Spotify stops it. No public address opens the app NPO Luister on Radio 2 (npo.nl's own files only name podcasts and events), and a page can't see what another app plays; that's why it plays here.
- **What's on, by its sound** (`Ears` in pi/radio2.py): Radio 2's page was up to 24 minutes behind on 26 December 2026. While somebody has the app open (a question in the past two minutes) the Pi listens to the stream The page goes first (`Turns.told`), the ears run along and take over when it stalls. `Ears.place` reads from the first 8 kB of a clip where it begins in the song and how long the song is, so the end is known ahead (`Turns.pin`). The stream runs 2 s behind the page's times (`LAG`).
  and compares ten seconds at a time with Apple's clips of the next few songs. Found: that song is what the Pi answers (`heard: true`), until the page names a later one. It also hears when a song ends (`Turns`: talking is mono and jumpy, music isn't; or a sudden change about where the song should be over) and then goes on to the next, usually known
  within 20 seconds; `hold: true` tells the app not to count on by itself. Against false alarms (commercials, rap): after the news only a recognised song counts, and talking ends a song early only when that song was recognised. With the radio on in the app the song changes 22 seconds later (`BEHIND`), because a stream you start runs that much behind. Only numbers are kept, for 15 minutes. Needs ffmpeg and numpy on the Pi (setup.sh).
- **The player of the phone** (notification, lock screen; `state()` in js/t2kradio.js, `about()` in js/t2klist.js): place, up or down, song, artist and who voted. No bar (`setPositionState`): moving it breaks a live stream. A web page can't add buttons of its own there.
  If the sound stops with the screen off: Android's battery setting of the browser has to be Unrestricted. A stream can also dry up without any error: `watch()` notices, `retry()` asks again (more and more slowly, for 15 minutes),
  and meanwhile `bridge()` plays a tone nobody can hear, because a phone puts a silent page to sleep. Paused by the phone itself: it goes on when you're back within half an hour. What happened is kept on the device (`t2k-radio-log`, the last 60 lines);
  a device that opened the page once with `?log=on` sees it in Settings.
  On trial (js/t2kcard.js): a drawn picture in place of the cover (place, change, badges, graph, what comes next). The song is in the words, in short: place and change only go in front if it all fits in the pill at the bottom of the screen (`words()`). Off, unless a device opened the page once with `?card=on`; `?card=off` ends it. One picture for the lock screen and the quick panel, by the measures of Samsung's.
- **How things move** (everywhere but on Wrapped): as drops of one liquid, js/t2kflow.js. Shapes are fields that melt together, `trace()` draws their outline, everything is on springs and can turn round at any moment. `pour(el, { seat, spot })` lets a panel that's shown with `hidden` or `open` flow out of what it belongs to (menu, results and settings out of the bar, a message out of the tabs, the arrow out of Live) and back; it watches the attribute, so the rest of the code only shows and hides. The glass on the tabs is `drop` in js/t2klist.js: the list is only redrawn once it has landed, so that nothing stalls on the way, and a big list you leave is kept to be put back (`show()`). The simple things are one block in glass.css. All off with reduced motion. "Slow" on localhost slows it all down.
  Light enough for a phone: nothing blurs while it moves (a nearly solid colour, glass again when it lands), the outline is the only thing that changes per picture, what fades has a layer
  of its own (`will-change`) so its shadows aren't drawn again, and nothing moves forever: the red dots beat once in 6 seconds. test.py draws at one pixel per point, so there it always looks smooth.
  On a PC nothing stalls, so looking at it on localhost proves nothing. Three things that only showed on a phone: a block with `content-visibility: auto` is filled in one picture after a jump (so what a jump leads to is drawn beforehand: `.near`, `ready()`);
  fading out completely before the next list is built leaves an empty screen (so the old one stays, dimmed); and soft shadows on something that changes size are drawn again for every picture.
  **A button answers when your finger lands**, not when it leaves (that's 150 to 250 ms later): `T2kFlow.tap(el, f)`. Only for what a second tap undoes (menus, tabs, filter), and with `touch-action: none` on it, or a swipe that starts there opens it. Not for Live: a thumb begins to scroll there.
  Everything can turn round on the way: a panel tapped again closes from where it is, a tab tapped during the slide goes there at once. Nothing waits for an animation to end.
  In glass.css no `:has()` that starts at `body` or a header, and no `h2 + *`: then anything that's put in the page has all 2,000 rows checked again (18 to 48 ms on a slow phone). Set a class on it instead. And a list that didn't change isn't written again (`keyOf()`).
- **The player** (js/t2kmini.js): one thing in two shapes. The card (`#mini`) sits in the Top 2000 itself, in the row of the song that's on (`.song.airs`; `T2kMini.put()` from `onAir()`, and `home()` before the list is drawn again). Off screen it's the bar (`#drop`), as high as the tabs, right above them and as wide as a row of the list:
  place, title, artist, change and pause; a tap leads back to the song. In between it's a drop: its top, bottom and sides are three springs that follow both places every frame, so it can turn round halfway. Its row is watched too (`watch`), because a song above it that opens or closes moves it without scrolling. The shape is drawn on a canvas as big as the screen (`#dropInk`, `ink()`), at most 2.5 pixels per point and only where it was and is: a box that gets another size for every picture ran at half speed on a phone. Only the line of text is the bar's own. Live is only there when the card isn't on screen. The next song: the card stays where it is on the screen, and off screen nothing you look at moves.
  The bar only comes once the radio is on (then also on the friends' list and Stats, and after a pause until you've seen the card again). The next song: its row and the card run together as two drops, the new one drinks the old one through a neck, and the list scrolls along (`climb()`; `turn()` in the bar). On localhost `T2kRadioTest.next()` in the console shows it without waiting. Text on a cover has a soft edge, no outline (`.art::after` and the lines below it): try changes on a white cover. Before that the card shrinks into the Live button: Live, then play, is how you start it. `airHours()` and `top()` in js/t2klist.js are about the Top 2000 whatever list is on screen. Covers:
  `data/top2000_covers.json`, per edition by place (`covers.py <year>` of the yearly tools); Deezer's public pictures.
  Its Spotify button only shows the song (`view` in js/t2klink.js): a link to a song starts playing in their app, one to an album doesn't.
- **Last.fm** (Settings; `t2k-fm` = `{ sk, name, sent, last, done, queue }`): what you hear with that button, by Last.fm's rule (half the song or 4 minutes; `spans` = when the player really moved on), only with a
  song Radio 2 named, or one between two of those: the order is fixed (`played()` in js/t2klist.js). Their page is late at times, so `t2k-fm-heard` keeps when there was sound for an hour. The Pi signs (`/fm`, `/fm/link`, `/fm/now`, `/fm/scrobble`), with the key and secret in its `/etc/radio2.env`; the session key is only on the device. What fails waits in `queue`.
  Test: `py -I tools/test.py radio`.
- **Great Escape and Last Call**: predicted, not counted. `data/top2000_flags.json`, per edition by place, made by `forecast.py` of the yearly tools from earlier editions and other listener polls: a chance of 55% or more to
  drop out next time = `last`; still there after that = `escape`. After a new edition: run it again.
- **Charts**: in the Top 2000 always from #1 to #2000, dotted `.guide` lines every 500 places, solid ones every ten years; `height()` in js/t2klist.js is the scale and the bottom line is #2000, so near it the lowest text goes above or beside its dot (`lowText`). A magnifier (`.zoom`) in the lower left corner (`corner()`: at the top if the line is in the way) shows a part (`closer()`): without the blocks of 500 the song never was in, or only its own places if there are at most `FLAT` between best and worst; no magnifier if neither helps; opened again it starts zoomed out. A list of friends always fills the height. No dark edges round texts and dots: a mask lets the lines fade away around them (`#soft`).
- **Hearts** (the Top 2000): `t2k-likes`, by artist and title, on the device only. `liked` is in `LABEL`, so the badges' filter and the address know it.
- **Notifications** (Settings; js/t2kring.js, the end of sw.js, `Plan` and below in pi/radio2.py; `t2k-ring` = `{ on, minutes, who, sent }`; `who` = names from any list on the device, without it: you): Web Push. The Pi makes its own key, gets the push address of a phone
  with the places of the votes and the minutes (no names), and works out from the song on air, the order and the lengths when each is on. The message is empty; sw.js asks the Pi (`/due`) what
  it's about, so the push service doesn't see it, and finds the names in the cache storage `friends2000-ring` that the page wrote. Compared with 25 December 2026: 90% within 2 minutes of the time asked for. Only shown until the broadcast is over. Test: `py -I tools/test.py ring`.
- **Combine your lists** (Settings, with two or more lists on the device; `t2k-together` = `{ top, tale, own }`, all off by default): `build()` in js/t2klink.js.
  The list of the friends' tab then has `top` (who voted, in the Top 2000: `crowd()` in js/t2klist.js) and `tale` (Wrapped and Stats). `merge()` goes by name:
  names are unique in the tools, so the same name is the same person, and a round (person and year) that's in two lists counts once.
- **Stats and Wrapped** (js/t2kyou.js; Wrapped is called `story` in the code and the address, and is all in Dutch: `num()` and `telt()` instead of `fmt()` and `many()`. The cover asks who you are (`asks()`, a few versions to choose from: `WAYS`) and then which year (every year you voted in, also those that are not in the list: `own.more`; nobody else is in those (`apart`), so the pages about the group are left out); if there is music, `loud` tells you to turn the sound on. After that comes `calendar()`, the days of the year in one column that `roll()` moves to the week of the Top 2000, with the song `OPEN`. With Spotify linked the first cards are `walled()`, one stage that stays put (`.pair`): the covers of this year's votes, popping up one by one (`popUp()`), and a second later on the same page which of them made the list (`mosaic()`, `sift()`), then those as a wheel that turns for a few seconds with what the whole country chose (`chose()`; until it stopped a swipe does not go on, `spinning()`) and stops at your biggest climber, your highest new one (if any) and the one that fell the most (`wheel()`; `wheelAt()` draws it at any moment; a swipe to the side there gives the whole list, `sideways()`, and the bubble `.call` asks for it); without it the cards "Stemmen", "In de lift" and "Bergafwaarts" (`flat`). The addresses of the covers are kept in `t2k-spotify-covers`): two tabs about one voter of the own list. Speeds: one for all of Wrapped (`t2k-tempo`) and one per page by its name on top of that (`t2k-tempos`, `kindOf()`); "Kopieer snelheden" on the cover copies them, to put in `LOCKED`. Pages follow your finger and go on or back on a spring (`lean()`, `settle()`). A page with nothing to look at goes on by itself (`auto` on its card, ms), only if you came from the one before and touched nothing; the others give a sign after `URGE` ms (`urge()`: the arrow, or the wheel hops). `facts()` works everything out once; `STATS` (panes) and `STORY`
  (pages) only show it, so something new is one entry there. With nothing in the address the page opens on Wrapped the first time (no list remembered yet) and on the Top 2000 after that; the lists say `list=t2k` or `list=own`. Who you are is kept on the device (`t2k-me`). Wrapped plays its songs in a player that nobody sees (js/t2kembed.js), for now with a link too (`INSTEAD`; false = in the Spotify app): whole songs with fades by the Web Playback SDK for who linked with Premium and the permission "streaming", otherwise samples of 30 seconds by the embedded player (never more than that on a phone; `HOW` in js/t2kyou.js says at the names what you hear and what to do), if the list came with Spotify's addresses (`t2k-story-sound` = "0": not) (which years count on which card: above `STORY`). `facts(who, year)` gives the list as it was in that year (only the votes up to then); Wrapped can show any year the voter voted in (`wrapped`), and someone who didn't vote in the latest year gets the cover, the calendar and a page (`skip`) with the way to an earlier year. Matches go by songs in common first, then by share; Wrapped's `pairs` only compare that year's lists. `picture()` draws a card as a 1080 × 1920 image to share; it reads the card itself, so a change in the design (glass.css) may need one there too. Wrapped shows the songs' covers
  (`T2kLink.sleeve()`, never stored). On Stats, `votes()` draws the ring and its list (`FATES`: rising, new, back, unchanged, dropping, out, wildcard; `cut` = what's chosen), `about()` what unfolds under a song;
  `lines()` puts buttons in lines that fill the width (the names here, the badges of both lists). Tabs in general: `ORDER`, `slide()` and `look()` in js/t2klist.js.
- **The music of Wrapped** (js/t2kembed.js): for now Apple's 30-second clips (`SPOTIFY = false`), for whoever has a list that came with their
  addresses (`p` of a song: the part of the address that differs, Apple's id of the song, its store unless that's NL; `clipAt()` in js/t2klink.js). They
  come from the tools' music database (`vb.clips()`: the sure ones and those chosen by hand) when a list is made. `ahead()` gets the songs of the
  Wrapped on screen; they're fetched after half a second, three at a time, and kept in memory only: gone at another name or year, with the sound off, or when you leave Wrapped.
  Apple's terms: streaming only, to promote the song, with a credit; holding them in memory beforehand is stretching that. `SPOTIFY = true`
  gives back the players of Spotify described above; a list without clips still uses those. Test: `py -I tools/test.py music`.
- **The password screen** (`gate()` in js/t2klink.js, in Dutch): for who has no list on the device; then straight to Wrapped. "Alleen de Top 2000 bekijken"
  goes on without one. To see it while building open the page at 127.0.0.1 instead of localhost (there the test list is always open).
- **Badges as a filter**: the button next to the search box (`drawSort()`), `{ label }` or `{ voter }` in `filter`, `?label=record` in the address.
- **Spotify on index.html** (js/t2klink.js): one tap with the Client ID in that file (public by design, no
  secret). Spotify allows the app's owner (needs Premium) + 5 people, added in the Dashboard under User Management; others can log
  in but get a 403, and the page tells them. Or with their own Client ID. The Redirect URI is the page's own address. On DEV the Redirect URI is `http://127.0.0.1:<port>/`: Spotify refuses "localhost".
  The play button in an opened song uses the address that came with your list, else the one in data/top2000_spotify.json (`spotify_links.py` of the
  tools: only recordings proven by their album; `""` = not sure, then it opens Spotify's search, filled in), else looks the song
  up (picky: no live version or remix unless that's asked for; remembered in `t2k-spotify-found`) and plays it on the open Spotify app: needs Premium and two more scopes, which logins of before don't have
  ("Connect again"). The button beside the search, "Play songs when I tap them" (`t2k-play-open`, off by default), does the same for a song you tap; while it's on the lists have no play buttons. The song that's playing is a pill at the bottom with its position; its cover pauses and plays, its text = go there. Test only with a mocked fetch.
- **"you tried so hard..."** (`tried()` in js/t2kyou.js): only for who voted for a song that was in the edition before and is out now; the one that was highest. The line below it (`course()`, `draws()`) is real at every year; the dives in between are for show. On localhost
  everybody else gets the song in `SAMPLE`: that never happens on the website.
- **Testing while building**: only the pages of Wrapped that changed, with the ones next to them, at phone size (412 × 915), with `tools/slide.js`. The complete check (`tools/test.py`) is for a release.
