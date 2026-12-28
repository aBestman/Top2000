"""What tools/test.py can't see, because it presses buttons with click(): the app under real fingers, with a radio that breaks off, and after an update.

    py -I tools/touch.py                 everything (about a minute and a half)
    py -I tools/touch.py finger monkey   only these: see PARTS
    py -I tools/touch.py monkey --seed 9 the same taps again

finger   every button answers when your finger lands, and turns round at once when you tap again halfway (processor slowed down six times)
dead     on every screen and with every panel open, nothing lies over a button
words    the lists and the player as they look, the radio on too: no words over other words, on two sizes. With --shots DIR it keeps the pictures,
         which tools/gate.py puts next to those of the last commit
monkey   sixty quick taps at random places of the bars and panels; afterwards everything has to work as before
radio    a made-up station hangs, breaks off, refuses, or the phone pauses it: does it come back by itself
update   somebody has the version that's live now: do they get this one, with their settings, and does it work offline"""
import argparse, functools, http.server, io, json, math, random, struct, subprocess, sys, tarfile, tempfile, threading, time, shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
import test as T

SLOW = 6
NOW = "&radio=https://pi.test/&now=2026-12-28T14:30"             # while the Top 2000 is on air


class Page:
    def __init__(self, size=(412, 915), slow=1, also="", script="", host="localhost", root=None, server=None, dev=0):
        self.server = server or T.Server(("127.0.0.1", 0), functools.partial(T.Handler, directory=str(root or T.ROOT)))
        self.mine = server is None
        if self.mine: threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.b = b = T.Browser(size); self.js, self.checks = b.js, []
        b.cmd("Page.addScriptToEvaluateOnNewDocument", source=T.before({"link": 1}) + script)
        self.base = f"http://{host}:{self.server.server_port}/"; self.go(f"?list=t2k&dev={dev}{NOW}{also}")
        if slow > 1: b.cmd("Emulation.setCPUThrottlingRate", rate=slow)
    def go(self, address):
        self.b.cmd("Page.navigate", url=self.base + address)
        self.until("document.readyState==='complete' && document.querySelectorAll('.song').length>0"); time.sleep(1.2)
    def until(self, what, most=15):
        end = time.time() + most
        while time.time() < end:
            try:
                if self.js(f"Boolean({what})"): return True
            except RuntimeError: pass
            time.sleep(.05)
        return False
    def ok(self, what, yes, why=""): self.checks.append([what, bool(yes), str(why)]); return bool(yes)
    def at(self, q): return json.loads(self.js(f"JSON.stringify((r=>r&&[r.x+r.width/2,r.y+r.height/2])(document.querySelector({json.dumps(q)})?.getBoundingClientRect()))"))
    def down(self, p): self.b.cmd("Input.dispatchTouchEvent", type="touchStart", touchPoints=[{"x": p[0], "y": p[1]}])
    def up(self): self.b.cmd("Input.dispatchTouchEvent", type="touchEnd", touchPoints=[])
    def tap(self, where, hold=.06):
        self.down(self.at(where) if isinstance(where, str) else where); time.sleep(hold); self.up()
    def done(self):
        self.ok("no errors in the console", not self.b.wrong, "; ".join(dict.fromkeys(self.b.wrong))[:700])
        self.b.close()
        if self.mine: self.server.shutdown()
        return self.checks


OPEN = {"menu": "!document.querySelector('#menu').hidden", "filter": "!document.querySelector('#badges').hidden", "settings": "document.querySelector('#settings').open"}
TAB = lambda k: f"document.querySelector('#tabs .wet')?.dataset.list==='{k}'"      # its name lights up
AT = lambda k: f"document.querySelector('#tabs [aria-selected=true]')?.dataset.list==='{k}'"
QUIET = "!document.querySelector('.flows') && [...document.querySelectorAll('.liquid')].every(x=>!x.checkVisibility()) && (p=>!p.getAnimations().length&&getComputedStyle(p).opacity==='1'&&!p.style.translate)(document.querySelector('#page'))"


