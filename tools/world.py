# Makes data/world.json, the map of the world of js/t2kworld.js.
#
#   py -I -X utf8 tools/world.py <countries-50m.json> <codes.json>
#
# Sources: npm world-atlas 2 (Natural Earth, public domain) and npm i18n-iso-countries 7 (the two-letter codes).
# What comes out, in units of a map 4000 wide (Natural Earth projection, without Antarctica):
#   w, h    its size
#   arcs    pieces of coast and border: "x,y,dx,dy,dx,dy..."; coast / inland: which of them are what (the edge of the map is in neither)
#   land    per country its rings, each a list of arcs (~n: arc n backwards), and at = [x, y, half width, half height] of its biggest part
#   low     the same map in a few straight lines: arcs with the same numbers ("" where one has gone), and per country its rings that are left
import heapq, json, math, pathlib, sys

W, TOL, TINY = 4000, .4, 5
COARSE, LEAST, MOST = .16, 5, 30     # the straight one: a corner goes when it is smaller than this part of the country it belongs to, within these units
topo = json.load(open(sys.argv[1], encoding="utf-8"))
iso = {n: a2 for a2, a3, n, _ in json.load(open(sys.argv[2], encoding="utf-8"))}


def flat(lon, lat):
    l, p = math.radians(lon), math.radians(lat); q = p * p; r = q * q
    return l * (.8707 - .131979 * q + r * (-.013791 + r * (.003971 * q - .001529 * r))), -p * (1.007226 + q * (.015085 + r * (-.044475 + .028874 * q - .005916 * r)))


K = W / (2 * flat(180, 0)[0])
TOP = flat(0, 84)[1] * K
def put(lon, lat):
    x, y = flat(lon, lat)
    return x * K + W / 2, y * K - TOP


def thin(p):                    # Douglas-Peucker; the ends stay, so that neighbours keep fitting
    if len(p) < 3: return p
    (ax, ay), (bx, by) = p[0], p[-1]; d = math.hypot(bx - ax, by - ay)
    far, at = max(((abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / d if d else math.hypot(x - ax, y - ay)), i) for i, (x, y) in enumerate(p[1:-1], 1))
    return thin(p[:at + 1])[:-1] + thin(p[at:]) if far > TOL else [p[0], p[-1]]


# Three countries go on past the edge of the map: all of Russia and Fiji on the right, all of the US on the left.
OVER = {"643": lambda lon: lon + 360 if lon < -100 else lon, "242": lambda lon: lon + 360 if lon < 0 else lon, "840": lambda lon: lon - 360 if lon > 100 else lon}
over = {}
def each(a): return [a if a >= 0 else ~a] if isinstance(a, int) else [x for b in a for x in each(b)]
for g in topo["objects"]["countries"]["geometries"]:
    if g.get("id") in OVER: over.update({i: OVER[g["id"]] for i in each(g["arcs"])})
(sx, sy), (tx, ty) = topo["transform"]["scale"], topo["transform"]["translate"]
arcs, parts = [], []            # parts: an arc of the source -> its arcs here (cut where it runs along the edge of the map)
for n, a in enumerate(topo["arcs"]):
    x = y = 0; ll = []
    for dx, dy in a: x += dx; y += dy; ll.append((over.get(n, float)(x * sx + tx), y * sy + ty))
    edge = [abs(p[0]) > 179.9 and abs(q[0]) > 179.9 for p, q in zip(ll, ll[1:])]
    here, i = [], 0
    while i < len(edge):
        j = i
        while j < len(edge) and edge[j] == edge[i]: j += 1
        here.append(len(arcs)); arcs.append((edge[i], [put(*p) for p in ll[i:j + 1]])); i = j
    parts.append(here)
lines = [[(round(x), round(y)) for x, y in thin(p)] for _, p in arcs]


def refs(ring): return [r for i in ring for r in (parts[i] if i >= 0 else [~k for k in reversed(parts[~i])])]
def points(ring): return [p for i in ring for p in (lines[i] if i >= 0 else lines[~i][::-1])[:-1]]
def area(p): return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2


land, used, odd = {}, {}, []
for g in topo["objects"]["countries"]["geometries"]:
    name = g["properties"]["name"]
    if name == "Antarctica" or not g.get("arcs"): continue
    code = iso.get(str(g.get("id", "")).zfill(3)) or {"Kosovo": "XK"}.get(name)
    if not code: odd.append(name)
    polys = [g["arcs"]] if g["type"] == "Polygon" else g["arcs"]
    rings = sorted(([refs(r) for r in p] for p in polys), key=lambda p: -area(points(p[0])))
    keep = [r for i, p in enumerate(rings) if not i or area(points(p[0])) >= TINY for j, r in enumerate(p) if not j or area(points(r)) >= TINY]
    big = points(rings[0][0]); xs, ys = [p[0] for p in big], [p[1] for p in big]
    entry = land.setdefault(code or "-" + name, {"rings": [], "at": None})
    entry["rings"] += keep
    entry["at"] = entry["at"] or [round((min(xs) + max(xs)) / 2), round((min(ys) + max(ys)) / 2), max(1, round((max(xs) - min(xs)) / 2)), max(1, round((max(ys) - min(ys)) / 2))]
    for r in keep:
        for i in r: used[i if i >= 0 else ~i] = used.get(i if i >= 0 else ~i, 0) + 1

