"""The complete check of Friends2000, by itself, in about a minute:

    py -I tools/test.py                    everything, with made-up voters (needs Chrome or Edge, nothing else)
    py -I tools/test.py wrapped lists      only these (see JOBS; --list shows them)
    py -I tools/test.py --own              the pages of every voter in data/own-test.json too (localhost only, never in git)
    py -I tools/test.py speed              how fast it is, on a processor slowed down four times (about a phone)
    py -I tools/test.py --shots before     pictures of every page in a folder, to see whether a change moved anything:
    py -I tools/test.py --shots after --against before      ... and which pages look different

The checks themselves are in tools/smoke.js. Here: a server for this folder, a browser without a window for every job, a made-up list,
and everything that isn't ours (Spotify, its covers) answered here: nothing ever leaves this PC."""
import argparse, base64, functools, http.server, json, os, queue, shutil, socket, struct, subprocess, sys, tempfile, threading, time, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHROMES = [Path(os.environ.get(v, "C:/")) / p for v in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")
           for p in ("Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe")]
SIZES = {"phone": (412, 915), "small": (360, 640), "browser": (384, 627), "desktop": (1280, 800)}
# name: (what to run in smoke.js, its arguments, size, options). link: Spotify linked; still: no animations; host: 127.0.0.1 has no test list, so the password screen.
JOBS = {
    "engine": ("engine", {}, "phone", {}),
    "lists": ("lists", {}, "phone", {"link": True}),
    "editions": ("editions", {}, "phone", {}),
    "tabs": ("tabs", {}, "phone", {}),
    "gate": ("gate", {}, "phone", {"host": "127.0.0.1"}),
    "spotify": ("spotify", {}, "phone", {"link": True}),
    "ring": ("ring", {}, "phone", {}),
    "radio": ("radio", {}, "phone", {"also": "&radio=https://pi.test/&now=2026-12-28T14:30"}),
    "summer": ("summer", {}, "phone", {"also": "&now=2026-07-01T12:00"}),      # not on air: no hours, no Live
    "together": ("together", {}, "phone", {"host": "127.0.0.1"}),
    "music": ("music", {}, "phone", {}),
    "moving": ("moving", {}, "phone", {"link": True}),
    "hands": ("hands", {}, "phone", {"link": True}),
    "again": ("again", {}, "phone", {"link": True}),
    "landing": ("landing", {}, "phone", {"link": True}),
    "real": ("real", {}, "phone", {"link": True, "dev": 0}),      # Wrapped as it is without dev mode (js/t2kdev.js)
    "offline": ("offline", {}, "phone", {"host": "127.0.0.1", "alone": True}),
}
JOBS["speed"] = ("speed", {}, "phone", {"link": True, "slow": 4})      # only when you ask for it
# Every page of Wrapped takes longest: the voters in three parts, side by side.
for _name, _size, _o in [("wrapped", "phone", {"link": True, "share": True}), ("wrapped-small", "small", {"link": True}), ("wrapped-desktop", "desktop", {"link": True}),
                         ("wrapped-browser", "browser", {"link": True}), ("unlinked", "phone", {"share": True}), ("unlinked-small", "small", {})]:
    for _i in range(3): JOBS[f"{_name}-{_i + 1}"] = ("pages", {"part": [_i, 3]}, _size, {**_o, "still": True, "as": _name})