LEFT = "JSON.stringify({tab:document.querySelector('#tabs [aria-selected=true]')?.dataset.list,flows:[...document.querySelectorAll('.flows')].map(x=>x.id),drawn:[...document.querySelectorAll('.liquid')].filter(x=>x.checkVisibility()).length,moves:document.querySelector('#page').getAnimations().map(a=>[a.constructor.name,a.playState,a.currentTime,a.effect.getTiming().fill,a.transitionProperty,JSON.stringify(a.effect.getKeyframes().map(k=>k.translate+' '+k.opacity))]),opacity:document.querySelector('#page').style.opacity})"


def finger():
    p = Page(slow=SLOW)
    p.js("""window.SEEN=[];window.watch=(q,ms)=>{SEEN=[];const el=document.querySelector(q),t0=performance.now();const f=()=>{const r=el.getBoundingClientRect(),c=(el.style.clipPath.match(/inset\\((.*)\\)/)||[])[1]?.split(' ').map(parseFloat);if(c){c[1]??=c[0];c[2]??=c[0];c[3]??=c[1]}const on=el.matches('#settings')?el.open:!el.hidden;
      const a=el.matches('#badges')?r.height:!r.width||(!on&&!c)?0:c?Math.max(0,r.width-c[1]-c[3])*Math.max(0,r.height-c[0]-c[2])/1000:r.width*r.height/1000;SEEN.push([performance.now(),a]);if(performance.now()-t0<ms)requestAnimationFrame(f)};requestAnimationFrame(f)};
      window.LAND=[];addEventListener('pointerdown',()=>LAND.push(performance.now()),true);0""")
    def lands(name, where, what, then=.7):                      # with the finger still down
        p.down(p.at(where) if isinstance(where, str) else where); yes = p.until(what, .9); p.up(); p.ok(f"{name}: when your finger lands", yes); time.sleep(then)
        p.ok(f"{name}: and still when it leaves", p.js(f"Boolean({what})"))
    for _ in range(2):                                            # the second time it's all there already
        lands("the years", "#year", OPEN["menu"]); lands("the years close", "#year", "!(" + OPEN["menu"] + ")")
        lands("the filter", "#sort", OPEN["filter"]); lands("the filter closes", "#sort", "!(" + OPEN["filter"] + ")")
        lands("settings", "#gear", OPEN["settings"], 1.1); lands("the cross", "#closeSet", "!(" + OPEN["settings"] + ")")
    lands("changes since", "#cmp", OPEN["menu"]); lands("beside the menu", [200, 720], "!(" + OPEN["menu"] + ")")
    for k in ("own", "you", "t2k"): lands(f"the tab {k}", f'#tabs [data-list="{k}"]', TAB(k), 1.6); p.ok(f"the tab {k} is there", p.until(AT(k)))
    # A thumb that scrolls away from Live isn't a tap on it; a tap is
    p.js("scrollTo(0,300);0"); time.sleep(.8); x, y = p.at("#live"); was = p.js("scrollY"); p.down((x, y))
    for k in range(1, 13): p.b.cmd("Input.dispatchTouchEvent", type="touchMove", touchPoints=[{"x": x, "y": y - 20 * k}]); time.sleep(.02)
    p.up(); time.sleep(1.2); went = p.js("scrollY") - was; p.ok("scrolling away from Live: just scrolls", 60 < went < 2500, went)
    p.tap("#live"); time.sleep(1.8); p.ok("tapping Live: there", p.js("scrollY") > 5000, p.js("scrollY")); p.js("scrollTo(0,0);0"); time.sleep(1.2)
    # Tapped again on the way: from that moment on it only gets smaller
    for name, q, el, what in (("the years", "#year", "#menu", "menu"), ("settings", "#gear", "#settings", "settings"), ("the filter", "#sort", "#badges", "filter")):
        for gap in (.05, .16, .3):
            where = p.at(q); p.js(f"LAND=[];watch({json.dumps(el)},1500);0"); p.tap(where, .03); time.sleep(gap); p.tap(where, .03); time.sleep(1.8)
            seen, land = json.loads(p.js("JSON.stringify([SEEN,LAND])")); after = [a for t, a in seen if t > land[1] + 40]
            grew = max((y - x for x, y in zip(after, after[1:])), default=0)
            p.ok(f"{name}, again after {gap} s: turns round at once", len(land) == 2 and after and grew < max(3, .03 * max(a for _, a in seen)), f"grew by {grew:.0f}")
            p.ok(f"{name}, again after {gap} s: closed, nothing left", not p.js(f"Boolean({OPEN[what]})") and p.js(f"Boolean({QUIET})"))
            if p.js(OPEN["settings"]): p.js("document.querySelector('#settings').close();0")
    for a, z in (("own", "you"), ("you", "t2k"), ("t2k", "own"), ("own", "t2k")):
        for gap in (.1, .45):
            p.tap(f'#tabs [data-list="{a}"]', .03); time.sleep(gap); p.down(p.at(f'#tabs [data-list="{z}"]')); yes = p.until(TAB(z), .5); p.up()
            p.ok(f"to {a}, and after {gap} s to {z}: at once", yes); p.ok(f"to {a}, and after {gap} s to {z}: there", p.until(AT(z) + "&&" + QUIET, 5), p.js(LEFT))
    return p.done()


