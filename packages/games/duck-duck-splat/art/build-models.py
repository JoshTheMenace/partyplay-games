"""Duck Duck Splat models: the bakery arena, a chef thrower and the wearer's head. Original, generated from code; Blender 5.2.

Run from the platform root:
  blender -b --factory-startup --python-exit-code 1 --python packages/games/duck-duck-splat/art/build-models.py

Modelling frame is the game's: metres, X right, Y up, the wearer stands on the origin facing -Z. Every mesh carries one
colour attribute and no texture. The arena's lighting (lamps, oven glow, dusk windows, ambient occlusion) is baked into its
vertex colours here, so the game draws it unlit: nothing to light twice per eye. Characters get occlusion only and are lit
by the game. Alpha 0 in a character's colours marks the cloth that takes its player's colour.
"""
import bpy, bmesh, random
from math import pi, tau, sin, cos, radians, sqrt, atan2
from mathutils import Matrix, Vector, Euler
from mathutils.bvhtree import BVHTree
from pathlib import Path

OUT = Path(__file__).resolve().parents[4] / 'public/games/duck-duck-splat/models/kit.glb'
C = dict(
  ink='#05071a', navy='#0b1030', cream='#fff6e5', sun='#ffd24a', coral='#ff5748', sky='#28c6e7', lime='#78d955', grape='#b58aff', pink='#ff8ac0',
  floorA='#2a4f96', floorB='#1b2f6e', wallLo='#1c2a6a', wallHi='#26378a', wains='#3a2a5e', wainsL='#4a3774', ceiling='#0d1338', beam='#3b2618',
  wood='#b8763f', woodD='#7a4a26', woodL='#dba266', brick='#b65a3c', brickD='#8f4530', brickL='#cf7550', stone='#e9dcc4', marble='#f4ead8',
  dough='#f7deb6', blush='#ff9a8c', loaf='#d99a4e', crust='#b9722f', sack='#e6d5b0', sackD='#c4ad82', steel='#c9d3e6', glow='#ffe9a8', fire='#ff9a2e', fireHot='#fff2b0',
  duskLo='#ffb070', duskMid='#e86a9a', duskHi='#5a45b8', white='#ffffff')

def lin(h): return tuple((v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4) for v in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))
def rgb(col): return lin(C.get(col, col)) if isinstance(col, str) else col
T = lambda c: Matrix.Translation(Vector(c))
R = lambda rot: Euler([radians(a) for a in rot or (0, 0, 0)]).to_matrix().to_4x4()
def S(s): return Matrix.Diagonal((*((s, s, s) if isinstance(s, (int, float)) else s), 1))
AXIS_UP = Matrix.Rotation(-pi / 2, 4, 'X')  # bmesh primitives are built along +Z; this frame is Y-up
def polar(angle, r, y=0.): a = radians(angle); return (sin(a) * r, y, -cos(a) * r)  # 0 deg is straight ahead of the wearer, positive to their right
def face_to(angle): return (0, -angle, 0)  # yaw that turns a model built facing +Z toward the origin from `angle`

