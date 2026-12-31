"""Guns, loot, figureheads, tools and sea life."""
from lib import *

def p_cannon():   # muzzle along +X, trunnions at the origin
    m = MB(); m.push(Matrix.Rotation(math.pi / 2, 4, 'Y'))
    m.lathe([(0, -.98), (.07, -.96), (.09, -.9), (.05, -.84), (.2, -.8), (.235, -.74), (.225, -.3), (.24, -.28), (.24, -.2), (.2, -.18), (.18, .35), (.195, .37), (.195, .43), (.17, .45), (.145, 1.0), (.18, 1.08), (.185, 1.2), (.15, 1.24), (.09, 1.24), (.085, .9)], 'iron', 12); m.pop()
    for s in (-1, 1):
        m.slab([(-.95, s * .3 - .05, -.42), (.5, s * .24 - .05, -.42), (.5, s * .24 - .05, .02), (.12, s * .26 - .05, .06), (-.3, s * .27 - .05, -.12), (-.6, s * .29 - .05, -.2), (-.95, s * .3 - .05, -.28)], (0, .1, 0), 'port_lid')
        for x in (-.72, .32): m.at(x, s * .36, -.44, rx=math.pi / 2); m.lathe([(0, -.06), (.16, -.06), (.16, .06), (0, .06)], 'wood_dark', 10); m.pop()
    m.tube([(0, -.34, 0), (0, .34, 0)], .055, 'iron', 8); m.box((-.35, 0, -.3), (1.0, .5, .08), 'wood'); m.box((-.55, 0, -.2), (.4, .16, .12), 'wood_light', .02)
    return m.build('cannon', 40)

def p_crate():
    m = MB(); m.box((0, 0, .55), (1.25, 1.25, 1.1), 'wood_light', .04)
    for a in range(4):
        m.push(Matrix.Rotation(a * math.pi / 2, 4, 'Z'))
        for x in (-.55, .55): m.box((x, .63, .55), (.16, .06, 1.14), 'wood', .015)
        for z in (.08, 1.02): m.box((0, .63, z), (1.26, .06, .16), 'wood', .015)
        m.slab([(-.5, .61, .16), (-.36, .61, .16), (.5, .61, .94), (.36, .61, .94)], (0, .05, 0), 'wood'); m.pop()
    m.tube([(-.68, 0, .3), (-.68, 0, 1.12), (.68, 0, 1.12), (.68, 0, .3)], .04, 'rope', 6); m.box((0, 0, 1.16), (.3, .3, .06), 'gold', .02)
    return m.build('crate', 35)

def p_keg():
    m = MB(); m.lathe([(0, 0), (.42, 0), (.56, .42), (.6, .7), (.56, .98), (.42, 1.4), (0, 1.4)], 'port_lid', 14)
    for z, r in ((.16, .49), (.45, .58), (.95, .58), (1.24, .49)): m.lathe([(r, z - .05), (r + .015, z + .05)], 'iron', 14)
    m.tube([(0, 0, 1.4), (.03, 0, 1.6), (.14, .02, 1.74)], .03, 'rope', 6); m.ball((.15, .02, 1.78), .07, 'ember', 8, 6)
    for i in range(8): a = i * math.pi / 4; m.tube([(.55 * math.cos(a), .55 * math.sin(a), .7), (.8 * math.cos(a), .8 * math.sin(a), .7)], [.06, .01], 'iron', 6)
    m.ball((0, -.575, .72), (.17, .06, .18), 'bone', 10, 7); m.box((0, -.6, .55), (.17, .07, .1), 'bone', .02); [m.ball((sx * .065, -.63, .73), .04, 'black', 6, 5) for sx in (-1, 1)]
    return m.build('keg', 40)

def p_pistol():   # flintlock: grip at the origin, barrel along +Y, lock on the right
    m = MB(); m.tube([(0, -.05, -.115), (0, -.015, -.035), (0, .06, .03), (0, .2, .045), (0, .36, .048)], [.036, .031, .034, .029, .021], 'wood', 9)
    m.ball((0, -.058, -.135), (.045, .045, .036), 'gold', 10, 6); m.tube([(0, .06, .078), (0, .3, .078), (0, .47, .078)], [.027, .021, .02], 'iron', 10); m.tube([(0, .455, .078), (0, .495, .078)], [.026, .032], 'gold', 10)
    for y in (.17, .33): m.box((0, y, .06), (.062, .022, .056), 'gold', .006)
    m.box((.034, .085, .058), (.012, .13, .042), 'silver', .004); m.tube([(.043, .05, .075), (.043, .02, .115), (.043, .045, .15), (.043, .075, .145)], [.011, .012, .01, .012], 'iron', 6); m.box((.042, .115, .1), (.022, .012, .05), 'iron', .003)
    m.tube([(0, .015, -.005), (0, .035, -.052), (0, .09, -.05), (0, .125, .012)], .0075, 'gold', 6); m.tube([(0, .062, .01), (0, .055, -.035)], .007, 'iron', 5)
    return m.build('pistol', 40)