# The buttons on screen that something else lies over (what's in a scrolling list may be half under the bars: those don't count)
DEAD = """(within)=>[...document.querySelectorAll(within+' :is(button,a[href],input:not([type=checkbox]),select,summary)')].filter(e=>{if(!e.checkVisibility({opacityProperty:true,visibilityProperty:true})||e.disabled||e.closest('[inert]'))return false;
const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(r.width<8||r.height<8||x<0||y<0||x>innerWidth||y>innerHeight)return false;const h=document.elementFromPoint(x,y);if(e.closest('#songs')&&h?.closest('#bar,#tabs,.float,#drop,.hour > h2'))return false;return !(h&&(e.contains(h)||h.contains(e)&&getComputedStyle(e).pointerEvents==='none'))}).map(e=>e.id||e.textContent.trim().slice(0,24)||e.className)"""


def dead(*sizes):
    checks = []
    for size in sizes:
        p = Page(size); name = f"{size[0]}x{size[1]}"
        def free(what, *within):
            for q in within: bad = json.loads(p.js(f"JSON.stringify(({DEAD})({json.dumps(q)}))")); p.ok(f"{name}, {what}: nothing over {q}", not bad, ", ".join(bad)[:300])
        bars = ("#bar", "#tabs")
        free("the list", *bars, "#songs"); p.tap("#sort"); time.sleep(.7); free("the filter open", *bars, "#badges"); p.tap("#year"); time.sleep(.7); free("the years over it", "#menu"); p.tap("#year"); time.sleep(.5); p.tap("#sort"); time.sleep(.6)
        p.tap("#cmp"); time.sleep(.7); free("changes since", "#menu"); p.tap("#cmp"); time.sleep(.6); p.tap("#gear"); time.sleep(.9); free("settings", "#settings"); p.tap("#closeSet"); time.sleep(.6)
        p.js("document.querySelector('#q').focus();document.querySelector('#q').value='queen';document.querySelector('#q').dispatchEvent(new Event('input',{bubbles:true}));0"); time.sleep(.8); free("searching", "#hits"); p.js("document.querySelector('#q').value='';document.querySelector('#q').dispatchEvent(new Event('input',{bubbles:true}));document.activeElement.blur();0"); time.sleep(.5)
        p.tap(".song .open"); time.sleep(.8); free("a song open", *bars, ".song.on"); p.tap("#live"); time.sleep(1.5); free("Live", *bars, "#mini")
        # The magnifier under a real finger: pressed it shrinks a bit, and may then end up behind the graph (v45.3: only the player's worked)
        def zooms(what, q):
            p.js(f"document.querySelector({json.dumps(q)})?.scrollIntoView({{block:'center'}});0"); time.sleep(.6); on = f"document.querySelector({json.dumps(q)})?.getAttribute('aria-pressed')"
            for to in ("true", "false"): p.tap(q); time.sleep(.45); p.ok(f"{name}, the magnifier of {what}: a tap makes it {to}", p.js(on) == to, p.js(on))
        zooms("the player", "#mini .zoom")
        for i in (20, 828, 1870): p.js(f"(b=>{{b.scrollIntoView({{block:'center'}});b.click()}})(document.querySelectorAll('.song')[{i}].querySelector('.open'));0"); time.sleep(.9); zooms(f"song {i + 1}", ".song.on .zoom")
        p.js("scrollBy(0,2500);0"); time.sleep(.8); free("further down", *bars, "#songs")
        for k in ("own", "you"): p.tap(f'#tabs [data-list="{k}"]'); p.until(AT(k)); time.sleep(1); free(f"the tab {k}", *bars)
        checks += p.done()
    return checks


