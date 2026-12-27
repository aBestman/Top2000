#!/usr/bin/env python3
# For the Top 2000 page, on a Raspberry Pi that's on anyway: which song is on NPO Radio 2, and a notification on your phone when one of
# your songs is coming up. Another website can't read Radio 2's page itself; this reads their public home page and passes on one song.
# See "The song on air" and "Notifications" in DEVELOPING.md.
#   python3 radio2.py          answers on http://127.0.0.1:8770 (this device only; Tailscale Funnel puts it on the internet)
# It only reads Radio 2 when somebody asks or a song that somebody waits for is near, at most once every 20 seconds, and only during the Top 2000.
# At END it stops by itself, and throws away what it kept (radio2.service then takes it off the internet too). For another year: change END.
# Kept, in the folder of the service: per phone that asked for it the address for its notifications, places in the Top 2000 and minutes. No
# names. Nothing about who asks is written down. It also signs scrobbles for Last.fm (LASTFM_KEY and LASTFM_SECRET, from /etc/radio2.env) and
# passes them on; whose they are is only on the phone. Needs only Python 3.7 or newer, and openssl for the notifications.
# Radio 2's page can be ten minutes behind. So while somebody has the app open it also listens to the public stream, and knows a song by its
# sound (Ears). Nothing of the sound is kept. For that: ffmpeg and numpy; without them it goes by the page alone.
import base64, gzip, hashlib, json, os, re, shutil, subprocess, sys, threading, time, unicodedata, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from socketserver import ThreadingMixIn
from urllib.parse import urlsplit
try: import numpy as np                           # only for listening along; the rest works without it
except ImportError: np = None

PAGE, EVERY, PORT = "https://www.nporadio2.nl/", 20, int(sys.argv[1]) if len(sys.argv) > 1 else 8770
SITE = "https://abestman.github.io/Top2000/"
DUTCH = timezone(timedelta(hours=1))
END = datetime(2027, 1, 1, tzinfo=DUTCH)            # With the year: a Pi that starts with its clock behind must not think it's over
KEEP = Path(os.environ.get("STATE_DIRECTORY") or "radio2-kept")
lock, song, read, tried, played = threading.Lock(), None, 0.0, 0.0, {}      # played: from -> song, the past four hours


def on_air():                                       # 25 December 0:00 to 31 December 24:00, Dutch time
    now = datetime.now(DUTCH)
    return (now.month, now.day) >= (12, 25)


