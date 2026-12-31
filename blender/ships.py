"""Parametric wooden ships. One generator, four classes, plus the layout metadata the simulation reads."""
from lib import *

def clamp(x, a=0., b=1.): return max(a, min(b, x))
def lerp(a, b, t): return a + (b - a) * t

# L length, B beam, T draught, F main-deck height, bul bulwark, rises are (break position, height)
SPECS = {
    'cutter':  dict(L=17, B=5.8, T=1.6, F=1.5, bul=.85, sheer=.75, qd=(-3.4, .75), fc=None, poop=None, tumble=.03,
                    stripes=[(.75, 1.2)], guns=[(3, 1.98, -2.1, 4.0)], masts=[(1.3, 17.5, 8.6, 2)], win=[(1.3, .66, 3)], gold=False, lanterns=1),
    'brig':    dict(L=26, B=7.8, T=2.1, F=2.1, bul=1.05, sheer=.95, qd=(-6.6, 1.35), fc=(9.0, .6), poop=None, tumble=.05,
                    stripes=[(1.85, 2.95)], guns=[(5, 2.52, -5.0, 6.9)], masts=[(6.2, 22, 10.6, 3), (-3.4, 23.5, 11, 3)], win=[(2.55, 1.0, 5)], gold=True, lanterns=2),
    'frigate': dict(L=38, B=10.4, T=2.9, F=3.4, bul=1.1, sheer=1.2, qd=(-8.2, 1.7), fc=(12.4, 1.1), poop=None, tumble=.09,
                    stripes=[(1.45, 2.75)], guns=[(8, 2.1, -12.2, 11.4)], masts=[(10.2, 29, 14, 3), (-1.6, 32, 15.5, 3), (-12.4, 26, 11, 3)], win=[(3.55, 1.25, 7)], gold=True, lanterns=2),
    'manowar': dict(L=50, B=14, T=3.6, F=5.7, bul=1.2, sheer=1.5, qd=(-8.5, 2.0), fc=(16.4, 1.4), poop=(-17.6, 1.7), tumble=.13,
                    stripes=[(1.4, 2.7), (3.65, 4.95)], guns=[(7, 2.05, -15.5, 14.5), (7, 4.3, -13.4, 16.0)], masts=[(14, 36, 18, 3), (-1.5, 40, 20, 3), (-15.2, 32, 14, 3)], win=[(2.9, 1.15, 7), (5.0, 1.2, 9), (7.3, 1.0, 7)], gold=True, lanterns=3),
}

class Hull:
    def __init__(s, k):
        s.__dict__.update(SPECS[k]); s.k = k; s.hl = s.L / 2
        br = [b[0] for b in (s.qd, s.fc, s.poop) if b]
        fs = [-s.hl + s.L * i / 34 for i in range(35)]
        fs = [f for f in fs if all(abs(f - b) > .3 for b in br)]
        for b in br: fs += [b - .015, b + .015]
        s.fs = sorted(fs); s.br = br
        s.ztop = s.F + s.bul + s.sheer
        s.rake = .085 * s.L; s.counter = .05 * s.L
    def sh(s, f): q = f / s.hl; return s.sheer * (q * q if q > 0 else .85 * q * q)
    def deck(s, f):
        z = s.F + s.sh(f)
        if f < s.qd[0]: z += s.qd[1]
        if s.poop and f < s.poop[0]: z += s.poop[1]
        if s.fc and f > s.fc[0]: z += s.fc[1]
        return z
    def top(s, f): return s.deck(f) + s.bul * (.9 if f < s.qd[0] else 1)
    def keel(s, f):
        q = clamp((f / s.hl - .62) / .38); r = clamp((-f / s.hl - .7) / .3)
        return -s.T * (1 - .85 * q ** 2.4 - .12 * r)
    def hw(s, f, z):
        """half width of the hull at length f, height z"""
        zk = s.keel(f); q = f / s.hl
        if z < .3:
            v = clamp((z - zk) / max(.05, .3 - zk)); w = .04 + .96 * (1 - (1 - v) ** 2.3) ** .72
        else: w = 1.0
        up = clamp((z + s.T) / (s.ztop + s.T))
        w *= 1.015 - s.tumble * clamp((z - .6) / s.ztop) ** 1.3
        st = lerp(.02, .66, up); b = clamp((q - st) / (1 - st)); w *= (max(0, 1 - b ** 2.3)) ** .62
        a = clamp((-q - .4) / .6); w *= lerp(1, lerp(.12, .80, clamp((z + s.T * .8) / (s.T * .8 + 1.2)) ** .8), a ** 1.7)
        return max(.06, w * s.B / 2)
    def y(s, f, z):
        q = f / s.hl; b = clamp((q - .55) / .45); a = clamp((-q - .7) / .3)
        return f + s.rake * (z / s.ztop) * b * b - s.counter * clamp((z - .3) / s.ztop) * a * a * 1.5
    def p(s, f, z, side=1, off=0): return (side * (s.hw(f, z) + off), s.y(f, z), z)

