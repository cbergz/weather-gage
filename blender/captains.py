"""Chunky captains, ~1.85 m. Every limb is its own node with the pivot at the joint, so the game
animates them procedurally (walk, steer, fire) with no skeleton."""
from lib import *

CAPTAINS = {
    'nelson':    dict(coat='navy', facing='white', vest='white', legs='white', boots='black', skin='skin', hair='hair_grey', hat='bicorne', epaulettes=2, medals=True, empty_sleeve=True, stock='white'),
    'blackbeard':dict(coat='crimson', facing='black', vest='leather', legs='black', boots='leather', skin='skin_tan', hair='hair_black', hat='tricorne', hat_trim='gold', beard='huge', bandolier=True, belt=True),
    'aubrey':    dict(coat='navy', facing='white', vest='cream', legs='cream', boots='black', skin='skin', hair='hair_blond', hat=None, queue=True, epaulettes=2, spyglass=True, stock='black', sideburns=True),
    'bonny':     dict(coat='green', facing='cream', vest='cream', legs='leather', boots='black', skin='skin', hair='hair_red', hat='tricorne', hat_trim='cream', long_hair=True, belt=True, slim=True, feather='red'),
    'zheng':     dict(coat='red', facing='gold', vest='red', legs='black', boots='black', skin='skin', hair='hair_black', hat='phoenix', robe=True, bun=True, belt=True, slim=True, cape='purple'),
    'omalley':   dict(coat='teal', facing='gold', vest='cream', legs='leather', boots='leather', skin='skin', hair='hair_red', hat=None, headband=True, long_hair=True, braid=True, cape='green', belt=True, slim=True, fur=True),
}

def hat_brim(m, mat, trim, corners, r0, r1, up, front, twist=0, n=36):
    """cocked hat: the brim folds up between 'corners' points"""
    inner, outer, top = [], [], []
    for i in range(n):
        a = 2 * math.pi * i / n; c = (.5 + .5 * math.cos(corners * (a - front))) ** 1.4
        r = r1 * c + (r0 * 1.12) * (1 - c); z = up * (1 - c) ** .8
        inner.append((r0 * math.cos(a), r0 * math.sin(a), 0)); outer.append((r * math.cos(a), r * math.sin(a), z))
    m.grid([inner, outer], mat, closed=True); m.grid([[(x * .94, y * .94, z + .035) for x, y, z in inner], [(x * .94, y * .94, z + .012) for x, y, z in outer]], mat, closed=True)
    m.tube(outer + outer[:1], .016, trim, 5, False)