class Mesh:
  def __init__(s, name):
    s.name = name; s.bm = bmesh.new(); s.cl = s.bm.loops.layers.float_color.new('Color'); s.glow = s.bm.faces.layers.int.new('glow')
  def put(s, verts, col, M, smooth=False, glow=False, alpha=1.):
    c = (*rgb(col), alpha)
    for f in {f for v in verts for f in v.link_faces}:
      f.smooth = smooth; f[s.glow] = 1 if glow else 0
      for l in f.loops: l[s.cl] = c
    for v in verts: v.co = M @ v.co
  def box(s, c, size, col, rot=None, **kw):
    s.put(bmesh.ops.create_cube(s.bm, size=1)['verts'], col, T(c) @ R(rot) @ S(size), **kw)
  def cyl(s, c, r, h, col, n=12, r2=None, rot=None, **kw):
    """Cylinder or cone standing on c (bottom centre)."""
    vs = bmesh.ops.create_cone(s.bm, cap_ends=True, cap_tris=False, segments=n, radius1=1, radius2=(r if r2 is None else r2) / r, depth=1)['verts']
    s.put(vs, col, T(c) @ R(rot) @ S((r, h, r)) @ T((0, .5, 0)) @ AXIS_UP, **kw)
  def ball(s, c, r, col, n=12, v=8, rot=None, **kw):
    vs = bmesh.ops.create_uvsphere(s.bm, u_segments=n, v_segments=v, radius=1)['verts']
    s.put(vs, col, T(c) @ R(rot) @ S(r) @ AXIS_UP, **{'smooth': True, **kw})
  def rod(s, a, b, r, col, n=6, **kw):
    a, b = Vector(a), Vector(b); d = b - a
    vs = bmesh.ops.create_cone(s.bm, cap_ends=True, cap_tris=False, segments=n, radius1=1, radius2=1, depth=1)['verts']
    s.put(vs, col, T(a) @ Vector((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4() @ S((r, d.length, r)) @ T((0, .5, 0)) @ AXIS_UP, **kw)
  def quad(s, pts, col, face=None, at=None, **kw):
    """A flat face. `face` is a direction it must look in, `at` a point it must look toward; either fixes the winding."""
    pts = [Vector(p) for p in pts]
    if face is not None or at is not None:
      want = Vector(face) if face is not None else Vector(at) - sum(pts, Vector()) / len(pts)
      if (pts[1] - pts[0]).cross(pts[2] - pts[1]).dot(want) < 0: pts.reverse()
    vs = [s.bm.verts.new(p) for p in pts]; f = s.bm.faces.new(vs); s.put(vs, col, Matrix.Identity(4), **kw); return f
  def lathe(s, profile, col, n=16, c=(0, 0, 0), rot=None, cols=None, **kw):
    """Revolve (radius, height) points about Y; list them up the outside (and down the inside of anything hollow). `cols` gives a colour per band."""
    bm, rings = s.bm, []
    for r, y in profile: rings.append([bm.verts.new((0, y, 0))] if r < 1e-6 else [bm.verts.new((r * sin(i * tau / n), y, r * cos(i * tau / n))) for i in range(n)])
    M = T(c) @ R(rot)
    for k, (a, b) in enumerate(zip(rings, rings[1:])):
      band = cols[k] if cols else col; colour, alpha = (band, kw.get('alpha', 1.)) if isinstance(band, str) else band
      fs = []
      for i in range(n):
        j = (i + 1) % n
        if len(a) == 1 and len(b) == 1: continue
        fs.append(bm.faces.new((a[0], b[j], b[i]) if len(a) == 1 else (a[i], a[j], b[0]) if len(b) == 1 else (a[i], a[j], b[j], b[i])))
      for f in fs:
        f.smooth = kw.get('smooth', True); f[s.glow] = 1 if kw.get('glow') else 0
        for l in f.loops: l[s.cl] = (*rgb(colour), alpha)
    for v in {v for ring in rings for v in ring}: v.co = M @ v.co
  def arc(s, r0, r1, y0, y1, a0, a1, n, col, **kw):
    """A curved block between two radii and two heights, from angle a0 to a1 (degrees). `col` may be a function of the segment index and the face ('in', 'out', 'top')."""
    pick = col if callable(col) else (lambda i, side: col); p = polar
    for i in range(n):
      b0, b1 = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n; out = Vector(p((b0 + b1) / 2, 1))
      s.quad([p(b1, r0, y0), p(b0, r0, y0), p(b0, r0, y1), p(b1, r0, y1)], pick(i, 'in'), face=-out, **kw)
      s.quad([p(b0, r1, y0), p(b1, r1, y0), p(b1, r1, y1), p(b0, r1, y1)], pick(i, 'out'), face=out, **kw)
      s.quad([p(b0, r0, y1), p(b0, r1, y1), p(b1, r1, y1), p(b1, r0, y1)], pick(i, 'top'), face=(0, 1, 0), **kw)
      if y0 > .01: s.quad([p(b0, r0, y0), p(b0, r1, y0), p(b1, r1, y0), p(b1, r0, y0)], pick(i, 'out'), face=(0, -1, 0), **kw)
    for a, i in ((a0, 0), (a1, n - 1)):
      s.quad([p(a, r0, y0), p(a, r1, y0), p(a, r1, y1), p(a, r0, y1)], pick(i, 'out'), face=Vector(p(a, 1)) - Vector(p((a0 + a1) / 2, 1)), **kw)
  def light(s, lamps=(), ambient=(1, 1, 1), sky=(0, 0, 0), reach=1.3, rays=18, occlusion=.6):
    """Bake light into the colours: ambient and sky dimmed by occlusion, plus lamps that cast shadows. Glowing faces are left alone."""
    bm = s.bm; bm.normal_update(); bm.faces.ensure_lookup_table(); tree = BVHTree.FromBMesh(bm); rng = random.Random(5)
    dirs = []
    for _ in range(rays):
      u, v = rng.random(), rng.random(); r, t = sqrt(u), tau * v; dirs.append(Vector((r * cos(t), r * sin(t), sqrt(1 - u))))
    cache = {}
    def lit(p, n):
      key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 2), round(n.y, 2), round(n.z, 2))
      if key in cache: return cache[key]
      q = Vector((0, 0, 1)).rotation_difference(n); o = p + n * .012; hit = 0.
      for d in dirs:
        loc, _, _, dist = tree.ray_cast(o, q @ d, reach)
        if loc is not None: hit += 1 - dist / reach
      ao = 1 - occlusion * hit / rays
      out = [ambient[k] * ao + sky[k] * max(0., n.y) * ao for k in range(3)]
      for at, colour, power, size in lamps:
        to = Vector(at) - p; dist = to.length; to.normalize(); facing = n.dot(to)
        if facing <= 0: continue
        loc, _, _, d = tree.ray_cast(o, to, dist - .25)
        if loc is not None: continue
        gain = power * (.25 + .75 * facing) / (1 + (dist / size) ** 2)
        for k in range(3): out[k] += colour[k] * gain
      cache[key] = out; return out
    for f in bm.faces:
      if f[s.glow]: continue
      for l in f.loops:
        k = lit(l.vert.co, l.vert.normal if f.smooth else f.normal); c = l[s.cl]
        l[s.cl] = (c[0] * k[0], c[1] * k[1], c[2] * k[2], c[3])
  def finish(s):
    me = bpy.data.meshes.new(s.name)
    bmesh.ops.transform(s.bm, matrix=Matrix.Rotation(pi / 2, 4, 'X'), verts=s.bm.verts)  # this frame -> Blender Z-up
    s.bm.to_mesh(me); s.bm.free()
    me.color_attributes.active_color_name = me.color_attributes.default_color_name = 'Color'; me.color_attributes.render_color_index = 0
    m = bpy.data.materials.new('M_' + s.name); m.use_nodes = True
    node = m.node_tree.nodes.new('ShaderNodeVertexColor'); node.layer_name = 'Color'
    m.node_tree.links.new(node.outputs['Color'], m.node_tree.nodes['Principled BSDF'].inputs['Base Color']); me.materials.append(m)
    o = bpy.data.objects.new(s.name, me); bpy.context.scene.collection.objects.link(o); return o