def p_rifle():   # a sharpshooter's long rifle: hand at the origin, barrel along +Y, lock on the right, brass telescope on top
    m = MB(); m.tube([(0, -.4, -.075), (0, -.3, -.07), (0, -.16, -.035), (0, -.03, .0), (0, .08, .035), (0, .3, .042), (0, .62, .046)], [.044, .043, .032, .028, .034, .029, .02], 'wood', 10)
    m.box((0, -.412, -.078), (.05, .018, .125), 'gold', .008); m.box((0, -.27, -.012), (.03, .13, .02), 'leather', .008); m.box((.036, -.27, -.07), (.012, .1, .04), 'gold', .004)
    m.tube([(0, .06, .078), (0, .4, .078), (0, .93, .078)], [.024, .019, .017], 'iron', 8); m.tube([(0, .9, .078), (0, .945, .078)], [.022, .024], 'gold', 10); m.box((0, .88, .102), (.008, .03, .018), 'gold', .002)
    for y in (.2, .4, .58): m.box((0, y, .06), (.058, .02, .05), 'gold', .006)
    m.box((.034, .085, .058), (.012, .13, .042), 'silver', .004); m.tube([(.043, .05, .075), (.043, .02, .112), (.043, .045, .142), (.043, .07, .138)], [.011, .012, .01, .012], 'iron', 6); m.box((.042, .115, .1), (.022, .012, .05), 'iron', .003)
    m.tube([(0, .0, -.01), (0, .03, -.055), (0, .09, -.05), (0, .125, .012)], .0075, 'gold', 6); m.tube([(0, .062, .01), (0, .055, -.035)], .007, 'iron', 5)
    # telescope: three draws of brass, dark glass at both ends, on two iron rings
    m.tube([(0, -.1, .15), (0, -.02, .15)], .024, 'gold', 12); m.tube([(0, -.02, .15), (0, .2, .15)], .02, 'black', 12); m.tube([(0, .2, .15), (0, .34, .15), (0, .4, .15)], [.024, .026, .032], 'gold', 12)
    m.tube([(0, -.107, .15), (0, -.1, .15)], .019, 'black', 10); m.tube([(0, .4, .15), (0, .406, .15)], .026, 'glass' if 'glass' in MATS else 'silver', 10)
    for y in (.0, .24): m.tube([(0, y - .012, .15), (0, y + .012, .15)], .03, 'iron', 10); m.box((0, y, .11), (.02, .022, .05), 'iron', .003)
    return m.build('rifle', 40)

def p_cutlass(name='cutlass', steel='silver', edge_mat='white'):   # grip at the origin, blade along +Y, back of the blade up
    m = MB(); m.tube([(0, -.09, 0), (0, 0, .004), (0, .075, 0)], [.022, .026, .022], 'leather', 9); m.ball((0, -.108, 0), (.034, .03, .034), 'gold', 9, 6)
    m.at(0, .085, 0, rx=-math.pi / 2); m.lathe([(0, .012), (.05, .01), (.085, -.012), (.094, -.03), (.08, -.02), (.045, 0), (0, 0)], 'gold', 14); m.pop()
    m.tube([(0, .075, -.085), (0, .02, -.108), (0, -.06, -.088), (0, -.108, -.02)], [.014, .013, .012, .01], 'gold', 7)
    back = [(.09, .024), (.3, .02), (.5, .026), (.68, .048), (.86, .1)]; edge = [(.09, -.03), (.3, -.04), (.5, -.04), (.68, -.014), (.8, .036)]
    for i in range(4):   # a wedge section that tapers to the cutting edge
        (y0, a0), (y1, a1) = back[i], back[i + 1]; (z0, b0), (z1, b1) = edge[i], edge[i + 1]; t = .011
        for s in (-1, 1): m.face([(s * t, y0, a0), (s * t, y1, a1), (s * t * .8, z1, b1 + .014), (s * t, z0, b0 + .014)], steel); m.face([(s * t, z0, b0 + .014), (s * t * .8, z1, b1 + .014), (0, z1, b1), (0, z0, b0)], edge_mat)
        m.face([(-t, y0, a0), (-t, y1, a1), (t, y1, a1), (t, y0, a0)], steel)
    m.face([(-.011, .86, .1), (.011, .86, .1), (.009, .8, .05), (0, .8, .036), (-.009, .8, .05)], steel)
    return m.build(name, 30)

def ring(r, z, n=20, a0=0, a1=2 * math.pi): return [(r * math.cos(a0 + (a1 - a0) * i / n), r * math.sin(a0 + (a1 - a0) * i / n), z) for i in range(n + 1)]

def blade_ember(): return p_cutlass('blade_ember', 'black', 'ember')

def blade_rapier():
    m = MB(); m.tube([(0, -.1, 0), (0, 0, .003), (0, .07, 0)], [.018, .022, .018], 'black', 8); m.ball((0, -.125, 0), .032, 'gold', 9, 6)
    m.tube([(0, .08, 0), (0, .6, 0), (0, 1.02, 0)], [.016, .011, .002], 'silver', 6); m.tube([(-.13, .08, 0), (.13, .08, 0)], .011, 'gold', 6)
    for t in (0, .55, -.55): m.tube([(.085 * math.cos(a) * math.cos(t), .055 + .035 * math.sin(t) * math.cos(a), .085 * math.sin(a)) for a in [2 * math.pi * i / 16 for i in range(17)]], .008, 'gold', 5, False)
    m.tube([(0, .06, -.085), (0, -.03, -.095), (0, -.12, -.02)], .009, 'gold', 5); return m.build('blade_rapier', 40)