def monkey(seed):
    p = Page(slow=4); r = random.Random(seed); did = []
    spots = {q: p.at(q) for q in ("#year", "#cmp", "#gear", "#sort", '#tabs [data-list="t2k"]', '#tabs [data-list="own"]', '#tabs [data-list="you"]')}
    for _ in range(60):
        q = r.choice([*spots, "?"]); where = spots.get(q) or [r.uniform(20, 390), r.uniform(150, 700)]
        if q == "?" and p.js(f"Boolean(document.elementFromPoint({where[0]},{where[1]})?.closest('a,.hear,#settings,[data-drop]'))"): continue      # not away from the page, nor into the forms
        did.append(q); p.tap(where, r.choice((.02, .06, .15))); time.sleep(r.choice((0, .03, .1, .25, .5)))
    time.sleep(2); why = f"seed {seed}: " + " ".join(did[-12:])
    p.js("document.querySelector('#settings').close();0"); p.js(f"if({OPEN['menu']})document.querySelector('#veil').click();0"); time.sleep(1)
    p.ok("everything came to rest", p.until(QUIET, 4), why)
    p.ok("the page is where it belongs", p.js("(s=>s.opacity==='1'&&['none','0px'].includes(s.translate))(getComputedStyle(document.querySelector('#page')))"), why)
    p.tap('#tabs [data-list="own"]'); p.ok("to the friends' list", p.until(AT("own") + "&&" + QUIET, 6), why); p.tap('#tabs [data-list="t2k"]'); p.ok("to the Top 2000", p.until(AT("t2k") + "&&" + QUIET, 6), why)
    if p.js("document.querySelector('#back').checkVisibility()"): p.js("document.querySelector('#back').click();0"); time.sleep(.6)
    for q, k in (("#year", "menu"), ("#sort", "filter"), ("#gear", "settings")):
        was = p.js(f"Boolean({OPEN[k]})"); p.tap(q); time.sleep(.9); p.ok(f"{q} still answers", p.js(f"Boolean({OPEN[k]})") != was, why)
        if k == "settings": p.tap("#closeSet")
        elif not was: p.tap(q)
        time.sleep(.8)
    p.ok("and it's all closed", p.until(QUIET, 4) and not p.js(OPEN["settings"]) and not p.js(OPEN["menu"]), why)
    p.ok("one player, every song once", p.js("document.querySelectorAll('#mini').length===1&&new Set([...document.querySelectorAll('.song')].map(x=>x.dataset.id)).size===document.querySelectorAll('.song').length"), why)
    return p.done()