def person(k, name=None):
    c = dict(CAPTAINS[k], coat='coat_' + k); root = empty(name or 'captain'); g = c.get; slim = g('slim'); w = .86 if slim else 1.0
    # torso ------------------------------------------------------------------
    m = MB()
    m.hull([(x * w, y, z) for x, y, z in [(sx * a, sy * b, zz) for sx in (-1, 1) for sy in (-1, 1) for a, b, zz in ((.23, .15, .80), (.25, .17, .95), (.31, .18, 1.22), (.28, .16, 1.33), (.12, .10, 1.39))]], c['coat'])
    m.hull([(x * w, y, z) for x, y, z in [(sx * a, b, zz) for sx in (-1, 1) for a, b, zz in ((.11, .165, .84), (.12, .195, 1.05), (.13, .195, 1.24), (.07, .13, 1.36), (.11, .1, .84), (.07, .08, 1.36))]], c['vest'])
    for sx in (-1, 1) if not g('robe') else ():  # lapels
        m.hull([(sx * w * x, y, z) for x, y, z in [(.10, .19, 1.33), (.21, .165, 1.33), (.22, .185, 1.15), (.13, .205, .95), (.10, .205, .95), (.13, .165, 1.33), (.17, .16, 1.1)]], c['facing'])
        for i in range(4): m.ball((sx * w * (.165 - .008 * i), .207, 1.24 - i * .085), .014, 'gold', 6, 4)
    m.lathe([(.115, 1.32), (.125, 1.40), (.11, 1.44)], g('stock') or c['vest'], 10)
    m.ball((0, .1, 1.35), (.06, .06, .06), g('stock') or c['vest'], 8, 5)
    # coat skirts or robe
    if g('robe'):
        m.lathe([(.36, .16), (.33, .5), (.25, .86)], c['coat'], 12); m.lathe([(.375, .14), (.367, .24)], 'gold', 12)
        m.box((0, .26, .5), (.15, .16, .62), 'gold', .02, .8)
    else:
        for a0, a1 in ((-math.pi * 1.18, -math.pi / 2 - .1), (-math.pi / 2 + .1, math.pi * .18)):
            n = 6; rr = [[(r * w * math.cos(t), r * .82 * math.sin(t), z) for t in [a0 + (a1 - a0) * i / n for i in range(n + 1)]] for r, z in ((.36, .42), (.32, .62), (.255, .86))]
            m.grid(rr, c['coat']); m.grid([[(x * .95, y * .95, z) for x, y, z in r] for r in rr], c['facing']); m.tube(rr[0], .014, 'gold' if c['facing'] != 'black' else 'black', 5, False)
    if g('belt'): m.lathe([(.262 * w, .84), (.27 * w, .92)], 'leather', 14) ; m.box((0, .225, .88), (.1, .06, .09), 'gold', .015)
    if g('bandolier'):
        m.tube([(-.25, .1, 1.32), (-.13, .215, 1.2), (.06, .225, 1.02), (.24, .14, .88)], .035, 'leather', 5)
        for i in range(3): p = Vector((-.13, .23, 1.2)).lerp(Vector((.1, .235, .98)), i / 2); m.tube([p + Vector((-.05, .02, .05)), p + Vector((.05, .02, -.07))], .022, 'iron', 6); m.box(p + Vector((.06, .02, -.1)), (.05, .04, .08), 'wood', .01)
    if g('epaulettes'):
        for sx in (-1, 1): m.ball((sx * .31, 0, 1.335), (.1, .1, .045), 'gold', 10, 5); m.lathe([(.001, 0)], 'gold') if False else None; [m.tube([(sx * .31 + .095 * math.cos(a), .095 * math.sin(a), 1.33), (sx * .32 + .11 * math.cos(a), .11 * math.sin(a), 1.265)], .014, 'gold', 4) for a in [2 * math.pi * i / 10 for i in range(10)]]
    if g('medals'):
        m.tube([(.21, .12, 1.33), (.08, .22, 1.12), (-.12, .22, .93), (-.24, .13, .84)], .028, 'red', 5)
        for i, (x, z) in enumerate([(-.17, 1.2), (-.2, 1.09), (-.13, 1.1)]): m.at(x, .2, z, rx=-math.pi / 2).lathe([(.045, 0), (.045, .02), (0, .03)], 'gold' if i else 'silver', 8); m.pop()
    if g('cape'):
        rr = [[(r * w * math.cos(t), r * .9 * math.sin(t) - .03, z) for t in [-math.pi * (.04 + .92 * i / 9) for i in range(10)]] for r, z in ((.46, .3), (.40, .75), (.31, 1.2), (.2, 1.38))]
        m.grid(rr, g('cape')); m.tube(rr[0], .018, 'gold', 5, False)
        m.ball((-.17, .13, 1.34), .035, 'gold', 8, 5)
    if g('fur'): m.tube([(.3 * w * math.cos(a), .2 * math.sin(a) - .02, 1.34 + .02 * math.sin(5 * a)) for a in [math.pi * (.75 + 1.5 * i / 12) for i in range(13)]], .07, 'hair_grey', 6)
    # sword on the left hip
    m.tube([(-.3 * w, .05, .86), (-.36 * w, -.42, .42)], [.024, .014], 'black' if k != 'zheng' else 'red', 6)
    torso = m.build('torso', 40, parent=root)
    m = MB(); m.tube([(-.3 * w, .05, .86), (-.28 * w, .17, .95)], .02, 'gold', 6); m.ball((-.295 * w, .08, .88), .045, 'gold', 8, 5); m.build('hilt', 40, parent=torso)   # its own node: hidden while the cutlass is drawn
    # head (pivot at the neck) ------------------------------------------------
    m = MB(); m.at(0, 0, 0); hr = c['hair']; sk = c['skin']
    m.tube([(0, 0, -.06), (0, 0, .06)], .085, sk, 8)
    m.hull([(sx * a, y, z) for sx in (-1, 1) for a, y, z in ((.10, .13, .03), (.13, .16, .12), (.165, .13, .24), (.15, .14, .36), (.10, .10, .44), (.10, -.12, .44), (.165, -.15, .32), (.16, -.12, .14), (.09, -.06, .03), (.18, 0, .28), (.05, .165, .04))], sk)
    if slim: m.ball((0, .172, .205), (.022, .03, .024), sk, 8, 6); m.tube([(0, .165, .21), (0, .155, .28)], [.017, .01], sk, 6)
    else: m.tube([(0, .155, .285), (0, .19, .215)], [.016, .026], sk, 7); m.ball((0, .19, .205), (.036, .034, .03), sk, 9, 6)
    for sx in (-1, 1):
        m.ball((sx * .07, .155, .265), (.033, .02, .036), 'white', 8, 6); m.ball((sx * .07, .172, .262), (.018, .012, .024), 'black', 8, 6)
        m.tube([(sx * .032, .172, .335 if slim else .322), (sx * .075, .172, .345 if slim else .338), (sx * .115, .15, .325 if slim else .32)], [.008, .010, .005] if slim else [.012, .016, .008], hr, 5)
        m.ball((sx * .18, -.01, .25), (.03, .045, .055), sk, 8, 5); m.ball((sx * .105, .143, .185), (.034, .02, .026), 'cheek', 8, 5)
    if g('beard') != 'huge': m.tube([(-.05, .165, .115), (0, .176, .105), (.05, .165, .115)], [.008, .016 if slim else .013, .008], 'red' if slim else 'cheek', 5)
    # hair
    m.ball((0, -.035, .29), (.195, .185, .2), hr, 14, 7, z0=.05)
    m.hull([(sx * a, y, z) for sx in (-1, 1) for a, y, z in ((.18, -.02, .36), (.17, -.17, .32), (.13, -.19, .1), (.17, -.08, .14), (.1, -.2, .3))], hr)
    if g('sideburns') or k == 'nelson':
        for sx in (-1, 1): m.hull([(sx * a, y, z) for a, y, z in ((.18, .06, .33), (.175, .08, .19), (.17, 0, .19), (.19, 0, .33), (.16, .09, .3))], hr)
    if g('queue'):
        m.tube([(0, -.2, .2), (0, -.25, .1), (0, -.24, -.06), (0, -.22, -.2)], [.05, .05, .042, .012], hr, 7); m.box((0, -.25, .13), (.15, .04, .06), 'black', .01); m.ball((0, .1, .43), (.12, .07, .05), hr, 10, 5)
    if g('long_hair'):
        for i, (x, y0) in enumerate([(-.17, -.02), (-.12, -.14), (0, -.18), (.12, -.14), (.17, -.02)]):
            m.tube([(x, y0, .32), (x * 1.18, y0 - .04, .12), (x * 1.25, y0 - .05, -.08), (x * 1.05, y0 - .06, -.26 - .05 * (i % 2))], [.07, .075, .06, .012], hr, 6)
        m.hull([(sx * a, y, z) for sx in (-1, 1) for a, y, z in ((.17, .1, .42), (.02, .17, .44), (.05, .16, .39), (.17, .1, .33), (.1, .0, .49))], hr)
    if g('braid'): m.tube([(.17, .06, .2), (.21, .13, .05), (.2, .18, -.12), (.18, .19, -.26)], [.04, .04, .034, .012], hr, 6); m.ball((.185, .19, -.2), .03, 'gold', 6, 4)
    if g('headband'): m.lathe([(.2, .335), (.203, .385)], 'gold', 16); m.ball((0, .2, .36), .03, 'teal', 8, 5)
    if g('beard') == 'huge':
        m.hull([(sx * a, y, z) for sx in (-1, 1) for a, y, z in ((.17, .06, .24), (.12, .17, .15), (.05, .19, .17), (.17, .02, .06), (.17, .14, 0), (.1, .22, -.06), (.05, .2, -.24), (.02, .16, -.32), (.1, .1, -.12))], hr)
        for sx in (-1, 1):
            m.tube([(sx * .015, .2, .155), (sx * .09, .21, .14), (sx * .15, .18, .1)], [.02, .028, .008], hr, 6)
            m.tube([(sx * .09, .22, .02), (sx * .12, .24, -.12), (sx * .1, .25, -.26)], [.035, .032, .01], hr, 6); m.ball((sx * .108, .25, -.17), .026, 'red', 6, 4)
            m.tube([(sx * .19, .1, .34), (sx * .25, .16, .4)], .012, 'rope', 5); m.ball((sx * .255, .165, .41), .024, 'ember', 6, 4)  # the slow-match fuses
    m.pop(); head = m.build('head', 42, parent=root); head.location = (0, 0, 1.40)
    # their own hat is a node of its own, so another can take its place
    m = MB(); m.at(0, 0, 0)
    if g('bun'): m.ball((0, -.06, .54), (.09, .09, .08), hr, 10, 6)
    if g('hat') == 'tricorne':
        m.at(0, -.01, .375, rx=.06); m.lathe([(.205, 0), (.2, .1), (.15, .17), (0, .19)], 'black', 16); hat_brim(m, 'black', g('hat_trim'), 3, .2, .40, .17, math.pi / 2)
        if g('feather'): m.tube([(-.17, -.02, .1), (-.24, -.14, .24), (-.24, -.3, .3), (-.2, -.42, .24)], [.02, .05, .055, .01], g('feather'), 6)
        if k == 'blackbeard': m.ball((0, .19, .13), (.042, .02, .045), 'bone', 8, 6); m.box((0, .2, .085), (.045, .025, .03), 'bone', .005); [m.ball((sx * .017, .208, .133), .011, 'black', 6, 4) for sx in (-1, 1)]
        m.pop()
    if g('hat') == 'bicorne':   # worn athwart, the way Nelson wore his
        m.at(0, 0, .385); m.lathe([(.2, 0), (.19, .13), (.1, .2), (0, .21)], 'black', 16); hat_brim(m, 'black', 'gold', 2, .2, .46, .31, 0)
        m.box((.11, .2, .2), (.05, .03, .2), 'gold', .01); m.ball((.11, .2, .33), (.05, .03, .06), 'silver', 8, 5); m.tube([(.11, .19, .34), (.13, .18, .44)], [.02, .035], 'white', 6); m.pop()
    if g('hat') == 'phoenix':
        m.lathe([(.205, .36), (.212, .42), (.19, .45)], 'gold', 16)
        for i in range(5): a = math.pi / 2 + (i - 2) * .42; m.hull([(.2 * math.cos(a + d), .2 * math.sin(a + d), .43) for d in (-.14, .14)] + [(.19 * math.cos(a), .19 * math.sin(a), .43), (.23 * math.cos(a), .23 * math.sin(a), .6 - .05 * abs(i - 2))], 'gold'); m.ball((.215 * math.cos(a), .215 * math.sin(a), .45), .022, 'red', 6, 4)
        for sx in (-1, 1): m.tube([(sx * .2, .04, .4), (sx * .26, .05, .3), (sx * .26, .05, .14)], .012, 'gold', 5); m.ball((sx * .26, .05, .12), .025, 'red', 6, 4)
    m.pop()
    if m.faces: m.build('hat', 42, parent=head)
    # arms --------------------------------------------------------------------
    for side, nm in ((-1, 'armL'), (1, 'armR')):
        m = MB(); r = .085 if not slim else .072
        m.ball((0, 0, 0), r * 1.12, c['coat'], 10, 6); m.tube([(0, 0, 0), (side * .05, .01, -.26), (side * .055, .05, -.47)], [r * 1.05, r, r * .95], c['coat'], 9)
        if g('empty_sleeve') and side == 1:   # Nelson's right sleeve, pinned across the chest
            m = MB(); m.ball((0, 0, 0), r * 1.12, c['coat'], 10, 6); m.tube([(0, 0, 0), (.03, .1, -.2), (-.14, .2, -.22)], [r * 1.05, r * .85, r * .35], c['coat'], 9); m.ball((-.15, .205, -.22), .025, 'gold', 6, 4)
        else:
            m.tube([(side * .055, .045, -.42), (side * .057, .06, -.53)], [r * 1.2, r * 1.32], c['facing'] if c['facing'] != 'black' else 'gold', 9); m.tube([(side * .057, .06, -.53), (side * .057, .062, -.55)], [r * .9, r * .8], 'white', 8)
            m.ball((side * .058, .07, -.60), (.058, .062, .07), sk, 9, 6); m.ball((side * .02, .11, -.585), (.022, .035, .03), sk, 6, 4)
        o = m.build(nm, 42, parent=root); o.location = (side * .335 * w, 0, 1.25)
        if g('spyglass') and side == 1: m = MB(); m.at(.058, .1, -.61, rx=1.15); m.tube([(0, 0, -.12), (0, 0, .12)], .035, 'leather', 8); m.tube([(0, 0, .12), (0, 0, .3)], .028, 'gold', 8); m.lathe([(.04, -.14), (.04, -.1)], 'gold', 8); m.pop(); m.build('spyglass', 40, parent=o)
    for side, nm in ((-1, 'legL'), (1, 'legR')):
        m = MB(); m.tube([(0, 0, .02), (0, .01, -.38)], [.115 * w, .085], c['legs'], 9); m.tube([(0, .01, -.34), (0, .0, -.66)], [.1, .08], c['boots'], 9); m.lathe([(.108, -.36), (.112, -.31)], c['boots'], 9)
        m.hull([(sx * a, y, z) for sx in (-1, 1) for a, y, z in ((.075, -.09, -.80), (.085, .1, -.80), (.05, .19, -.80), (.045, .18, -.735), (.075, .06, -.68), (.07, -.09, -.66))], c['boots']); m.box((0, .13, -.72), (.08, .03, .05), 'gold', .01)
        o = m.build(nm, 42, parent=root); o.location = (side * .115 * w, 0, .80)
    obs = [o for o in tree_of(root) if o.type == 'MESH']; bake_ao(obs, dist=.45, strength=.7, floor=.35)
    return root

def build_all(only=None, pv=None):
    for k in CAPTAINS:
        if only and k not in only: continue
        reset(); r = person(k); export(r, 'captain_' + k)
    reset(); sheet = []
    for i, k in enumerate(CAPTAINS):
        r = person(k, 'captain_' + k); r.location = ((i - 2.5) * 1.15, 0, 0); r.rotation_euler = (0, 0, 0)
    save_scene('captains')
    if pv:
        preview(f'{pv}/captains.png', (.6, 8.4, 1.9), (0, 0, .98), 48, (1500, 620), sun=(30, 40, 35), water=0)
        preview(f'{pv}/captains_back.png', (-2, -8.4, 2.4), (0, 0, .98), 48, (1500, 620), sun=(-30, -40, 35), water=0)