def blade_sawfish():
    m = MB(); m.tube([(0, -.1, 0), (0, 0, .003), (0, .1, 0)], [.024, .027, .026], 'rope', 8); m.ball((0, -.11, 0), .036, 'bone', 8, 5)
    m.hull([(sx * .014, y, z) for sx in (-1, 1) for y, z in ((.08, .045), (.08, -.045), (.8, .032), (.8, -.032), (.86, 0))], 'bone')
    for i in range(9):
        y = .15 + i * .076; k = 1 - i * .04
        for s in (-1, 1): m.hull([(sx * .008, y + d, s * z) for sx in (-1, 1) for d, z in ((-.022, .03), (.022, .03), (.012, .03 + .058 * k))], 'white')
    for y in (.1, .125): m.tube(([(.03 * math.cos(a), y, .05 * math.sin(a)) for a in [2 * math.pi * i / 12 for i in range(13)]]), .01, 'red', 5, False)
    return m.build('blade_sawfish', 30)

def blade_axe():
    m = MB(); m.tube([(0, -.18, .01), (0, .1, 0), (0, .4, .006), (0, .62, 0)], [.024, .02, .02, .026], 'wood', 8); m.tube([(0, -.06, .002), (0, .08, 0)], .026, 'leather', 8)
    m.box((0, .56, 0), (.05, .1, .07), 'iron', .01); m.slab([(-.014, .51, -.03), (-.014, .6, -.03), (-.004, .69, -.2), (-.004, .43, -.22)], (.028, 0, 0), 'iron')
    m.hull([(sx * .008, y, z) for sx in (-1, 1) for y, z in ((.68, -.185), (.44, -.205))] + [(0, .71, -.235), (0, .56, -.27), (0, .4, -.25)], 'silver')
    m.tube([(0, .56, .03), (0, .57, .1), (0, .54, .18)], [.026, .018, .002], 'iron', 6); m.tube([(0, .62, 0), (0, .72, 0)], [.018, .002], 'silver', 6); return m.build('blade_axe', 32)

# hats are modelled in head space: pivot at the neck, brow at z = .36, crown of the hair at .49
def hat_straw():
    m = MB(); m.lathe([(.208, .36), (.212, .47), (.18, .57), (.08, .6), (0, .602)], 'thatch', 18); n = 22
    rr = [[((r + .02 * math.sin(k * 3.1)) * math.cos(a), (r + .02 * math.sin(k * 3.1)) * math.sin(a), z + .018 * math.sin(k * 1.9)) for k, a in enumerate([2 * math.pi * j / n for j in range(n)])] for r, z in ((.2, .372), (.34, .375), (.47, .335))]
    m.grid(rr, 'thatch', closed=True); m.lathe([(.216, .375), (.218, .425)], 'red', 18); m.tube([(-.2, -.08, .4), (-.29, -.2, .37), (-.32, -.26, .28)], [.02, .03, .006], 'red', 5); return m.build('hat_straw', 35)

def hat_bandana():
    m = MB(); m.ball((0, -.03, .3), (.212, .212, .215), 'red', 16, 6, z0=.12); m.lathe([(.214, .325), (.222, .345), (.214, .372)], 'crimson', 16)
    for a, z in ((.9, .42), (1.57, .45), (2.2, .42), (.3, .43), (2.9, .43), (1.2, .49), (2.0, .49)): r = .206 * math.sqrt(max(0, 1 - ((z - .3) / .215) ** 2)); m.ball((r * math.cos(a), r * math.sin(a) - .03, z), .016, 'white', 6, 4)
    m.ball((-.04, -.245, .33), .042, 'red', 8, 5); m.slab([(-.05, -.25, .34), (-.16, -.33, .24), (-.1, -.33, .17)], (.02, -.02, 0), 'red'); m.slab([(-.03, -.25, .33), (-.02, -.35, .16), (.05, -.33, .2)], (.02, -.02, 0), 'crimson'); return m.build('hat_bandana', 40)

def hat_topper():
    m = MB(); m.at(0, 0, .37, rx=-.05); m.lathe([(.205, 0), (.195, .12), (.2, .3), (.222, .42), (.2, .435), (0, .43)], 'black', 20); n = 28
    m.grid([[(r * math.cos(a), r * 1.06 * math.sin(a), z + (.05 * abs(math.cos(a)) ** 3 if r > .25 else 0)) for a in [2 * math.pi * j / n for j in range(n)]] for r, z in ((.2, .005), (.3, .0), (.335, .03))], 'black', closed=True)
    m.lathe([(.209, .012), (.204, .085)], 'purple', 20); m.box((0, .205, .05), (.075, .025, .065), 'gold', .008); m.tube([(.19, -.05, .06), (.25, -.08, .22), (.23, -.12, .36)], [.012, .04, .004], 'white', 6); m.pop(); return m.build('hat_topper', 38)

def hat_shark():
    m = MB(); m.ball((0, -.05, .28), (.225, .225, .25), 'shark', 16, 8, z0=-.1); m.hull([(sx * a, y, z) for sx in (-1, 1) for a, y, z in ((.215, .06, .37), (.2, .0, .5), (.15, .3, .39), (.11, .32, .46), (.05, .42, .41), (.09, .1, .56))], 'shark')
    m.hull([(sx * a, y, z) for sx in (-1, 1) for a, y, z in ((.19, .08, .355), (.13, .28, .375), (.04, .385, .395), (.17, .08, .38))], 'white')
    for i in range(9): t = (i - 4) / 4; x = .165 * t; y = .37 - .22 * abs(t) ** 1.8; m.tube([(x, y, .385), (x * .98, y - .01, .325)], [.02, .002], 'white', 4)
    for s in (-1, 1): m.ball((s * .165, .19, .455), .028, 'black', 8, 6); m.ball((s * .178, .2, .467), .009, 'white', 5, 4); m.slab([(s * .2, -.1, .2), (s * .38, -.2, .08), (s * .22, -.2, .1)], (0, .025, .01), 'shark')
    m.slab([(-.015, .02, .52), (-.015, -.2, .74), (-.015, -.23, .44)], (.03, 0, 0), 'shark'); m.slab([(-.012, -.24, .3), (-.012, -.42, .4), (-.012, -.34, .22), (-.012, -.4, .06)], (.024, 0, 0), 'shark'); return m.build('hat_shark', 40)

