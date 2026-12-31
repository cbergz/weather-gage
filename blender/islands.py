"""Seven islands and three refitting ports. Each exports a GLB plus the exact height grid the simulation walks and grounds on."""
from lib import *
import numpy as np

N = 80
def cl(x, a=0., b=1.): return max(a, min(b, x))
def mix(a, b, t): return a + (b - a) * t
def sm(a, b, x): t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t)
def fbm(x, y, s, seed=0, o=4): return noise.fractal(Vector((x / s + seed * 17.3, y / s - seed * 9.1, seed * 3.7)), 1.0, 2.0, o)
def rgb(h): return srgb(h)

class Island:
    def __init__(s, key, size, dock_ang, dock_r, palette):
        s.key, s.size, s.pal = key, size, palette; s.h = np.zeros((N + 1, N + 1)); s.paint = {}; s.solids = []; s.m = MB(); s.rnd = random.Random(hash_(key)); s.extra = []
        s.ang = dock_ang; s.dr = dock_r; s.d = Vector((math.cos(dock_ang), math.sin(dock_ang))); s.meta = {}; s.root = empty('island_' + key); s.pathpts = []; s.keep = []
    def xy(s, i, j): return (-s.size / 2 + s.size * i / N, -s.size / 2 + s.size * j / N)
    def fill(s, fn):
        for i in range(N + 1):
            for j in range(N + 1): s.h[i, j] = max(-14, fn(*s.xy(i, j)))
    def z(s, x, y):
        """same triangle split as the mesh and as src/shared/world.ts"""
        u = cl((x + s.size / 2) / s.size * N, 0, N - .0001); v = cl((y + s.size / 2) / s.size * N, 0, N - .0001); i, j = int(u), int(v); a, b = u - i, v - j; h = s.h
        if a + b < 1: return h[i, j] + (h[i + 1, j] - h[i, j]) * a + (h[i, j + 1] - h[i, j]) * b
        return h[i + 1, j + 1] + (h[i, j + 1] - h[i + 1, j + 1]) * (1 - a) + (h[i + 1, j] - h[i + 1, j + 1]) * (1 - b)
    def path(s, pts, w=5, soft=9):
        """carve a walkable trail through (x, y, z) points"""
        P = [Vector(p) for p in pts]; s.pathpts.append([(p.x, p.y) for p in P])
        for i in range(N + 1):
            for j in range(N + 1):
                x, y = s.xy(i, j); best = (1e9, 0)
                for a, b in zip(P, P[1:]):
                    d = (b - a).xy; t = cl((Vector((x, y)) - a.xy).dot(d) / max(1e-6, d.length_squared)); q = a.lerp(b, t); best = min(best, ((q.xy - Vector((x, y))).length, q.z))
                k = 1 - sm(w, w + soft, best[0])
                if k > 0: s.h[i, j] = mix(s.h[i, j], best[1], k)
    def flat(s, cx, cy, r, z, soft=8):
        for i in range(N + 1):
            for j in range(N + 1):
                x, y = s.xy(i, j); k = 1 - sm(r, r + soft, math.hypot(x - cx, y - cy))
                if k > 0: s.h[i, j] = mix(s.h[i, j], z, k)
    def near_path(s, x, y, r):
        for p in s.pathpts:
            for a, b in zip(p, p[1:]):
                a, b, q = Vector(a), Vector(b), Vector((x, y)); d = b - a; t = cl((q - a).dot(d) / max(1e-6, d.length_squared))
                if (a.lerp(b, t) - q).length < r: return True
        return any(math.hypot(x - kx, y - ky) < kr + r * .5 for kx, ky, kr in s.keep)
    def solid(s, x, y, r): s.solids.append([round(x, 1), round(-y, 1), round(r, 1)])
    def scatter(s, n, fn, lo=1.6, hi=30, slope=.8, clear=5, rad=None, tries=30, sol=.5, region=None, gap=3.5):
        placed = []; c = 0
        for _ in range(n * tries):
            if c >= n: break
            x, y = s.rnd.uniform(-.46, .46) * s.size, s.rnd.uniform(-.46, .46) * s.size; z = s.z(x, y)
            if not lo < z < hi or s.near_path(x, y, clear) or (region and not region(x, y)): continue
            if abs(s.z(x + 1.5, y) - s.z(x - 1.5, y)) / 3 > slope or abs(s.z(x, y + 1.5) - s.z(x, y - 1.5)) / 3 > slope: continue
            if any(math.hypot(x - a, y - b) < gap for a, b in placed): continue
            placed.append((x, y)); fn(x, y, z); c += 1
            if sol: s.solid(x, y, sol)
    # vegetation ----------------------------------------------------------
    def palm(s, x, y, z, scale=1):
        r = s.rnd; H = r.uniform(6, 9.5) * scale; a = r.uniform(0, 6.28); b = r.uniform(1, 2.6) * scale; pts = [(x + math.cos(a) * b * (t ** 2), y + math.sin(a) * b * (t ** 2), z - .3 + H * t) for t in (0, .25, .5, .75, 1)]
        s.m.tube(pts, [.38 * scale, .28 * scale, .24 * scale, .21 * scale, .19 * scale], 'thatch' if r.random() < .3 else 'coconut', 6, False); tx, ty, tz = pts[-1]
        for i in range(8):
            an = a + i * math.pi / 4 + r.uniform(-.2, .2); L = r.uniform(3.2, 4.4) * scale; c, d = math.cos(an), math.sin(an); rows = []
            for t in (0, .3, .62, 1): w = .75 * scale * math.sin(math.pi * (.16 + .8 * t)); px, py, pz = tx + c * L * t, ty + d * L * t, tz + 1.1 * scale * math.sin(t * 2.4) - 2.1 * scale * t * t; rows.append([(px - d * w, py + c * w, pz - .35 * w), (px, py, pz), (px + d * w, py - c * w, pz - .35 * w)])
            s.m.grid(rows, 'leaf' if i % 2 else 'leaf_dark')
        for i in range(3): s.m.ball((tx + .3 * math.cos(i * 2.1), ty + .3 * math.sin(i * 2.1), tz - .25), .2 * scale, 'coconut', 6, 4)
    def tree(s, x, y, z, scale=1):
        r = s.rnd; H = r.uniform(3, 4.5) * scale; s.m.tube([(x, y, z - .4), (x + .2, y, z + H)], [.4 * scale, .22 * scale], 'coconut', 6, False)
        for i in range(4): a = i * 1.7; R = r.uniform(1.3, 2.0) * scale; s.m.rock((x + math.cos(a) * (i > 0) * 1.2 * scale, y + math.sin(a) * (i > 0) * 1.2 * scale, z + H + (.9 if i == 0 else r.uniform(-.4, .5)) * scale), R, 'leaf_dark' if i % 2 else 'leaf', r.random())
    def bush(s, x, y, z): s.m.rock((x, y, z + .3), s.rnd.uniform(.7, 1.5), s.rnd.choice(['leaf', 'leaf_dark']), s.rnd.random())
    def pine(s, x, y, z, snow=True):
        r = s.rnd; H = r.uniform(6, 10); s.m.tube([(x, y, z - .3), (x, y, z + H * .3)], .3, 'coconut', 6, False)
        for i in range(4): t = i / 4; R = H * .3 * (1 - t * .72); zz = z + H * (.2 + .2 * i); s.m.at(x, y, zz, rz=r.random() * 3); s.m.lathe([(R * .3, .25), (R, 0), (R * .45, H * .16), (.02, H * .32)], 'pine', 7); s.m.lathe([(R * .62, H * .108), (R * .47, H * .165), (.02, H * .335)], 'snow', 7) if snow else None; s.m.pop()
    def pine2(s, x, y, z): s.pine(x, y, z, False)
    def dead(s, x, y, z):
        r = s.rnd; H = r.uniform(3, 6); s.m.tube([(x, y, z - .3), (x + .3, y, z + H * .6), (x + .1, y + .3, z + H)], [.35, .22, .05], 'black', 6, False)
        for i in range(4): a = r.uniform(0, 6.28); zz = z + H * r.uniform(.4, .8); s.m.tube([(x + .2, y, zz), (x + 1.3 * math.cos(a), y + 1.3 * math.sin(a), zz + 1.0)], [.12, .02], 'black', 5, False)
    def stone(s, mat='rock', lo=.8, hi=2.4): return lambda x, y, z: s.m.rock((x, y, z), s.rnd.uniform(lo, hi), mat, s.rnd.random())
    # buildings -----------------------------------------------------------
    def house(s, x, y, rz, w=6, d=7, h=4, wall='plaster', roof='roof', chimney=True):
        z = min(s.z(x + a, y + b) for a in (-3, 3) for b in (-3, 3)); m = s.m; m.at(x, y, z, rz=rz)
        m.box((0, 0, h / 2 - .5), (w, d, h + 1), wall, .08); m.box((0, 0, .1), (w + .3, d + .3, .7), 'stone', .06); o = .55; rh = w * .42
        m.slab([(-w / 2, -d / 2, h), (w / 2, -d / 2, h), (0, -d / 2, h + rh)], (0, d, 0), wall)
        for q in (-1, 1): m.slab([(q * (w / 2 + o), -d / 2 - o, h - o * .84), (0, -d / 2 - o, h + rh + .06), (0, -d / 2 - o, h + rh + .34), (q * (w / 2 + o), -d / 2 - o, h - o * .84 + .28)], (0, d + 2 * o, 0), roof)
        m.box((0, d / 2 + .02, 1.25), (1.2, .12, 2.5), 'wood_dark', .03)
        for q in (-1, 1):
            m.box((q * w * .32, d / 2 + .02, 2.1), (.85, .1, 1.05), 'glass'); [m.box((q * w * .32 + e * .62, d / 2 + .05, 2.1), (.34, .08, 1.15), 'roof_blue') for e in (-1, 1)]
            for yy in (-d * .22, d * .22): m.box((q * (w / 2 + .02), yy, 2.1), (.1, .85, 1.05), 'glass'); m.box((q * (w / 2 + .04), yy, 1.5), (.2, 1.1, .12), 'wood')
        if chimney: m.box((w * .24, -d * .2, h + rh * .8), (.8, .8, 2.0), 'stone', .05)
        m.pop(); s.solid(x, y, max(w, d) * .56)
    def hut(s, x, y, rz):
        z = s.z(x, y); m = s.m; m.at(x, y, z, rz=rz); m.lathe([(2.3, -.5), (2.2, 2.6)], 'wood_light', 10); m.lathe([(3.2, 2.2), (1.6, 3.8), (.05, 5.0)], 'thatch', 10); m.box((0, 2.2, 1.1), (1.2, .3, 2.2), 'wood_dark'); m.pop(); s.solid(x, y, 2.6)
    # finish --------------------------------------------------------------
    def pier(s, L=36, w=4.4, zt=1.7):
        """from the beach out along the dock direction"""
        r = s.dr
        while s.z(s.d.x * r, s.d.y * r) < 1.5 and r > 5: r -= .5
        r0 = r - 3; r1 = r0 + 3 + L
        while s.z(s.d.x * r1, s.d.y * r1) > -6.5 and r1 < s.size * .48: r1 += 1
        m = s.m; m.at(0, 0, 0, rz=s.ang); n = int((r1 - r0) / .62)
        for i in range(n): m.box((r0 + (i + .5) * (r1 - r0) / n, s.rnd.uniform(-.08, .08), zt - .08), (.52, w, .16), 'wood_light' if i % 3 else 'wood')
        for q in (-1, 1):
            m.box(((r0 + r1) / 2, q * w * .36, zt - .3), (r1 - r0, .3, .3), 'wood_dark')
            for i in range(int((r1 - r0) / 5.5) + 1): x = r0 + 2 + i * 5.5; m.tube([(min(x, r1 - .4), q * (w / 2 + .1), -6), (min(x, r1 - .4), q * (w / 2 + .1), zt + .9)], .24, 'wood_dark', 7); m.tube([(min(x, r1 - .4), q * (w / 2 + .1), zt + .5), (min(x, r1 - .4), q * (w / 2 + .1), zt + .68)], .27, 'rope', 7, False)
        for q in (-1, 1): m.tube([(r1 - .6, q * (w / 2 + .1), zt), (r1 - .6, q * (w / 2 + .1), zt + 2.6)], .1, 'wood_dark', 6); m.ball((r1 - .6, q * (w / 2 + .1), zt + 2.8), .3, 'glass', 8, 6)
        m.pop(); p = lambda r: [round(s.d.x * r, 2), round(-s.d.y * r, 2)]
        s.meta['pier'] = dict(a=p(r0), b=p(r1), w=w, y=zt); s.meta['dock'] = p(r1 - 2); s.d0 = r0
    def build(s, colour, treasure=None, cut=-9.0):
        t = MB(); P = lambda i, j: (*s.xy(i, j), s.h[i, j])
        for i in range(N):
            for j in range(N):
                for T in (((i, j), (i + 1, j), (i, j + 1)), ((i + 1, j + 1), (i, j + 1), (i + 1, j))):
                    pts = [Vector(P(*c)) for c in T]
                    if max(p.z for p in pts) < cut: continue
                    n = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized(); c = sum(pts, Vector()) / 3; k = colour(c.x, c.y, c.z, abs(n.z)); jit = 1 + s.rnd.uniform(-.045, .045)
                    if isinstance(k, str): t.face(pts, k)
                    else: t.face(pts, 'terrain', None, tuple(v * jit for v in k))
        te = t.build('terrain', 0, parent=s.root, recalc=False); pr = s.m.build('scenery', 35, parent=s.root); obs = [te, pr] + s.extra
        bake_ao(obs, dist=9, strength=.8, floor=.3)
        if treasure:
            s.meta['treasure'] = [round(treasure[0], 2), round(-treasure[1], 2), round(treasure[2], 3) if len(treasure) > 2 else 0]
        # grid rows run along +x (east) then -z (north); see Terrain in world.ts
        s.meta.update(size=s.size, n=N, heights=[int(round(v * 20)) for v in s.h.flatten()], solids=s.solids)
        return s.meta