# --- The arena: a bakery after closing time. The counter the chefs stand behind curves round the wearer; the oven that
# --- fires the big cake is straight ahead. Everything here is on the backdrop layer: hidden in see-through AR.
WALL, CEIL, EYE = 7.6, 4.7, (0, 1.6, 0)
LAMPS = [(a, 4.5) for a in (-78, -47, -16, 16, 47, 78)] + [(a, 4.4) for a in (118, 150, 210, 242)]
def arena():
  m = Mesh('arena'); rng = random.Random(11); UP = (0, 1, 0)
  def on_wall(a, r=WALL - .03):  # a frame on the wall at angle a: x along the wall, y up, z into the room
    M = T(polar(a, r)) @ R(face_to(a)); return lambda x, y, z=0: tuple(M @ Vector((x, y, z)))
  # Floor: checkerboard tiles round a wooden inlay where the wearer stands, with footprints to find it by.
  tile = .5; n = int(WALL / tile) + 1
  for ix in range(-n, n):
    for iz in range(-n, n):
      x, z = ix * tile, iz * tile; near = min(sqrt(px * px + pz * pz) for px in (x, x + tile) for pz in (z, z + tile))
      if near > WALL or max(sqrt(px * px + pz * pz) for px in (x, x + tile) for pz in (z, z + tile)) < 1.6: continue
      m.quad([(x, 0, z), (x, 0, z + tile), (x + tile, 0, z + tile), (x + tile, 0, z)], 'floorA' if (ix + iz) % 2 else 'floorB', face=UP)
  lift = .006
  for i in range(24):
    a0, a1 = i * 15, (i + 1) * 15; ring = lambda r0, r1, col: m.quad([polar(a0, r0, lift), polar(a1, r0, lift), polar(a1, r1, lift), polar(a0, r1, lift)], col, face=UP)
    m.quad([(0, lift, 0), polar(a0, .62, lift), polar(a1, .62, lift)], 'woodD', face=UP)
    ring(.62, .68, 'sun'); ring(.68, 1.3, 'wood' if i % 2 else 'woodL'); ring(1.3, 1.44, 'stone'); ring(1.44, 1.66, 'navy')
  for x in (-.11, .11): m.ball((x, lift, .02), (.05, .004, .12), 'stone', 10, 4); m.ball((x, lift, -.13), (.04, .004, .04), 'stone', 8, 4)
  # Walls: panelled wainscot below a rail, striped paper above, a cornice, and a dark ceiling with beams.
  seg = 72
  for i in range(seg):
    a0, a1 = i * 360 / seg, (i + 1) * 360 / seg; paper = 'wallLo' if i % 2 else 'wallHi'
    for (y0, y1, col) in ((0, .14, 'ink'), (.14, 1.15, 'wains' if i % 2 else 'wainsL'), (1.15, 1.27, 'stone'), (1.27, 2.4, paper), (2.4, 3.5, paper), (3.5, 4.5, paper), (4.5, CEIL, 'stone')):
      m.quad([polar(a1, WALL, y0), polar(a0, WALL, y0), polar(a0, WALL, y1), polar(a1, WALL, y1)], col, at=(0, (y0 + y1) / 2, 0))
    m.quad([polar(a0, WALL, CEIL), (0, CEIL + .9, 0), polar(a1, WALL, CEIL)], 'ceiling', face=(0, -1, 0))
  for i in range(8): m.rod(polar(i * 45 + 22.5, WALL, CEIL - .12), (0, CEIL + .72, 0), .09, 'beam', 4)
  # The counter: candy-striped front, marble top, a dark kick board. The chefs stand behind it.
  stripes = lambda i, side: 'marble' if side == 'top' else ('coral' if i % 2 else 'cream') if side == 'in' else 'woodD'
  m.arc(2.72, 3.16, .12, .9, -63, 63, 42, stripes); m.arc(2.76, 3.14, 0, .12, -63, 63, 42, 'ink'); m.arc(2.66, 3.22, .9, .97, -64, 64, 42, lambda i, side: 'woodL' if side == 'top' else 'marble')
  m.arc(2.69, 2.72, .78, .9, -63, 63, 42, 'sun')
  for side in (-1, 1):  # set dressing on the far ends of the counter, clear of every thrower
    m.cyl(polar(side * 58, 2.94, .97), .17, .02, 'steel', 14); m.lathe([(.15, 0), (.15, .1), (.11, .19), (.04, .23), (0, .24)], 'pink', 12, c=polar(side * 58, 2.94, .99)); m.ball(polar(side * 58, 2.94, 1.25), .03, 'coral', 8, 6)
    for k in range(3): m.lathe([(.05, 0), (.065, .06), (.045, .11), (0, .13)], ('sun', 'lime', 'sky')[k], 8, c=polar(side * (51.5 + k * 1.6), 2.86 + (k % 2) * .12, .97))
  # The oven: brick, with an arched mouth that glows, a stone mantel and a chimney breast up to the ceiling.
  ow, oh, oz = 3.4, 3.0, -6.25; rows, cols = 15, 17; Z = (0, 0, 1)
  m.quad([(-ow / 2, 0, oz - .01), (ow / 2, 0, oz - .01), (ow / 2, oh, oz - .01), (-ow / 2, oh, oz - .01)], 'ink', face=Z)
  for r in range(rows):
    for c in range(cols + 1):
      x0 = -ow / 2 + (c - (.5 if r % 2 else 0)) * ow / cols; x1 = min(ow / 2, x0 + ow / cols); x0 = max(-ow / 2, x0); y0, y1 = r * oh / rows, (r + 1) * oh / rows
      if x1 - x0 < .01: continue
      cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
      if abs(cx) < 1.02 and (cy < 1.25 or (cx / 1.02) ** 2 + ((cy - 1.25) / .92) ** 2 < 1): continue  # the mouth
      m.quad([(x0 + .012, y0 + .012, oz), (x1 - .012, y0 + .012, oz), (x1 - .012, y1 - .012, oz), (x0 + .012, y1 - .012, oz)], rng.choice(('brick', 'brick', 'brickD', 'brickL')), face=Z)
  for sx in (-1, 1): m.quad([(sx * ow / 2, 0, oz), (sx * ow / 2, 0, -WALL), (sx * ow / 2, oh, -WALL), (sx * ow / 2, oh, oz)], 'brickD', face=(sx, 0, 0))
  m.box((0, oh + .1, oz - .55), (ow + .3, .2, 1.5), 'stone'); m.box((0, (oh + .2 + CEIL) / 2 + .2, oz - .75), (1.9, CEIL - oh + .4, 1.2), 'brickD')
  fire, hot = rgb('fire'), rgb('fireHot'); heat = lambda p: tuple(fire[k] + (hot[k] - fire[k]) * max(0., 1 - sqrt(p[0] ** 2 + (p[1] - .15) ** 2) / 1.45) ** 1.5 for k in range(3))
  def flame(pts):  # the fire is a glowing fan, white-hot at the hearth and orange at the arch
    for loop in m.quad(pts, 'fire', face=Z, glow=True).loops: loop[m.cl] = (*heat(loop.vert.co), 1)
  arch = lambda a, r=1., z=.02: (cos(a) * 1.02 * r, 1.25 + sin(a) * .92 * r, oz + z)
  for j in range(4): x0, x1 = -1.02 + j * .51, -1.02 + (j + 1) * .51; flame([(x0, 0, oz + .02), (x1, 0, oz + .02), (x1, 1.25, oz + .02), (x0, 1.25, oz + .02)])
  for k in range(14):
    a0, a1 = pi * k / 14, pi * (k + 1) / 14; flame([(0, 1.25, oz + .02), arch(a0), arch(a1)])
    m.quad([arch(a0, 1, .05), arch(a0, 1.2, .05), arch(a1, 1.2, .05), arch(a1, 1, .05)], 'stone' if k % 2 else 'marble', face=Z)
  for sx in (-1, 1): m.box((sx * 1.12, .62, oz + .03), (.2, 1.25, .06), 'stone')
  m.box((0, .05, oz + .35), (2.6, .1, .7), 'stone')
  # The cake stand in front of the oven, where the big cake grows.
  m.lathe([(0, 0), (.5, 0), (.5, .08), (.2, .16), (.14, .7), (.24, .86), (.86, .93), (.9, 1.0), (0, 1.0)], 'marble', 20, c=(0, 0, -5.1), cols=['coral', 'coral', 'cream', 'cream', 'cream', 'cream', 'coral', 'marble'])
  # Shelves of bread, cakes and jars either side of the oven.
  def goods(a, r, y):
    kind = rng.randrange(4)
    if kind == 0: m.ball(polar(a, r, y + .11), (.2, .11, .13), 'loaf', 10, 6, rot=(0, -a, 0)); m.ball(polar(a, r, y + .17), (.12, .05, .08), 'crust', 8, 4, rot=(0, -a, 0))
    elif kind == 1: m.cyl(polar(a, r, y), .15, .16, rng.choice(('pink', 'cream', 'sun')), 12); m.cyl(polar(a, r, y + .16), .16, .04, 'cream', 12); m.ball(polar(a, r, y + .23), .035, 'coral', 8, 6)
    elif kind == 2: m.cyl(polar(a, r, y), .1, .26, rng.choice(('sky', 'lime', 'grape')), 10); m.cyl(polar(a, r, y + .26), .11, .04, 'cream', 10)
    else:
      for j in range(3): m.ball(polar(a + (j - 1) * .9, r, y + .07 + (j % 2) * .1), .075, 'loaf', 8, 6)
  def shelves(a0, a1, levels):
    step = 3 if a1 > a0 else -3
    for y in levels:
      m.arc(WALL - .52, WALL - .04, y - .05, y, min(a0, a1), max(a0, a1), 8, 'woodL')
      for k in range(int(abs(a1 - a0) / 3) - 1): goods(a0 + step * (k + 1), WALL - .3, y)
    for a in (a0, a1): m.box(polar(a, WALL - .28, (levels[0] + levels[-1]) / 2 - .05), (.06, levels[-1] - levels[0] + .5, .5), 'wood', rot=(0, -a, 0))
  for side in (-1, 1): shelves(side * 17, side * 39, (1.55, 2.3, 3.05)); shelves(side * 96, side * 111, (1.45, 2.15, 2.85))
  # Tall arched windows on the dusk outside: two beside the counter, two in the shopfront behind the wearer.
  lo, mid, hi = rgb('duskLo'), rgb('duskMid'), rgb('duskHi')
  for a in (-62, 62, -150, 150):
    w, h0, h1 = .95, 1.5, 3.1; P = on_wall(a); top = h1 + w
    def dusk(y): t = (y - h0) / (top - h0); return tuple(lo[k] + (mid[k] - lo[k]) * t * 2 if t < .5 else mid[k] + (hi[k] - mid[k]) * (t - .5) * 2 for k in range(3))
    def pane(pts):
      for loop in m.quad([P(*p) for p in pts], 'white', at=EYE, glow=True).loops: loop[m.cl] = (*dusk(loop.vert.co.y), 1)
    for k in range(6):
      y0, y1 = h0 + (h1 - h0) * k / 6, h0 + (h1 - h0) * (k + 1) / 6; pane([(-w, y0), (w, y0), (w, y1), (-w, y1)])
    for k in range(10):
      a0, a1 = pi * k / 10, pi * (k + 1) / 10; rim = lambda t, r: P(cos(t) * r, h1 + sin(t) * r, .02)
      pane([(0, h1), (cos(a0) * w, h1 + sin(a0) * w), (cos(a1) * w, h1 + sin(a1) * w)])
      m.quad([rim(a0, w), rim(a0, w + .13), rim(a1, w + .13), rim(a1, w)], 'stone', at=EYE)
    for x in (-w - .065, w + .065): m.box(P(x, (h0 + h1) / 2, .04), (.13, h1 - h0, .1), 'stone', rot=face_to(a))
    m.box(P(0, h0 - .08, .1), (2 * w + .5, .16, .3), 'stone', rot=face_to(a))
    m.box(P(0, (h0 + top) / 2, .03), (.06, top - h0, .05), 'stone', rot=face_to(a)); m.box(P(0, h1, .03), (2 * w, .06, .05), 'stone', rot=face_to(a)); m.box(P(0, (h0 + h1) / 2, .03), (2 * w, .05, .05), 'stone', rot=face_to(a))
  # Pendant lamps and bunting strung between them.
  for i, (a, r) in enumerate(LAMPS):
    x, _, z = polar(a, r); y = 3.25; shade = [(.04, .34), (.07, .3), (.34, .02), (.36, 0)]
    m.rod((x, y + .3, z), (x, CEIL + .4, z), .012, 'ink', 4); m.ball((x, y + .04, z), .1, 'glow', 10, 6, glow=True)
    m.lathe(shade[::-1], 'coral' if i % 2 else 'cream', 14, c=(x, y, z)); m.lathe(shade, 'glow', 14, c=(x, y, z), glow=True)
  flags = ('coral', 'sun', 'sky', 'lime', 'cream', 'grape', 'pink')
  def bunting(a0, a1, r, high, count=9, shift=0):
    for k in range(count):
      t0, t1 = k / count, (k + 1) / count; sag = lambda t: high - .34 * sin(pi * t)
      p0, p1 = polar(a0 + (a1 - a0) * t0, r, sag(t0)), polar(a0 + (a1 - a0) * t1, r, sag(t1)); tip = polar(a0 + (a1 - a0) * (t0 + t1) / 2, r, sag((t0 + t1) / 2) - .34)
      m.quad([p0, p1, tip], flags[(shift + k) % len(flags)]); m.quad([p1, p0, tip], flags[(shift + k) % len(flags)])
  for i in range(5): bunting(LAMPS[i][0], LAMPS[i + 1][0], 5.3, 3.9, shift=i * 9)
  for i, (a0, a1) in enumerate(((100, 140), (140, 180), (180, 220), (220, 260))): bunting(a0, a1, WALL - .5, 3.75, 8, i * 8)
  # The shopfront behind the wearer, which is what the TV and the phones look at: a door under a glowing pie sign,
  # chalkboards, a display case, sacks and crates.
  P = on_wall(180)
  m.box(P(0, 1.25, .03), (1.5, 2.5, .08), 'stone', rot=face_to(180)); m.box(P(0, 1.2, .08), (1.24, 2.3, .06), 'coral', rot=face_to(180)); m.ball(P(.48, 1.1, .14), .05, 'sun', 8, 6)
  for k in range(16):
    a0, a1 = k * tau / 16, (k + 1) * tau / 16
    m.quad([P(0, 1.78, .12), P(cos(a0) * .3, 1.78 + sin(a0) * .3, .12), P(cos(a1) * .3, 1.78 + sin(a1) * .3, .12)], 'duskMid', at=EYE, glow=True)
    if k not in (1, 2):  # the sign: a pie with a slice out, lit from inside
      m.quad([P(0, 3.3, .1), P(cos(a0) * .52, 3.3 + sin(a0) * .52, .1), P(cos(a1) * .52, 3.3 + sin(a1) * .52, .1)], 'glow', at=EYE, glow=True)
      m.quad([P(cos(a0) * .52, 3.3 + sin(a0) * .52, .1), P(cos(a0) * .66, 3.3 + sin(a0) * .66, .1), P(cos(a1) * .66, 3.3 + sin(a1) * .66, .1), P(cos(a1) * .52, 3.3 + sin(a1) * .52, .1)], 'sun', at=EYE, glow=True)
  m.box(P(0, 3.3, .04), (1.7, 1.7, .06), 'navy', rot=face_to(180)); m.ball(P(.06, 3.46, .11), (.06, .06, .01), 'coral', 8, 4, rot=face_to(180), glow=True)
  for a, rows_ in ((166, ('sun', 'cream', 'sky', 'cream')), (194, ('pink', 'cream', 'lime', 'cream'))):  # chalkboards: lines of chalk, no words
    P = on_wall(a); m.box(P(0, 1.95, .03), (1.15, 1.5, .06), 'woodL', rot=face_to(a)); m.box(P(0, 1.95, .05), (1.0, 1.35, .05), 'ink', rot=face_to(a))
    for k, col in enumerate(rows_):
      m.box(P(-.1 - (k % 2) * .06, 2.42 - k * .28, .08), (.62 - (k % 2) * .12, .05, .01), col, rot=face_to(a), glow=True); m.ball(P(.36, 2.42 - k * .28, .08), (.045, .045, .008), col, 8, 4, rot=face_to(a), glow=True)
  for side in (-1, 1):  # glass-fronted display cases with cakes, either side of the door
    a = 180 + side * 9; P = on_wall(a, WALL - .5)
    m.box(P(0, .45, 0), (1.5, .9, .7), 'wood', rot=face_to(a)); m.box(P(0, .92, 0), (1.56, .05, .76), 'marble', rot=face_to(a)); m.box(P(0, .3, .36), (1.3, .34, .02), 'woodD', rot=face_to(a))
    for k in range(3):
      c = P(-.45 + k * .45, .945, 0); m.cyl(c, .17, .02, 'steel', 12); m.cyl((c[0], c[1] + .02, c[2]), .14, .13, ('pink', 'cream', 'sun')[(k + side) % 3], 12); m.cyl((c[0], c[1] + .15, c[2]), .145, .03, 'cream', 12); m.ball((c[0], c[1] + .2, c[2]), .03, 'coral', 8, 6)
  def sack(c, yaw, s=1.):
    m.ball((c[0], c[1] + .2 * s, c[2]), (.3 * s, .2 * s, .2 * s), 'sack', 10, 6, rot=(0, yaw, 0)); m.box((c[0], c[1] + .2 * s, c[2]), (.34 * s, .1 * s, .41 * s), 'sackD', rot=(0, yaw, 0))
  for a, r, yaw in ((-74, 4.1, 20), (-80, 4.5, -30), (-77, 4.3, 70), (128, 6.2, 10), (133, 6.5, 60), (-131, 6.4, 40)): sack(polar(a, r), yaw)
  sack(polar(-77, 4.3, .38), 40, .9); sack(polar(131, 6.3, .38), 100, .9)
  for a, r, sz, yaw in ((74, 4.2, .62, 12), (80, 4.7, .52, -20), (-124, 6.3, .7, 30), (-118, 6.6, .55, 5), (122, 6.7, .6, 50)):
    c = polar(a, r); m.box((c[0], sz / 2, c[2]), (sz, sz, sz), 'wood', rot=(0, yaw, 0))
    for k in (-1, 1): m.box((c[0], sz / 2 + k * sz * .32, c[2]), (sz + .03, .06, sz + .03), 'woodD', rot=(0, yaw, 0))
  c = polar(74, 4.2, .62); m.box((c[0], .62 + .2, c[2]), (.4, .4, .4), 'woodL', rot=(0, 40, 0))
  c = polar(-58, 5.2); m.lathe([(0, 0), (.3, 0), (.34, .06), (.62, .55), (.66, .6), (.6, .6), (.3, .1), (0, .1)], 'steel', 16, c=c); m.rod((c[0] + .1, .15, c[2]), (c[0] + .62, 1.1, c[2] + .2), .03, 'woodL', 6)
  c = polar(58, 5.3); m.rod((c[0] - .5, .12, c[2]), (c[0] + .5, .12, c[2] + .3), .12, 'woodL', 10)
  warm, pinkish = lin('#ffd7a0'), lin('#ff9ab0')
  m.light(lamps=[((polar(a, r)[0], 3.15, polar(a, r)[2]), warm, 1.25, 2.3) for a, r in LAMPS] + [((0, 1.2, oz + .8), lin('#ff8a3c'), 2.6, 2.2), ((0, 2.2, -4.2), lin('#ffcf9a'), .5, 4.), ((0, 2.6, 0), lin('#cfdcff'), .7, 3.)]
          + [(polar(a, WALL - .9, 2.6), pinkish, .9, 2.0) for a in (-62, 62, -150, 150)] + [(polar(180, WALL - 1.2, 3.2), lin('#ffe9a8'), .8, 2.2)],
          ambient=(.3, .33, .46), sky=(.08, .09, .15), reach=1.3)
  return m