def hat_octopus():
    m = MB(); m.ball((0, -.04, .6), (.22, .24, .23), 'octo', 14, 9); m.ball((0, -.01, .42), (.215, .215, .1), 'octo', 14, 6)
    for i, (x, y, z) in enumerate(((.1, -.1, .8), (-.09, -.05, .82), (.02, -.2, .74), (-.15, -.16, .7), (.17, -.12, .68))): m.ball((x, y, z), .026, 'octo_pale', 6, 4)
    for s in (-1, 1): m.ball((s * .085, .185, .55), .055, 'white', 9, 6); m.ball((s * .085, .228, .552), .028, 'black', 7, 5); m.tube([(s * .03, .2, .61), (s * .13, .2, .625)], .016, 'octo', 5)
    for i in range(8):
        a = math.pi / 2 + math.pi / 8 + i * math.pi / 4; c, s = math.cos(a), math.sin(a); w = -s, c; k = 1 if i % 2 else -1; front = s > .3
        pts = [(.17, 0, .42), (.255, 0, .37), (.27, .02, .27 if front else .22), (.3, .06, .2 if front else .08), (.36, .1, .17 if front else 0), (.38, .05, .22 if front else .04)]
        m.tube([(r * c + k * t * w[0], r * s + k * t * w[1], z) for r, t, z in pts], [.055, .05, .042, .032, .022, .006], 'octo', 7)
        for r, t, z in pts[2:5]: m.ball(((r - .03) * c + k * t * w[0], (r - .03) * s + k * t * w[1], z), .013, 'octo_pale', 5, 3)
    return m.build('hat_octopus', 50)

def hat_crown():
    m = MB(); m.lathe([(.206, .355), (.216, .37), (.212, .44), (.222, .455)], 'gold', 20); m.lathe([(.2, .355), (.206, .455)], 'gold', 20)
    for i in range(8):
        a = math.pi / 2 + i * math.pi / 4; h = .2 if i % 2 == 0 else .12; c, s = math.cos(a), math.sin(a); d = .075
        m.hull([(.212 * math.cos(a + t), .212 * math.sin(a + t), .445) for t in (-d * 3, d * 3)] + [(.2 * math.cos(a + t), .2 * math.sin(a + t), .445) for t in (-d * 3, d * 3)] + [(.235 * c, .235 * s, .45 + h), (.228 * c, .228 * s, .45 + h)], 'gold'); m.ball((.236 * c, .236 * s, .46 + h), .022, 'white' if i % 2 else 'glow', 7, 5); m.ball((.215 * c, .215 * s, .41), .02, 'glow' if i % 2 else 'red', 6, 4)
    for a, z in ((.7, .37), (.95, .385), (3.6, .38), (4.1, .37), (5.3, .385)): m.at(.216 * math.cos(a), .216 * math.sin(a), z, rz=a, ry=math.pi / 2); m.lathe([(.028, 0), (.016, .028), (.011, .024), (0, .01)], 'bone', 7); m.pop()
    m.tube([(-.2, .08, .44), (-.225, .07, .34), (-.215, .1, .2), (-.23, .08, .06)], [.012, .02, .016, .004], 'leaf_dark', 5); m.tube([(.15, -.16, .45), (.17, -.18, .28), (.15, -.2, .1)], [.012, .02, .004], 'leaf', 5); return m.build('hat_crown', 38)

# shoulder company: feet at the origin, looking forward
def pet_crab():
    m = MB(); m.ball((0, 0, .07), (.105, .075, .05), 'octo', 12, 6)
    for s in (-1, 1):
        m.tube([(s * .035, .05, .1), (s * .04, .065, .15)], .009, 'octo', 5); m.ball((s * .04, .067, .16), .02, 'white', 7, 5); m.ball((s * .04, .084, .162), .01, 'black', 5, 4)
        m.tube([(s * .08, .04, .07), (s * .15, .08, .1), (s * .15, .12, .14)], [.018, .018, .02], 'octo', 6); m.hull([(s * .15 + x, .12 + y, .15 + z) for x, y, z in ((-.03, 0, 0), (.03, 0, 0), (0, -.02, 0), (0, .02, 0), (-.035, .01, .06), (-.012, .01, .085))], 'red'); m.hull([(s * .15 + x, .12 + y, .15 + z) for x, y, z in ((0, -.015, .01), (0, .015, .01), (.032, .01, .05), (.018, .01, .08), (.036, .0, .02))], 'red')
        for k in range(3): m.tube([(s * .085, .02 - k * .035, .06), (s * .15, .02 - k * .05, .075), (s * .175, .02 - k * .06, 0)], [.013, .011, .003], 'octo', 5)
    return m.build('pet_crab', 45)

