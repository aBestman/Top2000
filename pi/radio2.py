#!/usr/bin/env python3
# Tells the Top 2000 page which song is on NPO Radio 2, for a Raspberry Pi that's on anyway. Another website can't read
# Radio 2's page itself; this reads their public home page and passes on one song. See "The song on air" in DEVELOPING.md.
#   python3 radio2.py          answers on http://127.0.0.1:8770 (this device only; Tailscale Funnel puts it on the internet)
# It only reads when somebody asks, at most once every 20 seconds however many are watching, and only during the Top 2000.
# At END it stops by itself (radio2.service then takes it off the internet too). For another year: change END.
# Nothing is kept or written, and nothing about who asks is passed on. Needs only Python 3.7 or newer.
import gzip, json, re, sys, threading, time, urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn

PAGE, EVERY, PORT = "https://www.nporadio2.nl/", 20, int(sys.argv[1]) if len(sys.argv) > 1 else 8770
END = datetime(2027, 1, 1, tzinfo=timezone(timedelta(hours=1)))      # Dutch time. With the year: a Pi that starts with its clock behind must not think it's over
lock, song, read, tried = threading.Lock(), None, 0.0, 0.0


def on_air():                                       # 25 December 0:00 to 31 December 24:00, Dutch time
    now = datetime.now(timezone.utc) + timedelta(hours=1)
    return (now.month, now.day) >= (12, 25)


def look():                                         # the last song that started: {title, artist, from: "2026-12-25 19:37:03"}
    ask = urllib.request.Request(PAGE, headers={"User-Agent": "top2000-live/1.0", "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(ask, timeout=8) as r:
        body = r.read(3000000)
        if r.headers.get("Content-Encoding") == "gzip": body = gzip.decompress(body)
    text = body.decode("utf-8", "replace")
    data = json.loads(re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', text, re.S).group(1))
    last = max(data["props"]["pageProps"]["trackPlaysList"]["tracksPlays"], key=lambda t: t["from"])
    return {"title": str(last["name"])[:200], "artist": str(last["artist"])[:200], "from": str(last["from"])[:19]}


def answer():
    global song, read, tried
    if not on_air(): return {"song": None}
    with lock:
        if time.monotonic() - tried >= EVERY or not tried:
            first, tried = not tried or time.monotonic() - tried > 60, time.monotonic()
            try:                                    # some of Radio 2's servers are minutes behind: the newest one seen counts, and the first time it looks twice
                song = max([look() for _ in range(2 if first else 1)] + ([song] if song else []), key=lambda s: s["from"])
                read = time.monotonic()
            except Exception as e: print("not read:", type(e).__name__, e, flush=True)      # the page goes back to its estimate
        return {"song": song, "age": round(time.monotonic() - read)} if song else {"song": None}


class Handler(BaseHTTPRequestHandler):
    timeout = 10
    server_version, sys_version = "radio2", ""

    def do_GET(self):
        body = json.dumps(answer(), ensure_ascii=False).encode() if self.path.split("?")[0] == "/" else b"{}"
        self.send_response(200)
        for k, v in (("Content-Type", "application/json; charset=utf-8"), ("Access-Control-Allow-Origin", "*"), ("Cache-Control", "no-store"), ("Content-Length", str(len(body)))):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a): pass                 # who asks isn't written down


class Server(ThreadingMixIn, HTTPServer):
    daemon_threads = True


def stop_at_end(server):                            # looks every half minute, because the clock can be put right in between
    while datetime.now(timezone.utc) < END: time.sleep(min(30, max(.1, (END - datetime.now(timezone.utc)).total_seconds())))
    server.shutdown()


if __name__ == "__main__":
    if datetime.now(timezone.utc) < END:
        print(f"radio2 on http://127.0.0.1:{PORT} until {END:%d-%m-%Y %H:%M}", flush=True)
        server = Server(("127.0.0.1", PORT), Handler)
        threading.Thread(target=stop_at_end, args=(server,), daemon=True).start()
        server.serve_forever()
    print("The Top 2000 is over: stopped", flush=True)