# --- A chef: one mesh for the body, head, hat and resting arm, built at the origin facing +Z; the throwing arm is its own
# --- mesh so the game can swing it. Alpha 0 marks the jacket and hat band, which take the player's colour.
TINT = dict(alpha=0.)
def chef():
  m = Mesh('chef')
  m.lathe([(0, .03), (.2, .04), (.28, .14), (.3, .32), (.28, .52), (.23, .68), (.17, .79), (.12, .84), (0, .86)], 'white', 18, **TINT)
  m.ball((0, .36, .2), (.17, .22, .1), 'cream', 12, 8); m.cyl((0, .8, 0), .165, .06, 'cream', 16, smooth=True)
  for x in (-.11, .11): m.ball((x, .045, .08), (.1, .055, .15), 'ink', 10, 6)
  for k, y in enumerate((.62, .5)):
    for x in (-.07, .07): m.ball((x, y, .245 - k * .0 + (.02 if k else 0)), .022, 'sun', 6, 4)
  m.ball((0, 1.05, 0), (.215, .195, .205), 'dough', 18, 12)
  for x in (-1, 1):
    m.ball((x * .115, .995, .16), (.05, .035, .03), 'blush', 8, 6); m.ball((x * .078, 1.085, .165), (.052, .058, .04), 'white', 10, 8); m.ball((x * .078, 1.082, .198), (.027, .031, .02), 'ink', 8, 6); m.ball((x * .068, 1.097, .214), .009, 'white', 6, 4)
    m.box((x * .08, 1.165, .185), (.075, .02, .025), 'woodD', rot=(0, 0, x * 16))
  m.ball((0, .975, .195), (.055, .028, .02), 'ink', 10, 6); m.ball((0, .962, .2), (.03, .012, .015), 'coral', 8, 4)
  # The toque: a tinted band and a pleated puff.
  m.cyl((0, 1.19, 0), .175, .1, 'white', 18, smooth=True, **TINT); m.ball((0, 1.42, 0), (.21, .15, .21), 'cream', 16, 10)
  for k in range(7): a = k * tau / 7; m.ball((sin(a) * .135, 1.4, cos(a) * .135), (.1, .14, .1), 'cream', 8, 6)
  m.lathe([(.175, 1.28), (.2, 1.33), (.19, 1.4)], 'cream', 18)
  # The left arm rests a hand on the hip; the right one, which throws, is the `arm` mesh hung from (-.25, .74, 0).
  m.rod((.25, .74, 0), (.34, .5, .08), .06, 'white', 8, smooth=True, **TINT); m.ball((.25, .74, 0), .068, 'white', 8, 6, **TINT); m.ball((.34, .46, .1), .085, 'cream', 10, 8)
  m.light(ambient=(.62, .62, .62), sky=(.38, .38, .38), reach=.5, occlusion=.75)
  return m