def pet_parrot():
    m = MB(); m.ball((0, -.01, .15), (.07, .075, .12), 'red', 10, 8); m.ball((0, .035, .29), (.06, .062, .062), 'red', 10, 7); m.ball((0, .05, .14), (.052, .05, .085), 'gold', 8, 6)
    m.hull([(0, .13, .3), (-.022, .085, .315), (.022, .085, .315), (0, .13, .27), (0, .115, .245), (-.018, .085, .275), (.018, .085, .275)], 'black')
    for s in (-1, 1): m.ball((s * .045, .065, .305), .02, 'white', 6, 5); m.ball((s * .056, .073, .306), .01, 'black', 5, 4); m.hull([(s * a, y, z) for a, y, z in ((.06, .03, .23), (.08, -.03, .2), (.075, -.05, .09), (.05, -.13, .02), (.055, .02, .12), (.045, -.08, .14))], 'teal'); m.tube([(s * .03, .02, .05), (s * .03, .04, 0)], .01, 'gold', 5); m.slab([(s * .008, -.05, .08), (s * .045, -.05, .08), (s * .03, -.17, -.16), (s * .01, -.16, -.17)], (0, -.014, 0), 'teal' if s < 0 else 'green')
    m.tube([(0, .0, .345), (0, -.05, .39), (0, -.09, .375)], [.02, .016, .003], 'gold', 5); return m.build('pet_parrot', 45)

def pet_monkey():
    m = MB(); m.ball((0, -.01, .13), (.075, .07, .11), 'fur', 10, 7); m.lathe([(.077, .1), (.082, .15), (.07, .2)], 'red', 10); m.ball((0, .02, .3), (.078, .074, .078), 'fur', 11, 8); m.ball((0, .06, .285), (.055, .045, .055), 'skin_tan', 9, 6)
    for s in (-1, 1): m.ball((s * .085, .01, .305), (.02, .014, .03), 'skin_tan', 7, 5); m.ball((s * .024, .1, .305), .013, 'black', 6, 4); m.tube([(s * .07, .0, .2), (s * .12, .05, .13), (s * .07, .1, .1)], [.024, .02, .016], 'fur', 6); m.tube([(s * .05, .0, .06), (s * .1, .08, .07), (s * .06, .09, 0)], [.032, .026, .018], 'fur', 6)
    m.tube([(0, -.07, .05), (.0, -.17, .04), (.04, -.21, .15), (.02, -.17, .25), (-.03, -.18, .22)], [.018, .016, .014, .012, .008], 'fur', 6); m.lathe([(.045, .365), (.035, .43), (0, .43)], 'red', 10); m.tube([(0, 0, .43), (.03, -.02, .44), (.045, -.03, .38)], [.004, .005, .01], 'gold', 5); return m.build('pet_monkey', 45)

def p_pump():   # elm-tree pump: two barrels and a rocking brake, worked from either side
    root = empty('pump'); m = MB(); m.box((0, 0, .06), (.9, .62, .12), 'wood_dark', .02)
    for s in (-1, 1):
        m.at(s * .2, 0, 0); m.lathe([(.13, .1), (.13, .78), (.16, .8), (.16, .86), (.1, .87), (.09, .8)], 'wood', 12)
        for z in (.25, .55): m.tube(ring(.137, z, 14), .014, 'iron', 5, False)
        m.pop()
    for y in (-.2, .2): m.box((0, y, .62), (.09, .07, 1.05), 'wood_dark', .01)
    m.tube([(0, .1, .42), (0, .34, .4), (0, .42, .34)], [.05, .05, .055], 'copper', 8); m.build('pump_base', 38, parent=root)
    m = MB(); m.tube([(-.95, 0, -.04), (0, 0, .06), (.95, 0, -.04)], [.035, .05, .035], 'wood', 8); m.tube([(0, -.26, 0), (0, .26, 0)], .028, 'iron', 8)
    for s in (-1, 1): m.tube([(s * .93, -.34, -.04), (s * .93, .34, -.04)], .028, 'wood_light', 8); m.tube([(s * .2, 0, .03), (s * .2, 0, -.32)], .016, 'iron', 6)
    b = m.build('pump_brake', 38, parent=root); b.location = (0, 0, 1.08); return root

def fig_octopus():
    m = MB(); m.ball((0, .3, 1.15), (.42, .42, .5), 'purple', 13, 9); m.ball((0, .5, .72), (.34, .3, .26), 'purple', 12, 7)
    for s in (-1, 1): m.ball((s * .2, .72, .95), .11, 'gold', 9, 6); m.ball((s * .21, .81, .955), (.04, .04, .075), 'black', 7, 5)
    for i in range(6):
        s = -1 if i % 2 else 1; k = i // 2; x = .16 + k * .13; pts = [(s * x, .55 - k * .1, .62), (s * (x + .16), .62 - k * .2, .3), (s * (x + .1), .2 - k * .25, -.05), (s * (x + .02), -.35 - k * .12, -.2 + k * .15), (s * (x + .22), -.7 - k * .05, -.05 + k * .22), (s * (x + .26), -.55, .16 + k * .22)]
        m.tube(pts, [.16, .14, .115, .085, .055, .015], 'purple', 8); [m.ball(Vector(p) + Vector((s * .06, .05, -.04)), .045, 'octo_pale', 6, 4) for p in pts[1:4]]
    m.tube([(0, .3, .6), (0, -.4, .2), (0, -.9, .1)], [.28, .24, .16], 'purple', 9); [m.ball(p, .05, 'octo_pale', 6, 4) for p in ((.2, .35, 1.52), (-.12, .3, 1.62), (.05, .02, 1.55), (-.28, .2, 1.4))]; return m.build('fig_octopus', 50)