def get(url, most):
    ask = urllib.request.Request(url, headers={"User-Agent": "top2000-live/1.0", "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(ask, timeout=8) as r:
        body = r.read(most)
        return (gzip.decompress(body) if r.headers.get("Content-Encoding") == "gzip" else body).decode("utf-8", "replace")


def look():                                         # the last song that started: {title, artist, from: "2026-12-25 19:37:03"}
    data = json.loads(re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', get(PAGE, 3000000), re.S).group(1))
    for t in sorted(data["props"]["pageProps"]["trackPlaysList"]["tracksPlays"], key=lambda t: t["from"]):      # the last three
        last = {"title": str(t["name"])[:200], "artist": str(t["artist"])[:200], "from": str(t["from"])[:19]}
        played[last["from"]] = last
    old = f"{datetime.now(DUTCH) - timedelta(hours=4):%Y-%m-%d %H:%M:%S}"
    for k in [k for k in played if k < old]: del played[k]
    return last


def answer(every=EVERY):
    global song, read, tried
    if not on_air(): return {"song": None}
    with lock:
        if time.monotonic() - tried >= every or not tried:
            first, tried = not tried or time.monotonic() - tried > 60, time.monotonic()
            try:                                    # some of Radio 2's servers are minutes behind: the newest one seen counts, and the first time it looks twice
                song = max([look() for _ in range(2 if first else 1)] + ([song] if song else []), key=lambda s: s["from"])
                read = time.monotonic()
            except Exception as e: print("not read:", type(e).__name__, e, flush=True)      # the page goes back to its estimate
        said = {"song": song, "age": round(time.monotonic() - read), "played": [played[k] for k in sorted(played)][-80:]} if song else {"song": None}
    h, name = ears.on(), lambda p, t: {"title": plan.at[p][0], "artist": plan.at[p][1], "from": f"{datetime.fromtimestamp(t, DUTCH):%Y-%m-%d %H:%M:%S}"}
    if h:                                           # listening along, and the page isn't further than that (the places only go down). hold: we'll hear it when this one is over
        p = plan.find(song) if song else None
        if not p or p[0] >= h[0]: said.update(song=name(*h), age=0, heard=True, hold=True)
    if plan and ears.turns.was:                     # and what we recognised that the page doesn't have, for Last.fm
        there = [x[0] for x in map(plan.find, said.get("played", [])) if x]
        said["played"] = sorted(said.get("played", []) + [name(p, t) for p, t in list(ears.turns.was.items()) if p not in there and p in plan.at], key=lambda s: s["from"])[-80:]
    return said


# ---------------------------------------------------------------- when a song will be on
class Plan:
    """The broadcast of one edition: every hour from its highest number down. at = place -> (title, artist)."""
    def __init__(self, data, year):
        i, air, long = data["years"].index(year), data["hours"][str(year)], (data.get("seconds") or {}).get(str(year)) or []
        self.year, self.at = year, {s[3][i]: (s[1], s[0]) for s in data["songs"] if len(s[3]) > i and s[3][i]}
        self.known = {}
        self.long = lambda p: (long[p - 1] if p <= len(long) else 0) or 235
        last, first = datetime.strptime(air["last"], "%Y-%m-%dT%H").replace(tzinfo=DUTCH).timestamp(), air["from"]
        self.hours = [(last - n * 3600, lo, (first[n + 1] if n + 1 < len(first) else len(self.at) + 1) - 1) for n, lo in enumerate(first)]      # start, lowest and highest place

    def hour(self, p): return next((h for h in self.hours if h[1] <= p <= h[2]), None)

    TALK = 5                                        # seconds between two songs

    def span(self, h):                              # seconds of the hour that have music, as in js/t2klist.js: by day there's news around the hour, and with a lot of music it goes on longer (measured on 26 December 2026)
        return (140, 3570) if datetime.fromtimestamp(h[0], DUTCH).hour < 6 else (320, 3330 + .36 * (sum(map(self.long, range(h[1], h[2] + 1))) - 3000))

    def usual(self, p):                             # when it starts, from the list alone
        if p not in self.known:
            start, lo, hi = self.hour(p)
            a, b = self.span((start, lo, hi))
            talk = 2 * self.TALK
            self.known[p] = start + a + talk * (hi - p) + (b - a - talk * (hi - lo + 1)) * sum(map(self.long, range(p + 1, hi + 1))) / sum(map(self.long, range(lo, hi + 1)))
        return self.known[p]

    def due(self, p, now, on=None):                 # when it starts, knowing what's on: (place, when that started). None: it's been
        h, usual = self.hour(p), self.usual(p)
        if on and now - on[1] < 3600:               # (their page can be minutes behind)
            if on[0] == p: return on[1]
            if on[0] < p: return None
            if h[1] <= on[0] <= h[2]:               # the same hour: count on from there, a little stretched or squeezed to end in time
                left = sum(map(self.long, range(h[1], on[0] + 1))) or 1
                fits = (h[0] + self.span(h)[1] - on[1] - self.TALK * (on[0] - h[1] + 1)) / left
                pace = min(1.25, max(.92, (1 + fits) / 2))
                t = on[1] + pace * sum(map(self.long, range(p + 1, on[0] + 1))) + self.TALK * (on[0] - p)
                return max(now + 20, t) if t > now - 150 else None
            return max(usual, now + 30) if usual > now - 300 else None
        return usual if usual > now - 120 else None

    def find(self, s):                              # what Radio 2 calls it -> (place, when it started)
        try: t = datetime.strptime(s["from"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=DUTCH).timestamp()
        except (ValueError, TypeError, KeyError): return None
        bare, best = lambda x: re.sub(r"\(.*?\)", "", x), (0, 0)
        for start, lo, hi in self.hours:
            if abs(start + 1800 - t) > 6000: continue
            for p in range(lo, hi + 1):
                if p not in self.at: continue
                title, artist = self.at[p]
                name = max(alike(title, s["title"]), alike(bare(title), bare(s["title"])))
                if name > .5: best = max(best, (name + alike(artist, s["artist"]) / 2, p))
        return (best[1], t) if best[1] else None


def alike(a, b):                                    # 0 to 1: how many pairs of letters they share (as in js/t2klist.js)
    a, b = (re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", s).lower()) for s in (a, b))
    if a == b: return 1
    x, rest, same = [a[i:i + 2] for i in range(len(a) - 1)], [b[i:i + 2] for i in range(len(b) - 1)], 0
    n = len(x) + len(rest)
    for q in x:
        if q in rest: rest.remove(q); same += 1
    return 2 * same / n if n else 0


# ---------------------------------------------------------------- listening along
class Turns:
    """When a song ends, to a few seconds, from how the radio sounds; only numbers are kept, ten times a second: how loud 24 tones are, and how much
    is in the middle and at the sides. Talking is in the middle only (mono) and jumps up and down, music is wide and steadier. A song has ended when
    the talking begins, or when the sound suddenly changes about where the song should be over. That alone would also happen in commercials. So a song
    has to be recognised first (Ears.match) before the talking may end it early, and after the news nothing moves until the new song is recognised."""
    KEEP, BANDS = 9000, None if np is None else np.geomspace(4, 250, 25).astype(int)

    LAG = 2                                         # seconds the stream is behind the times on Radio 2's page (measured on 27 December 2026)

    def __init__(self): self.on, self.was, self.pins = None, {}, {}; self.again()      # on: { p, flip: when the one before it ended, start, end: when it will be over, if we know, sure: recognised, page: the page named it, last: the one before }; was: place -> when it began; pins: place -> [when the song began by its clip, how long it is, how sure]

    def again(self): self.G, self.M, self.begin = np and np.zeros((0, 24)), np and np.zeros((0, 2)), None      # the stream was away

    def told(self, p, t, now, plan):                # what Radio 2's page says, at the moment it says something new: that goes first
        on, t = self.on, t + self.LAG
        if on and p == on["p"] + 1 and now - t > 100 or on and p > on["p"] + 1: return      # an old one: we've heard it end
        if on and p == on["p"]: on.update(start=t, sure=True, page=True); on.pop("wait", None)
        else: self.on = dict(p=p, flip=t, start=t, sure=True, page=True)
        self.pin()

    def pin(self):                                  # when it's over, by the clip: the place it was heard at most, because a chorus can come back
        on, best = self.on, None
        for zero, long, n in self.pins.get(on["p"], ()):
            n *= .97 ** max(0, on["flip"] - 10 - zero)      # it can't have begun long before the last one ended
            if n >= Ears.ENOUGH and (not on.get("page") or abs(zero - on["start"]) < 45) and (not best or n > best[2]): best = zero, long, n
        if best:
            on["end"] = best[0] + best[1]
            if not on.get("page"): on["start"] = best[0]
        return best

    @classmethod
    def measure(cls, x):                            # sound at 8000 a second, left and right -> the numbers, per tenth of a second
        n = len(x) // 800
        x = x[:n * 800].reshape(n, 800, 2)
        mid, side = x.mean(2), (x[:, :, 0] - x[:, :, 1]) / 2
        S = np.abs(np.fft.rfft(mid * np.hanning(800), axis=1)) ** 2
        return np.log(np.stack([S[:, a:max(a + 1, b)].sum(1) for a, b in zip(cls.BANDS, cls.BANDS[1:])], 1) + 1e-6), np.stack([(mid ** 2).sum(1), (side ** 2).sum(1)], 1)

    def look(self):                                 # -> how much talking there is and how much the sound changes, at every step
        G, M, N, k = self.G, self.M, len(self.G), 30
        even = lambda x, n: np.convolve(x, np.ones(n) / n, "same")
        wide = lambda n: np.sqrt((even(M[:, 1], n) + 1e-9) / (even(M[:, 0], n) + 1e-7))
        jumps = np.mean([np.sqrt(np.maximum(even(G[:, b] ** 2, 20) - even(G[:, b], 20) ** 2, 0)) for b in range(8, 24)], 0)
        talk = even(np.clip((jumps - 1.2) / .8, 0, 1.3) * np.clip((.3 - wide(10)) / .15, 0, 1), 40)
        X, i, change = np.c_[np.clip(G[:, ::2], -9, 9), np.clip(wide(3), 0, 1) * 6], np.arange(k, N - k), np.zeros(N)
        c, d = (np.cumsum(np.r_[np.zeros((1, X.shape[1])), Y], 0) for Y in (X, X * X))
        a, b = (c[i] - c[i - k]) / k, (c[i + k] - c[i]) / k      # three seconds before against three after
        change[i] = ((a - b) ** 2 / ((d[i] - d[i - k] + d[i + k] - d[i]) / k - a * a - b * b + 1)).sum(1)
        return talk, change

    def step(self, G, M, hit, t, plan):             # the next piece, which began at t; hit: (place, seconds into the clip) or None
        self.begin = t - len(self.G) / 10 if self.begin is None else min(self.begin, t - len(self.G) / 10)      # (the stream begins with a few pieces at once)
        self.G, self.M = np.concatenate([self.G, G]), np.concatenate([self.M, M])
        t = self.begin + (len(self.G) - len(G)) / 10
        over = max(0, len(self.G) - self.KEEP)
        self.G, self.M, self.begin = self.G[over:], self.M[over:], self.begin + over / 10
        N, now, on = len(self.G), t + len(G) / 10, self.on
        if N < 200: talk, change, turns = np.zeros(N), np.zeros(N), []
        else:
            talk, change = self.look()
            turns = [(self.begin + j / 10, change[j], talk[max(0, j - 60):j + 1].max(), talk[j + 10:j + 60].mean()) for j in range(40, N - 60) if change[j] > 2.8 and change[j] == change[max(0, j - 40):j + 41].max()]      # (when, how much, talking before, talking after)
        if hit and hit[2]:                          # when the song began, had it been played from the beginning
            zero, mine = t - hit[1] - hit[2][0], self.pins.setdefault(hit[0], [])
            same = next((x for x in mine if abs(x[0] - zero) < 1), None)
            if same: same[2] += hit[3]
            else: mine.append([zero, hit[2][1], hit[3]])
            for p in [p for p in self.pins if p > hit[0] + 9]: del self.pins[p]
        if hit and (not on or hit[0] < on["p"]):    # recognised, and we hadn't seen the one before it end
            p, begins = hit[0], t - hit[1]
            due = self.due(on, plan) if on and on["p"] == p + 1 and not on.get("wait") else None
            start = self.start(turns, p, begins, due, plan, on["start"] + (.5 * plan.long(on["p"]) if on.get("wait") else 45) if on else 0, t + 6)
            ends = [x[0] for x in turns if start - 150 < x[0] <= start and x[3] > .5 and x[2] < .45]
            self.on = dict(p=p, flip=max(min(ends, default=start), on["start"] + 60 if on else 0), start=start, sure=True)
            if self.pin(): self.on["flip"] = min(max(self.on["start"], on["start"] + 60 if on else 0), now)
        elif hit and hit[0] == on["p"] + 1 and not on["sure"] and on.get("last") and t > on["flip"] + 15:      # it wasn't over
            self.on = dict(on["last"], sure=True, least=now)
        elif hit and hit[0] == on["p"] and not on["sure"]:
            last = on.get("last")
            on["start"] = self.start(turns, on["p"], t - hit[1], last and not on.get("wait") and self.due(last, plan), plan, 0 if on.get("wait") else on["flip"] - 1, t + 6, on["start"])
            on["sure"] = True
            on.pop("wait", None); self.pin()
        elif on:
            if hit and hit[0] == on["p"]: on["least"] = now; self.pin()      # still on
            self.over(on, talk, change, turns, now, plan)
        on = self.on
        if on and on["sure"] and on["p"] not in self.was: self.was = {p: x for p, x in self.was.items() if x > now - 14400}; self.was[on["p"]] = on["start"]

    def start(self, turns, p, clip, due, plan, low, high, usual=None):      # the turn where p most likely began, knowing when its clip began; that's usually some 40 seconds into the song
        def fits(x):
            t, much, before, after = x
            n = min(much, 25) / 8 + 2.5 * min(before, 1) - 3 * after - .8 * min(abs(clip - t - 38) / 20, 3)
            if due: n -= min((due - t) / (60 if before > .4 else 12), 2.5) if t < due else min((t - due) / (40 if before > .4 else 12), 4)
            return n
        return max((x for x in turns if max(low, clip - plan.long(p) + 20) < x[0] < high), key=fits, default=(usual or min(clip - 38, high),))[0]

    def due(self, on, plan): return on.get("end") or on["start"] + plan.long(on["p"])

    def over(self, on, talk, change, turns, now, plan):      # has it ended?
        p, step = on["p"], lambda j: self.begin + j / 10
        if p < 2: return
        if on.get("wait"):                          # after the news: only when it's recognised
            if now > on["start"] + plan.long(p) + 40: self.on = None
            return
        if not on["sure"]:                          # it begins when they stop talking
            on["start"] = max((x[0] for x in turns if on["flip"] < x[0] < on["flip"] + 150 and x[2] > .5 and x[3] < .35), default=on["start"])
        due, low, found = self.due(on, plan), max(on["start"] + 60, on.get("least", 0)), []
        early, best = 75 if on["sure"] else 25, lambda a, b: max(talk[i:i + 50].mean() for i in range(a, max(a, b - 50) + 1, 5))
        edge = np.flatnonzero(np.diff(np.r_[0, (talk > .45).astype(int), 0]))
        for a, b in zip(edge[::2], edge[1::2]):     # talking, from a to b
            if step(a) < low or b - a < 50: continue
            narrow = np.sqrt((self.M[a:b, 1] + 1e-9) / (self.M[a:b, 0] + 1e-7)) < .05
            if step(a) > due - 25 or not on.get("end") and step(a) > due - early and best(a, b) > .8 or on["sure"] and b - a >= 100 and best(a, b) > 1.15 and narrow.mean() > .4:      # the last: certainly a voice alone, not a rap, so they play a shorter version
                a0 = max(0, a - 60)
                found.append(step(a0 + int(change[a0:a + 25].argmax())))
        found += [x[0] for x in turns if x[0] > low and abs(x[0] - due) < 8]
        if not found and on.get("end") and now > max(due, low): found = [due]      # we knew
        if not found and now > max(due + 25, low + 30): found = [max(due + self.QUIET, on.get("least", 0))]
        if not found: return
        end, h, g, old = min(found), plan.hour(p), plan.hour(p - 1), {k: x for k, x in on.items() if k != "last"}
        if h == g: self.on = dict(p=p - 1, flip=end, start=end, sure=False, last=old) if on["sure"] or on["last"]["sure"] else None      # twice nothing recognised: we've lost it
        else: self.on = dict(p=p - 1, flip=end, start=max(end, plan.usual(p - 1)), sure=False, wait=True, last=old)      # what comes after the news

    QUIET = 3                                       # seconds after its length, when nothing was found


class Ears:
    """Which song is on, by its sound. The order is known, so it only has to tell the next few songs apart: ten seconds of the radio at a time are
    compared with Apple's clips (30 seconds) of each. What's compared: pairs of peaks, two tones and the time between them. The right song has dozens
    to hundreds of those at the same distance in time, another one a handful. When a song ends it hears too (Turns), so usually it's right within some
    20 seconds; a phone that plays the stream runs as much behind."""
    STREAM, RATE, SIZE, STEP, PIECE = "https://icecast.omroep.nl/radio2-bb-mp3", 8000, 1024, 256, 10
    ENOUGH, TIMES, AHEAD, IDLE = 20, 4, 6, 120      # peaks in common, and so many times the second best; songs to look out for; seconds after the last question

    def __init__(self):
        self.asked, self.clips, self.page, self.turns, self.at = 0.0, {}, None, Turns(), 0.0      # at: when the last piece came in

    def able(self): return bool(np is not None and shutil.which("ffmpeg"))

    def prints(self, x):                            # sound -> [(what, which step)]
        n = (len(x) - self.SIZE) // self.STEP + 1
        if n < 20: return []
        view = np.lib.stride_tricks.sliding_window_view
        X = np.log(np.abs(np.fft.rfft(view(x, self.SIZE)[::self.STEP] * np.hanning(self.SIZE), axis=1))[:, 8:400] + 1e-4)
        high = view(view(np.pad(X, ((7, 7), (12, 12)), constant_values=-99), 15, axis=0).max(-1), 25, axis=1).max(-1)
        t, f = np.nonzero((X >= high) & (X > X.mean() + .6 * X.std()))
        top, out = list(zip(t.tolist(), f.tolist())), []
        for i, (a, g) in enumerate(top):
            k = 0
            for b, h in top[i + 1:i + 40]:
                if b - a < 2: continue
                if b - a > 63 or k >= 6: break
                if abs(h - g) < 90: out.append((g << 16 | h << 6 | b - a, a)); k += 1
        return out

    def on(self):                                   # (place, when the one before it ended), or None when we don't know for sure
        x = self.turns.on
        return (x["p"], x["flip"]) if x and plan and x["p"] in plan.at and x["flip"] <= time.time() and time.time() - self.at < 25 else None

    def sound(self, source, sides=1): return ["nice", "-n", "10", "ffmpeg", "-nostdin", "-loglevel", "error", "-i", source, "-vn", "-ac", str(sides), "-ar", str(self.RATE), "-f", "s16le", "-"]

    def decode(self, url): return subprocess.run(self.sound(url), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=40).stdout

    def clip(self, title, artist, long):            # what to look for of one song (from up to three recordings of it), or {} when Apple hasn't got it
        ask = urllib.parse.urlencode({"term": f"{artist} {title}", "country": "NL", "media": "music", "entity": "song", "limit": 25})
        found, index = [], {}
        for i, r in enumerate(json.loads(get("https://itunes.apple.com/search?" + ask, 2000000)).get("results", [])):
            name, who, off, url = alike(title, str(r.get("trackName"))), alike(artist, str(r.get("artistName"))), abs((r.get("trackTimeMillis") or 0) / 1000 - long), str(r.get("previewUrl"))
            if name > .5 and who > .3 and re.match(r"https://[\w.-]+\.apple\.com/", url): found.append((2 * name + who - min(off, 60) / 40 - i / 100, url))
        best = max(found, default=(0,))[0]
        for n, (_, url) in enumerate(sorted((x for x in found if x[0] > best - .6), reverse=True)[:3]):
            index.setdefault("places", []).append(self.place(url))
            for what, t in self.prints(np.frombuffer(self.decode(url), np.int16) / 32768): index.setdefault(what, []).append((n, t))
        return index

    # Where in the song a clip begins, and how long the whole song is: (second, seconds), or None. Apple doesn't say, but it cuts at a whole second and the
    # sound comes in blocks of 1024 samples, so the first 8 kB of the file say how many samples to skip: 44100 * second % 1024. That comes round every
    # 256 seconds; the first one counts. Older files don't have it.
    def place(self, url):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "top2000-live/1.0", "Range": "bytes=0-8191"}), timeout=8) as r: b = r.read(8192)
        except OSError: return None
        i, j, m = b.find(b"elst"), b.find(b"mdhd"), re.search(rb"iTunSMPB.*?data.{8}([ 0-9A-F]+)", b, re.S)
        if min(i, j) < 0 or not m or len(m[1].split()) < 4: return None
        skip, rate, long = int.from_bytes(b[i + 16:i + 20], "big"), int.from_bytes(b[j + 16:j + 20], "big"), int(m[1].split()[3], 16) / 44100
        at = skip // 4 * 241 % 256
        return (at, long) if rate == 44100 and skip % 4 == 0 and skip < 1024 and at + 29 <= long else None

    def match(self, marks):                         # -> (place, seconds into the clip, where that clip is in the song, how sure) or None
        votes, best = {}, {}
        for what, t in marks:
            for p, index in list(self.clips.items()):
                for c, r in index.get(what, ()): votes[p, c, (r - t) // 3] = votes.get((p, c, (r - t) // 3), 0) + 1
        for (p, c, at), n in votes.items():
            n += votes.get((p, c, at + 1), 0)
            if n > best.get(p, (0,))[0]: best[p] = (n, (at * 3 + 1.5) * self.STEP / self.RATE, c)
        first, second = (sorted(((n, p, at, c) for p, (n, at, c) in best.items()), reverse=True) + [(0, 0, 0, 0)] * 2)[:2]
        return (first[1], first[2], (self.clips[first[1]].get("places") or [None] * 3)[first[3]], first[0]) if first[0] >= self.ENOUGH and first[0] >= self.TIMES * second[0] else None

    def known(self):                                # (place, when it began) of the newest song we're sure of, or None
        x = self.turns.on
        return min([y for y in (x and (x["p"], x["start"]), self.page) if y and time.time() - y[1] < 3600], default=None)

    def next(self, now):                            # the places to look out for, the most likely first
        k = self.known()
        if k:                                       # those that may be on by now: the page can be far behind
            t, near = k[1], []
            for p in range(k[0], 0, -1):
                if plan.hour(p) != plan.hour(k[0]): t = max(t, plan.usual(p))
                if t > now + 400 and len(near) >= self.AHEAD: break
                if t + plan.long(p) > now - 900: near.append(p)
                t += plan.long(p)
            return [p for p in near if p in plan.at][:3 * self.AHEAD]
        return sorted((p for h in plan.hours if -900 < now - h[0] < 5400 for p in range(h[1], h[2] + 1) if p in plan.at and abs(plan.usual(p) - now) < 1200), key=lambda p: abs(plan.usual(p) + 120 - now))[:2 * self.AHEAD]

    def listen(self):
        many, named, x = self.PIECE * self.RATE * 4, None, self.turns
        while True:
            if not (plan and on_air() and time.time() - self.asked < self.IDLE): time.sleep(2); continue
            x.again()
            if x.on and time.time() > x.on["start"] + plan.long(x.on["p"]) - 20: x.on = None      # it can be another song by now
            run = subprocess.Popen(self.sound(self.STREAM, 2), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            try:
                while time.time() - self.asked < self.IDLE:
                    piece = run.stdout.read(many)
                    if len(piece) < many: time.sleep(5); break
                    self.at = now = time.time()
                    if song and song != named:
                        named, self.page = song, plan.find(song)
                        if self.page: x.told(*self.page, now, plan)
                    two = np.frombuffer(piece, np.int16).reshape(-1, 2) / 32768
                    x.step(*x.measure(two), self.match(self.prints(two.mean(1))), now - self.PIECE, plan)
                    look = self.next(now)
                    self.clips = {p: c for p, c in self.clips.items() if p in look}
                    new = next((p for p in look if p not in self.clips), None)
                    if new is not None:             # one at a time
                        self.clips[new] = {}
                        try: self.clips[new] = self.clip(*plan.at[new], plan.long(new))
                        except (OSError, ValueError, subprocess.SubprocessError) as e: print("no clip:", type(e).__name__, flush=True)
            finally: run.kill(); run.wait(); run.stdout.close()

    def keep(self):
        while self.able():
            try: self.listen()
            except Exception as e: print("listening:", type(e).__name__, e, flush=True)
            time.sleep(30)


ears = Ears()


# ---------------------------------------------------------------- notifications (Web Push, without anything in the message itself:
# the phone then asks /due what it's about, so Google, Apple or Mozilla don't get to see it)
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
PUSH = re.compile(r"(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$")      # where browsers get theirs: it never sends anything elsewhere
MOST, plan, public, tokens = 300, None, None, {}
phones, book = {}, threading.RLock()                # id -> { to, songs, minutes, done: [places], wait: [{ p, at }] }


def openssl(*args, given=b""):
    return subprocess.run(["openssl", *args], input=given, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=20).stdout


def prepare():                                      # the key the notifications are signed with (made here once, it never leaves the Pi), and who asked for them
    global public
    try:
        os.umask(0o077)
        KEEP.mkdir(parents=True, exist_ok=True)
        pem = KEEP / "key.pem"
        if not pem.exists(): pem.write_bytes(openssl("ecparam", "-name", "prime256v1", "-genkey", "-noout"))
        public = b64(openssl("ec", "-in", str(pem), "-pubout", "-outform", "DER")[-65:])
        if (KEEP / "phones.json").exists(): phones.update(json.loads((KEEP / "phones.json").read_text()))
    except Exception as e: print("no notifications:", type(e).__name__, e, flush=True)


def save():
    new = KEEP / "phones.new"
    new.write_text(json.dumps(phones))
    new.replace(KEEP / "phones.json")


def signed(to):                                     # who's sending: a token for that push service, good for 12 hours
    aud = "{0.scheme}://{0.netloc}".format(urlsplit(to))
    if tokens.get(aud, (0,))[0] < time.time() + 600:
        until = int(time.time()) + 43200
        text = b64(b'{"typ":"JWT","alg":"ES256"}') + "." + b64(json.dumps({"aud": aud, "exp": until, "sub": SITE}).encode())
        der = openssl("dgst", "-sha256", "-sign", str(KEEP / "key.pem"), given=text.encode())
        n = der[3]                                  # two numbers, as DER writes them
        raw = b"".join(int.from_bytes(x, "big").to_bytes(32, "big") for x in (der[4:4 + n], der[6 + n:]))
        tokens[aud] = (until, text + "." + b64(raw))
    return f"vapid t={tokens[aud][1]}, k={public}"


def push(to, seconds):                              # True: it's on its way; False: that phone doesn't want them anymore; None: not now
    ask = urllib.request.Request(to, data=b"", method="POST", headers={"Authorization": signed(to), "TTL": str(int(seconds)), "Urgency": "high"})
    try:
        with urllib.request.urlopen(ask, timeout=10): return True
    except urllib.error.HTTPError as e:
        print("push service says", e.code, flush=True)
        return False if e.code in (400, 401, 403, 404, 410) else None
    except OSError as e: print("push:", type(e).__name__, flush=True)


def id_of(to): return hashlib.sha256(to.encode()).hexdigest()[:32]


def subscribe(x):                                   # { endpoint, songs: [places], minutes, year, hello }
    to, songs, minutes = x.get("endpoint"), x.get("songs"), x.get("minutes")
    whole = lambda n, most: type(n) is int and 1 <= n <= most
    if not (public and plan and isinstance(to, str) and len(to) < 1000 and isinstance(songs, list) and len(songs) <= 2000 and all(whole(p, 2000) for p in songs) and whole(minutes, 60)): return {"ok": False}
    try: where = urlsplit(to); fine = where.scheme == "https" and where.port in (None, 443) and not where.username and PUSH.search(where.hostname or "")
    except ValueError: fine = False
    if not fine or x.get("year") != plan.year: return {"ok": False}
    key = id_of(to)
    with book:
        if key not in phones and len(phones) >= MOST: return {"ok": False, "full": True}
        old = phones.get(key) or {"done": [], "wait": []}
        phones[key] = {"to": to, "songs": sorted(set(songs)), "minutes": minutes, "done": old["done"], "wait": ([{"hello": True}] if x.get("hello") else []) + [w for w in old["wait"] if "p" in w]}
        save()
    if x.get("hello") and not push(to, 120):        # the first time: does it get there?
        forget(key)
        return {"ok": False}
    return {"ok": True}


def forget(key):
    with book:
        if phones.pop(key, None): save()


def due(x):                                         # what the last notifications were about; asked by the phone itself
    with book:
        me = phones.get(id_of(str(x.get("endpoint"))))
        if not me or not me["wait"]: return {"songs": []}
        now, wait, me["wait"] = time.time(), me["wait"], []
        save()
    songs = [{"place": w["p"], "title": plan.at[w["p"]][0], "artist": plan.at[w["p"]][1], "minutes": max(0, round((w["at"] - now) / 60))} for w in wait if "p" in w and plan and w["p"] in plan.at and w["at"] > now - 600]
    return {"songs": songs, "hello": any("hello" in w for w in wait)}


def watch():                                        # every 20 seconds: is a song near that somebody waits for?
    global plan
    while True:
        try:
            if not plan: plan = Plan(json.loads(get(SITE + "data/top2000.json", 20000000)), END.year - 1)
            if phones and on_air(): near(time.time())
        except Exception as e: print("watching:", type(e).__name__, e, flush=True)
        time.sleep(20 if plan else 60)


def near(now):
    with book: everyone = [(k, dict(v)) for k, v in phones.items()]
    first = {p: plan.usual(p) for _, v in everyone for p in v["songs"] if p in plan.at and p not in v["done"]}
    most = max(v["minutes"] for _, v in everyone) * 60
    if not any(-1500 < t - now < most + 1200 for t in first.values()): return      # nothing soon: Radio 2 is left alone
    s = answer(45)
    on = plan.find(s["song"]) if s.get("song") and s["age"] < 300 else None
    for key, v in everyone:
        new = []
        for p in v["songs"]:
            if p in v["done"] or p not in first: continue
            t = plan.due(p, now, on)
            if t is not None and now - 180 < t <= now + v["minutes"] * 60: new.append({"p": p, "at": t})
        if not new: continue
        places = {w["p"] for w in new}
        with book:
            me = phones.get(key)
            if not me: continue
            me["wait"], me["done"] = [w for w in me["wait"] if w.get("at", now) > now - 600] + new, sorted({*me["done"], *places})
            save()
        sent = push(v["to"], v["minutes"] * 60 + 120)
        if sent is False: forget(key)
        elif sent is None:                          # the push service couldn't be reached: again in 20 seconds
            with book:
                me = phones.get(key)
                if me: me["done"], me["wait"] = [p for p in me["done"] if p not in places], [w for w in me["wait"] if w.get("p") not in places]


# ---------------------------------------------------------------- Last.fm: every message needs the secret, and that can't be in a public page
FM, FM_KEY, FM_SECRET = "https://ws.audioscrobbler.com/2.0/", os.environ.get("LASTFM_KEY", ""), os.environ.get("LASTFM_SECRET", "")


def lastfm(method, **x):                            # what it answers; error 0: not reached
    x = {**x, "method": method, "api_key": FM_KEY}
    x["api_sig"] = hashlib.md5(("".join(k + x[k] for k in sorted(x)) + FM_SECRET).encode()).hexdigest()
    ask = urllib.request.Request(FM, data=urllib.parse.urlencode({**x, "format": "json"}).encode(), headers={"User-Agent": "top2000-live/1.0"})
    try:
        try: r = urllib.request.urlopen(ask, timeout=10)
        except urllib.error.HTTPError as e: r = e   # with the reason in it
        with r: got = json.loads(r.read(100000))
        return got if isinstance(got, dict) else {"error": 0}
    except (OSError, ValueError) as e:
        print("Last.fm:", type(e).__name__, flush=True)
        return {"error": 0}


def fm(what, x):                                    # link { token }, now { sk, artist, track, long }, scrobble { the same, at }
    text = lambda k, most=300: x[k] if isinstance(x.get(k), str) and 0 < len(x[k]) <= most else None
    if not (FM_KEY and FM_SECRET): return {"ok": False, "again": False}
    if what == "link":
        s = lastfm("auth.getSession", token=text("token", 100)).get("session") if text("token", 100) else None
        return {"sk": s["key"], "name": s["name"]} if s else {"ok": False}
    sk, artist, track, long, at = text("sk", 100), text("artist"), text("track"), x.get("long"), x.get("at")
    if what not in ("now", "scrobble") or not (sk and artist and track and type(long) is int and 0 < long < 7200) or (what == "scrobble" and not (type(at) is int and 0 <= time.time() + 60 - at < 13 * 86400)): return {"ok": False, "again": False}
    song = {"sk": sk, "artist": artist, "track": track, "duration": str(long)}
    r = lastfm("track.updateNowPlaying", **song) if what == "now" else lastfm("track.scrobble", timestamp=str(at), chosenByUser="0", **song)
    if "error" not in r: return {"ok": True}
    if r["error"]: print("Last.fm says", r["error"], flush=True)
    return {"ok": False, "gone": r["error"] == 9, "again": r["error"] in (0, 8, 11, 16, 29)}      # 9: access taken back; the others: later


# ---------------------------------------------------------------- the answers
class Handler(BaseHTTPRequestHandler):
    timeout = 10
    server_version, sys_version = "radio2", ""

    def say(self, x):
        body = json.dumps(x, ensure_ascii=False).encode()
        self.send_response(200)
        for k, v in (("Content-Type", "application/json; charset=utf-8"), ("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store"), ("Content-Length", str(len(body)))):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/": ears.asked = time.time()    # somebody has the app open
        self.say(answer() if path == "/" else ({"ears": "yes"} if ears.able() else {}) if path == "/ears" else {"key": public} if path == "/key" and public and plan else {"key": FM_KEY} if path == "/fm" and FM_KEY and FM_SECRET else {})

    def do_POST(self):
        path, n = self.path.split("?")[0], self.headers.get("Content-Length") or ""
        if not n.isdigit() or int(n) > 20000:
            self.close_connection = True
            return self.say({"ok": False})
        try: x = json.loads(self.rfile.read(int(n)))
        except ValueError: x = None
        if not isinstance(x, dict): return self.say({"ok": False})
        if path == "/on": return self.say(subscribe(x))
        if path == "/off":
            forget(id_of(str(x.get("endpoint"))))
            return self.say({"ok": True})
        self.say(due(x) if path == "/due" else fm(path[4:], x) if path.startswith("/fm/") else {})

    def log_message(self, *a): pass                 # who asks isn't written down


class Server(ThreadingMixIn, HTTPServer):
    daemon_threads = True


def stop_at_end(server):                            # looks every half minute, because the clock can be put right in between
    while datetime.now(timezone.utc) < END: time.sleep(min(30, max(.1, (END - datetime.now(timezone.utc)).total_seconds())))
    server.shutdown()


if __name__ == "__main__":
    if datetime.now(timezone.utc) < END:
        print(f"radio2 on http://127.0.0.1:{PORT} until {END:%d-%m-%Y %H:%M}", flush=True)
        prepare()
        server = Server(("127.0.0.1", PORT), Handler)
        for work, given in ((stop_at_end, (server,)), (watch, ()), (ears.keep, ())): threading.Thread(target=work, args=given, daemon=True).start()
        server.serve_forever()
    for name in ("phones.json", "phones.new", "key.pem"):      # nobody's address is kept longer than needed
        if (KEEP / name).exists(): (KEEP / name).unlink()
    print("The Top 2000 is over: stopped", flush=True)
