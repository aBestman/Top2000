"""What every movement costs to draw, at the sharpness of a phone (3 x 3 pixels per point), in a minute and a half:

    py -I tools/frames.py

A phone has 8 to 16 ms for a picture. tools/test.py draws one pixel per point, so there everything looks smooth. Here the browser draws without
a graphics card: the milliseconds aren't those of a phone, but what costs twice as much here does so there too. So everything is compared with
plain scrolling, which is smooth on a phone. draw: putting the picture together (blur, clipping); raster: drawing what changed; page: script,
style and layout. Run it after changing something that moves; "!" is what's too heavy.

Then with a processor six times slower, about as slow as a phone's (compared with a recording of one, 27 Dec 2026): what's really on the screen,
picture by picture, when you go somewhere else. empty: how long there was nothing to read; stuck: the longest time the same picture stayed."""
import json, sys, threading, time, functools
from collections import defaultdict
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
import test as T

tap = lambda q: f"document.querySelector({json.dumps(q)}).click()"
# name, what to do, how long it moves (ms), what to do first
MOVES = [
    ("scrolling", "(()=>{let i=0;const s=()=>{scrollBy(0,14);if(++i<36)requestAnimationFrame(s)};s()})()", 600, "scrollTo(0,0)"),
    ("to the friends' list", tap('[data-list="own"]'), 420, ""), ("to the Top 2000", tap('[data-list="t2k"]'), 420, ""),
    ("the years open", tap("#year"), 400, ""), ("the years close", tap("#veil"), 260, ""),
    ("settings open", tap("#gear"), 400, ""), ("settings close", "document.querySelector('#settings').close()", 260, ""),
    ("a message", tap(".song [data-label]"), 400, ""), ("the badges unfold", tap("#sort"), 350, ""), ("the badges fold", tap("#sort"), 300, ""),
    ("a song opens", tap(".song .open"), 350, "scrollTo(0,0)"),
    ("the player comes", tap("#live"), 600, "scrollTo(0,0)"), ("the player goes", "scrollBy(0,900)", 600, tap("#live")),
    ("the next song", "[...document.querySelectorAll('.trial button')][0].click()", 1500, tap("#live")),
]
GOES = [("to the friends' list", tap('[data-list="own"]')), ("to Stats", tap('[data-list="you"]')), ("back to the friends", tap('[data-list="own"]')), ("to the Top 2000", tap('[data-list="t2k"]')),
        ("Live, from the top", tap("#live")), ("Live again", tap("#live"))]
SLOW, EMPTY, STUCK = 6, 40, 420                                 # ms that may be; a stuck picture is one you still see something on
STILL = [("the list", "scrollTo(0,0)"), ("the player, radio on", tap("#live") + ";" + tap("#miniPlay")), ("the bar, radio on", "scrollBy(0,1500)")]