def fig_phoenix():
    m = MB(); m.tube([(0, -.8, -.1), (0, -.1, .25), (0, .3, .75), (0, .45, 1.15), (0, .62, 1.38)], [.12, .3, .3, .17, .13], 'red', 10); m.ball((0, .66, 1.45), (.16, .19, .16), 'red', 10, 7); m.hull([(0, 1.02, 1.36), (-.06, .8, 1.5), (.06, .8, 1.5), (0, .8, 1.36), (0, .98, 1.44)], 'gold')
    for i in range(3): m.tube([(0, .58 - i * .06, 1.55), (0, .45 - i * .12, 1.8 - i * .06), (0, .28 - i * .14, 1.86 - i * .12)], [.04, .045, .006], 'gold' if i % 2 else 'ember', 6)
    for s in (-1, 1):
        m.ball((s * .12, .76, 1.49), .035, 'black', 6, 5)
        for i in range(6): t = i / 5; m.slab([(s * .2, .25 - t * .3, .95 - t * .35), (s * (.95 - t * .25), -.25 - t * .55, 1.55 - t * 1.0), (s * (.72 - t * .22), -.45 - t * .5, 1.3 - t * 1.0)], (0, .05, .02), ('red', 'ember', 'gold')[i % 3])
    for i in range(5): x = (i - 2) * .12; m.tube([(x, -.6, 0), (x * 1.8, -1.0, -.1), (x * 2.6, -1.25, .1)], [.09, .07, .01], ('gold', 'ember')[i % 2], 6)
    return m.build('fig_phoenix', 42)

def p_grapnel():
    m = MB(); m.tube([(0, 0, -.3), (0, 0, .34)], .05, 'iron', 8); m.tube([(.09 * math.cos(a), 0, .42 + .09 * math.sin(a)) for a in [2 * math.pi * i / 10 for i in range(11)]], .024, 'iron', 6, False)
    for k in range(4): c, s = math.cos(k * math.pi / 2), math.sin(k * math.pi / 2); m.tube([(0, 0, -.28), (.17 * c, .17 * s, -.36), (.32 * c, .32 * s, -.24), (.38 * c, .38 * s, -.04)], [.05, .045, .035, .006], 'iron', 7)
    m.tube([(.06 * math.cos(a), .06 * math.sin(a), .3 - .012 * a) for a in [i * .7 for i in range(18)]], .02, 'rope', 5); return m.build('grapnel', 40)

def p_chest():
    root = empty('chest'); m = MB(); m.box((0, 0, .36), (1.4, .9, .72), 'wood', .04)
    for x in (-.6, 0, .6): m.box((x, 0, .36), (.14, .96, .76), 'gold', .02)
    m.box((0, 0, .7), (1.24, .74, .02), 'gold'); rnd = random.Random(3)
    for i in range(34): m.at(rnd.uniform(-.55, .55), rnd.uniform(-.3, .3), .72 + rnd.uniform(0, .13), rx=rnd.uniform(-.6, .6), ry=rnd.uniform(-.6, .6)); m.lathe([(0, 0), (.09, 0), (.09, .025), (0, .025)], 'gold', 8); m.pop()
    m.ball((.2, .1, .84), .1, 'port_lid', 6, 4); m.ball((-.3, -.05, .85), .09, 'glow', 6, 4); m.build('chest_base', 35, parent=root)
    m = MB(); n = 8; arc = [(.45 * math.cos(math.pi * i / n), .4 * math.sin(math.pi * i / n)) for i in range(n + 1)]
    m.slab([(-.7, .45 + y, z) for y, z in arc], (1.4, 0, 0), 'wood')
    for x in (-.6, 0, .6): m.slab([(x - .07, .45 + y * 1.06, z * 1.06) for y, z in arc], (.14, 0, 0), 'gold')
    m.box((0, .93, .0), (.24, .08, .26), 'gold', .02); m.ball((0, .98, -.02), .04, 'black', 6, 4)
    l = m.build('chest_lid', 35, parent=root); l.location = (0, -.45, .74); return root

def p_tentacle():
    """12 nested segments: the game curls the chain"""
    root = empty('tentacle'); par = root; n = 12; seg = 2.1; rr = lambda i: 1.5 * (1 - i / n) ** .85 + .1
    for i in range(n):
        m = MB(); r0, r1 = rr(i), rr(i + 1) if i < n - 1 else .04
        m.ball((0, 0, 0), r0 * 1.0, 'tentacle', 10, 6); m.tube([(0, 0, 0), (0, 0, seg * .5), (0, 0, seg)], [r0, (r0 + r1) / 2 * 1.03, r1], 'tentacle', 10, False)
        for k in range(3):
            for sx in (-1, 1): r = lerp_(r0, r1, k / 3); m.at(sx * r * .45, r * .86, seg * (k + .3) / 3, rx=-math.pi / 2, s=max(.12, r * .34)); m.lathe([(.9, -.2), (1, .15), (.7, .32), (.35, .1), (0, .05)], 'sucker', 8); m.pop()
        o = m.build(f't{i}', 60, parent=par); o.location = (0, 0, 0 if i == 0 else seg); par = o
    return root
def lerp_(a, b, t): return a + (b - a) * t