# ------------------------------------------------------------------ the made-up list
def made_up():
    """Voters for everything that can happen: a full list, one song, only songs that aren't in the Top 2000, not this year, long names."""
    d = json.loads((ROOT / "data/top2000.json").read_text(encoding="utf-8"))
    songs, now = d["songs"], len(d["years"]) - 1
    at = lambda s, i: s[3][i]
    inside = [s for s in songs if at(s, now)]
    up = sorted((s for s in inside if at(s, now - 1)), key=lambda s: at(s, now) - at(s, now - 1))
    new = [s for s in inside if not any(s[3][:now])]
    out = sorted((s for s in songs if at(s, now - 1) and not at(s, now)), key=lambda s: at(s, now - 1))
    long = sorted(inside, key=lambda s: -len(s[0] + s[1]))
    duets = [s for s in inside if " & " in s[0]]
    wild = [[f"De Verzonnen Band {i}", f"Een liedje dat niet bestaat {i}"] for i in range(1, 9)]
    names = lambda l: [[s[0], s[1]] for s in l]
    full = names(up[:5] + up[-5:] + new[:2] + out[:2] + duets[:3] + inside[500:512]) + wild[:4]
    slip = lambda t: [t[0], t[1][:-1] if len(t[1]) > 9 else t[1]]            # typed by people: a letter short
    y = d["years"][now]
    lists = [
        ("Appel", y, full), ("Appel", y - 1, full[:20] + names(inside[900:910])), ("Appel", y - 2, full[5:25]),
        ("Banaan", y, wild), ("Banaan", y - 1, wild[:3]),
        ("Citroen", y, names(inside[:1])),
        ("Druif", y - 1, names(inside[40:60])), ("Druif", y - 2, names(inside[45:65])),
        ("Een Lange-Naam van Hiernaast", y, names(long[:60]) + wild[1:5]),
        ("Framboos", y, [slip(t) for t in full[:18]] + wild[:2]), ("Framboos", y - 1, names(out[:12])),
    ]
    return {"name": "Fruit2000", "people": sorted({w for w, _, _ in lists}), "him": {"Appel": "haar", "Banaan": "hem", "Citroen": "hen", "Framboos": "<b>"}, "lists": [{"who": w, "year": y, "tracks": with_ids(t)} for w, y, t in lists],
            "more": [{"who": w, "year": x, "tracks": with_ids(t)} for w, x, t in [("Appel", y - 6, full[8:30] + wild[:1]), ("Appel", y - 14, names(inside[700:712])), ("Banaan", y - 6, wild[:2]), ("Citroen", d["years"][0], names(inside[1:9])), ("Citroen", d["years"][1], names([s for s in songs if at(s, 0) and not at(s, 1)][:3] + [s for s in songs if at(s, 1)][:9]))]]}      # years that aren't in the list


def with_ids(tracks):
    """Every third song hasn't got an address, as in a real list. (22 characters, like Spotify's, but none of theirs.) Every fourth hasn't got a clip at Apple."""
    out = []
    for t in tracks:
        n = zlib.crc32("|".join(t[:2]).encode())
        out.append([*t[:2], 0, *((f"test{n:018d}", f"ab67616d0000b273{n:024x}") if n % 3 else (None, None)), None, [f"221/v4/00/00/00/00000000-0000-0000-0000-{n:012x}/mzaf_{n}", n] if n % 4 else None])
    return out


def own():
    d = json.loads((ROOT / "data/own-test.json").read_text(encoding="utf-8"))
    for l in d["lists"]: l["tracks"] = with_ids(l["tracks"])
    return d


def cover(name):
    """A picture instead of an album cover: one colour, always the same for the same address."""
    n = zlib.crc32(name.encode()); size = 60
    row = b"\0" + bytes((60 + n % 160, 60 + (n >> 8) % 160, 60 + (n >> 16) % 160)) * size
    chunk = lambda k, b: struct.pack(">I", len(b)) + k + b + struct.pack(">I", zlib.crc32(k + b))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(row * size)) + chunk(b"IEND", b"")


QUIET = b"RIFF" + struct.pack("<I", 36 + 32000) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 8000, 16000, 2, 16) + b"data" + struct.pack("<I", 32000) + bytes(32000)


