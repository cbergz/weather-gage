"""Small low-poly modelling toolkit used by every asset script.

Conventions (match the game): Blender +Y = forward/north, +X = starboard/east, +Z = up.
The glTF exporter turns that into three.js  -Z = forward, +X = starboard, +Y = up.
"""
import bpy, bmesh, math, os, json, random
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, 'public', 'models')
DATA = os.path.join(ROOT, 'src', 'shared', 'data')
SCENES = os.path.join(ROOT, 'blender', 'scenes')
for d in (MODELS, DATA, SCENES):
    os.makedirs(d, exist_ok=True)

# name: (hex, roughness, metallic, emission strength)
MATS = {
    # ship -- *_paint and sail are recoloured by the game's livery system
    'hull_paint': ('6b3f22', .75, 0, 0), 'stripe_paint': ('d9a63a', .7, 0, 0),
    'wood': ('8a5a33', .8, 0, 0), 'wood_dark': ('4a2d1a', .85, 0, 0), 'wood_light': ('b98a55', .8, 0, 0),
    'deck': ('c79e68', .85, 0, 0), 'boot': ('1d1a1a', .8, 0, 0), 'copper': ('a8623f', .5, .35, 0),
    'gold': ('e2a63a', .38, .5, 0), 'iron': ('2b2d33', .45, .6, 0), 'rope': ('5b4630', .95, 0, 0),
    'glass': ('ffd98a', .3, 0, 1.6), 'sail': ('f2e8d0', .9, 0, 0), 'port_lid': ('a32a22', .7, 0, 0),
    'black': ('17171b', .7, 0, 0), 'white': ('f3efe6', .7, 0, 0),
    # people
    'skin': ('e3ab84', .65, 0, 0), 'skin_tan': ('c98d63', .65, 0, 0), 'cheek': ('d9836b', .7, 0, 0),
    'navy': ('1f2f5c', .8, 0, 0), 'red': ('b3282d', .8, 0, 0), 'crimson': ('7d1620', .8, 0, 0),
    'green': ('2f6b4a', .8, 0, 0), 'teal': ('1f7f86', .8, 0, 0), 'cream': ('efe3c6', .85, 0, 0),
    'leather': ('5a3520', .6, 0, 0), 'hair_black': ('191516', .8, 0, 0), 'hair_red': ('b8431c', .8, 0, 0),
    'hair_blond': ('dcae58', .8, 0, 0), 'hair_grey': ('cfcac0', .8, 0, 0), 'purple': ('5b3272', .8, 0, 0),
    'ember': ('ff7a22', .5, 0, 4.0), 'silver': ('cfd4da', .3, .8, 0),
    # islands
    'terrain': ('ffffff', .95, 0, 0), 'leaf': ('4f9a3c', .85, 0, 0), 'leaf_dark': ('2f6f3a', .85, 0, 0),
    'pine': ('2c5a48', .85, 0, 0), 'snow': ('f4f9ff', .7, 0, 0), 'ice': ('9fdcf2', .15, 0, .12),
    'rock': ('8b8378', .95, 0, 0), 'rock_dark': ('3b363a', .95, 0, 0), 'bone': ('eadfc4', .85, 0, 0),
    'lava': ('ff5a14', .6, 0, 3.2), 'roof': ('c2573a', .85, 0, 0), 'roof_blue': ('3f6e93', .85, 0, 0),
    'plaster': ('f1e3c8', .9, 0, 0), 'plaster_pink': ('e9b79a', .9, 0, 0), 'stone': ('a89d8a', .95, 0, 0),
    'glow': ('63f0d0', .4, 0, 2.6), 'mushroom': ('7a4fb0', .7, 0, .25), 'tentacle': ('6a2f63', .55, 0, 0),
    'shark': ('5d7f95', .6, 0, 0), 'octo': ('e0603c', .5, 0, 0), 'octo_pale': ('f6b48e', .6, 0, 0), 'fur': ('6b4426', .9, 0, 0),
    # one coat cloth per captain, so the game can dye it
    'coat_nelson': ('1f2f5c', .8, 0, 0), 'coat_blackbeard': ('7d1620', .8, 0, 0), 'coat_aubrey': ('1f2f5c', .8, 0, 0),
    'coat_bonny': ('2f6b4a', .8, 0, 0), 'coat_zheng': ('b3282d', .8, 0, 0), 'coat_omalley': ('1f7f86', .8, 0, 0),
    'sucker': ('e7a6b4', .6, 0, 0), 'coconut': ('5d3b22', .8, 0, 0), 'thatch': ('d2ab5e', .95, 0, 0),
}