order = {old: new for new, old in enumerate(sorted(used))}
for c in land.values(): c["rings"] = [[order[i] if i >= 0 else ~order[~i] for i in r] for r in c["rings"]]
H = max(y for i in used for _, y in lines[i]) + 20


# The straight one. The smallest corner goes first (Visvalingam), but never one with another point inside it: so no two lines ever cross.
# Neighbours share their arcs, so they keep fitting. Small islands go, unless they're all there is of a country.
def straight():
    line = {order[i]: lines[i] for i in used}; rings = {}
    own = lambda r: [p for i in r for p in (line[i] if i >= 0 else line[~i][::-1])[:-1]]
    for c, x in land.items():
        size = [area(own(r)) for r in x["rings"]]; top = max(size)
        rings[c] = [(r, a) for r, a in zip(x["rings"], size) if a == top or a > max(110, top * .004)]
    limit, inside = {}, {}
    for c, l in rings.items():
        for n, (r, a) in enumerate(l):
            for i in r:
                i = i if i >= 0 else ~i; inside.setdefault(i, []).append((c, n))
                limit[i] = min(limit.get(i, 1e9), max(LEAST, min(MOST, COARSE * math.sqrt(a))) ** 2 / 2)
    pts = {(i, k): p for i in limit for k, p in enumerate(line[i])}; left = {i: [k - 1 for k in range(len(line[i]))] for i in limit}; right = {i: [k + 1 for k in range(len(line[i]))] for i in limit}
    count = {}
    for i, l in inside.items():
        for x in l: count[x] = count.get(x, 0) + len(line[i]) - 1
    B = 40; grid = {}
    for key, (x, y) in pts.items(): grid.setdefault((x // B, y // B), set()).add(key)
    def corner(i, k): a, b, c = pts[i, left[i][k]], pts[i, k], pts[i, right[i][k]]; return abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
    def free(i, k):
        t = a, b, c = pts[i, left[i][k]], pts[i, k], pts[i, right[i][k]]; side = lambda p, q, r: (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        if a == c: return False
        for gx in range(min(p[0] for p in t) // B, max(p[0] for p in t) // B + 1):
            for gy in range(min(p[1] for p in t) // B, max(p[1] for p in t) // B + 1):
                for key in grid.get((gx, gy), ()):
                    p = pts[key]
                    if p in t: continue
                    d = side(a, b, p), side(b, c, p), side(c, a, p)
                    if min(d) >= 0 or max(d) <= 0: return False
        return True
    heap = [(corner(i, k), i, k) for i in limit for k in range(1, len(line[i]) - 1)]; heapq.heapify(heap); gone, waits = set(), []
    again = True
    while again:                # what was in the way may be gone later
        again = False
        while heap:
            a, i, k = heapq.heappop(heap)
            if (i, k) in gone or a > limit[i] or a != corner(i, k): continue
            if any(count[x] <= 4 for x in inside[i]): continue
            if not free(i, k): waits.append((a, i, k)); continue
            gone.add((i, k)); x, y = pts[i, k]; grid[x // B, y // B].discard((i, k)); again = True
            for x in inside[i]: count[x] -= 1
            l, r = left[i][k], right[i][k]; right[i][l] = r; left[i][r] = l
            for n in (l, r):
                if 0 < n < len(line[i]) - 1: heapq.heappush(heap, (corner(i, n), i, n))
        heap, waits = waits, []; heapq.heapify(heap)
    out = [pack([p for k, p in enumerate(line[i]) if (i, k) not in gone]) if i in limit else "" for i in range(len(order))]
    return {"arcs": out, "land": {c: [r for r, _ in l] for c, l in rings.items()}}


def pack(p): return ",".join(map(str, [*p[0], *(v for a, b in zip(p, p[1:]) if a != b for v in (b[0] - a[0], b[1] - a[1]))]))
out = {"source": "Natural Earth", "w": W, "h": H, "arcs": [pack(lines[i]) for i in sorted(used)],
       "coast": [order[i] for i in sorted(used) if used[i] == 1 and not arcs[i][0]], "inland": [order[i] for i in sorted(used) if used[i] > 1], "land": land, "low": straight()}
to = pathlib.Path(__file__).resolve().parent.parent / "data" / "world.json"
to.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="\n")
print('jumps:', [i for i in used if any(abs(a[0] - b[0]) > 1000 for a, b in zip(lines[i], lines[i][1:]))])
print(len(land), "countries,", len(out["arcs"]), "arcs,", sum(len(lines[i]) for i in used), "points,", to.stat().st_size, "bytes; no code:", odd, "; straight:", sum(len(a.split(",")) // 2 for a in out["low"]["arcs"] if a), "points,", len(json.dumps(out["low"], separators=(",", ":"))), "bytes; size", W, H)
for c in ("NL", "GB", "US", "BB", "IS", "IE", "FR"): print(c, land.get(c, {}).get("at"))