class Handler(http.server.SimpleHTTPRequestHandler):
    lists, kept = b"{}", {}                            # kept: encrypted lists a test made up, instead of a file in lists/
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webmanifest": "application/manifest+json"}
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-cache"); super().end_headers()
    def do_POST(self):
        self.kept[self.path] = self.rfile.read(int(self.headers["Content-Length"])); self.send_response(204); self.end_headers()
    def do_GET(self):
        if self.path in self.kept: return self.out(self.kept[self.path])
        if self.path.partition("?")[0] != "/data/own-test.json": return super().do_GET()
        if not self.headers.get("Host", "").startswith("localhost"): return self.send_error(404)
        self.out(self.lists)
    def out(self, body):
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(body))); self.end_headers()
        self.wfile.write(body)


class Server(http.server.ThreadingHTTPServer):
    daemon_threads, request_queue_size = True, 128
    def handle_error(self, *a): pass                  # the browser hung up: fine


# ------------------------------------------------------------------ the browser, over its DevTools protocol (no packages needed)
class Browser:
    def __init__(self, size):
        exe = next((c for c in CHROMES if c.exists()), None)
        if not exe: sys.exit("No Chrome or Edge found.")
        self.dir = tempfile.mkdtemp(prefix="friends2000-test-")
        self.p = subprocess.Popen([str(exe), "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--mute-audio", "--hide-scrollbars", "--disable-background-timer-throttling",
                                   "--disable-renderer-backgrounding", "--force-color-profile=srgb", f"--user-data-dir={self.dir}", "--remote-debugging-port=0", "--remote-allow-origins=*", "about:blank"],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        port = None
        for _ in range(120):
            try: port = int((Path(self.dir) / "DevToolsActivePort").read_text().split()[0]); break
            except (OSError, IndexError, ValueError): time.sleep(.1)
        page = next(t for t in json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json")) if t["type"] == "page")
        self.s = socket.create_connection(("127.0.0.1", port))
        path = "/" + page["webSocketDebuggerUrl"].split("/", 3)[3]
        self.s.sendall(f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
        self.f = self.s.makefile("rb")
        while self.f.readline() != b"\r\n": pass
        self.n, self.answers, self.lock, self.wrong, self.outside = 0, {}, threading.Lock(), [], []
        threading.Thread(target=self.listen, daemon=True).start()
        self.touch = size[0] < 700
        self.cmd("Page.enable"); self.cmd("Runtime.enable"); self.cmd("Log.enable")
        self.cmd("Fetch.enable", patterns=[{"urlPattern": "https://*"}])      # so not one question leaves this PC
        self.cmd("Emulation.setDeviceMetricsOverride", width=size[0], height=size[1], deviceScaleFactor=1, mobile=self.touch)
        if self.touch: self.cmd("Emulation.setTouchEmulationEnabled", enabled=True)
    def frame(self):
        text = b""
        while True:
            a, b = self.f.read(2); n = b & 127
            if n == 126: n = struct.unpack(">H", self.f.read(2))[0]
            elif n == 127: n = struct.unpack(">Q", self.f.read(8))[0]
            text += self.f.read(n)
            if a & 128: return a & 15, text
    def listen(self):
        try:
            while True:
                kind, text = self.frame()
                if kind == 8: break
                if kind == 1: self.heard(json.loads(text))
        except (OSError, ValueError): pass
        for q in list(self.answers.values()): q.put({"error": {"message": "the browser is gone"}})
    def heard(self, m):
        if "id" in m:
            q = self.answers.pop(m["id"], None)
            return q and q.put(m)
        p = m.get("params", {})
        if m["method"] == "Runtime.exceptionThrown":
            d = p["exceptionDetails"]; self.wrong.append((d.get("exception") or {}).get("description") or d["text"])
        elif m["method"] == "Runtime.consoleAPICalled" and p["type"] in ("error", "warning"):
            self.wrong.append(p["type"] + ": " + " ".join(str(a.get("value") or a.get("description")) for a in p["args"]))
        elif m["method"] == "Fetch.requestPaused": self.answer(p)
    def answer(self, p):                              # everything that isn't on this PC
        url = p["request"]["url"]
        if url.startswith("https://i.scdn.co/image/"):
            return self.send("Fetch.fulfillRequest", requestId=p["requestId"], responseCode=200, body=base64.b64encode(cover(url.rsplit("/", 1)[1])).decode(),
                             responseHeaders=[{"name": "Content-Type", "value": "image/png"}, {"name": "Access-Control-Allow-Origin", "value": "*"}])
        if url.startswith("https://audio-ssl.itunes.apple.com/"):      # a clip: two seconds of nothing
            return self.send("Fetch.fulfillRequest", requestId=p["requestId"], responseCode=200, body=base64.b64encode(QUIET).decode(),
                             responseHeaders=[{"name": "Content-Type", "value": "audio/wav"}, {"name": "Access-Control-Allow-Origin", "value": "*"}])
        if url.startswith("https://cdn-images.dzcdn.net/images/cover/"):      # a cover, for the player of Radio 2
            return self.send("Fetch.fulfillRequest", requestId=p["requestId"], responseCode=200, body=base64.b64encode(cover(url.split("/")[5])).decode(), responseHeaders=[{"name": "Content-Type", "value": "image/png"}, {"name": "Access-Control-Allow-Origin", "value": "*"}])
        if url == "https://pi.test/fm/link":          # a made-up Raspberry Pi (pi/radio2.py)
            return self.send("Fetch.fulfillRequest", requestId=p["requestId"], responseCode=200, body=base64.b64encode(b'{"sk": "made-up-sk", "name": "Appel"}').decode(), responseHeaders=[{"name": "Access-Control-Allow-Origin", "value": "*"}])
        self.outside.append(p["request"]["method"] + " " + url.split("?")[0])
        self.send("Fetch.fulfillRequest", requestId=p["requestId"], responseCode=204, responseHeaders=[{"name": "Access-Control-Allow-Origin", "value": "*"}, {"name": "Access-Control-Allow-Headers", "value": "*"}, {"name": "Access-Control-Allow-Methods", "value": "*"}])
    def send(self, method, wait=None, **params):
        with self.lock:
            self.n += 1
            if wait: self.answers[self.n] = wait
            b, k = json.dumps({"id": self.n, "method": method, "params": params}).encode(), os.urandom(4); n = len(b)
            head = bytes([129, 128 | n]) if n < 126 else bytes([129, 254]) + struct.pack(">H", n) if n < 65536 else bytes([129, 255]) + struct.pack(">Q", n)
            mask = (k * (n // 4 + 1))[:n]
            self.s.sendall(head + k + (int.from_bytes(b, "big") ^ int.from_bytes(mask, "big")).to_bytes(n, "big"))
    def cmd(self, method, _wait=60, **params):
        q = queue.Queue(); self.send(method, q, **params)
        try: m = q.get(timeout=_wait)
        except queue.Empty: raise TimeoutError(f"{method} took longer than {_wait} s") from None
        if "error" in m: raise RuntimeError(f"{method}: {m['error']['message']}")
        return m["result"]
    def js(self, code, wait=60):
        r = self.cmd("Runtime.evaluate", wait, expression=code, awaitPromise=True, returnByValue=True, userGesture=True)
        if "exceptionDetails" in r: raise RuntimeError((r["exceptionDetails"].get("exception") or {}).get("description") or r["exceptionDetails"]["text"])
        return r["result"].get("value")
    def shot(self): return base64.b64decode(self.cmd("Page.captureScreenshot", format="png")["data"])
    def close(self):
        try: self.cmd("Browser.close", 5)
        except Exception: pass
        try: self.p.wait(8)
        except subprocess.TimeoutExpired: self.p.kill()
        for _ in range(10):
            shutil.rmtree(self.dir, ignore_errors=True)
            if not os.path.exists(self.dir): break
            time.sleep(.3)


# Before the page's own scripts. Chance always falls the same way, so that two runs (and two pictures) are the same.
def before(o):
    code = "{let s=7;Math.random=()=>(s=(s*16807)%2147483647)/2147483647;window.again=()=>(s=7);}"
    if o.get("link"): code += "try{localStorage['friends2000-spotify']??=JSON.stringify({clientId:'dev',access:'dev',refresh:null,scope:'',until:4e12});localStorage['t2k-story-sound']??='0';localStorage['t2k-dev']??='1'}catch{}"
    return code


def run(name, port, a, stop=None):
    what, args, size, o = JOBS[name]
    t0, b = time.time(), Browser(SIZES[size])
    try:
        if o.get("still"): b.cmd("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": "reduce"}])
        b.cmd("Page.addScriptToEvaluateOnNewDocument", source=before(o))
        if o.get("slow"): b.cmd("Emulation.setCPUThrottlingRate", rate=o["slow"])
        base = f"http://{o.get('host', 'localhost')}:{port}/"
        b.cmd("Page.navigate", url=base + f"?list=t2k&dev={o.get('dev', 1)}{o.get('also', '')}")
        for _ in range(200):
            try:
                if b.js("document.readyState==='complete' && Boolean(window.T2kYou) && location.href!=='about:blank'"): break
            except RuntimeError: pass
            time.sleep(.05)
        args = {**args, "shots": bool(a.shots), "share": bool(o.get("share")), "linked": bool(o.get("link"))}
        b.js(f"import('./tools/smoke.js').then((m)=>{{window.smoke=m.start({json.dumps(what)},{json.dumps(args)})}})")
        checks = []
        while True:                                   # smoke.js asks for what a page can't do itself: a picture, or the server off
            s = b.js("smoke.next()", 200)
            if s.get("shot"):
                if a.shots:
                    data = base64.b64decode(s["data"].split(",")[1]) if s.get("data") else b.shot()
                    (Path(a.shots) / f"{o.get('as', name)}--{s['shot']}.png").write_bytes(data)
                b.js("smoke.go()")
            elif s.get("stop"): stop(); b.js("smoke.go()")
            elif "reload" in s:                            # "" = the bare address
                b.cmd("Page.navigate", url=base + s["reload"]); time.sleep(.3)
                for _ in range(200):
                    try:
                        if b.js("document.readyState==='complete'"): break
                    except RuntimeError: pass
                    time.sleep(.05)
                b.js(f"import('./tools/smoke.js').then((m)=>{{window.smoke=m.start({json.dumps(s['then'])},{json.dumps(args)})}})")
                checks += s.get("checks", [])
            else: checks += s["checks"]; break
        calm = [e for e in b.wrong if not any(x in e for x in s.get("expected", []))]
        checks.append(["no errors in the console", not calm, "; ".join(dict.fromkeys(calm))[:900]])
        sent = [u for u in b.outside if not u.startswith(("GET", "OPTIONS"))]
        checks.append(["nothing sent to anyone", not sent, ", ".join(sent)[:300]])
    except Exception as e: checks = [[f"{name} runs", False, f"{type(e).__name__}: {e}; {'; '.join(b.wrong)[:600]}"]]
    finally: b.close()
    return name, checks, time.time() - t0


# ------------------------------------------------------------------ comparing pictures
DIFF = """(async([a,b])=>{const get=async(d)=>{const i=await createImageBitmap(await(await fetch(d)).blob()),c=new OffscreenCanvas(i.width,i.height),g=c.getContext('2d');g.drawImage(i,0,0);return g.getImageData(0,0,i.width,i.height)};
const p=await get(a),q=await get(b);if(p.width!==q.width||p.height!==q.height)return[1,'another size'];let n=0,from=-1,to=0;const x=p.data,y=q.data;
for(let i=0;i<x.length;i+=4)if(Math.abs(x[i]-y[i])>24||Math.abs(x[i+1]-y[i+1])>24||Math.abs(x[i+2]-y[i+2])>24){n++;to=i;if(from<0)from=i}
return[n*4/x.length,n?`rows ${Math.floor(from/4/p.width)} to ${Math.floor(to/4/p.width)}`:'']})(%s)"""


def compare(new, old, names):                         # -> [(name, the part of it that's different, where)]; the browser can read pictures
    out, todo = [], [n for n in names if (new / n).read_bytes() != (old / n).read_bytes()]
    def some(part):
        b = Browser((800, 600))
        try: out.extend((n, *b.js(DIFF % json.dumps(["data:image/png;base64," + base64.b64encode((d / n).read_bytes()).decode() for d in (new, old)]))) for n in part)
        finally: b.close()
    with ThreadPoolExecutor(4) as pool: list(pool.map(some, [todo[i::4] for i in range(4) if todo[i::4]]))
    return [x for x in out if x[1] > .0005]


def main():
    p = argparse.ArgumentParser(description="The complete check of Friends2000 (see the top of this file).")
    p.add_argument("jobs", nargs="*"); p.add_argument("--list", action="store_true"); p.add_argument("--own", action="store_true")
    p.add_argument("--shots"); p.add_argument("--against"); p.add_argument("--at", type=int, default=6, help="how many at a time")
    a = p.parse_args()
    if a.list: return print("\n".join(JOBS))
    a.jobs = [j for x in a.jobs for j in ([x] if x in JOBS else [k for k in JOBS if JOBS[k][3].get("as") == x] or [x])]      # "wrapped": all its parts
    wrong = [j for j in a.jobs if j not in JOBS]
    if wrong: sys.exit(f"No such job: {', '.join(wrong)}. Jobs: {', '.join(JOBS)}")
    if a.shots: Path(a.shots).mkdir(parents=True, exist_ok=True)
    Handler.lists = json.dumps(own() if a.own else made_up()).encode()
    t0, serve = time.time(), lambda: Server(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
    server = serve(); threading.Thread(target=server.serve_forever, daemon=True).start()
    names = a.jobs or [j for j in JOBS if j != "speed" and not (a.own and j in ("engine", "gate", "together", "offline", "editions"))]
    def job(name):
        if not JOBS[name][3].get("alone"): return run(name, server.server_port, a)
        mine = serve(); threading.Thread(target=mine.serve_forever, daemon=True).start()      # a server of its own, to switch off
        return run(name, mine.server_port, a, lambda: (mine.shutdown(), mine.server_close()))
    bad = total = 0
    with ThreadPoolExecutor(a.at) as pool:
        for name, checks, took in pool.map(job, names):
            failed = [c for c in checks if not c[1]]; bad += len(failed); total += len(checks)
            print(f"{'FAIL' if failed else 'ok  '}  {name:16} {len(checks) - len(failed)}/{len(checks)}  {took:.0f} s", flush=True)
            for what, yes, *why in checks:
                if yes and why and why[0]: print(f"        {why[0]:>8}  {what}", flush=True)
            for what, _, *why in failed: print(f"        {what}: {why[0] if why else ''}", flush=True)
    server.shutdown()
    if a.shots and a.against:
        new, old = ({f.name for f in Path(d).glob("*.png")} for d in (a.shots, a.against))
        for n in sorted(old ^ new): print(f"        only in {a.against if n in old else a.shots}: {n}")
        found = compare(Path(a.shots), Path(a.against), sorted(old & new))
        print(f"{len(old & new)} pictures compared, {len(found)} look different")
        for n, part, where in sorted(found, key=lambda x: -x[1]): print(f"        {part * 100:5.1f}%  {n}  {where or ''}")
    print(f"\n{'ALL OK' if not bad else f'{bad} FAILED'}: {total - bad} of {total} checks in {time.time() - t0:.0f} s")
    sys.exit(bool(bad))


if __name__ == "__main__": main()
