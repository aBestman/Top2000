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
import base64, gzip, hashlib, json, os, re, subprocess, sys, threading, time, unicodedata, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from socketserver import ThreadingMixIn
from urllib.parse import urlsplit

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
        return {"song": song, "age": round(time.monotonic() - read), "played": [played[k] for k in sorted(played)][-80:]} if song else {"song": None}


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

    @staticmethod
    def span(start):                                # seconds of the hour that have music: by day there's news around the hour (compared with 25 December 2026)
        return (90, 3600) if datetime.fromtimestamp(start, DUTCH).hour < 6 else (360, 3330)

    def usual(self, p):                             # when it starts, from the list alone
        if p not in self.known:
            start, lo, hi = self.hour(p)
            a, b = self.span(start)
            self.known[p] = start + a + (b - a) * sum(map(self.long, range(p + 1, hi + 1))) / sum(map(self.long, range(lo, hi + 1)))
        return self.known[p]

    def due(self, p, now, on=None):                 # when it starts, knowing what's on: (place, when that started). None: it's been
        h, usual = self.hour(p), self.usual(p)
        if on and now - on[1] < 3600:               # (their page can be minutes behind)
            if on[0] == p: return on[1]
            if on[0] < p: return None
            if h[1] <= on[0] <= h[2]:               # the same hour: count on from there, a little stretched or squeezed to end in time
                left = sum(map(self.long, range(h[1], on[0] + 1))) or 1
                pace = min(1.25, max(.92, (h[0] + self.span(h[0])[1] - on[1]) / left))
                t = on[1] + pace * sum(map(self.long, range(p + 1, on[0] + 1)))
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
        self.say(answer() if path == "/" else {"key": public} if path == "/key" and public and plan else {"key": FM_KEY} if path == "/fm" and FM_KEY and FM_SECRET else {})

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
        for work, given in ((stop_at_end, (server,)), (watch, ())): threading.Thread(target=work, args=given, daemon=True).start()
        server.serve_forever()
    for name in ("phones.json", "phones.new", "key.pem"):      # nobody's address is kept longer than needed
        if (KEEP / name).exists(): (KEEP / name).unlink()
    print("The Top 2000 is over: stopped", flush=True)