class Station(http.server.BaseHTTPRequestHandler):               # a soft tone without end; mode: what's wrong with it, from request `n`
    mode, n, asked = "ok", 0, 0
    TONE = b"".join(struct.pack("<h", int(900 * math.sin(i / 9))) for i in range(8000))
    def log_message(self, *a): pass
    def do_GET(self):
        S = type(self); S.asked += 1; mine = S.asked
        if S.mode == "refuse": return self.send_error(503)
        self.send_response(200); self.send_header("Content-Type", "audio/wav"); self.send_header("Access-Control-Allow-Origin", "*"); self.end_headers()
        try:
            self.wfile.write(b"RIFF\xff\xff\xff\x7fWAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 8000, 16000, 2, 16) + b"data\xdb\xff\xff\x7f" + self.TONE * 6)
            while not (S.mode == "break" and mine <= S.n):
                if not (S.mode == "hang" and mine <= S.n): self.wfile.write(self.TONE[:3200])
                time.sleep(.2)
        except OSError: pass


def station():                                                   # one of our own, and what makes the page listen to it
    S = type("Mine", (Station,), {}); air = T.Server(("127.0.0.1", 0), S); threading.Thread(target=air.serve_forever, daemon=True).start()
    return S, air, """{const Old=window.Audio,src=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'src');window.Audio=function(...x){const a=new Old(...x);if(x.length){window.HUM=a;return a}
      Object.defineProperty(a,'src',{get(){return src.get.call(a)},set(v){src.set.call(a,/icecast/.test(v)?'http://127.0.0.1:%d/':v)}});return window.AIR=a}}""" % air.server_port


# Every bit of text on screen that lies over another one. Only what can be seen: not what's scrolled away or behind the bars
WORDS = """(()=>{const out=[],all=[];for(const root of document.querySelectorAll('#bar,#tabs,#mini,#drop,#menu,#settings,.song,.hour>h2,#page .pane')){if(!root.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
const w=document.createTreeWalker(root,4);for(let n;n=w.nextNode();){const s=n.data.trim(),e=n.parentElement;if(!s||n.done||e.closest('script,style,[aria-hidden=true],select')||!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
const g=document.createRange();g.selectNodeContents(n);let L=0,Y=0,R=innerWidth,B=innerHeight;for(let q=e;q&&q!==document.body;q=q.parentElement){const c=getComputedStyle(q);if(c.overflow!=='visible'||c.clipPath!=='none'){const f=q.getBoundingClientRect();L=Math.max(L,f.left);R=Math.min(R,f.right);Y=Math.max(Y,f.top);B=Math.min(B,f.bottom)}}
for(const o of g.getClientRects()){const l=Math.max(o.left,L),t=Math.max(o.top,Y),r={x:l,y:t,left:l,top:t,right:Math.min(o.right,R),bottom:Math.min(o.bottom,B)};r.width=r.right-r.left;r.height=r.bottom-r.top;if(r.height<4)continue;const x=r.x+r.width/2,y=r.y+r.height/2;if(r.width<4||y<0||y>innerHeight||x<0||x>innerWidth)continue;all.push({s,root:e.closest('#bar,#tabs,#mini,#drop,#menu,#settings,.song,.hour>h2,.pane'),e,t:r.top+r.height*.22,b:r.bottom-r.height*.22,l:r.left+1,r:r.right-1})}}}
for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){const a=all[i],b=all[j];if(a.root!==b.root||a.e===b.e&&a.s===b.s)continue;if(Math.min(a.r,b.r)-Math.max(a.l,b.l)>2&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>2)out.push(a.s.slice(0,24)+' / '+b.s.slice(0,24))}return JSON.stringify([...new Set(out)])})()"""


def words(size, shots=None):
    S, air, script = station(); p = Page(size, script=script); name = f"{size[0]}x{size[1]}"
    p.b.cmd("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": "reduce"}])      # the same picture every time
    def look(what):
        time.sleep(.7); bad = json.loads(p.js(WORDS)); p.ok(f"{name}, {what}: no words over words", not bad, "; ".join(bad)[:300])
        if shots: Path(shots).mkdir(parents=True, exist_ok=True); (Path(shots) / f"list-{size[0]}--{what.replace(',', '').replace(' ', '-')}.png").write_bytes(p.b.shot())
    look("the top"); p.tap(".song .open"); look("a song open"); p.tap(".song .open"); time.sleep(.5)
    p.tap("#live"); p.ok(f"{name}: the player is there", p.until("document.querySelector('#mini').checkVisibility()", 5)); time.sleep(.8); look("the player, radio off")
    p.js("T2kRadio.play()"); p.ok(f"{name}: the radio plays", p.until("T2kRadio.on()&&!T2kRadio.waiting()&&window.AIR&&AIR.currentTime>0", 25)); look("the player, radio on")
    p.js("scrollBy(0,2500);0"); time.sleep(.8); look("the bar, radio on")
    for k in ("own", "you"): p.tap(f'#tabs [data-list="{k}"]'); p.until(AT(k)); time.sleep(.6); look(f"{k}, radio on")
    p.tap('#tabs [data-list="t2k"]'); p.until(AT("t2k")); p.js("scrollTo(0,0);0"); time.sleep(.4)
    for what, q, shut in (("the years", "#year", "#year"), ("the filter", "#sort", "#sort"), ("settings", "#gear", "#closeSet")): p.tap(q); look(what); p.tap(shut); time.sleep(.6)
    p.js("T2kRadio.stop()"); out = p.done(); air.shutdown(); return out