def hash_(k): return sum(ord(c) * 31 ** i for i, c in enumerate(k)) % 99991

SAND, WET, GRASS, GRASS2, ROCK, DIRT = rgb('ecd29a'), rgb('c9ab74'), rgb('7fb648'), rgb('5f9c3f'), rgb('9a8f80'), rgb('c4a06a')
def tropic(I, sand=SAND, g=GRASS, g2=GRASS2, rock=ROCK, line=2.6):
    def f(x, y, z, nz):
        if z < .15: return tuple(mix(a, b, cl(-z / 6)) for a, b in zip(WET if sand is SAND else sand, rgb('6d8a78')))
        if nz < .74: return rock
        if I.near_path(x, y, 2.4): return DIRT if sand is SAND else tuple(c * .8 for c in sand)
        if z < line + 1.0 * fbm(x, y, 9, 5): return sand
        return tuple(mix(a, b, cl(.5 + fbm(x, y, 14, 2))) for a, b in zip(g, g2))
    return f
def coast(x, y, R, rough=.22, seed=1, sx=1, sy=1):
    a = math.atan2(y * sy, x * sx); return R * (1 + rough * fbm(math.cos(a) * 60, math.sin(a) * 60, 60, seed, 4)) - math.hypot(x * sx, y * sy)
def shelf(d, beach=.16, top=2.6): return d * .42 if d < 0 else min(top, d * beach)