def chef_arm():
  """Built hanging from its shoulder at the origin, pointing up (+Y): the game rotates it about the shoulder."""
  m = Mesh('arm')
  m.ball((0, 0, 0), .07, 'white', 8, 6, **TINT); m.rod((0, 0, 0), (0, .3, 0), .062, 'white', 8, smooth=True, **TINT); m.cyl((0, .28, 0), .072, .04, 'cream', 10, smooth=True)
  m.ball((0, .41, 0), (.092, .1, .085), 'cream', 12, 8); m.ball((-.08, .38, .02), .04, 'cream', 8, 6)
  m.light(ambient=(.7, .7, .7), sky=(.3, .3, .3), reach=.3, occlusion=.6)
  return m
# --- The wearer, as the TV and the phones see them. Head only: the game builds the body, which bends and reaches.
def wearer_head():
  """Centred on the head, facing -Z like the wearer. The hair takes the player's colour; the glasses are the point."""
  m = Mesh('head')
  m.ball((0, 0, 0), (.118, .128, .122), 'dough', 20, 14)
  for x in (-1, 1): m.ball((x * .118, -.005, .0), (.022, .036, .03), 'dough', 8, 6); m.ball((x * .072, -.058, -.092), (.03, .02, .02), 'blush', 8, 6)
  m.ball((0, -.035, -.122), (.022, .02, .026), 'dough', 8, 6); m.ball((0, -.078, -.103), (.036, .016, .015), 'ink', 10, 6); m.ball((0, -.086, -.105), (.02, .008, .012), 'coral', 8, 4)
  # Hair: a cap over the crown and a quiff.
  m.lathe([(.124, .012), (.128, .05), (.112, .092), (.07, .124), (0, .134)], 'white', 18, **TINT); m.ball((0, .02, .03), (.125, .12, .11), 'white', 14, 10, **TINT)
  for k, (x, y, z, r) in enumerate(((0, .13, -.06, .05), (.045, .125, -.05, .04), (-.045, .125, -.05, .04), (0, .15, -.03, .04))): m.ball((x, y, z), r, 'white', 8, 6, **TINT)
  # The glasses: a dark wraparound visor with a lit edge, and arms back to the ears.
  m.box((0, .012, -.1), (.25, .074, .07), 'ink'); m.box((0, .012, -.137), (.21, .05, .006), 'navy'); m.box((0, .044, -.138), (.2, .009, .006), 'sky', glow=True); m.box((-.07, .008, -.1405), (.04, .012, .003), 'white', rot=(0, 0, 30), glow=True)
  for x in (-1, 1): m.box((x * .124, .018, -.03), (.012, .028, .16), 'ink')
  m.light(ambient=(.66, .66, .66), sky=(.34, .34, .34), reach=.3, occlusion=.7)
  return m

if __name__ == '__main__':
  bpy.ops.wm.read_factory_settings(use_empty=True)
  objs = [build().finish() for build in (arena, chef, chef_arm, wearer_head)]
  bpy.ops.object.select_all(action='DESELECT')
  for o in objs: o.select_set(True)
  OUT.parent.mkdir(parents=True, exist_ok=True)
  bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_texcoords=False,
                            export_normals=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_extras=False)
  for o in objs: o.data.calc_loop_triangles()
  print('duck-duck-splat kit:', ', '.join(f'{o.name} {len(o.data.loop_triangles)}' for o in objs), f'triangles, {OUT.stat().st_size / 1024:.0f} KiB -> {OUT}')