def radio(mode):
    S, air, script = station(); p = Page(script=script)
    goes = "(async()=>{const t=AIR.currentTime;await new Promise(f=>setTimeout(f,600));return !AIR.paused&&AIR.currentTime>t+.2})()"
    def plays(most):
        t = time.time()
        while time.time() - t < most:
            if p.js(goes): return round(time.time() - t, 1)
        return None
    p.js("T2kRadio.play()"); p.ok("it plays", plays(20))
    S.n = S.asked; S.mode = mode
    if mode in ("hang", "break"):                                 # (what's in the buffer plays out first)
        end = time.time() + 45
        while S.asked == S.n and time.time() < end: time.sleep(.2)
        p.ok("it asks again by itself", S.asked > S.n); took = plays(25); p.ok("and plays again", took is not None, f"{took} s"); p.ok("the button stays on", p.js("T2kRadio.on()&&!T2kRadio.waiting()")); p.ok("nothing plays that you can't hear", p.js("!window.HUM||HUM.paused"))
    elif mode == "refuse":
        p.js("AIR.dispatchEvent(new Event('error'));0"); time.sleep(5); p.ok("away for a while: it goes on trying", S.asked >= S.n + 3 and p.js("T2kRadio.on()"), S.asked - S.n); p.ok("the page stays awake", p.js("Boolean(window.HUM)&&!HUM.paused"))
        S.mode = "ok"; p.js("dispatchEvent(new Event('online'));0"); p.ok("back online: at once", plays(15) is not None)
    elif mode == "pause":
        S.mode = "ok"; p.js("AIR.pause();0"); time.sleep(.5); p.ok("the phone paused it: off", not p.js("T2kRadio.on()"))
        p.js("document.dispatchEvent(new Event('visibilitychange'));0"); p.ok("back in the app: on", plays(15) is not None)
        p.js("document.querySelector('#miniPlay').click();0"); time.sleep(.4); p.js("document.dispatchEvent(new Event('visibilitychange'));0"); time.sleep(1); p.ok("you paused it: it stays off", not p.js("T2kRadio.on()"))
    p.b.wrong[:] = [w for w in p.b.wrong if "503" not in w]
    out = p.done(); air.shutdown(); return out