def main():
    T.Handler.lists = json.dumps(T.made_up()).encode()
    server = T.Server(("127.0.0.1", 0), functools.partial(T.Handler, directory=str(T.ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    b, events, done, heard = T.Browser((412, 915)), [], threading.Event(), None
    keep = None
    heard = b.heard

    def listen(m):
        if m.get("method") == "Tracing.dataCollected": events.extend(e for e in m["params"]["value"] if keep is None or e["name"] == keep)
        elif m.get("method") == "Tracing.tracingComplete": done.set()
        else: return heard(m)
    b.heard = listen

    def watch(what, ms):
        events.clear(); done.clear()
        b.cmd("Tracing.start", transferMode="ReportEvents", traceConfig={"includedCategories": ["devtools.timeline", "disabled-by-default-devtools.timeline", "viz"], "recordMode": "recordAsMuchAsPossible"})
        b.js(what + ";0"); time.sleep(ms / 1000); b.cmd("Tracing.end"); done.wait(20)
        time_, n = defaultdict(float), defaultdict(int)
        for e in events:
            if e.get("ph") == "X": time_[e["name"]] += e.get("dur", 0) / 1000; n[e["name"]] += 1
        return time_, n
    quiet = """window.Audio=class extends EventTarget{constructor(){super();this.currentTime=0;this.readyState=0}play(){this.readyState=4;this.dispatchEvent(new Event('playing'));return Promise.resolve()}pause(){}load(){}removeAttribute(){}};"""
    b.cmd("Page.addScriptToEvaluateOnNewDocument", source=T.before({"link": 1}) + quiet)
    b.cmd("Emulation.setDeviceMetricsOverride", width=412, height=915, deviceScaleFactor=3, mobile=True)
    b.cmd("Page.navigate", url=f"http://localhost:{server.server_port}/?list=t2k&radio=https://pi.test/&now=2026-12-28T14:30")
    for _ in range(150):
        try:
            if b.js("document.readyState==='complete'&&!!document.querySelector('.song')"): break
        except RuntimeError: pass
        time.sleep(.1)
    time.sleep(2)
    heavy, plain = [], None
    print(f"{'':24}{'pictures':>9}{'draw':>7}{'raster':>8}{'page':>7}   ms per picture")
    for name, do, ms, first in MOVES:
        if first: b.js(first + ";0"); time.sleep(1.6)
        t, n = watch(do, ms)
        k = max(1, n["Display::DrawAndSwap"]); draw, raster, page = t["Display::DrawAndSwap"] / k, t["RasterTask"] / k, sum(t[x] for x in ("FireAnimationFrame", "UpdateLayoutTree", "Layout", "PrePaint", "Paint", "Layerize", "Commit")) / k
        plain = plain or draw
        bad = draw > plain * 2.2 or raster > 12 or page > 9
        if bad: heavy.append(name)
        print(f"{name:24}{k:9}{draw:7.1f}{raster:8.1f}{page:7.1f}{'  !' if bad else ''}"); time.sleep(1.1)
    print("\nNothing moves, pictures per second (every one costs battery):")
    for name, do in STILL:
        b.js(do + ";0"); time.sleep(9 if "bar" in name else 2.5)
        _, n = watch("0", 6400); k = n["Display::DrawAndSwap"] / 6.4
        if k > 20: heavy.append(name)
        print(f"{name:24}{k:9.0f}{'  !' if k > 20 else ''}")
    # Something small appears: the browser mustn't go through all the rows for that (a rule with :has() can make it do so)
    ms = b.js("""(()=>{document.querySelectorAll('.hour,.group').forEach(e=>e.style.contentVisibility='visible');document.body.offsetWidth;const v=document.querySelector('#veil'),a=[];
      for(let i=0;i<6;i++){const t=performance.now();v.hidden=!v.hidden;document.body.offsetWidth;a.push(performance.now()-t)}return a.sort((p,q)=>p-q)[3]})()""")
    if ms > 8: heavy.append("something appears")
    print(f"\nSomething small appears: {ms:.1f} ms{'  !' if ms > 8 else ''}")
    # What you see on a slow processor, when you go somewhere else
    b.cmd("Emulation.setDeviceMetricsOverride", width=412, height=915, deviceScaleFactor=1, mobile=True); b.cmd("Emulation.setCPUThrottlingRate", rate=SLOW)
    b.js("document.querySelectorAll('.hour,.group').forEach(e=>e.style.contentVisibility='');T2kRadio.on()||document.querySelector('#miniPlay').click();0"); time.sleep(1)
    keep, rolls = "Screenshot", []
    for name, do in GOES:
        if name.startswith("Live"): b.js("scrollTo(0,0);0"); time.sleep(1.4)
        events.clear(); done.clear()
        b.cmd("Tracing.start", transferMode="ReportEvents", traceConfig={"includedCategories": ["disabled-by-default-devtools.screenshot"], "recordMode": "recordAsMuchAsPossible"})
        b.js(do + ";0"); time.sleep(1.6); b.cmd("Tracing.end"); done.wait(20)
        rolls.append((name, [(e["ts"] / 1000, e["args"]["snapshot"]) for e in sorted(events, key=lambda e: e["ts"])])); time.sleep(.5)
    b.cmd("Emulation.setCPUThrottlingRate", rate=1); b.cmd("Page.navigate", url="about:blank"); time.sleep(.5)
    # Between the bar and the tabs: how many points are light (words; the record behind it is darker, a dimmed page isn't), and is it the same picture?
    b.js("""window.look=async(l)=>{const o=[];let was=null;for(const s of l){const i=new Image();i.src='data:image/jpeg;base64,'+s;await i.decode();const w=i.width,h=i.height,c=new OffscreenCanvas(w,h).getContext('2d');c.drawImage(i,0,0);
      const d=c.getImageData(0,Math.round(h*.13),w,Math.round(h*.64)).data;let light=0,other=0;for(let k=0;k<d.length;k+=4){if(d[k+1]>74)light++;if(was&&Math.abs(d[k+1]-was[k+1])>12)other++}was=d;o.push([light/(d.length/4),other/(d.length/4)])}return JSON.stringify(o)};0""")
    print(f"\n{'As slow as a phone':24}{'empty':>8}{'stuck':>8}   ms")
    for name, roll in rolls:
        seen = json.loads(b.js(f"look({json.dumps([x for _, x in roll])})")); full = min(seen[0][0], seen[-1][0])
        blank = stuck = 0; since = roll[0][0]; last = max((i for i, x in enumerate(seen) if x[1] > .002), default=0)
        for i in range(1, last + 1):
            if seen[i - 1][0] < min(full * .12, .002): blank += roll[i][0] - roll[i - 1][0]
            if seen[i][1] > .002: stuck = max(stuck, roll[i][0] - since) if since != roll[0][0] else stuck; since = roll[i][0]
        bad = blank > EMPTY or stuck > STUCK
        if bad: heavy.append(name)
        print(f"{name:24}{blank:8.0f}{stuck:8.0f}{'  !' if bad else ''}")
    print("Too heavy: " + ", ".join(heavy) if heavy else "Light enough."); b.close(); server.shutdown()
    return len(heavy)


if __name__ == "__main__": sys.exit(main())