def srgb(hexs):
    def l(c):
        c /= 255
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return tuple(l(int(hexs[i:i + 2], 16)) for i in (0, 2, 4))

def material(name):
    m = bpy.data.materials.get(name)
    if m: return m
    hexs, rough, metal, em = MATS[name]
    c = srgb(hexs)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    # vertex colour (AO / painted terrain) x base colour: exports as COLOR_0 x baseColorFactor
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    a_in = [i for i in mix.inputs if i.type == 'RGBA']
    a_in[1].default_value = (*c, 1)
    nt.links.new(vc.outputs['Color'], a_in[0])
    nt.links.new([o for o in mix.outputs if o.type == 'RGBA'][0], b.inputs['Base Color'])
    if em:
        b.inputs['Emission Color'].default_value = (*c, 1)
        b.inputs['Emission Strength'].default_value = em
    m.diffuse_color = (*c, 1)
    m.use_backface_culling = False
    return m

class MB:
    """Mesh builder: accumulate faces, then build() one object with one slot per material."""
    def __init__(self):
        self.faces = []            # (points, mat, uv or None, colour)
        self.stack = [Matrix()]
    # transforms -----------------------------------------------------------
    def push(self, m): self.stack.append(self.stack[-1] @ m); return self
    def pop(self): self.stack.pop(); return self
    def at(self, x=0, y=0, z=0, rz=0, rx=0, ry=0, s=1):
        m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(ry, 4, 'Y')
        return self.push(m @ Matrix.Diagonal((*((s,) * 3 if isinstance(s, (int, float)) else s), 1)))
    # faces ----------------------------------------------------------------
    def face(self, pts, mat, uv=None, col=None):
        M = self.stack[-1]
        self.faces.append(([M @ Vector(p) for p in pts], mat, uv, col))
    def grid(self, rows, mat, closed=False, flip=False, uv=False, col=None):
        """rows: list of equal-length point lists. mat: name or f(i,j)."""
        n = len(rows[0]); R = len(rows)
        for i in range(R - 1):
            for j in range(n if closed else n - 1):
                k = (j + 1) % n
                q = [rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]]
                u = [(j / (n - 1), i / (R - 1)), ((j + 1) / (n - 1), i / (R - 1)), ((j + 1) / (n - 1), (i + 1) / (R - 1)), (j / (n - 1), (i + 1) / (R - 1))] if uv else None
                if flip: q.reverse(); u = u and u[::-1]
                self.face(q, mat(i, j) if callable(mat) else mat, u, col)
    def hull(self, pts, mat, col=None):
        """convex hull of any points"""
        bm = bmesh.new()
        for p in pts: bm.verts.new(p)
        r = bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.dissolve_limit(bm, angle_limit=.02, verts=bm.verts, edges=bm.edges)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces: self.face([v.co.copy() for v in f.verts], mat, None, col)
        bm.free()
    def box(self, c, s, mat, bevel=0, taper=1, rot=None, col=None):
        """c centre, s full size, taper scales the top face"""
        hx, hy, hz = s[0] / 2, s[1] / 2, s[2] / 2
        b = min(bevel, hx * .9, hy * .9, hz * .9)
        pts = []
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    t = taper if sz > 0 else 1
                    if b: tri = [(hx, hy - b, hz - b), (hx - b, hy, hz - b), (hx - b, hy - b, hz)]
                    else: tri = [(hx, hy, hz)]
                    pts += [Vector((sx * x * t, sy * y * t, sz * z)) for x, y, z in tri]
        if rot: pts = [rot @ p for p in pts]
        self.hull([p + Vector(c) for p in pts], mat, col)
    def tube(self, path, r, mat, n=8, caps=True, col=None):
        """path: points; r: radius or list of radii"""
        P = [Vector(p) for p in path]; rows = []
        rs = r if isinstance(r, (list, tuple)) else [r] * len(P)
        up = None
        for i, p in enumerate(P):
            d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            if up is None: up = Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((0, 1, 0))
            a = d.cross(up).normalized(); b = a.cross(d).normalized(); up = b
            rows.append([p + (a * math.cos(t) + b * math.sin(t)) * rs[i] for t in [2 * math.pi * k / n for k in range(n)]])
        self.grid(rows, mat, closed=True, col=col)
        if caps:
            if rs[0] > .001: self.face(rows[0][::-1], mat, None, col)
            if rs[-1] > .001: self.face(rows[-1], mat, None, col)
    def lathe(self, prof, mat, n=12, col=None, a0=0, a1=2 * math.pi):
        """prof: (radius, z) from bottom to top, around local Z"""
        full = abs(a1 - a0 - 2 * math.pi) < 1e-6
        rows = [[(r * math.cos(a0 + (a1 - a0) * k / n), r * math.sin(a0 + (a1 - a0) * k / n), z) for k in range(n if full else n + 1)] for r, z in prof]
        self.grid(rows, mat, closed=full, col=col)
    def ball(self, c, r, mat, seg=12, rings=8, z0=-1, z1=1, col=None):
        """ellipsoid, optionally cut between latitudes z0..z1 (-1..1)"""
        r = (r, r, r) if isinstance(r, (int, float)) else r
        a0, a1 = math.asin(z0), math.asin(z1)
        rows = []
        for i in range(rings + 1):
            a = a0 + (a1 - a0) * i / rings
            rows.append([(c[0] + r[0] * math.cos(a) * math.cos(t), c[1] + r[1] * math.cos(a) * math.sin(t), c[2] + r[2] * math.sin(a)) for t in [2 * math.pi * k / seg for k in range(seg)]])
        self.grid(rows, mat, closed=True, col=col)
    def slab(self, poly, d, mat, col=None):
        """extrude a polygon (any plane) by vector d"""
        A = [Vector(p) for p in poly]; D = Vector(d); B = [p + D for p in A]; n = len(A)
        self.face(A[::-1], mat, None, col); self.face(B, mat, None, col)
        for i in range(n): self.face([A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]], mat, None, col)
    def rock(self, c, r, mat, seed=0, col=None, squash=.8):
        rnd = random.Random(seed); pts = []
        for i in range(18):
            v = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized() * rnd.uniform(.75, 1.05)
            pts.append((c[0] + v.x * r, c[1] + v.y * r, c[2] + v.z * r * squash))
        self.hull(pts, mat, col)
    # finish ---------------------------------------------------------------
    def build(self, name, smooth=38, origin=(0, 0, 0), parent=None, weld=True, recalc=True):
        verts, polys, mats, uvs, cols, names = [], [], [], [], [], []
        o = Vector(origin)
        for pts, mat, uv, col in self.faces:
            base = len(verts); verts += [p - o for p in pts]
            polys.append(range(base, base + len(pts)))
            if mat not in names: names.append(mat)
            mats.append(names.index(mat)); uvs.append(uv); cols.append(col)
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], [list(p) for p in polys])
        for n in names: me.materials.append(material(n))
        uvl = me.uv_layers.new(name='UVMap'); cl = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        for i, p in enumerate(me.polygons):
            p.material_index = mats[i]
            nrm = p.normal; ax = max(range(3), key=lambda k: abs(nrm[k]))
            for k, li in enumerate(p.loop_indices):
                co = me.vertices[me.loops[li].vertex_index].co + o
                # box projection in metres, u always runs along the planks
                uvl.data[li].uv = uvs[i][k] if uvs[i] else ((co.y, co.z) if ax == 0 else (co.x, co.z) if ax == 1 else (co.y, co.x))
                c = cols[i] or (1, 1, 1); cl.data[li].color = (*c, 1)
        me.color_attributes.active_color = cl
        bm = bmesh.new(); bm.from_mesh(me)
        if weld: bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0008)
        bmesh.ops.dissolve_degenerate(bm, dist=.0005, edges=bm.edges)
        if recalc: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        lim = math.radians(smooth)
        for f in bm.faces: f.smooth = smooth > 0
        for e in bm.edges:
            if len(e.link_faces) != 2 or e.calc_face_angle(4) > lim: e.smooth = False
        bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
        ob.location = o
        if parent: ob.parent = parent
        return ob