def update():
    """From the version that's online (the last commit) to this folder, the way a phone gets it."""
    git = lambda *a: subprocess.run(["git", "-C", str(T.ROOT), *a], capture_output=True, check=True).stdout
    old, site = Path(tempfile.mkdtemp(prefix="friends2000-old-")), {}
    with tarfile.open(fileobj=io.BytesIO(git("archive", "HEAD"))) as t: t.extractall(old, filter="data")
    number = lambda root: (Path(root) / "sw.js").read_text(encoding="utf-8").split('VERSION = "')[1].split('"')[0]
    was, new = number(old), number(T.ROOT)
    class Site(T.Handler):
        def translate_path(self, path): return super().translate_path(path).replace(str(old), str(site["root"]), 1)
        def do_GET(self):                                          # the version that's being tested gets a number of its own, as it will at the release
            name = self.path.partition("?")[0]
            if site["root"] != old and was == new and name in ("/", "/index.html", "/sw.js"):
                text = (T.ROOT / (name.strip("/") or "index.html")).read_text(encoding="utf-8").replace(was, was + "9").replace(f"?v={was.split('-v')[1]}\"", f"?v={was.split('-v')[1]}9\"").encode()
                self.send_response(200); self.send_header("Content-Type", "text/javascript" if "sw" in name else "text/html"); self.send_header("Content-Length", str(len(text))); self.end_headers(); return self.wfile.write(text)
            super().do_GET()
    site["root"] = old; server = T.Server(("127.0.0.1", 0), functools.partial(Site, directory=str(old))); threading.Thread(target=server.serve_forever, daemon=True).start()
    p = Page(server=server, host="127.0.0.1", script="try{sessionStorage['t2k-skip']='1'}catch{}"); kept = "(async()=>(await caches.keys()).filter(k=>/^top2000-v/.test(k)).join())()"
    p.ok("the old one is kept on the phone", p.until(f"navigator.serviceWorker.controller", 20) or p.js("navigator.serviceWorker.ready.then(()=>true)")); p.go("?list=t2k" + NOW)
    p.js("document.querySelector('.heart').click();localStorage['t2k-label-names']='1';0"); hearts = p.js("localStorage['t2k-likes']"); p.ok("a heart and a setting are kept", hearts and len(hearts) > 4)
    site["root"] = T.ROOT; want = new + "9" if was == new else new
    p.go("?list=t2k" + NOW); p.js("navigator.serviceWorker.getRegistration().then(r=>r?.update()).then(()=>0,()=>0)"); end = time.time() + 25
    while time.time() < end and p.js(kept) != want: time.sleep(.3)
    p.ok("the new one takes its place", p.js(kept) == want, p.js(kept)); p.go("?list=t2k" + NOW)
    p.ok("everything on the page is from the new one", p.js(f"[...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(x=>x.src||x.href).filter(u=>u.startsWith(location.origin)).every(u=>u.endsWith('?v={want.split('-v')[1]}'))"))
    p.ok("the heart and the setting are still there", p.js("localStorage['t2k-likes']") == hearts and p.js("document.querySelector('#songs').classList.contains('named')&&document.querySelector('.heart').getAttribute('aria-pressed')==='true'"))
    for q, k in (("#year", "menu"), ("#sort", "filter"), ("#gear", "settings")): p.tap(q); time.sleep(.8); p.ok(f"{q} works", p.js(OPEN[k])); p.tap("#closeSet" if k == "settings" else q); time.sleep(.7)
    server.shutdown(); server.server_close(); p.b.wrong.clear(); p.b.cmd("Page.navigate", url=p.base + "?list=t2k" + NOW)
    p.ok("and it opens without internet", p.until("document.readyState==='complete' && document.querySelectorAll('.song').length>1500", 15)); p.b.wrong.clear(); p.mine = False
    out = p.done(); shutil.rmtree(old, ignore_errors=True); return out


PARTS = {"finger": [("finger", finger)], "dead": [(f"dead-{z[0]}", functools.partial(dead, z)) for z in ((412, 915), (384, 627))], "words": None, "monkey": None, "radio": [(f"radio-{m}", functools.partial(radio, m)) for m in ("hang", "break", "refuse", "pause")], "update": [("update", update)]}


def main():
    a = argparse.ArgumentParser(description="Friends2000 under real fingers (see the top of this file)."); a.add_argument("parts", nargs="*"); a.add_argument("--seed", type=int); a.add_argument("--at", type=int, default=4); a.add_argument("--shots"); a = a.parse_args()
    PARTS["words"] = [(f"words-{w}", functools.partial(words, (w, h), a.shots)) for w, h in ((412, 915), (384, 627))]
    seeds = [a.seed] if a.seed is not None else [1, 2, random.randrange(1000)]      # two that are always the same, and one that isn't
    PARTS["monkey"] = [(f"monkey-{s}", functools.partial(monkey, s)) for s in seeds]
    if any(x not in PARTS for x in a.parts): sys.exit(f"Parts: {', '.join(PARTS)}")
    T.Handler.lists = json.dumps(T.made_up()).encode(); jobs = [j for x in (a.parts or PARTS) for j in PARTS[x]]; t0, bad, total = time.time(), 0, 0
    def job(j):
        t = time.time()
        try: return j[0], j[1](), time.time() - t
        except Exception as e: return j[0], [[f"{j[0]} runs", False, f"{type(e).__name__}: {e}"[:600]]], time.time() - t
    with ThreadPoolExecutor(a.at) as pool:
        for name, checks, took in pool.map(job, jobs):
            wrong = [c for c in checks if not c[1]]; bad += len(wrong); total += len(checks)
            print(f"{'FAIL' if wrong else 'ok  '}  {name:16} {len(checks) - len(wrong)}/{len(checks)}  {took:.0f} s", flush=True)
            for what, _, why in wrong: print(f"        {what}: {why}", flush=True)
    print(f"\n{'ALL OK' if not bad else f'{bad} FAILED'}: {total - bad} of {total} checks in {time.time() - t0:.0f} s"); sys.exit(bool(bad))


if __name__ == "__main__": main()