def p_narwhal():
    m = MB(); n = 26
    m.tube([(0, 0, 0), (0, 1.0, .06), (0, 5.2, .5)], [.34, .26, .03], 'bone', 10)
    m.tube([((.33 * (1 - i / n) + .02) * math.cos(i * .95), 5.0 * i / n, .48 * i / n + (.33 * (1 - i / n) + .02) * math.sin(i * .95)) for i in range(n)], [.07 * (1 - i / n) + .015 for i in range(n)], 'ice', 5)
    m.lathe([(0, 0)], 'gold') if False else None; m.ball((0, 0, 0), (.5, .5, .5), 'iron', 10, 7)
    return m.build('narwhal', 50)

def p_gull():
    root = empty('gull'); m = MB(); m.hull([(0, .42, .02), (.09, .2, .06), (-.09, .2, .06), (0, .22, .12), (.1, -.05, .05), (-.1, -.05, .05), (0, -.1, .12), (0, -.05, -.07), (.09, -.5, .04), (-.09, -.5, .04)], 'white'); m.hull([(0, .55, 0), (.03, .4, .03), (-.03, .4, .03), (0, .41, -.02)], 'gold'); m.build('gull_body', 50, parent=root)
    for s, nm in ((-1, 'wingL'), (1, 'wingR')):
        m = MB(); m.grid([[(0, .16, 0), (0, -.12, 0)], [(s * .5, .2, .06), (s * .5, -.1, .05)]], 'white'); m.grid([[(s * .5, .2, .06), (s * .5, -.1, .05)], [(s * 1.05, -.02, 0), (s * 1.02, -.14, 0)]], 'iron'); o = m.build(nm, 30, parent=root); o.location = (s * .07, 0, .07)
    return root

def fig_lion():
    m = MB(); m.ball((0, .45, .75), (.44, .3, .48), 'gold', 11, 7)
    for i in range(12): a = 2 * math.pi * i / 12; m.tube([(.3 * math.cos(a), .42, .75 + .32 * math.sin(a)), (.58 * math.cos(a), .3, .75 + .6 * math.sin(a))], [.15, .02], 'gold', 6)
    m.box((0, .8, .68), (.34, .3, .26), 'gold', .08); m.ball((0, .97, .77), .07, 'black', 8, 5); m.box((0, .84, .54), (.24, .22, .06), 'port_lid', .02)
    for s in (-1, 1): m.ball((s * .17, .72, .9), .06, 'white', 8, 5); m.ball((s * .17, .765, .9), .035, 'black', 6, 4); m.tube([(s * .25, .1, .4), (s * .32, .62, .22), (s * .3, .75, .3)], [.2, .15, .13], 'gold', 7); m.ball((s * .3, 1.18, 1.18) if False else (s * .33, .42, 1.17), .11, 'gold', 7, 5)
    m.hull([(s * a, y, z) for s in (-1, 1) for a, y, z in ((.32, .3, .6), (.3, -.6, .5), (.2, -.9, .1), (.3, .3, 0), (.2, -.6, -.2))], 'gold'); return m.build('fig_lion', 45)

def fig_mermaid():
    m = MB(); m.tube([(0, .55, .95), (0, .42, .55), (0, .12, .1), (0, -.3, -.35), (0, -.65, -.6), (0, -.6, -.95)], [.15, .23, .3, .22, .12, .04], 'teal', 9)
    m.tube([(0, .72, 1.3), (0, .58, 1.0), (0, .47, .7)], [.16, .2, .17], 'purple', 9); m.tube([(0, .72, 1.28), (0, .77, 1.45)], [.12, .07], 'skin', 9); m.lathe([(.001, 0)], 'gold') if False else None; m.ball((0, .84, 1.6), (.17, .18, .21), 'skin', 10, 7)
    for s in (-1, 1): m.tube([(s * .2, .66, 1.3), (s * .36, .4, 1.05), (s * .3, .1, .9)], [.075, .06, .05], 'skin', 7); m.ball((s * .065, .995, 1.62), .025, 'black', 6, 4); m.slab([(0, -.6, -.9), (s * .5, -.75, -1.25), (s * .34, -.55, -1.05)], (0, .05, 0), 'teal'); m.tube([(s * .1, .75, 1.75), (s * .22, .55, 1.5), (s * .25, .3, 1.1), (s * .1, .05, .75)], [.12, .14, .12, .02], 'gold', 7)
    m.ball((0, .76, 1.68), (.2, .2, .2), 'gold', 10, 6); return m.build('fig_mermaid', 50)

def fig_dragon():
    m = MB(); m.tube([(0, -.6, -.2), (0, .0, .1), (0, .35, .55), (0, .35, 1.05), (0, .7, 1.4)], [.34, .32, .27, .22, .2], 'green', 9)
    m.hull([(s * a, y, z) for s in (-1, 1) for a, y, z in ((.22, .65, 1.6), (.24, .7, 1.35), (.12, 1.35, 1.45), (.12, 1.35, 1.34), (.16, 1.0, 1.58))], 'green'); m.hull([(s * a, y, z) for s in (-1, 1) for a, y, z in ((.18, .7, 1.3), (.09, 1.25, 1.16), (.09, 1.25, 1.1), (.16, .72, 1.18))], 'green'); m.box((0, 1.0, 1.29), (.16, .5, .06), 'port_lid')
    for s in (-1, 1):
        m.tube([(s * .14, .66, 1.6), (s * .26, .35, 1.85), (s * .22, .1, 2.15)], [.075, .05, .01], 'gold', 6); m.ball((s * .17, .98, 1.56), .06, 'ember', 6, 5); m.slab([(s * .22, .6, 1.5), (s * .6, .2, 1.65), (s * .5, .2, 1.3), (s * .24, .55, 1.28)], (0, .04, 0), 'port_lid')
        for i in range(4): m.tube([(s * .1, 1.28 - i * .13, 1.36), (s * .1, 1.29 - i * .13, 1.25)], [.03, .003], 'white', 5)
    for i in range(6): t = i / 5; m.slab([(-.025, -.15 + .3 * t, .32 + .9 * t), (-.025, -.35 + .3 * t, .55 + .95 * t), (-.025, .05 + .3 * t, .55 + .95 * t)], (.05, 0, 0), 'gold')
    return m.build('fig_dragon', 45)