def ship(k):
    h = Hull(k); s = SPECS[k]; root = empty('ship_' + k); m = MB(); big = k in ('frigate', 'manowar')
    hw_in = lambda f, z: max(.05, h.hw(f, z) - .17)
    # --- shell: paint bands follow the sheer --------------------------------
    def levels(f):
        zk = h.keel(f); sh = h.sh(f)
        out = [(zk, 'copper'), (lerp(zk, -.12, .3), 'copper'), (lerp(zk, -.12, .65), 'copper'), (-.12, 'boot'), (.34, 'hull_paint')]
        for lo, hi in h.stripes: out += [(lo + sh * .75, 'stripe_paint'), (hi + sh * .75, 'hull_paint')]
        return out + [(lerp(out[-1][0], h.top(f), .5), 'hull_paint'), (h.top(f), None)]
    L = [levels(f) for f in h.fs]; mats = [x[1] for x in L[0]]
    for side in (1, -1):
        rows = [[h.p(f, z, side) for z, _ in lv] for f, lv in zip(h.fs, L)]
        m.grid(rows, lambda i, j: mats[j], flip=side < 0)
        # inner bulwark and cap rail
        inn = [[(side * hw_in(f, h.top(f)), h.y(f, h.top(f)), h.top(f)), (side * hw_in(f, h.deck(f)), h.y(f, h.deck(f)), h.deck(f))] for f in h.fs]
        m.grid(inn, 'wood')
        rail = []
        for f in h.fs:
            z = h.top(f); y = h.y(f, z); a = h.hw(f, z) + .08; b = max(.02, hw_in(f, z) - .06)
            rail.append([(side * a, y, z - .02), (side * a, y, z + .11), (side * b, y, z + .11), (side * b, y, z - .02)])
        m.grid(rail, 'wood_dark', closed=True)
        # wales / mouldings along the edge of each stripe
        for lo, hi in h.stripes:
            for zz in (lo, hi):
                m.tube([h.p(f, zz + h.sh(f) * .75, side, .02) for f in h.fs if abs(f) < h.hl * .985], .055 if not big else .075, 'gold' if h.gold else 'wood_dark', 5, False)
    # transom
    t0 = [[h.p(h.fs[0], z, 1), h.p(h.fs[0], z, -1)] for z, _ in L[0]]
    m.grid(t0, lambda i, j: mats[i] if mats[i] != 'stripe_paint' else 'hull_paint')
    # deck
    for a, b in zip(h.fs, h.fs[1:]):
        if b - a < .05: continue
        rows = []
        for f in (a, b):
            z = h.deck(f if f not in (a,) else a); z = h.deck((a * .999 + b * .001) if f == a else (b * .999 + a * .001)); w = hw_in(f, z)
            rows.append([(w * (i / 3 - 1), h.y(f, z), z + .05 * (1 - (i / 3 - 1) ** 2)) for i in range(7)])
        m.grid(rows, 'deck')
    # breaks: bulkheads, doors, ladders, balustrades
    for b, up in [(h.qd[0], 1)] + ([(h.fc[0], -1)] if h.fc else []) + ([(h.poop[0], 1)] if h.poop else []):
        lo, hi = sorted((h.deck(b - .02), h.deck(b + .02))); w = hw_in(b, hi); y = h.y(b, hi); wl = hw_in(b, lo)
        m.face([(-wl, y, lo), (wl, y, lo), (w, y, hi), (-w, y, hi)], 'wood')
        H = hi - lo; d = up  # visible face looks toward +y for the quarterdeck, -y for the forecastle
        m.box((0, y, hi + .0), (w * 2, .22, .16), 'gold' if h.gold else 'wood_dark', .03)
        if H > 1.2:
            m.box((0, y + d * .04, lo + min(1.75, H * .9) / 2), (.95, .12, min(1.75, H * .9)), 'wood_dark', .03)
            m.ball((.3, y + d * .14, lo + .8), .05, 'gold', 6, 4)
            for sx in (-1, 1):
                m.box((sx * w * .36, y + d * .04, lo + H * .55), (.7, .1, H * .42), 'glass'); m.box((sx * w * .36, y + d * .07, lo + H * .55), (.07, .1, H * .46), 'gold'); m.box((sx * w * .36, y + d * .07, lo + H * .55), (.76, .1, .06), 'gold')
        for sx in (-1, 1):
            x = sx * w * .72; n = max(2, round(H / .3))
            for i in range(n): m.box((x, y + d * (.12 + .26 * (n - i - .5)), lo + H * (i + .6) / n), (.95, .3, .07), 'wood_light')
            for e in (-.5, .5): m.slab([(x + e, y + d * .05, hi), (x + e, y + d * .3, hi), (x + e, y + d * (.35 + .26 * n), lo), (x + e, y + d * (.05 + .26 * n), lo)], (.06, 0, 0), 'wood_dark')
            # balustrade between ladder and centre gap
            x1 = sx * (w * .72 - .6); posts = max(2, int(abs(x1) / .45))
            for i in range(posts + 1): m.tube([(x1 * i / posts, y - d * .1, hi), (x1 * i / posts, y - d * .1, hi + .72)], .045, 'wood_light', 5, False)
        m.box((0, y - d * .1, hi + .76), (2 * (w * .72 - .5), .14, .09), 'wood_dark', .02)
    # --- stern gallery ------------------------------------------------------
    f0 = h.fs[0]; zt = h.top(f0); wt = h.hw(f0, zt)
    for z, hh, n in h.win:
        w = h.hw(f0, z) * .86; pitch = 2 * w / n; y = h.y(f0, z + hh / 2) - .03; tilt = Matrix.Rotation(math.atan2(h.y(f0, z) - h.y(f0, z + hh), hh), 3, 'X')
        for i in range(n):
            x = -w + pitch * (i + .5); ww = pitch * .66
            m.box((x, y - .03, z + hh / 2), (ww, .1, hh), 'glass', 0, 1, tilt)
            m.box((x, y - .06, z + hh / 2), (.05, .1, hh), 'white', 0, 1, tilt); m.box((x, y - .06, z + hh * .5), (ww, .1, .05), 'white', 0, 1, tilt)
        for i in range(n + 1): m.box((-w + pitch * i, y - .05, z + hh / 2), (pitch * .2, .16, hh * 1.12), 'gold' if h.gold else 'wood_light', .02, 1, tilt)
        for zz in (z - .1, z + hh + .1): m.box((0, h.y(f0, zz) - .08, zz), (2 * w + pitch * .35, .26, .13), 'gold' if h.gold else 'wood_light', .03)
        if big:  # quarter galleries
            for sx in (-1, 1):
                gx = sx * (h.hw(f0 + 1.6, z) + .16); m.box((gx, h.y(f0 + 1.6, z) + .1, z + hh / 2), (.75, 3.0, hh * 1.25), 'hull_paint', .16)
                for i in range(3): m.box((gx + sx * .36, h.y(f0 + 1.6, z) - .85 + i * .95, z + hh / 2), (.1, .66, hh * .82), 'glass'); 
                for zz in (z - hh * .12, z + hh * 1.12): m.box((gx, h.y(f0 + 1.6, z) + .1, zz), (.92, 3.15, .12), 'gold', .03)
    # arched taffrail
    ys = h.y(f0, zt); arch = [(wt * 1.02 * math.cos(a), ys - .1, zt - .06 + (.6 + .02 * h.L) * math.sin(a) ** .8) for a in [math.pi * i / 12 for i in range(13)]]
    m.slab(arch, (0, .2, 0), 'hull_paint'); m.tube([(x, ys - .08, z) for x, _, z in arch], .1 if not big else .15, 'gold' if h.gold else 'wood_light', 6)
    m.ball((0, ys - .12, zt + .3 + .006 * h.L), (.34 + .006 * h.L, .12, .3 + .006 * h.L), 'gold', 10, 6)
    lant = []
    for i in range(h.lanterns):
        x = 0 if h.lanterns == 1 else lerp(-wt * .7, wt * .7, i / (h.lanterns - 1)); zz = zt + (.55 + .02 * h.L) * (1 if x == 0 else .75); r = .17 + .003 * h.L
        m.tube([(x, ys - .1, zz - .2), (x, ys - .35, zz + .15)], .05, 'iron', 6)
        m.at(x, ys - .35, zz + .12)
        m.lathe([(r * .5, 0), (r * 1.0, .06), (r * 1.25, r * 2.4)], 'glass', 8); m.lathe([(r * 1.45, r * 2.4), (r * .9, r * 3.1), (.03, r * 3.7)], 'gold', 8); m.lathe([(r * .1, -.12), (r * .8, 0), (r * 1.05, .07)], 'gold', 8); m.pop()
        lant.append([round(x, 2), round(zz + .12 + r * 1.3, 2), round(-(ys - .35), 2)])
    # rudder, keel and stem
    m.slab([(-.1, h.y(f0, -.2) + .1, -h.T * .8), (-.1, h.y(f0, -.2) - .9 - h.L * .008, -h.T * .8), (-.1, h.y(f0, .2) - .5, h.win[0][0] - .5), (-.1, h.y(f0, .2) + .1, h.win[0][0] - .5)], (.2, 0, 0), 'wood_dark')
    bow = [z for z, _ in L[-1]]; stem = [(-.13, h.y(h.hl, z) - .15, z) for z in bow]; stem2 = [(-.13, h.y(h.hl, z) + .28, z) for z in bow]
    m.grid([[a, b] for a, b in zip(stem, stem2)], 'wood_dark'); m.grid([[(.13, a[1], a[2]), (.13, b[1], b[2])] for a, b in zip(stem, stem2)], 'wood_dark'); m.grid([[(-.13, b[1], b[2]), (.13, b[1], b[2])] for b in stem2], 'wood_dark')
    # head knee + bowsprit
    zb = h.top(h.hl * .97); yb = h.y(h.hl, zb); kl = .055 * h.L; hz = h.stripes[-1][1] + h.sh(h.hl) * .75
    m.slab([(-.14, h.y(h.hl, hz * .35) + .1, hz * .35), (-.14, yb + kl * .75, hz * .8), (-.14, yb + kl * 1.05, hz + .15), (-.14, yb + kl * .2, hz + .1), (-.14, yb - .3, hz - .1)], (.28, 0, 0), 'wood_dark')
    for sx in (-1, 1): m.tube([(sx * h.hw(h.hl * .93, hz), h.y(h.hl * .93, hz), hz), (sx * .35, yb + kl * .55, hz - .05), (sx * .16, yb + kl * 1.0, hz + .2)], .06 + .001 * h.L, 'gold' if h.gold else 'wood_light', 6)
    bs0 = Vector((0, h.hl - .08 * h.L, zb - .25)); bdir = Vector((0, math.cos(.38), math.sin(.38))); bl = .36 * h.L; bs1 = bs0 + bdir * bl
    m.tube([bs0, bs0.lerp(bs1, .6), bs1], [.012 * h.L, .010 * h.L, .005 * h.L], 'wood', 8)
    # anchors
    for sx in (-1, 1):
        fa = h.hl * .80; za = h.top(fa); x = sx * (h.hw(fa, za - .8) + .28); r = .5 + .016 * h.L; y = h.y(fa, za)
        m.box((sx * (h.hw(fa, za)), y, za), (1.1, .22, .22), 'wood_dark', .03)
        m.tube([(x, y, za - .1), (x, y, za - .1 - r * 1.5)], .06, 'iron', 6); m.box((x, y, za - .35), (.12, r * 1.2, .13), 'wood_dark')
        m.tube([(x, y + r * .7 * math.cos(a), za - .1 - r * .95 + r * .7 * math.sin(a)) for a in [math.pi * (1.05 + .9 * i / 8) for i in range(9)]], [.03, .05, .06, .07, .07, .07, .06, .05, .03], 'iron', 6)
    # --- gun ports ----------------------------------------------------------
    guns = []
    for n, gz, a, b in h.guns:
        for i in range(n):
            f = lerp(a, b, i / (n - 1)); z = gz + h.sh(f) * .75; sz = .62 + .006 * h.L
            for side in (1, -1):
                x = side * h.hw(f, z); y = h.y(f, z); ang = math.atan2(h.hw(f + .3, z) - h.hw(f - .3, z), .6); R = Matrix.Rotation(-side * ang, 3, 'Z')
                m.box((x, y, z), (.12, sz * 1.25, sz * 1.2), 'wood_dark' if not h.gold else 'gold', .02, 1, R); m.box((x + side * .03, y, z), (.12, sz, sz * .95), 'black', 0, 1, R)
                m.box((x + side * .34, y, z + sz * .72), (.62, sz * 1.05, .07), 'port_lid', .02, 1, R @ Matrix.Rotation(side * .35, 3, 'Y'))
                guns.append(dict(side=side, x=round(x, 3), y=round(z, 3), z=round(-y, 3)))
    # --- deck furniture -----------------------------------------------------
    q0 = h.qd[0]; dk = lambda y: h.deck(y)
    def grating(y, w, l):
        z = dk(y) + .06; m.box((0, y, z + .06), (w, l, .24), 'wood_dark', .04); m.box((0, y, z + .17), (w * .84, l * .84, .05), 'black')
        for i in range(int(w / .32)): m.box((-w * .42 + w * .84 * (i + .5) / int(w / .32), y, z + .2), (.09, l * .86, .05), 'wood_light')
        for i in range(int(l / .32)): m.box((0, y - l * .42 + l * .84 * (i + .5) / int(l / .32), z + .21), (w * .86, .09, .05), 'wood_light')
    def barrel(x, y, r=.34):
        z = dk(y) + .04; m.at(x, y, z).lathe([(r * .8, 0), (r, r * .8), (r, r * 1.6), (r * .8, r * 2.4), (0, r * 2.4)], 'wood', 10)
        for zz in (.45, 1.9): m.lathe([(r * .94, r * zz - .04), (r * .98, r * zz + .05)], 'iron', 10)
        m.pop()
    mast_f = [x[0] for x in h.masts]; mid = (q0 + mast_f[0]) / 2
    grating(mid if k != 'brig' else 1.6, h.B * .3, h.L * .09)
    if big: grating(mid - h.L * .14, h.B * .26, h.L * .07); grating(mid + h.L * .13, h.B * .26, h.L * .06)
    if big:  # ship's boat on the booms
        y = mid; z = dk(y) + .75
        m.at(0, y, z); rows = []
        for i in range(11):
            t = i / 10 * 2 - 1; w = 1.15 * (1 - abs(t) ** 2.6) + .04; rows.append([(-w, t * 3.2, .75 + .2 * t * t), (-w * .7, t * 3.1, .25), (0, t * 2.9, .05 + .1 * t * t), (w * .7, t * 3.1, .25), (w, t * 3.2, .75 + .2 * t * t)])
        m.grid(rows, 'white'); [m.box((0, t, .55), (1.9, .28, .06), 'wood_light') for t in (-1.4, 0, 1.4)]; m.pop()
    for i, x in enumerate((-1, 1, -1)): barrel(x * h.B * .33, q0 + .9 + (i == 2) * .75)
    for sx in (-1, 1): m.box((sx * h.B * .24, mast_f[0] + .8, dk(mast_f[0] + .8) + .35), (.8, .7, .65), 'wood_light', .04)
    # capstan
    cy = mast_f[0] - h.L * .06 if k != 'cutter' else 4.6; m.at(0, cy, dk(cy)).lathe([(.5, 0), (.5, .15), (.28, .25), (.32, .8), (.46, .85), (.46, 1.05), (0, 1.1)], 'wood_dark', 10); m.pop()
    # helm pedestal + binnacle
    hy = q0 - 3.0 if h.poop else q0 - max(1.7, h.L * .075); hz_ = dk(hy)
    if k == 'frigate': hy = q0 - 2.2; hz_ = dk(hy)
    for e in (-.32, .32): m.box((0, hy + e, hz_ + .5), (.2, .14, 1.0), 'wood_dark', .03)
    m.box((0, hy + .95, hz_ + .42), (.6, .42, .84), 'wood', .05)
    m.ball((0, hy + .95, hz_ + .84), (.2, .16, .14), 'gold', 8, 5, z0=0)
    # --- masts, rigging -----------------------------------------------------
    fly = []; sail_top = 0
    for i, (mf, H, W, ns) in enumerate(h.masts):
        z = dk(mf); r = .0125 * H; H0 = z + H
        m.tube([(0, mf, z - .1), (0, mf, z + H * .5), (0, mf, z + H * .52), (0, mf, H0)], [r, r * .8, r * .55, r * .28], 'wood', 10)
        for zz in (.9, 1.6, H * .25): m.tube([(0, mf, z + zz), (0, mf, z + zz + .16)], r * 1.12, 'rope', 10, False)
        zt_ = z + H * .47; m.box((0, mf, zt_), (r * 9, r * 7, .12), 'wood_dark', .05); m.box((0, mf, z + H * .73), (r * 4.4, r * 3, .08), 'wood_dark', .03); m.ball((0, mf, H0), r * .55, 'gold', 8, 6)
        fly.append([0, round(H0, 2), round(-mf, 2)]); sail_top = max(sail_top, H0)
        # shrouds with ratlines
        nS = 3 if k == 'cutter' else 4; sp = .55 + .007 * h.L
        for sx in (-1, 1):
            base = [Vector((sx * (h.hw(mf - .3 - j * sp, h.top(mf - .3 - j * sp)) + .16), h.y(mf - .3 - j * sp, 1), h.top(mf - .3 - j * sp) + .05)) for j in range(nS)]; topp = Vector((sx * r * 3.4, mf, zt_))
            m.slab([base[0] + Vector((-sx * .2, .3, -.12)), base[-1] + Vector((-sx * .2, -.3, -.12)), base[-1] + Vector((sx * .14, -.3, -.12)), base[0] + Vector((sx * .14, .3, -.12))], (0, 0, .1), 'wood_dark')
            for b in base: m.tube([b, topp], .028 + .0003 * h.L, 'rope', 4, False)
            nr = int((zt_ - base[0].z) / .85)
            for q in range(1, nr): t = q / nr; m.tube([base[0].lerp(topp, t), base[-1].lerp(topp, t)], .018, 'rope', 3, False)
            m.tube([topp, (0, mf, z + H * .73)], .025, 'rope', 3, False)
        # stays
        fwd = (0, h.masts[i - 1][0] - .3, dk(h.masts[i - 1][0]) + h.masts[i - 1][1] * .3) if i else tuple(bs0.lerp(bs1, .75))
        m.tube([(0, mf, z + H * .5), fwd], .035, 'rope', 4, False)
        m.tube([(0, mf, z + H * .9), (0, h.masts[i - 1][0], dk(h.masts[i - 1][0]) + h.masts[i - 1][1] * .72) if i else tuple(bs1)], .03, 'rope', 4, False)
    hull = m.build('hull', 35, parent=root)
    # --- square rig: one 'brace_i' pivot per mast that the game rotates -------
    sails_meta = []
    for i, (mf, H, W, ns) in enumerate(h.masts):
        z = dk(mf); pv = empty(f'brace_{i}', (0, mf, 0), root); y = MB(); r = .0125 * H
        cuts = [(.20, .53, 1.0), (.57, .90, .74)] if ns == 2 else [(.155, .45, 1.0), (.485, .72, .8), (.75, .92, .58)]
        if k in ('frigate', 'manowar') and i == 2: cuts = cuts[1:]   # mizzen carries a spanker instead of a course
        if k in ('frigate', 'manowar'): cuts = [(max(a, (h.top(mf) + 2.0 - z) / H) if a < .2 else a, b, w) for a, b, w in cuts]
        prev = None
        for j, (a, b, w) in enumerate(cuts):
            wt_ = W * w; zy = z + H * b; ry = .055 + wt_ * .0075; off = r + ry
            y.tube([(-wt_ * .54, off, zy), (-wt_ * .2, off, zy), (wt_ * .2, off, zy), (wt_ * .54, off, zy)], [ry * .5, ry, ry, ry * .5], 'wood_dark', 7)
            wb = (prev * .98 if prev else W * 1.04); hh = H * (b - a); prev = wt_
            sb = MB(); nx, nz = 10, 8; bel = .17 * hh + .03 * wb; rows = []
            for q in range(nz + 1):
                v = q / nz; ww = lerp(wt_, wb, v)
                rows.append([((u - .5) * ww, bel * math.sin(math.pi * u) ** .75 * math.sin(math.pi * v * .84) ** .8, -hh * v + (.11 * hh * v ** 3) * math.sin(math.pi * u)) for u in [p / nx for p in range(nx + 1)]])
            for a_ in range(nz):
                for b_ in range(nx):
                    sb.face([rows[a_][b_], rows[a_ + 1][b_], rows[a_ + 1][b_ + 1], rows[a_][b_ + 1]], 'sail', [(b_ / nx, 1 - a_ / nz), (b_ / nx, 1 - (a_ + 1) / nz), ((b_ + 1) / nx, 1 - (a_ + 1) / nz), ((b_ + 1) / nx, 1 - a_ / nz)])
            so = sb.build(f'sail_{i}_{j}', 80, parent=pv, recalc=False); so.location = (0, off + ry, zy - ry * .6)
        if k in ('frigate', 'manowar') and i == 2: y.tube([(-W * .42, r * 2, z + H * .45), (W * .42, r * 2, z + H * .45)], .1, 'wood_dark', 6)
        y.build(f'yards_{i}', 40, parent=pv)
    # jibs: x = 0 plane, bellied to +x so the game can mirror them to leeward
    ff, fH = h.masts[0][0], h.masts[0][1]; fz = dk(ff)
    for j, (t, hd) in enumerate([(.62, .52), (.97, .74)][:1 if k == 'cutter' else 2]):
        A = Vector((0, ff + .35, fz + fH * hd)); Bp = Vector(bs0.lerp(bs1, t)) + Vector((0, 0, .25)); C = Vector((0, lerp(ff + 1.2, Bp.y, .22 + .3 * j), Bp.z + .6 + j * 1.2)); sb = MB(); n = 7; rows = []
        A = A.lerp(Bp, .06)
        for q in range(n + 1):
            v = q / n; l, r2 = A.lerp(Bp, v), A.lerp(C, v); rows.append([l.lerp(r2, u) + Vector((math.sin(math.pi * u) ** .8 * math.sin(math.pi * v * .85) * .10 * (A - Bp).length, 0, 0)) for u in [p / n for p in range(n + 1)]])
        for a_ in range(n):
            for b_ in range(n): sb.face([rows[a_][b_], rows[a_ + 1][b_], rows[a_ + 1][b_ + 1], rows[a_][b_ + 1]] if a_ else [rows[0][0], rows[1][b_], rows[1][b_ + 1]], 'sail', None)
        sb.build(f'jib_{j}', 80, parent=root, recalc=False)
    # spanker on the aftermost mast
    mf, H, W, ns = h.masts[-1]; z = dk(mf); pv = empty('spanker', (0, mf, 0), root); y = MB(); ln = (mf + h.hl) * 1.12
    if k == 'cutter': ln = (mf + h.hl) * .92
    clear = max(2.7, h.top(-h.hl) + 1.3 - z); a0, a1 = Vector((0, -.3, z + clear)), Vector((0, -ln, z + clear + .35)); g0, g1 = Vector((0, -.3, z + H * .43)), Vector((0, -ln * .74, z + H * .56))
    y.tube([a0, a1], [.11, .07], 'wood_dark', 7); y.tube([g0, g1], [.1, .06], 'wood_dark', 7); y.build('spanker_spars', 40, parent=pv)
    sb = MB(); rows = []; n = 8
    for q in range(n + 1):
        v = q / n; l, r2 = g0.lerp(a0, v), g1.lerp(a1, v) * 1.0; rows.append([l.lerp(r2, u * .95) + Vector((math.sin(math.pi * u) ** .8 * math.sin(math.pi * v) ** .8 * .09 * ln, 0, 0)) for u in [p / n for p in range(n + 1)]])
    for a_ in range(n):
        for b_ in range(n): sb.face([rows[a_][b_], rows[a_ + 1][b_], rows[a_ + 1][b_ + 1], rows[a_][b_ + 1]], 'sail', [(b_ / n, 1 - a_ / n), (b_ / n, 1 - (a_ + 1) / n), ((b_ + 1) / n, 1 - (a_ + 1) / n), ((b_ + 1) / n, 1 - a_ / n)])
    sb.build('spanker_sail', 80, parent=pv, recalc=False)
    # wheel (rotates with the rudder)
    w = MB(); r = .62
    w.tube([(r * .78 * math.cos(a), 0, r * .78 * math.sin(a)) for a in [2 * math.pi * i / 16 for i in range(17)]], .05, 'wood_light', 6, False)
    for i in range(8): a = math.pi * i / 4; w.tube([(0, 0, 0), (r * 1.08 * math.cos(a), 0, r * 1.08 * math.sin(a))], [.035, .03], 'wood', 5)
    w.tube([(0, -.09, 0), (0, .09, 0)], .1, 'gold', 8); wo = w.build('wheel', 40, parent=root); wo.location = (0, hy, hz_ + 1.02)
    bake_ao([hull], dist=2.4 + h.L * .03, strength=.8)
    # --- metadata (three.js axes: x starboard, y up, z = -forward) ------------
    prof = [[round(f, 2), round(hw_in(f, h.deck(f)) - .28, 2), round(h.deck(f), 3)] for f in [lerp(-h.hl * .97, h.hl * .93, i / 60) for i in range(61)]]
    gy = sorted(-g['z'] for g in guns if g['side'] > 0); gm = gy[len(gy) // 2]
    if big: gm = mid
    zn = h.win[-1][0] + h.win[-1][1] + (.62 if big else .5)
    meta = dict(length=h.L, beam=h.B, draught=h.T, deckY=h.F, topY=round(sail_top, 2), railY=round(h.F + h.bul, 2), guns=guns, deck=prof,
                masts=[dict(f=x[0], r=round(.0125 * x[1] + .25, 2)) for x in h.masts], helm=dict(f=round(hy - .75, 2), y=round(hz_, 2)),
                gunStation=dict(f=round(gm, 2), x=round(hw_in(gm, dk(gm)) - .9, 2), y=round(dk(gm), 2)), breaks=[round(b, 2) for b in h.br],
                nameplate=dict(y=round(zn, 2), z=round(-(h.y(f0, zn) - .12), 2), w=round(h.hw(f0, zn) * 1.5, 2)), flags=fly, lanterns=lant,
                ensign=[0, round(zt + 1.0, 2), round(-(ys - .4), 2)], figurehead=[0, round(hz + .25, 2), round(-(yb + kl * .95), 2)], bow=round(-(yb + kl), 2))
    return root, meta

def build_all(only=None, pv=None):
    metas = {}
    for k in SPECS:
        if only and k not in only: continue
        reset(); root, metas[k] = ship(k); L = SPECS[k]['L']
        print(k, 'tris', sum(len(p.vertices) - 2 for o in tree_of(root) if o.type == 'MESH' for p in o.data.polygons))
        export(root, 'ship_' + k); save_scene('ship_' + k)
        if pv:
            preview(f'{pv}/{k}_stern.png', (-L * .35, -L * 1.25, L * .3), (0, 0, L * .33), 40, water=0)
            preview(f'{pv}/{k}_bow.png', (L * 1.3, L * 1.15, L * .4), (0, 0, L * .36), 40, water=0)
            preview(f'{pv}/{k}_deck.png', (L * .28, -L * .62, L * .42), (0, L * .05, SPECS[k]['F']), 40, water=0)
    if not only: write_json('ships.json', metas)
    return metas