def empty(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None); e.location = loc; e.empty_display_size = .3
    bpy.context.scene.collection.objects.link(e)
    if parent: e.parent = parent
    return e

def world_matrix(ob):
    m = ob.matrix_basis.copy()
    while ob.parent: ob = ob.parent; m = ob.matrix_basis @ m
    return m

_dirs = []
for i in range(28):  # fibonacci hemisphere directions
    z = (i + .5) / 28; r = math.sqrt(1 - z * z); a = i * 2.399963
    _dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))

def bake_ao(objs, occluders=None, dist=4.0, strength=.75, floor=.25):
    """Ray-cast ambient occlusion straight into the vertex colours."""
    vs, ps = [], []
    for ob in (occluders or objs):
        M = world_matrix(ob); b = len(vs)
        vs += [M @ v.co for v in ob.data.vertices]
        ps += [[b + i for i in p.vertices] for p in ob.data.polygons]
    tree = BVHTree.FromPolygons(vs, ps)
    for ob in objs:
        M = world_matrix(ob); N = M.to_3x3(); me = ob.data; cl = me.color_attributes['Col']; cache = {}
        for p in me.polygons:
            n = (N @ p.normal).normalized(); q = n.to_track_quat('Z', 'Y'); c = M @ p.center
            for li in p.loop_indices:
                co = M @ me.vertices[me.loops[li].vertex_index].co
                key = (round(co.x, 2), round(co.y, 2), round(co.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
                a = cache.get(key)
                if a is None:
                    o = co.lerp(c, .12) + n * .03; hit = 0
                    for d in _dirs:
                        h = tree.ray_cast(o, q @ d, dist)
                        if h[0] is not None: hit += (1 - h[3] / dist) * d.z * 2
                    a = cache[key] = max(floor, 1 - strength * hit / len(_dirs) * 1.35)
                k = cl.data[li].color; cl.data[li].color = (k[0] * a, k[1] * a, k[2] * a, 1)

def tree_of(root):
    out = [root]
    for c in root.children: out += tree_of(c)
    return out

def export(root, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in tree_of(root): o.select_set(True)
    bpy.context.view_layer.objects.active = root
    path = os.path.join(MODELS, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_vertex_color='ACTIVE', export_animations=False, export_extras=False)
    print('EXPORTED', name, os.path.getsize(path) // 1024, 'KB')

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def save_scene(name):
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, name + '.blend'))

def write_json(name, obj):
    with open(os.path.join(DATA, name), 'w') as f: json.dump(obj, f, separators=(',', ':'))

# previews -----------------------------------------------------------------
def preview(path, cam, target, lens=45, size=(1100, 800), sky=(.45, .68, .85), sun=(-40, 25, 35), water=None):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    w = bpy.data.worlds.get('pv') or bpy.data.worlds.new('pv'); w.use_nodes = True; sc.world = w
    w.node_tree.nodes['Background'].inputs[0].default_value = (*sky, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9
    made = []
    def ob(n, d): o = bpy.data.objects.new(n, d); sc.collection.objects.link(o); made.append(o); return o
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = 4.2; l.angle = .03; l.color = (1, .94, .84)
    lo = ob('sun', l); lo.rotation_euler = Vector(sun).to_track_quat('Z', 'Y').to_euler()
    c = bpy.data.cameras.new('cam'); c.lens = lens; c.clip_end = 3000
    co = ob('cam', c); co.location = cam; co.rotation_euler = (Vector(target) - Vector(cam)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = co
    if water is not None:
        me = bpy.data.meshes.new('w'); s = 900
        me.from_pydata([(-s, -s, water), (s, -s, water), (s, s, water), (-s, s, water)], [], [(0, 1, 2, 3)])
        m = bpy.data.materials.new('w'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (.02, .18, .28, 1); b.inputs['Roughness'].default_value = .25; me.materials.append(m); ob('w', me)
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
    for o in made: bpy.data.objects.remove(o)
