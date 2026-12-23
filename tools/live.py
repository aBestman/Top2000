"""After a push: waits until the website has this version, then compares every file of the last commit with what's online.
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
sys.exit(bool(wrong))