# ---------------------------------------------------------------------------
def meridian():
    I = Island('meridian', 320, math.pi / 2, 90, None)
    def h(x, y):
        d = coast(x, y, 104, .2, 2, 1, 1.15); z = shelf(d)
        if d > 0: z += 34 * math.exp(-(((x + 34) / 34) ** 2 + ((y + 44) / 28) ** 2)) + 20 * math.exp(-(((x - 52) / 28) ** 2 + ((y + 34) / 24) ** 2)) + max(0, fbm(x, y, 30, 3)) * 5 * sm(10, 40, d)
        return z
    I.fill(h); I.flat(0, 36, 40, 2.7, 14); I.flat(-34, -44, 7, 33, 5); I.path([(0, 80, 1.5), (0, 40, 2.7), (0, 12, 2.9), (24, -8, 6), (46, -18, 13), (54, -33, 21)], 4.5, 7); I.flat(56, -35, 6.5, 21, 5); I.pier(40, 6)
    for x, y, rz, wl, rf in [(-14, 48, -1.57, 'plaster', 'roof'), (14, 48, 1.57, 'plaster_pink', 'roof'), (-15, 34, -1.57, 'plaster_pink', 'roof'), (15, 33, 1.57, 'plaster', 'roof_blue'), (-15, 20, -1.57, 'plaster', 'roof_blue'), (-30, 46, 0, 'plaster', 'roof'), (30, 44, 0, 'plaster_pink', 'roof'), (-31, 28, 0, 'plaster_pink', 'roof'), (32, 26, .2, 'plaster', 'roof'), (-44, 36, -.4, 'plaster', 'roof_blue')]:
        I.house(x, y, rz, I.rnd.uniform(5.6, 7), I.rnd.uniform(6.5, 8.5), I.rnd.uniform(3.6, 5.6), wl, rf)
    m = I.m; z = I.z(-34, -44); m.at(-34, -44, z - .5)   # lighthouse
    for i in range(5): m.lathe([(4.2 - i * .42, i * 4.2), (4.2 - (i + 1) * .42, (i + 1) * 4.2)], 'white' if i % 2 else 'port_lid', 14)
    m.lathe([(2.1, 21), (3.0, 21.2), (3.0, 21.7), (1.7, 21.8)], 'stone', 14); m.lathe([(1.5, 21.8), (1.5, 24.4)], 'glass', 10); m.lathe([(2.2, 24.3), (1.6, 25.4), (.05, 26.6)], 'port_lid', 12); m.ball((0, 0, 26.8), .3, 'gold', 8, 6); m.pop(); I.solid(-34, -44, 4.6)
    z = I.z(56, -35); m.at(60, -39, z - .4); m.lathe([(3.4, 0), (2.5, 9)], 'plaster', 12); m.lathe([(2.9, 8.8), (.1, 11.8)], 'roof', 12); m.box((0, 3.2, 1.4), (1.2, .4, 2.8), 'wood_dark'); m.pop(); I.solid(60, -39, 3.8)
    w = MB()
    for i in range(4):
        w.push(Matrix.Rotation(i * math.pi / 2 + .3, 4, 'Y')); w.box((0, 0, 3.6), (.22, .18, 7.2), 'wood_dark'); [w.box((.62, 0, 1.6 + j * .92), (1.2, .06, .1), 'wood') for j in range(7)]; w.box((.62, .02, 4.3), (1.05, .04, 5.4), 'sail'); w.pop()
    w.tube([(0, -1.2, 0), (0, .4, 0)], .3, 'wood_dark', 8); ws = w.build('spin_windmill', 35, parent=I.root); ws.location = (60, -35.6, z + 8.6); I.extra.append(ws)
    # quayside clutter and market
    for x, y in [(-5, 62), (-6.4, 60.5), (6, 61), (5, 58)]: zz = I.z(x, y); m.at(x, y, zz); m.lathe([(.5, 0), (.66, .8), (.5, 1.6), (0, 1.6)], 'wood', 10); m.pop()
    for x, y, c in [(-6, 26, 'port_lid'), (6, 27, 'roof_blue'), (6, 20, 'leaf')]:
        zz = I.z(x, y); m.box((x, y, zz + .5), (3, 1.8, 1), 'wood', .05); [m.tube([(x + a, y + b, zz), (x + a, y + b, zz + 2.7)], .07, 'wood_dark', 5) for a in (-1.5, 1.5) for b in (-1.1, 1.1)]
        for q in range(6): m.slab([(x - 1.8 + q * .6, y - 1.4, zz + 2.6), (x - 1.2 + q * .6, y - 1.4, zz + 2.6), (x - 1.2 + q * .6, y + 1.4, zz + 3.1), (x - 1.8 + q * .6, y + 1.4, zz + 3.1)], (0, 0, .07), c if q % 2 else 'white')
        for q in range(9): m.ball((x - 1.2 + (q % 5) * .55, y - .4 + (q // 5) * .7, zz + 1.12), .2, ['ember', 'leaf', 'gold'][q % 3] if c != 'leaf' else 'port_lid', 6, 5)
        I.solid(x, y, 1.9)
    I.keep += [(0, 36, 50)]; I.scatter(34, I.palm, 1.6, 6, .6, 5); I.keep.pop(); I.scatter(46, I.tree, 4, 30, .9, 6); I.scatter(40, I.bush, 2.2, 30, 1, 4, sol=0); I.scatter(16, I.stone(), .3, 20, 2, 5, sol=1.4)
    return I, I.build(tropic(I), (0, 30))

def ember():
    I = Island('ember', 300, math.radians(225), 95, None); G = [.4, 1.9, 3.1, 5.0]
    def h(x, y):
        d = coast(x, y, 98, .28, 4); z = shelf(d, .2, 3.2); r = math.hypot(x - 8, y - 6)
        if d > 0:
            z += 66 * math.exp(-(r / 36) ** 1.35) + 3 * fbm(x, y, 16, 6) * sm(6, 30, d)
            if r < 13: z = min(z, 40 + (r / 13) ** 2 * 8)
            a = math.atan2(y - 6, x - 8)
            for g in G: k = abs((a - g - .012 * r + math.pi) % (2 * math.pi) - math.pi) * r; z -= 2.0 * math.exp(-(k / 3.2) ** 2) * sm(12, 18, r)
        return z
    I.fill(h); q = I.d; I.path([(q.x * 88, q.y * 88, 1.5), (q.x * 70, q.y * 70, 3), (-62, -32, 6), (-58, -8, 10), (-46, 10, 14), (-34, 22, 17)], 4, 6); I.flat(-32, 25, 6.5, 17, 5); I.pier()
    def lava(x, y):
        r = math.hypot(x - 8, y - 6); a = math.atan2(y - 6, x - 8)
        return r < 11.5 or (12 < r < 74 and any(abs((a - g - .012 * r + math.pi) % (2 * math.pi) - math.pi) * r < 1.9 + .5 * math.sin(r * .4) for g in G)) 
    B1, B2, ASH = rgb('4a4347'), rgb('332e33'), rgb('6b5f5c')
    def col(x, y, z, nz):
        if z > .4 and lava(x, y) and not I.near_path(x, y, 5): return 'lava'
        if z < .15: return tuple(mix(a, b, cl(-z / 6)) for a, b in zip(rgb('5a5150'), rgb('3f5b5e')))
        if I.near_path(x, y, 2.4): return rgb('8a7a70')
        if z < 2.4: return rgb('6e6260')
        return tuple(mix(a, b, cl(.5 + fbm(x, y, 11, 3))) for a, b in zip(B1, B2)) if nz < .9 or z > 14 else ASH
    I.scatter(30, I.dead, 2.2, 22, .8, 5); I.scatter(46, I.stone('rock_dark', .8, 3), .2, 34, 2, 5, sol=1.6); I.scatter(9, I.palm, 1.7, 4, .5, 6)
    m = I.m   # obsidian ring around the forge altar
    for i in range(7): a = math.radians(-35 + i * 38); x, y = -32 + 6 * math.cos(a), 25 + 6 * math.sin(a); m.hull([(x + dx, y + dy, 16) for dx in (-.8, .8) for dy in (-.6, .6)] + [(x, y, 16 + I.rnd.uniform(3.5, 6.5))], 'rock_dark'); I.solid(x, y, .9)
    empty('smoke', (8, 6, 42), I.root); return I, I.build(col, (-32, 25))

def calavera():
    I = Island('calavera', 300, math.radians(-45), 95, None); q = I.d; c = Vector((-16, 16))
    def h(x, y):
        d = coast(x, y, 94, .3, 7); z = shelf(d, .15, 2.8)
        if d > 0: z += 13 * math.exp(-(((x + 34) / 30) ** 2 + ((y - 34) / 30) ** 2)) + max(0, fbm(x, y, 26, 8)) * 4 * sm(12, 40, d)
        return z
    I.fill(h); I.flat(c.x, c.y, 18, 4.2, 10); I.path([(q.x * 88, q.y * 88, 1.5), (q.x * 60, q.y * 60, 2.7), (6, -6, 3.6), (-7, 7, 4.2), (-20, 20, 4.2)], 4.5, 8); I.pier()
    # the skull: union of blobs, voxel-remeshed, carved, decimated
    def blob(cs, op=None):
        b = MB()
        for f, a in cs: getattr(b, f)(*a)
        return b.build('tmp', 60)
    pos = blob([('ball', ((0, 0, 19), (14.5, 16.5, 13.5), 'bone', 24, 16)), ('ball', ((0, 8.5, 16.5), (12.4, 9, 8), 'bone', 20, 12)), ('box', ((0, 11, 9.2), (14.5, 11, 9), 'bone', 2.6, 1.15)), ('ball', ((-9.6, 10.5, 12), (4.2, 5, 3.4), 'bone', 14, 10)), ('ball', ((9.6, 10.5, 12), (4.2, 5, 3.4), 'bone', 14, 10)), ('ball', ((0, 14.5, 21), (11, 3.6, 3.0), 'bone', 18, 10)), ('box', ((0, -3, 6), (20, 14, 13), 'bone', 4))])
    neg = blob([('ball', ((-5.6, 17.8, 16.4), (4.3, 6.4, 3.8), 'bone', 14, 10)), ('ball', ((5.6, 17.8, 16.4), (4.3, 6.4, 3.8), 'bone', 14, 10)), ('hull', ([(-1.9, 13, 9.8), (1.9, 13, 9.8), (0, 13, 14), (-1.9, 22, 9.8), (1.9, 22, 9.8), (0, 22, 14)], 'bone')), ('box', ((0, 9, 2.9), (10.5, 24, 6.4), 'bone', 1.2)), ('ball', ((0, 0, 3), (8.5, 8.5, 7), 'bone', 14, 10))])
    for o, vs in ((pos, .7), (neg, .5)): a = o.modifiers.new('r', 'REMESH'); a.mode = 'VOXEL'; a.voxel_size = vs
    b = pos.modifiers.new('b', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = neg; b.solver = 'MANIFOLD' if 'MANIFOLD' in b.bl_rna.properties['solver'].enum_items else 'EXACT'; e = pos.modifiers.new('d', 'DECIMATE'); e.ratio = .12
    bpy.context.view_layer.update(); ev = pos.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh(); m = I.m; m.at(c.x, c.y, 4.2 - 1.0, rz=math.radians(-135))
    print('skull polys', len(me.polygons), 'pos', len(pos.data.polygons), 'neg', len(neg.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)); assert len(me.polygons) > 300, 'skull vanished'
    for p in me.polygons: m.face([me.vertices[i].co.copy() for i in p.vertices], 'bone')
    ev.to_mesh_clear(); [bpy.data.objects.remove(o) for o in (pos, neg)]
    for i in range(6): x = (i - 2.5) * 1.75; m.box((x, 16.2, 5.6), (1.45, 1.6, 2.6 - .25 * abs(i - 2.5)), 'white', .25)
    for sx in (-1, 1): m.ball((sx * 5.6, 14.6, 16.4), 1.15, 'ember', 8, 6); m.tube([(sx * 6.6, 19, .6), (sx * 6.6, 19, 4.6)], .16, 'wood_dark', 6); m.ball((sx * 6.6, 19, 4.9), .5, 'ember', 7, 5)
    m.pop(); R = math.radians(-135)
    for k in range(9):
        for sx in (-1, 1): lx, ly = sx * 7.6, 15 - k * 2.6; I.solid(c.x + lx * math.cos(R) - ly * math.sin(R), c.y + lx * math.sin(R) + ly * math.cos(R), 1.9)
    I.keep.append((c.x, c.y, 20)); I.scatter(30, I.palm, 1.6, 12, .6, 5); I.scatter(26, I.bush, 2, 14, 1, 4, sol=0); I.scatter(20, I.stone(), .2, 14, 2, 5, sol=1.4)
    x, y = 40, 34; z = I.z(x, y); m.tube([(x, y, z - 1), (x, y, z + 7)], .22, 'wood_dark', 6); m.tube([(x, y, z + 6.6), (x + 2.6, y, z + 6.6)], .16, 'wood_dark', 6); m.tube([(x + 2.3, y, z + 6.5), (x + 2.3, y, z + 4.6)], .05, 'rope', 5)
    return I, I.build(tropic(I, g=rgb('a3b552'), g2=rgb('7d9a45')), (c.x + 3 * math.sin(R), c.y - 3 * math.cos(R)))

def zephyr():
    I = Island('zephyr', 320, 0, 112, None)
    def h(x, y):
        r = math.hypot(x, y); a = math.atan2(y, x); ring = 17 + 5 * fbm(math.cos(a) * 40, math.sin(a) * 40, 40, 9) - abs(r - 88 - 7 * fbm(math.cos(a) * 60, math.sin(a) * 60, 60, 4)); gap = abs((a - 2.6 + math.pi) % (2 * math.pi) - math.pi) * r
        ring = min(ring, gap - 14); isl = 25 + 6 * fbm(x, y, 40, 3) - r; d = max(ring, isl); z = shelf(d, .17, 2.8)
        if d < 0 and r < 88: z = max(z, -5.5)
        if d > 4: z += max(0, fbm(x, y, 18, 6)) * 3
        return z
    I.fill(h); I.path([(108, 0, 1.4), (88, 0, 2.6), (72, 3, 1.3), (48, 6, 1.0), (24, 3, 2.6), (4, 0, 4.4)], 3.4, 6); I.flat(0, 0, 8.5, 5.25, 6); I.pier(); m = I.m
    # the Horn of Zephyrs: a great spiral shell on a dais
    m.lathe([(7.4, 3.6), (7.2, 4.9), (6.4, 5.0), (6.4, 5.3), (0, 5.3)], 'stone', 16); m.at(-3.2, 0, 5.2); pts, rs = [], []
    for i in range(46): t = i / 45; a = t * 5.2 * math.pi; R = .3 + 3.4 * t ** 1.5; pts.append((R * math.cos(a) * .55 - 1, 1.6 * (1 - t) - 1.0, 4.4 + R * math.sin(a) * 1.0)); rs.append(.16 + 1.5 * t ** 1.7)
    m.tube(pts, rs, 'plaster_pink', 9, False); d = Vector(pts[-1]) - Vector(pts[-2]); m.tube([pts[-1], Vector(pts[-1]) + d.normalized() * 1.1], [rs[-1], rs[-1] * 1.35], 'gold', 10, False); m.tube([(-1, .2, 0), (-1, .2, 3)], [1.1, .5], 'stone', 8); m.pop(); I.solid(-4.4, 0, 2.2)
    for i in range(6):
        a = math.pi / 6 + i * math.pi / 3; x, y = 12.5 * math.cos(a), 12.5 * math.sin(a); z = I.z(x, y); m.lathe([(0, 0)], 'gold') if False else None; m.tube([(x, y, z - .5), (x, y, z + 6.5)], [.75, .55], 'stone', 8); m.box((x, y, z + 6.7), (1.7, 1.7, .5), 'stone', .1); I.solid(x, y, .9)
        b = a + math.pi / 3; m.tube([(x, y, z + 6.9), (x * .5 + 12.5 * math.cos(b) * .5, y * .5 + 12.5 * math.sin(b) * .5, z + 6.2), (12.5 * math.cos(b), 12.5 * math.sin(b), z + 6.9)], .06, 'rope', 5, False)
        for t in (.25, .5, .75): px, py = mix(x, 12.5 * math.cos(b), t), mix(y, 12.5 * math.sin(b), t); m.tube([(px, py, z + 6.4), (px, py, z + 6.4 - 1.4 - t)], .09, 'gold', 6)
    for a in (.75, -.8, 3.6, 1.7):   # sea arches on the ring
        x, y = 88 * math.cos(a), 88 * math.sin(a); z = I.z(x, y); T = Vector((-math.sin(a), math.cos(a), 0)); m.tube([Vector((x, y, z - 2)) + T * (9 * math.cos(b)) + Vector((0, 0, 13 * math.sin(b))) for b in [math.pi * i / 9 for i in range(10)]], [3.4, 2.8, 2.3, 2.0, 1.9, 1.9, 2.1, 2.4, 2.9, 3.6], 'rock', 7); [I.solid(x + T.x * 9 * s, y + T.y * 9 * s, 3.4) for s in (-1, 1)]; I.keep.append((x, y, 12))
    I.scatter(58, I.palm, 1.5, 9, .6, 4.5); I.scatter(26, I.bush, 1.8, 9, 1, 4, sol=0); I.scatter(18, I.stone(), -.5, 6, 2, 5, sol=1.4)
    return I, I.build(tropic(I, sand=rgb('f6e6bd'), line=2.9), (3.4, 0, 5.3))

def frostfang():
    I = Island('frostfang', 320, -math.pi / 2, 100, None)
    def h(x, y):
        d = coast(x, y, 104, .3, 11); z = shelf(d, .3, 3)
        if d > 0:
            for px, py, H, w in ((-30, 30, 58, 24), (34, 40, 44, 22), (4, 62, 36, 20), (-62, -8, 22, 18), (64, -4, 26, 17)): z += H * math.exp(-(math.hypot(x - px, y - py) / w) ** 1.25)
            z += 4 * abs(fbm(x, y, 14, 7)) * sm(8, 30, d)
        return z
    I.fill(h); I.path([(0, -92, 1.5), (0, -70, 2.9), (0, -44, 4), (-4, -20, 6), (2, 2, 9), (2, 14, 10)], 5, 7); I.flat(2, 16, 9, 10, 6); I.pier(); m = I.m; S1, S2 = rgb('f2f7fd'), rgb('d4e4f3')
    def col(x, y, z, nz):
        if z < .15: return tuple(mix(a, b, cl(-z / 6)) for a, b in zip(rgb('b9d3dd'), rgb('5f93a6')))
        if I.near_path(x, y, 2.4): return rgb('c3cfdc')
        if nz < .62: return rgb('75809a')
        return tuple(mix(a, b, cl(.5 + fbm(x, y, 12, 4))) for a, b in zip(S1, S2)) if z > 1.4 else rgb('bcc7cf')
    for i in range(7):   # whale-rib arcade over the trail
        y = -62 + i * 8.5; z = I.z(0, y); R = 5.2 + 1.2 * math.sin(i / 6 * math.pi)
        for sx in (-1, 1): m.tube([(sx * R * math.sin(t) * 1.0, y, z - .8 + R * 1.25 * (1 - math.cos(t))) for t in [math.pi * (.42 + .52 * j / 7) for j in range(8)]], [.55, .52, .48, .43, .37, .3, .2, .08], 'bone', 7); I.solid(sx * R, y, .7)
    def spire(x, y, z):
        for k in range(4): a = I.rnd.uniform(0, 6.28); H = I.rnd.uniform(3, 10) * (1 if k else 1.4); r = H * .15; o = (x + math.cos(a) * r * 1.6 * (k > 0), y + math.sin(a) * r * 1.6 * (k > 0)); t = Vector((math.cos(a), math.sin(a), 0)) * H * .22 * (k > 0); m.hull([(o[0] + r * math.cos(b), o[1] + r * math.sin(b), z - 1) for b in [i * math.pi / 3 for i in range(6)]] + [(o[0] + t.x * .7 + r * .8 * math.cos(b), o[1] + t.y * .7 + r * .8 * math.sin(b), z + H * .72) for b in [i * math.pi / 3 for i in range(6)]] + [(o[0] + t.x, o[1] + t.y, z + H)], 'ice')
    for a in (.2, 1.1, 2.0, 2.9): x, y = 2 + 11 * math.cos(a), 16 + 9 * math.sin(a); spire(x, y, I.z(x, y)); I.solid(x, y, 2)
    I.scatter(16, spire, .3, 40, 1.4, 8, sol=2, gap=12); I.scatter(48, I.pine, 2.4, 26, .9, 6); I.scatter(16, I.stone('snow', 1, 2.6), 1, 26, 2, 5, sol=1.4)
    for i in range(16):   # floes frozen into the shallows
        a = I.rnd.uniform(0, 6.28); r = 104 + I.rnd.uniform(4, 16); x, y = r * math.cos(a), r * math.sin(a)
        if abs(x) < 24 and y < 0: continue
        if -5 < I.z(x, y) < .1: R = I.rnd.uniform(3, 6); m.slab([(x + R * I.rnd.uniform(.75, 1.1) * math.cos(b), y + R * I.rnd.uniform(.75, 1.1) * math.sin(b), -.7) for b in [k * math.pi / 3.5 for k in range(7)]], (0, 0, 1.25), 'snow')
    return I, I.build(col, (2, 17))

def kraken():
    I = Island('kraken', 320, math.pi, 108, None)
    def h(x, y):
        d = coast(x, y, 106, .24, 13); bay = 44 + 4 * fbm(x, y, 30, 5) - math.hypot(x + 18, y - 58); d = min(d, -bay * .8 + 6 if bay > -8 else d); z = shelf(d, .2, 3)
        if d > 0: z += 27 * math.exp(-(((x - 46) / 30) ** 2 + ((y - 4) / 44) ** 2)) + 14 * math.exp(-(((x - 4) / 34) ** 2 + ((y + 46) / 20) ** 2)) + 4 * abs(fbm(x, y, 16, 3)) * sm(6, 26, d)
        return z
    I.fill(h); I.path([(-98, 0, 1.5), (-78, -2, 3), (-48, -12, 4), (-16, -14, 6), (6, -8, 7.5), (14, 2, 8)], 4.5, 7); I.flat(16, 4, 8, 8, 6); I.pier(); m = I.m; G1, G2 = rgb('4d5a6b'), rgb('3a4256')
    def col(x, y, z, nz):
        if z < .15: return tuple(mix(a, b, cl(-z / 6)) for a, b in zip(rgb('6b6a7a'), rgb('27454f')))
        if I.near_path(x, y, 2.4): return rgb('8d8798')
        if z < 2.5: return rgb('8a8494')
        return rgb('343446') if nz < .74 else tuple(mix(a, b, cl(.5 + fbm(x, y, 12, 4))) for a, b in zip(G1, G2))
    def shroom(x, y, z, k=None):
        H = k or I.rnd.uniform(1.4, 5.5); R = H * .55; m.tube([(x, y, z - .4), (x + H * .08, y, z + H * .6), (x, y, z + H)], [H * .12, H * .085, H * .1], 'bone', 7, False); m.at(x, y, z + H * .92); m.lathe([(R * .2, .02), (R, 0), (R * .92, R * .3), (R * .55, R * .62), (0, R * .74)], 'mushroom', 11)
        for i in range(6): a = i * 1.05 + H; m.ball((R * .66 * math.cos(a), R * .66 * math.sin(a), R * .5), R * .11, 'glow', 6, 4)
        m.lathe([(R * .18, -.05), (R * .8, .01)], 'glow', 11); m.pop()
    def giant(x, y, z0, H, a0, curl=1):
        p = []; a = a0; v = Vector((x, y, z0)); lean = .1
        for i in range(15): p.append(v.copy()); lean += (.012 + .034 * i * curl) ; v += Vector((math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean))) * H / 11
        rs = [H * .12 * (1 - i / 15) ** .8 + .12 for i in range(15)]; m.tube(p, rs, 'tentacle', 10)
        for i in range(1, 14):
            d = (p[min(14, i + 1)] - p[i - 1]).normalized(); n = d.cross(Vector((-math.sin(a), math.cos(a), 0))).normalized()
            for s in (-1, 1): c = p[i] - n * rs[i] * -.88 + Vector((-math.sin(a), math.cos(a), 0)) * s * rs[i] * .4; m.ball(c, rs[i] * .28, 'sucker', 7, 5)
    for x, y, H, a in ((-18, 58, 22, 3.6), (-34, 66, 15, .4), (-4, 74, 17, 4.4), (-30, 42, 12, 5.4)): giant(x, y, -5, H, a)
    for x, y, H, a in ((28, 14, 15, 3.6), (24, -9, 13, 2.2)): giant(x, y, I.z(x, y) - 1, H, a); I.solid(x, y, 2)
    # wreck of an old brig on the bay shore
    m.at(-58, 32, I.z(-58, 32) + .8, rz=.9, ry=.42); m.tube([(0, -13, .3), (0, 0, -.2), (0, 11, .5), (0, 15, 3.4)], .38, 'wood_dark', 6)
    for i in range(13):
        y = -12 + i * 2; w = 3.7 * (1 - (abs(y + 1) / 15) ** 2.4) + .25; br = I.rnd.uniform(.6, 1)
        for sx in (-1, 1): pts = [(sx * w * math.sin(t), y, 4.4 * (1 - math.cos(t)) - .1) for t in [math.pi / 2 * j / 5 * (br if sx > 0 else 1) for j in range(6)]]; m.tube(pts, [.24, .23, .21, .19, .17, .12], 'wood', 6)
    for zz, k in ((.35, .4), (1.2, .74), (2.2, .93), (3.3, 1)):
        rows = [[(-(3.7 * (1 - (abs(y + 1) / 15) ** 2.4) + .3) * k - .05, y, zz + e) for e in (0, .7)] for y in [-12 + 24 * i / 12 for i in range(13)]]; m.grid(rows, 'wood_dark')
    m.tube([(0, 1, 0), (.6, 1, 9)], [.4, .28], 'wood', 8); m.tube([(-3.4, 1, 7), (4, 1.2, 6.2)], .16, 'wood_dark', 6); m.pop(); I.solid(-58, 32, 5); I.keep.append((-58, 32, 12))
    I.scatter(44, shroom, 2, 28, .9, 5, sol=.8); I.scatter(24, I.dead, 2, 24, .9, 5); I.scatter(26, I.stone('rock_dark', .8, 3), .2, 28, 2, 5, sol=1.5)
    for sx in (-1, 1): shroom(12, 3 + sx * 9, I.z(12, 3 + sx * 9), 7); I.solid(12, 3 + sx * 9, 1.2)
    empty('kraken_bell', (18, 4, 8), I.root); return I, I.build(col, (16, 4))

def sable():
    I = Island('sable', 300, -math.pi / 2, 96, None)
    def h(x, y):
        d = coast(x, y, 98, .26, 17); z = shelf(d, .17, 3)
        if d > 0: z += 11.5 * sm(52, 40, max(abs(x), abs(y - 12)) + 4 * fbm(x, y, 18, 2)) + 2.6 * abs(fbm(x, y, 20, 5)) * sm(8, 26, d) * sm(38, 56, max(abs(x), abs(y - 12)))
        return z
    I.fill(h); I.flat(0, 12, 34, 14, 7); I.path([(0, -88, 1.5), (0, -68, 3), (0, -52, 5.4), (0, -34, 11), (0, -20, 14), (0, 12, 14)], 4.5, 6); I.pier(); m = I.m
    def wall(x0, y0, x1, y1, H=6.5, broken=()):
        a, b = Vector((x0, y0)), Vector((x1, y1)); L = (b - a).length; n = max(1, round(L / 2.6)); rz = math.atan2(y1 - y0, x1 - x0); d = (b - a) / n
        for i in range(n):
            c = a + d * (i + .5); hh = H * (I.rnd.uniform(.35, .7) if i in broken else 1); m.at(c.x, c.y, 13.2, rz=rz); m.box((0, 0, hh / 2), (L / n + .02, 2.4, hh), 'stone', .04)
            if i not in broken: m.box((0, -.8, hh + .5), (L / n * .56, .8, 1.1), 'stone', .06)
            m.pop(); I.solid(c.x, c.y, 1.7)
    def tower(x, y, R=5, H=11):
        m.at(x, y, 12.6); m.lathe([(R * 1.12, -3), (R, 1), (R * .94, H - 1), (R * 1.12, H), (R * 1.12, H + .8), (0, H + .8)], 'stone', 14)
        for i in range(9): a = i * 2 * math.pi / 9; m.at(R * math.cos(a), R * math.sin(a), H + 1.3, rz=a); m.box((0, 0, 0), (.8, 1.7, 1.3), 'stone', .08); m.pop()
        m.tube([(0, 0, H), (0, 0, H + 8)], .16, 'wood_dark', 6); m.slab([(0, 0, H + 7.8), (0, 4.4, H + 7.2), (0, 3.4, H + 6.3), (0, 4.4, H + 5.2), (0, 0, H + 5)], (.06, 0, 0), 'black'); m.box((0, 0, H * .55), (R * 1.9, .7, 1.6), 'black'); m.pop(); I.solid(x, y, R * 1.15)
    X, Y0, Y1 = 28, -14, 40; wall(-X, Y0, -6, Y0); wall(6, Y0, X, Y0); wall(-X, Y0, -X, Y1, broken=(8, 9, 10)); wall(X, Y1, X, Y0, broken=(4,)); wall(X, Y1, -X, Y1, broken=(12, 13))
    for x, y in ((-X, Y0), (X, Y0), (-X, Y1), (X, Y1)): tower(x, y)
    for sx in (-1, 1): m.box((sx * 6, Y0, 17.4), (2.6, 3.4, 9), 'stone', .12); I.solid(sx * 6, Y0, 1.8)
    m.box((0, Y0, 21.4), (14.4, 3.2, 1.6), 'stone', .12); m.ball((0, Y0 - 1.7, 21.5), (.9, .4, 1), 'bone', 10, 7)
    m.at(-15, 28, 13.9); m.box((0, 0, 2.6), (12, 9, 5.6), 'stone', .1); m.box((0, 0, 5.7), (13, 10, .7), 'wood_dark', .08); m.box((0, -4.6, 1.5), (1.8, .3, 3), 'wood_dark'); m.pop(); I.solid(-15, 28, 6.4); I.solid(-11, 27, 5)
    for i in range(16):   # powder magazine
        x, y = 14 + (i % 4) * 1.5, 26 + (i // 4) * 1.5; m.at(x, y, 14); m.lathe([(.5, 0), (.66, .8), (.5, 1.6), (0, 1.6)], 'port_lid' if i % 3 == 0 else 'wood', 9); m.pop()
    I.solid(16.2, 28.2, 3.4)
    for x in (-20, -12, 12, 20):
        m.at(x, Y0 + 3.4, 14.7, rz=-math.pi / 2); m.push(Matrix.Rotation(math.pi / 2, 4, 'Y')); m.lathe([(0, -1.4), (.32, -1.2), (.34, -.4), (.24, .8), (.2, 1.9), (.27, 2.05), (.1, 2.05)], 'iron', 10); m.pop(); m.box((-.4, 0, -.4), (1.8, .8, .5), 'wood', .06); m.pop(); I.solid(x, Y0 + 3.4, 1.3)
    m.box((0, 20, 14.2), (5, 5, .8), 'stone', .1); I.keep.append((0, 12, 42)); I.scatter(26, I.palm, 1.6, 6, .6, 5); I.scatter(30, I.bush, 2, 12, 1, 4, sol=0); I.scatter(26, I.stone('rock', .8, 2.8), .2, 12, 2, 5, sol=1.4)
    return I, I.build(tropic(I, sand=rgb('dcbf8c'), g=rgb('b5ac5e'), g2=rgb('8f9a50'), rock=rgb('a08a6e')), (0, 20, 14.6))

# --------------------------------------------------------------------------- the refitting ports: small, busy, and easy to tell apart from the sea
def lines(y, L, B):
    """half beam along a hull; y runs from -L/2 (stern) to L/2 (bow)"""
    t = y / (L / 2); return B / 2 * (1 - max(0., t) ** 2.6) * (1 - .32 * max(0., -t) ** 3)
def frame(y, L, B, D, k=7):
    w = lines(y, L, B) + .04; top = D + .9 * abs(y / (L / 2)) ** 2.2; out = []
    for j in range(-k, k + 1): a = abs(j) / k * math.pi / 2; out.append(((1 if j > 0 else -1) * w * math.sin(a) ** .8 if j else 0, y, top * (1 - math.cos(a)) ** .9))
    return out
def logs(m, x, y, z, rz, L=8, rows=3, r=.42):
    m.at(x, y, z, rz=rz); [m.tube([(-L / 2 + (i * 7 + k * 3) % 5 * .12, (i - (rows - k - 1) / 2) * r * 2, r + k * r * 1.72), (L / 2 - (i * 3 + k) % 4 * .15, (i - (rows - k - 1) / 2) * r * 2, r + k * r * 1.72)], r, 'wood_light' if (i + k) % 2 else 'wood', 8) for k in range(rows) for i in range(rows - k)]; m.pop()
def planks(m, x, y, z, rz, n=5):
    m.at(x, y, z, rz=rz); [m.box((0, (i % 3 - 1) * .74, .16 + (i // 3) * .24), (6.4 - (i * 5 % 3) * .3, .66, .2), 'wood_light' if i % 2 else 'deck', .02) for i in range(n * 3)]; m.pop()
def shotpile(m, x, y, z, n=4, r=.26):
    for k in range(n):
        for i in range(n - k):
            for j in range(n - k): m.ball((x + (i - (n - k - 1) / 2) * r * 2, y + (j - (n - k - 1) / 2) * r * 2, z + r + k * r * 1.42), r, 'iron', 7, 5)
def gunbarrel(m, x, y, z, rz, L=3.2):
    m.at(x, y, z, rz=rz); m.push(Matrix.Rotation(math.pi / 2, 4, 'Y')); m.lathe([(0, -L * .42), (.34, -L * .38), (.36, -L * .1), (.26, L * .28), (.21, L * .5), (.29, L * .55), (.1, L * .55)], 'iron', 10); m.pop(); m.pop()
def crane(I, x, y, rz, load=None, H=11):
    """sheerlegs leaning out over the water, with something on the hook"""
    m = I.m; z = I.z(x, y); m.at(x, y, z, rz=rz); tip = (5.2, 0, H)
    for q in (-1, 1): m.tube([(0, q * 2.6, -.5), tip], [.32, .2], 'wood_dark', 8)
    m.tube([(1.9, -1.72, H * .36), (1.9, 1.72, H * .36)], .14, 'wood', 6); m.tube([tip, (-6.5, 0, .3)], .06, 'rope', 5, False); m.lathe([(1.0, 0), (.75, .2), (.62, .9), (.8, 1.2), (0, 1.2)], 'wood', 10) if False else None
    m.ball((tip[0], 0, H - .3), .34, 'iron', 8, 6); m.tube([(tip[0], 0, H - .4), (tip[0], 0, 4.6)], .06, 'rope', 5, False)
    if load: load(m, tip[0], 0, 4.4)
    m.pop(); c, s = math.cos(rz), math.sin(rz); [I.solid(x - q * 2.6 * s, y + q * 2.6 * c, .6) for q in (-1, 1)]
def capstan(I, x, y):
    m = I.m; z = I.z(x, y); m.at(x, y, z); m.lathe([(1.0, -.2), (1.0, .25), (.55, .4), (.5, 1.1), (.8, 1.25), (.8, 1.5), (0, 1.5)], 'wood_dark', 12); [m.tube([(0, 0, 1.36), (2.0 * math.cos(a), 2.0 * math.sin(a), 1.4)], .08, 'wood_light', 5) for a in (.3, 1.35, 2.4, 3.44, 4.5, 5.5)]; m.pop(); I.solid(x, y, 1.6)
def shed(I, x, y, rz, w=9, d=15, h=5.4, roof='roof_blue', boat=True):
    """the shipwright's shed: every port has one, blue roofed, with a boat in frame inside"""
    m = I.m; z = min(I.z(x + a, y + b) for a in (-4, 0, 4) for b in (-5, 0, 5)); m.at(x, y, z, rz=rz); m.box((0, 0, -.2), (w + .8, d + .8, .9), 'stone', .08)
    for q in (-1, 1): [m.box((q * w / 2, -d / 2 + .3 + i * (d - .6) / 3, h / 2), (.42, .42, h), 'wood_dark', .04) for i in range(4)]; m.box((q * w / 2, 0, h), (.4, d, .4), 'wood_dark')
    for i in range(4): yy = -d / 2 + .3 + i * (d - .6) / 3; m.box((0, yy, h), (w, .3, .36), 'wood_dark'); m.box((0, yy, h + w * .2), (.26, .26, w * .4), 'wood')
    for q in (-1, 1):
        for i in range(6): a, b = i / 6, (i + 1) / 6; m.slab([(q * (w / 2 + 1) * (1 - a), -d / 2 - .8, h - .5 + (w * .42 + .5) * a + .12), (q * (w / 2 + 1) * (1 - b), -d / 2 - .8, h - .5 + (w * .42 + .5) * b + .12), (q * (w / 2 + 1) * (1 - b), -d / 2 - .8, h - .5 + (w * .42 + .5) * b + .3), (q * (w / 2 + 1) * (1 - a), -d / 2 - .8, h - .5 + (w * .42 + .5) * a + .36)], (0, d + 1.6, 0), roof)
    m.box((-w / 2 + .1, 0, h * .42), (.16, d - 1, h * .8), 'wood', .02)
    if boat:   # a longboat still in frame
        m.push(Matrix.Translation((.4, 0, .75))); m.tube([(0, -5, .1), (0, 4.6, .1), (0, 5.4, 1.7)], .16, 'wood_dark', 6)
        for i in range(12): yy = -4.6 + i * .82; f = frame(yy, 10.4, 2.9, 1.5, 5); m.tube(f, .09, 'wood_light', 5)
        for t in (2, 3, 4, 6, 7, 8): m.tube([Vector(frame(-4.6 + i * .82, 10.5, 3.0, 1.5, 5)[t]) for i in range(8)], .11, 'wood', 5)
        m.pop()
    m.box((w * .3, d * .3, .85), (1.4, 3.2, .16), 'wood_light', .02); [m.box((w * .3 + a, d * .3 + b, .4), (.14, .14, .9), 'wood_dark') for a in (-.5, .5) for b in (-1.3, 1.3)]
    m.pop(); c, s = math.cos(rz), math.sin(rz); [I.solid(x - t * s, y + t * c, w * .5) for t in (-d * .32, 0, d * .32)]
def sign(I, x, y, rz):
    """the refitting mark: a tall staff with a blue swallowtail and a gilt anchor on a board, the same at every port"""
    m = I.m; z = I.z(x, y); m.at(x, y, z, rz=rz); m.tube([(0, 0, -.5), (0, 0, 15)], [.26, .14], 'white', 8); m.ball((0, 0, 15.2), .34, 'gold', 8, 6); m.slab([(0, 0, 14.6), (6.4, 0, 14.0), (4.8, 0, 12.9), (6.4, 0, 11.6), (0, 0, 11.6)], (0, .07, 0), 'roof_blue')
    m.slab([(0, -.05, 13.55), (4.9, -.05, 13.3), (4.9, -.05, 12.7), (0, -.05, 12.7)], (0, .17, 0), 'white')
    m.box((1.7, 0, 4.6), (2.9, .22, 2.9), 'wood_dark', .08); m.tube([(0, 0, 6.3), (3.2, 0, 6.3)], .11, 'wood_dark', 6)
    for q in (-1, 1):
        o = .2 * q; m.tube([(1.7, o, 5.5), (1.7, o, 3.6)], .13, 'gold', 7); m.tube([(1.15, o, 5.2), (2.25, o, 5.2)], .1, 'gold', 6); m.tube([(1.7 + .95 * math.cos(a), o, 4.45 + .95 * math.sin(a)) for a in [math.pi * (1.06 + .88 * i / 8) for i in range(9)]], .13, 'gold', 6); m.lathe([(0, 0)], 'gold') if False else None; m.ball((1.7, o, 5.72), .22, 'gold', 8, 6)
    m.pop(); I.solid(x, y, .5)
def fire(I, x, y, R=.9):
    m = I.m; z = I.z(x, y); [m.rock((x + R * 1.2 * math.cos(a), y + R * 1.2 * math.sin(a), z + .1), .32, 'rock_dark', a) for a in [i * 1.05 for i in range(6)]]; m.ball((x, y, z + .25), (R * .8, R * .8, .3), 'ember', 8, 5)
    for a in (.5, 2.6, 4.7): m.tube([(x + 1.5 * math.cos(a), y + 1.5 * math.sin(a), z - .2), (x, y, z + 3)], .08, 'iron', 5)
    m.at(x, y, z + 1.0); m.lathe([(.2, 0), (R * .85, .25), (R, .8), (R * .92, 1.15), (R * .8, 1.05), (0, 1.0)], 'iron', 12); m.pop(); I.solid(x, y, 1.5)
def spot(I, x, y): return (x, y, I.z(x, y))

def careen():
    """a brig hauled over on the sand, half her bottom already bright with new copper"""
    I = Island('careen', 200, 0, 58, None)
    def h(x, y):
        d = coast(x, y, 58, .16, 21, 1, 1.12); z = shelf(d, .13, 2.3)
        if d > 0: z += 9 * math.exp(-(((x + 26) / 15) ** 2 + ((y - 22) / 13) ** 2)) + max(0, fbm(x, y, 20, 4)) * 1.6 * sm(8, 26, d)
        return z
    I.fill(h); I.flat(4, 0, 22, 2.3, 9); I.flat(-4, -40, 17, 1.5, 7); I.path([(52, 0, 1.4), (30, 0, 2.2), (8, 0, 2.3), (-10, -4, 2.4), (-26, -8, 2.6)], 4.5, 6); I.pier(34, 5.4); m = I.m
    L, B, D = 27, 8, 5.2; n = 18; st = lambda i: -L / 2 + L * i / n
    m.at(-4, -47, 1.9, rz=math.pi / 2 + .12, ry=1.02)
    m.grid([frame(st(i), L, B, D) for i in range(n + 1)], lambda i, j: ('copper' if i > 7 or (i > 5 and j < 5) else 'black') if 2 < j < 11 else 'white' if j in (1, 12) else 'wood_dark' if j in (0, 13) else 'wood')
    m.face(frame(-L / 2, L, B, D), 'wood_dark'); dk = [(lines(st(i), L, B) * .985, st(i)) for i in range(n + 1)]; m.grid([[(-w, y, D * .84), (w, y, D * .84)] for w, y in dk], 'deck')
    for q in (-1, 1): m.tube([(q * (lines(st(i), L, B) + .05), st(i), D + .9 * abs(st(i) / (L / 2)) ** 2.2) for i in range(n + 1)], .17, 'wood_light', 6)
    m.tube([(0, -L / 2 - .1, .2), (0, L / 2 - .4, .2), (0, L / 2 + 1.4, D + 1.4)], .24, 'wood_dark', 6); m.box((0, -L / 2 - .5, 2.4), (.3, 1.0, 4.4), 'wood_dark', .05); m.tube([(0, L / 2, D + .9), (0, L / 2 + 6.5, D + 3.4)], [.28, .14], 'wood', 7)
    for y in (4.6, -4.4): m.tube([(0, y, 2), (0, y, 17.5)], [.42, .24], 'wood_light', 9); m.box((0, y, 11.2), (2.2, 1.6, .24), 'wood_dark', .05)
    for y in (0, -8): m.box((0, y, D * .84 + .2), (2.2, 2.6, .4), 'wood_dark', .05)
    M = m.stack[-1].copy(); m.pop(); heads = [M @ Vector((0, y, 15.5)) for y in (4.6, -4.4)]
    for (cx, cy), hd in zip(((-12, -17), (8, -15)), heads): capstan(I, cx, cy); m.tube([hd, (cx, cy, I.z(cx, cy) + .8)], .09, 'rope', 5, False)
    for i in range(7): x = -15 + i * 3.8; m.tube([(x, -57.4, I.z(x, -57.4) - .4), (x + .4, -50.0 + .06 * i, 4.5 + .5 * math.sin(i))], .17, 'wood', 6)   # shores holding her up
    m.box((-4, -53.6, 3.0), (15, 1.5, .14), 'wood_light', .02); [m.tube([(x, y, -.4), (x, y, 3.0)], .11, 'wood_dark', 5) for x in (-11, -6.4, -1.6, 3) for y in (-54.2, -53)]   # staging for the coppersmiths
    for i in range(6): I.solid(-15.5 + i * 4.6, -45.5, 3.6)
    for i in range(3): m.at(-22 + i * .1, -30 + i * 1.5, I.z(-22, -30) + .1, rz=.2); [m.box((0, 0, .07 + k * .1), (1.9, 1.2, .08), 'copper', .01) for k in range(5 - i)]; m.pop()   # copper sheets
    I.solid(-22, -28.6, 1.8); shed(I, 15, 19, math.pi / 2); crane(I, 47, 7.5, .35, lambda m, x, y, z: m.tube([(x - 1, y - 5, z), (x + 1, y + 5, z + .5)], [.34, .24], 'wood_light', 9)); sign(I, 46, -8, 0)
    logs(m, 30, -14, I.z(30, -14), .3, 9, 4); I.solid(28, -14.6, 2.2); I.solid(32, -13.4, 2.2); planks(m, 22, -20, I.z(22, -20), -.4); I.solid(22, -20, 2.4); logs(m, -8, 14, I.z(-8, 14), 1.4, 8); I.solid(-8, 14, 2.6)
    fire(I, -26, -22); fire(I, 6, -26, .7); I.hut(-22, 6, 2.2); I.hut(-32, -4, 1.2); I.house(32, 14, math.pi, 5.6, 6.5, 3.6, 'plaster', 'roof_blue')
    for x, y in [(38, 5), (39.6, 5.4), (38.7, 6.8), (-18, -20)]: m.at(x, y, I.z(x, y)); m.lathe([(.5, 0), (.66, .8), (.5, 1.6), (0, 1.6)], 'black' if x < 0 else 'wood', 10); m.pop(); I.solid(x, y, .7)
    I.keep += [(4, -4, 30), (-4, -44, 26)]; I.scatter(30, I.palm, 1.2, 9, .6, 4.5); I.scatter(26, I.bush, 1.8, 12, 1, 3, sol=0); I.scatter(10, I.stone(), -.6, 6, 2, 4, sol=1.4)
    empty('smoke_thin', (-26, -22, I.z(-26, -22) + 3), I.root); return I, I.build(tropic(I, line=1.9), spot(I, 6, 0))

def lantern():
    """a grey crag, the tallest light on the chart, and a foundry at its foot"""
    I = Island('lantern', 200, -math.pi / 2, 56, None)
    def h(x, y):
        d = coast(x, y, 57, .2, 33); z = shelf(d, .3, 3)
        if d > 0: z += 25 * math.exp(-(((x + 16) / 17) ** 2 + ((y - 22) / 15) ** 2) ** 1.5) + 11 * math.exp(-(((x - 30) / 13) ** 2 + ((y - 24) / 14) ** 2)) + 2.6 * abs(fbm(x, y, 13, 7)) * sm(6, 22, d)
        return z
    I.fill(h); I.flat(4, -20, 23, 3, 7); I.flat(-16, 22, 7, 25, 5); I.path([(0, -52, 1.5), (0, -36, 2.9), (-4, -18, 3), (-25, -8, 6), (-33, 10, 13), (-28, 26, 20), (-17, 25, 25)], 3.6, 5); I.pier(34, 5.4); m = I.m
    m.at(-16, 22, 24.5); R = lambda t: 5.0 - 2.1 * t; H = 27   # the light
    m.lathe([(6.2, -2.5), (6.2, .9), (5.4, 1.0)], 'stone', 16)
    for i in range(6): m.lathe([(R(i / 6), 1 + H * i / 6), (R((i + 1) / 6), 1 + H * (i + 1) / 6)], 'white' if i % 2 else 'roof_blue', 16)
    m.lathe([(2.9, H + 1), (4.1, H + 1.3), (4.1, H + 1.8), (2.4, H + 1.9)], 'stone', 16); m.lathe([(2.0, H + 1.9), (2.0, H + 5.4)], 'glass', 12); m.lathe([(2.9, H + 5.3), (2.1, H + 6.8), (.1, H + 8.4)], 'copper', 14); m.ball((0, 0, H + 8.7), .45, 'gold', 8, 6)
    for i in range(12): a = i * math.pi / 6; m.tube([(3.9 * math.cos(a), 3.9 * math.sin(a), H + 1.8), (3.9 * math.cos(a), 3.9 * math.sin(a), H + 2.9)], .06, 'iron', 5)
    m.tube([(3.9 * math.cos(i * math.pi / 8), 3.9 * math.sin(i * math.pi / 8), H + 2.9) for i in range(17)], .07, 'iron', 5, False); m.box((0, -5.2, 2.4), (1.5, .5, 3), 'wood_dark', .05); [m.box((0, -R(t) + .02, 1 + H * t), (.8, .3, 1.3), 'glass') for t in (.32, .62, .86)]; m.pop(); I.solid(-16, 22, 5.6)
    # the foundry: stone hall, two chimneys, a bright mouth
    fx, fy = 20, -14; z = min(I.z(fx + a, fy + b) for a in (-6, 6) for b in (-5, 5)); m.at(fx, fy, z, rz=math.pi); m.box((0, 0, 3), (15, 10.5, 7), 'stone', .12)
    for q in (-1, 1): m.slab([(-8, q * 6, 6.1), (8, q * 6, 6.1), (8, 0, 10.4), (-8, 0, 10.4)], (0, 0, .4), 'roof_blue'); m.slab([(q * 7.5, -5.25, 6.4), (q * 7.5, 5.25, 6.4), (q * 7.5, 0, 10.2)], (-q * .3, 0, 0), 'stone')
    m.box((-1.8, 5.35, 2.1), (4.2, .3, 4), 'wood_dark', .05); m.box((-1.8, 5.5, 1.7), (3.2, .22, 3), 'ember', .05); [m.box((x, 5.35, 3.2), (1.3, .25, 1.6), 'glass') for x in (3.2, 5.6)]
    for x, hh in ((-5, 15), (4.6, 12.5)): m.lathe([], 'stone') if False else None; m.box((x, -2.6, hh / 2), (2.1, 2.1, hh), 'stone', .1, .8); m.box((x, -2.6, hh + .1), (2.2, 2.2, .7), 'rock_dark', .06)
    m.pop(); I.solid(fx - 4, fy, 5.8); I.solid(fx + 4, fy, 5.8); empty('smoke_thin', (fx + 5, fy + 2.6, z + 17), I.root); empty('smoke_thin', (fx - 4.6, fy + 2.6, z + 14), I.root)
    for i in range(6): gunbarrel(m, 14 + i * 1.5, -33, I.z(14, -33) + .75, math.pi / 2, 3.4)   # guns waiting for ships
    for yy in (-34, -32): m.box((17.8, yy, I.z(17, yy) + .2), (9.6, .36, .4), 'wood', .04)
    [I.solid(14 + i * 3.6, -33, 2) for i in range(3)]
    for x, y, n in ((-11, -33, 5), (-15, -30, 4), (-8, -29, 3)): m.box((x, y, I.z(x, y) + .05), (n * .6, n * .6, .3), 'wood_dark', .03); shotpile(m, x, y, I.z(x, y) + .15, n); I.solid(x, y, n * .36)
    crane(I, 9, -43, -math.pi / 2 + .5, lambda m, x, y, z: gunbarrel(m, x, y, z - .5, 1.2, 3.4)); sign(I, -8, -42, 0); shed(I, -22, -17, .5, 8.5, 13, 5, 'roof')
    I.house(4, 4, 0, 6, 7, 4, 'stone', 'roof_blue'); I.house(33, 6, -.5, 5.4, 6.4, 3.8, 'plaster', 'roof'); C1, C2, G = rgb('8a8f98'), rgb('6b707c'), rgb('7c9a5a')
    def col(x, y, z, nz):
        if z < .15: return tuple(mix(a, b, cl(-z / 6)) for a, b in zip(rgb('8c9296'), rgb('4f6d75')))
        if I.near_path(x, y, 2): return rgb('b7ad9b')
        if nz < .8: return tuple(mix(a, b, cl(.5 + fbm(x, y, 7, 3))) for a, b in zip(C1, C2))
        return rgb('a9a59a') if z < 2.4 else tuple(mix(a, b, cl(.5 + fbm(x, y, 11, 4))) for a, b in zip(G, rgb('93a56b')))
    I.keep += [(4, -22, 24), (-16, 22, 9)]; I.scatter(34, I.pine2, 3, 24, 1.1, 4.5); I.scatter(28, I.bush, 2.6, 26, 1.2, 3, sol=0); I.scatter(26, I.stone('rock', .8, 2.8), -.4, 20, 2.4, 4, sol=1.4)
    return I, I.build(col, spot(I, 0, -22))

def heron():
    """sailmakers' town: houses on legs over the tideline, new canvas drying in every colour"""
    I = Island('heron', 200, math.pi, 56, None)
    def h(x, y):
        d = coast(x, y, 56, .3, 44); z = shelf(d, .1, 1.5)
        if d > 0: z += .8 * max(0, fbm(x, y, 12, 3)) * sm(4, 14, d) - 2.2 * math.exp(-((y - 26 - 7 * math.sin(x / 11)) / 3.2) ** 2) * sm(-60, 10, x)
        return z
    I.fill(h); I.flat(-14, 0, 17, 1.5, 7); I.path([(-51, 0, 1.65), (-30, 0, 1.6), (-10, 0, 1.6), (8, -3, 1.6), (24, 4, 1.7)], 4, 5); I.pier(34, 5.4); m = I.m
    def stilt(x, y, rz, w=6.4, d=7, up=3.2, wall='wood_light', roof='thatch'):
        z = max(I.z(x, y), -1.2); f = max(z, 0) + up; m.at(x, y, 0, rz=rz); c, s = math.cos(rz), math.sin(rz)
        for a in (-1, 0, 1):
            for b in (-1, 1): gx, gy = a * (w / 2 + .2), b * (d / 2 + .3); m.tube([(gx * 1.08, gy * 1.08, min(-.6, I.z(x + gx * c - gy * s, y + gx * s + gy * c)) - .8), (gx, gy, f + .1)], .2, 'wood_dark', 6)
        for i in range(9): m.box((-w / 2 - .7 + (i + .5) * (w + 1.4) / 9, .5, f), ((w + 1.4) / 9 - .05, d + 2.6, .2), 'wood' if i % 3 else 'wood_light')
        m.box((0, 0, f + 1.7), (w - .6, d - .8, 3.2), wall, .05); o = 1.0; rh = 3.3
        for q in (-1, 1): m.slab([(q * (w / 2 + o), -d / 2 - .8, f + 2.7), (0, -d / 2 - 1.3, f + 3.1 + rh), (0, d / 2 + 1.3, f + 3.1 + rh), (q * (w / 2 + o), d / 2 + .8, f + 2.7)], (0, 0, .42), roof)
        for q in (-1, 1): m.slab([(-w / 2 + .3, q * (d / 2 - .42), f + 3.2), (w / 2 - .3, q * (d / 2 - .42), f + 3.2), (0, q * (d / 2 - .42), f + 2.9 + rh)], (0, q * .06, 0), wall)
        m.box((0, d / 2 - .36, f + 1.35), (1.3, .12, 2.4), 'wood_dark', .02); [m.box((q * 1.9, d / 2 - .36, f + 1.8), (.9, .1, 1), 'glass') for q in (-1, 1)]; m.tube([(w * .28, -d * .2, f + 4), (w * .28, -d * .2, f + 7.4)], .3, 'iron', 7) if roof != 'thatch' else None
        for q in (-1, 1): m.tube([(q * .55, d / 2 + 1.7, f), (q * .55, d / 2 + 3.3, max(z, -.5) - .3)], .08, 'wood_dark', 5)
        for i in range(6): t = (i + .5) / 6; m.box((0, d / 2 + 1.7 + 1.6 * t, f + (max(z, -.5) - f) * t), (1.2, .14, .1), 'wood_light')
        m.ball((w / 2 + .3, d / 2 + 1.4, f + 2.3), .24, 'glass', 7, 5); m.tube([(w / 2 + .3, d / 2 + 1.4, f), (w / 2 + .3, d / 2 + 1.4, f + 2.1)], .07, 'wood_dark', 5); m.pop(); I.solid(x, y, max(w, d) * .52)
    for a in [(-22, 21, -1.9, 7, 8, 3.4, 'wood_light', 'thatch'), (-24, -20, -.9, 6.4, 7, 3, 'plaster_pink', 'roof'), (-4, 24, 3.0, 6, 7, 3.4, 'wood_light', 'thatch'), (-8, -24, .15, 7.4, 8, 3.8, 'wood', 'thatch'), (12, 17, 2.6, 6, 6.6, 2.8, 'plaster', 'roof_blue'), (32, 14, 2.2, 6.4, 7, 3.2, 'wood_light', 'thatch'), (34, -8, 1.4, 6.6, 7.6, 3, 'plaster', 'roof'), (-40, 24, -2.2, 5.6, 6, 3.6, 'wood', 'thatch'), (-38, -27, -.7, 5.6, 6.4, 3.6, 'wood_light', 'thatch'), (20, -36, .3, 6, 6.6, 3.4, 'plaster_pink', 'thatch'), (6, 41, 3.1, 5.8, 6.4, 3.6, 'wood', 'roof_blue')]: stilt(*a)
    def canvas(x0, y0, x1, y1, cs, H=6.6, D=4.4):   # sails hung out between spars
        z0, z1 = I.z(x0, y0), I.z(x1, y1); a, b = Vector((x0, y0, z0 + H)), Vector((x1, y1, z1 + H)); [m.tube([(p.x, p.y, z - .6), (p.x, p.y, p.z + .5)], .2, 'wood_dark', 7) for p, z in ((a, z0), (b, z1))]; I.solid(x0, y0, .5); I.solid(x1, y1, .5)
        sag = lambda t: a.lerp(b, t) - Vector((0, 0, 1.0 * math.sin(math.pi * t))); m.tube([sag(i / 10) for i in range(11)], .06, 'rope', 5, False); n = len(cs); side = Vector((-(y1 - y0), x1 - x0, 0)).normalized()
        for k, c in enumerate(cs):
            t0, t1 = (k + .08) / n, (k + .92) / n; m.grid([[sag(mix(t0, t1, j / 6)) - Vector((0, 0, D * i / 5)) + side * (.55 * math.sin(i * 1.1 + k) * i / 5 + .16 * math.sin(j * 1.9 + k)) for j in range(7)] for i in range(6)], c)
    canvas(-8, 9.5, 14, 9, ['port_lid', 'sail', 'roof_blue']); canvas(2, -12, 24, -13, ['sail', 'gold', 'sail']); canvas(14, 28, 28, 25, ['roof_blue', 'sail']); canvas(6, -28, 18, -26, ['port_lid', 'sail']); canvas(26, -22, 41, -20, ['teal', 'sail'])
    shed(I, 10, -20, math.pi / 2 + .05, 8, 13, 5, 'roof_blue') if False else shed(I, -28, -9, 0, 7, 11, 4.8); sign(I, -44, 8, 0); crane(I, -46, -7, math.pi - .4, lambda m, x, y, z: m.push(Matrix.Translation((x, y, z))) and (m.tube([(0, -2.4, 0), (0, 2.4, .2)], [.5, .5], 'sail', 9), [m.tube([(0, q, -.02), (0, q + .16, 0)], .54, 'rope', 9) for q in (-1.5, 0, 1.4)], m.pop()))
    def bird(x, y, z, a):   # the herons
        m.at(x, y, z, rz=a); [m.tube([(q * .12, 0, 0), (q * .12, .05, .75), (q * .1, 0, 1.25)], .035, 'iron', 4) for q in (-1, 1)]; m.ball((0, -.1, 1.5), (.26, .55, .27), 'white', 9, 6); m.tube([(0, .3, 1.6), (0, .52, 1.95), (0, .36, 2.3), (0, .5, 2.62)], [.13, .09, .075, .09], 'white', 6); m.ball((0, .56, 2.66), (.1, .16, .1), 'white', 7, 5); m.tube([(0, .66, 2.66), (0, 1.14, 2.58)], [.05, .01], 'gold', 5); m.slab([(-.16, -.5, 1.55), (.16, -.5, 1.55), (0, -1.05, 1.3)], (0, 0, .06), 'black'); m.pop()
    for i in range(16):
        for _ in range(60):
            a = I.rnd.uniform(0, 6.28); r = I.rnd.uniform(38, 66); x, y = r * math.cos(a), r * math.sin(a); z = I.z(x, y)
            if -.7 < z < .5 and not I.near_path(x, y, 5): bird(x, y, z, I.rnd.uniform(0, 6.28)); break
    for x, y in ((-47, 4.2), (-41, -4.4)): bird(x, y, max(I.z(x, y), 1.0), 2.4)
    def reeds(x, y, z):
        for _ in range(9): a, r, hh = I.rnd.uniform(0, 6.28), I.rnd.uniform(0, 1.3), I.rnd.uniform(1.4, 2.9); px, py = x + r * math.cos(a), y + r * math.sin(a); m.tube([(px, py, z - .3), (px + .12, py, z + hh * .6), (px + .35, py + .1, z + hh)], [.07, .05, .01], 'leaf' if _ % 3 else 'leaf_dark', 4, False); m.tube([(px + .1, py, z + hh * .72), (px + .2, py, z + hh * .92)], .1, 'coconut', 5) if _ % 4 == 0 else None
    M1, M2, MUD = rgb('8fae58'), rgb('6f9350'), rgb('8b7a58')
    def col(x, y, z, nz):
        if z < .1: return tuple(mix(a, b, cl(-z / 5)) for a, b in zip(rgb('8a8a62'), rgb('4e7a72')))
        if I.near_path(x, y, 1.9): return rgb('c2a878')
        return MUD if z < .55 else tuple(mix(a, b, cl(.5 + fbm(x, y, 9, 5))) for a, b in zip(M1, M2))
    I.keep += [(-14, 0, 16)]; I.scatter(84, reeds, -.7, 1.4, 1, 3.4, sol=0, gap=2.4); I.scatter(9, I.tree, 1.2, 4, 1, 5, gap=9); I.scatter(18, I.bush, .9, 4, 1, 3, sol=0)
    return I, I.build(col, spot(I, -14, 0))

ALL = dict(meridian=meridian, ember=ember, calavera=calavera, zephyr=zephyr, frostfang=frostfang, kraken=kraken, sable=sable, careen=careen, lantern=lantern, heron=heron)
def build_all(only=None, pv=None):
    path = os.path.join(DATA, 'islands.json'); metas = json.load(open(path)) if only and os.path.exists(path) else {}
    for k, fn in ALL.items():
        if only and k not in only: continue
        reset(); I, metas[k] = fn(); print(k, 'tris', sum(len(p.vertices) - 2 for o in tree_of(I.root) if o.type == 'MESH' for p in o.data.polygons), metas[k]['pier'], 'dock depth', round(I.z(metas[k]['dock'][0], -metas[k]['dock'][1]), 1))
        export(I.root, 'island_' + k); save_scene('island_' + k)
        if pv:
            d = I.d; s = I.size; preview(f'{pv}/i_{k}.png', (d.x * s * .85 + d.y * s * .25, d.y * s * .85 - d.x * s * .25, s * .36), (0, 0, 6), 42, (1100, 720), sun=(-60, -40, 62), water=0)
    write_json('islands.json', metas)
