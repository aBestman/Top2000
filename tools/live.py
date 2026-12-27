"""After a push: waits until the website has this version, compares every file of the last commit with what's online, and taps through it once.
    py -I tools/live.py"""
import hashlib, re, subprocess, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT, SITE = Path(__file__).resolve().parent.parent, "https://abestman.github.io/Top2000/"
GONE = ["data/own-test.json"]                         # may never be online


def get(path):
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{SITE}{path}?{time.time()}", headers={"Cache-Control": "no-cache"}), timeout=30) as r: return r.read()
    except urllib.error.HTTPError as e: return e.code


git = lambda *a: subprocess.run(["git", "-C", str(ROOT), *a], capture_output=True, check=True).stdout
version = re.search(r'VERSION = "([^"]+)"', git("show", "HEAD:sw.js").decode())[1]
if git("rev-list", "@{u}..HEAD").strip(): sys.exit("Not pushed yet.")
for i in range(60):
    now = get("sw.js")
    if isinstance(now, bytes) and version.encode() in now: break
    print(f"waiting for {version}" if not i else ".", end="", flush=True); time.sleep(5)
else: sys.exit(f"\n{version} isn't online after five minutes: look at the Actions of the repository.")
files = [f for f in git("ls-tree", "-r", "--name-only", "HEAD").decode().split("\n") if f and not f.startswith(".")]
with ThreadPoolExecutor(8) as pool: found = dict(zip(files, pool.map(get, files)))
sha = lambda b: hashlib.sha1(b).hexdigest() if isinstance(b, bytes) else b
wrong = [f for f in files if sha(found[f]) != sha(git("show", f"HEAD:{f}"))] + [f"{f} is online!" for f in GONE if get(f) != 404]
print(f"\n{version} is live: {len(files)} files" + (", but not the same: " + ", ".join(wrong) if wrong else ", all the same as the commit"))


def works():
    """The site itself in a browser, under a finger."""
    sys.path.insert(0, str(ROOT / "tools")); sys.dont_write_bytecode = True
    import json, test as T
    b = T.Browser((412, 915)); b.cmd("Fetch.disable"); bad = []
    try:
        b.cmd("Page.navigate", url=SITE + "?list=t2k")
        for _ in range(100):
            time.sleep(.2)
            try:
                if b.js("document.readyState==='complete'&&document.querySelectorAll('.song').length>1500"): break
            except RuntimeError: pass
        else: return ["the list doesn't come"]
        time.sleep(1.5); b.js("document.querySelector('#gate').open&&document.querySelector('#gate').close();0"); time.sleep(.4)
        def tap(q):
            x, y = json.loads(b.js(f"JSON.stringify((r=>[r.x+r.width/2,r.y+r.height/2])(document.querySelector({json.dumps(q)}).getBoundingClientRect()))"))
            b.cmd("Input.dispatchTouchEvent", type="touchStart", touchPoints=[{"x": x, "y": y}]); time.sleep(.05); b.cmd("Input.dispatchTouchEvent", type="touchEnd", touchPoints=[]); time.sleep(.9)
        for what, q, yes in [("the filter opens", "#sort", "!document.querySelector('#badges').hidden"), ("the years open", "#year", "!document.querySelector('#menu').hidden"), ("the years close", "#year", "document.querySelector('#menu').hidden"),
                             ("settings open", "#gear", "document.querySelector('#settings').open"), ("settings close", "#closeSet", "!document.querySelector('#settings').open"), ("the filter closes", "#sort", "document.querySelector('#badges').hidden"),
                             ("a song opens", ".song .open", "Boolean(document.querySelector('.song.on .plot'))")]:
            tap(q)
            if not b.js(yes): bad.append(what)
        return bad + [w[:200] for w in b.wrong]
    finally: b.close()


bad = works()
print("Tapped through it: " + ("not right: " + "; ".join(bad) if bad else "everything works"))
sys.exit(bool(wrong or bad))
