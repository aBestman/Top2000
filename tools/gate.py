"""The gate before a release. tools/release.ps1 lets nothing through that hasn't passed it exactly as it is.

    py -I tools/gate.py                  for a whole version (v45): everything, about ten minutes
    py -I tools/gate.py --quick          for a small one (v45.1): a minute and a half. Only when the owner asks for a quick fix, and takes the risk
    py -I tools/gate.py --from touch     go on from that step (after a fix of a test only: the steps before it must have passed with these same files)

What happened and with which files goes in .git/gate.json, the whole story in .git/gate.log. Change one letter afterwards and it's not valid anymore
(only the version number may change). Every page of Wrapped and every screen of the lists (the radio on too) is put next to the last commit. What looks
different has to be looked at: release.ps1 refuses until it's told so with -Seen. (v45 went live with a title over the place in the player, because
nobody looked at it with the radio on.)"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRIVATE = Path("C:/Users/adria/OneDrive/Apps/ScrobblerStudio/top2000-tools/check_names.py")      # names that may never be in the repo: only on the owner's PC
PY = [sys.executable, "-I", "-X", "utf8"]
git = lambda *a: subprocess.run(["git", "-C", str(ROOT), *a], capture_output=True, check=True).stdout.decode("utf-8")
STAMP, LOG = (ROOT / git("rev-parse", "--git-path", f"gate.{x}").strip() for x in ("json", "log"))


def fingerprint():
    """Of every file that goes online or tests it, whatever the version number is. The lists change by themselves (the yearly tool): not those."""
    h = hashlib.sha256()
    for f in sorted(set(git("ls-files", "-co", "--exclude-standard").split("\n"))):
        p = ROOT / f
        if not f or f.startswith("lists/") or not p.is_file(): continue
        b = p.read_bytes().replace(b"\r\n", b"\n")
        if f == "sw.js" or f.endswith(".html"): b = re.sub(rb'(\?v=|top2000-v)[\d.]+"', rb'\1"', b)
        h.update(f.encode() + b"\0" + hashlib.sha256(b).digest())
    return h.hexdigest()


def names():
    """A class a script switches on that glass.css already gives a look of its own, for something else: that broke the bar in v42 and the player in v45."""
    css = re.sub(r"/\*.*?\*/", "", (ROOT / "glass.css").read_text(encoding="utf-8"), flags=re.S)
    js = "".join(f.read_text(encoding="utf-8") for f in (ROOT / "js").glob("*.js"))
    sels = [s.strip() for x in re.findall(r"([^{}]+)\{", css) for s in x.split(",")]
    own = {m[1] for s in sels if (m := re.fullmatch(r"\.([\w-]+)(::?[\w-]+)?", s))}
    both = {m for s in sels for m in re.findall(r"[\w)\]-]\.([\w-]+)", s)}
    known = {"ask", "calm", "flows", "here", "lines", "open", "won"}      # looked at on 27 December 2026: fine as they are
    return sorted((set(re.findall(r'classList\.(?:toggle|add)\("([\w-]+)"', js)) & own & both) - known)


def test(*a): return [*PY, "tools/test.py", *a]
def touch(*a): return [*PY, "tools/touch.py", *a]


# name, what runs side by side, how many tries (what measures time may be disturbed by something else on the PC: once more, and it has to pass then)
QUICK = [("files", [["powershell", "-ExecutionPolicy", "Bypass", "-File", "tools/release.ps1", "-Check"]], 1),
         ("list, tabs, radio", [test("--at", "6", "lists", "tabs", "radio", "engine", "gate", "offline", "real")], 1),
         ("dead buttons, tapping", [touch("--at", "4", "dead", "monkey", "update")], 1),
         ("words over words, the radio on", [touch("words")], 2)]
FULL = [QUICK[0],
        ("Wrapped on the phone, and the lists", [test("--at", "4", "wrapped-1", "wrapped-2", "wrapped-3", "wrapped-small", "landing", "again"),
                                                 test("--at", "4", "unlinked-1", "unlinked-2", "unlinked-3", "lists", "tabs", "editions", "offline", "engine", "gate", "together", "ring", "radio", "spotify", "summer")], 1),
        ("Wrapped on the desktop, hands, music", [test("--at", "4", "wrapped-desktop", "hands", "music", "real"), test("--at", "4", "wrapped-browser", "moving")], 1),
        ("the real voters", [test("--own", "--at", "3", "wrapped-1", "wrapped-2", "wrapped-3"), test("--at", "4", "unlinked-small")], 1),
        ("touch", [touch("finger")], 2),
        ("dead buttons, tapping, the update", [touch("--at", "5", "dead", "monkey", "update")], 1),
        QUICK[3],
        ("the radio breaks off", [touch("radio")], 2),
        ("how smooth it is", [[*PY, "tools/frames.py"]], 2)]


def run(commands, log):
    ps = []
    for c in commands:
        out = tempfile.TemporaryFile(); ps.append((subprocess.Popen(c, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT), out))
    ok, said = True, []
    for p, out in ps:
        ok &= p.wait() == 0; out.seek(0); text = out.read().decode("utf-8", "replace"); log.write(text + "\n"); said.append(text)
    log.flush(); return ok, said


def pictures(log, quick):
    """Every page as it is now, next to the last commit."""
    d = Path(tempfile.mkdtemp(prefix="friends2000-look-")); old = d / "tree"
    jobs = ["wrapped-1", "wrapped-2", "wrapped-3", "unlinked-small"]
    try:
        git("worktree", "add", "-q", "--detach", str(old), "HEAD")
        shutil.copy(ROOT / "tools/test.py", old / "tools/test.py")
        shutil.copy(ROOT / "tools/touch.py", old / "tools/touch.py")
        both = lambda *c: [p.wait() for p in [subprocess.Popen([*PY, *c, "--shots", str(d / w)], cwd=at, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) for w, at in (("old", old), ("new", ROOT))]]
        both("tools/touch.py", "words")
        if not quick: both("tools/test.py", "--at", "3", *jobs)
        want = 20 if quick else 300
        if min(len(list((d / w).glob("*.png"))) for w in ("old", "new")) < want: return ["only in nothing: the pictures couldn't be made"]
        r = subprocess.run([*PY, "tools/test.py", "engine", "--shots", str(d / "new"), "--against", str(d / "old")], cwd=ROOT, capture_output=True)
        text = r.stdout.decode("utf-8", "replace"); log.write(text)
        found = [x.strip() for x in text.split("\n") if re.match(r"\s+([\d.]+%|only in)", x)]
        if found:                                                  # kept to look at
            keep = LOG.with_name("gate-pictures"); shutil.rmtree(keep, ignore_errors=True)
            for x in found:
                n = x.split("  ")[1].strip() if "%" in x else x.split(": ")[-1]
                for w in ("old", "new"):
                    if (d / w / n).exists(): (keep / w).mkdir(parents=True, exist_ok=True); shutil.copy(d / w / n, keep / w / n)
        return found
    finally:
        subprocess.run(["git", "-C", str(ROOT), "worktree", "remove", "--force", str(old)], capture_output=True); shutil.rmtree(d, ignore_errors=True)


def main():
    a = argparse.ArgumentParser(description="The gate before a release (see the top of this file)."); a.add_argument("--quick", action="store_true"); a.add_argument("--from", dest="start"); a = a.parse_args()
    steps, mode, t0, mark, done = (QUICK if a.quick else FULL), "quick" if a.quick else "full", time.time(), fingerprint(), []
    twice = names()
    if twice: sys.exit(f"These class names mean two things in glass.css (or look at them and add them to `known`): {', '.join(twice)}")
    if a.start:
        had = json.loads(STAMP.read_text()) if STAMP.exists() else {}
        n = next((i for i, s in enumerate(steps) if s[0].startswith(a.start)), None)
        if n is None: sys.exit(f"Steps: {'; '.join(s[0] for s in steps)}")
        if had.get("files") != mark or had.get("mode") != mode or set(had["passed"]) < {s[0] for s in steps[:n]}: sys.exit("The files changed since then, or the steps before it didn't pass: start from the beginning.")
        done, steps = [s[0] for s in steps[:n]], steps[n:]
    total = sum(1 for _ in steps)
    def stamp(**more): STAMP.write_text(json.dumps({"files": mark, "mode": mode, "ok": False, "passed": done, "at": time.strftime("%Y-%m-%d %H:%M"), **more}, indent=1))
    stamp()
    with open(LOG, "w", encoding="utf-8") as log:
        for i, (name, commands, tries) in enumerate(steps, 1):
            t, ok = time.time(), False
            for go in range(tries):
                log.write(f"\n===== {name}\n"); ok, said = run(commands, log)
                if ok: break
            checks = sum(int(x) for s in said for x in re.findall(r"ALL OK: (\d+) of", s))
            print(f"{'ok  ' if ok else 'FAIL'}  {i}/{total}  {name}{f', {checks} checks' if checks else ''}{', the second time' if ok and go else ''}  ({time.time() - t:.0f} s)", flush=True)
            if not ok:
                print("\n".join(x for s in said for x in s.split("\n") if re.match(r"FAIL|        \S|PROBLEM|Too heavy|.*  !$|Traceback|\w*Error", x))[:4000]); sys.exit(f"Stopped at: {name}. All of it: {LOG}")
            done.append(name); stamp()
        if PRIVATE.exists():
            ok, said = run([[*PY, str(PRIVATE)]], log); print(f"{'ok  ' if ok and 'Nothing private' in said[0] else 'FAIL'}  no private names")
            if not ok or "Nothing private" not in said[0]: sys.exit("Something private is in the files.")
        looks = pictures(log, a.quick)
        if looks: print(f"LOOK  {len(looks)} pictures differ from the last commit; old and new are in {LOG.with_name('gate-pictures')}\n" + "\n".join("        " + x for x in looks[:30]))
        else: print("ok    every screen looks the same as in the last commit")
    if fingerprint() != mark: sys.exit("The files changed while it ran: again.")
    stamp(ok=True, looks=len(looks)); print(f"\nThe gate is open for a {'small version (release.ps1 -Quick)' if a.quick else 'whole version (release.ps1)'}, {(time.time() - t0) / 60:.0f} min.")


if __name__ == "__main__": main() if "--fingerprint" not in sys.argv else print(fingerprint())