def fig_skull():
    m = MB(); m.ball((0, .4, .95), (.42, .5, .44), 'bone', 14, 9); m.box((0, .66, .52), (.44, .42, .34), 'bone', .08); m.box((0, .7, .27), (.4, .36, .13), 'bone', .04)
    for s in (-1, 1): m.ball((s * .17, .8, .9), (.13, .1, .14), 'black', 9, 6); m.ball((s * .17, .86, .9), .045, 'ember', 6, 5); m.tube([(s * .36, .3, 1.15), (s * .8, .2, 1.4), (s * .85, .3, 1.85)], [.14, .1, .01], 'black', 7); m.tube([(-s * .75, .2, -.1), (s * .7, .2, .65)], .08, 'bone', 7); m.ball((s * .75, .2, .7), .13, 'bone', 7, 5); m.ball((-s * .78, .2, -.12), .13, 'bone', 7, 5)
    m.hull([(-.05, .87, .66), (.05, .87, .66), (0, .89, .78)], 'black'); [m.box((x, .88, .45), (.075, .06, .15), 'white', .015) for x in (-.15, -.05, .05, .15)]; m.tube([(0, .2, .8), (0, -.6, .1)], [.25, .2], 'wood_dark', 8); return m.build('fig_skull', 45)

ALL = dict(cannon=p_cannon, crate=p_crate, keg=p_keg, chest=p_chest, tentacle=p_tentacle, narwhal=p_narwhal, gull=p_gull, fig_lion=fig_lion, fig_mermaid=fig_mermaid, fig_dragon=fig_dragon, fig_skull=fig_skull, pistol=p_pistol, rifle=p_rifle, cutlass=p_cutlass, grapnel=p_grapnel, pump=p_pump, fig_octopus=fig_octopus, fig_phoenix=fig_phoenix,
    blade_rapier=blade_rapier, blade_sawfish=blade_sawfish, blade_axe=blade_axe, blade_ember=blade_ember, pet_crab=pet_crab, pet_parrot=pet_parrot, pet_monkey=pet_monkey,
    hat_straw=hat_straw, hat_bandana=hat_bandana, hat_topper=hat_topper, hat_shark=hat_shark, hat_octopus=hat_octopus, hat_crown=hat_crown)
SMALL = ('pistol', 'rifle', 'cutlass', 'blade', 'pet', 'hat')

def build_all(only=None, pv=None):
    reset(); root = empty('props')
    for k, fn in ALL.items():
        o = fn(); obs = [x for x in tree_of(o) if x.type == 'MESH']; bake_ao(obs, dist=2 if k == 'tentacle' else .12 if k.split('_')[0] in SMALL else .8, strength=.65, floor=.35); o.parent = root
    export(root, 'props')
    for i, k in enumerate(ALL): o = bpy.data.objects[k]; o.location = ((i % 6) * 3.2, -(i // 6) * 4, 0)
    bpy.data.objects['tentacle'].location = (22, 3, 0)
    save_scene('props')
    if pv:
        shop = [k for k in ALL if k.split('_')[0] in ('blade', 'pet', 'hat')]
        for i, k in enumerate(shop): o = bpy.data.objects[k]; row = i // 7; o.location = (60 + (i % 7) * .85, 0, 1.5 - row * 1.15 - (.35 if k[:3] == 'hat' else 0)); o.rotation_euler = (.5 if k[:5] == 'blade' else 0, 0, -.5)
        for i, k in enumerate(('fig_octopus', 'fig_phoenix', 'pump')): o = bpy.data.objects[k]; o.location = (80 + i * 2.6, 0, 0); o.rotation_euler = (0, 0, -.6)
        preview(f'{pv}/shop.png', (62.3, 7, 1.5), (62.5, 0, 1.0), 45, (1600, 760), sun=(30, 40, 45), water=-3)
        preview(f'{pv}/figs.png', (82, 9, 2.2), (82.5, 0, .7), 42, (1400, 700), sun=(30, 40, 45), water=-3)
        preview(f'{pv}/props.png', (11, 15, 7), (9, -1.5, .8), 40, (1500, 800), sun=(30, 40, 45), water=-1)
        for k, at, rz in (('pistol', (40, 0, .35), -1.35), ('rifle', (50, 0, 0), -1.35), ('cutlass', (40, -.1, 0), -1.5), ('grapnel', (41.05, 0, .1), .4)): o = bpy.data.objects[k]; o.location = at; o.rotation_euler = (0, 0, rz)
        preview(f'{pv}/weapons.png', (40.5, 2.2, .75), (40.5, 0, .12), 50, (1400, 700), sun=(30, 40, 45), water=-1)
        preview(f'{pv}/rifle.png', (50.27, 1.75, .45), (50.27, 0, .04), 50, (1400, 600), sun=(30, 40, 45), water=-1)
