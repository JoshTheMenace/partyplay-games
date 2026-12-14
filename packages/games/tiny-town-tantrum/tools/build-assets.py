"""Builds the Tiny Town Tantrum kit: every model in the game, from primitives, into one GLB.

    blender --background --python packages/games/tiny-town-tantrum/tools/build-assets.py -- public/games/tiny-town-tantrum/models/town.glb

Each top-level object is one model, named as the game asks for it (src/render/kit.ts). Metres, origin on the ground at
the model's centre. In Blender +Z is up and +Y is the model's front; the exporter turns that into three.js's +Y up with
the front along -Z. White parts take the colour the game tints an instance with (a wall colour, a driver's colour).
"""
import math
import sys

import bpy
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'town.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)

MATERIALS = {}


def material(color):
    if color not in MATERIALS:
        mat = bpy.data.materials.new(color)
        r, g, b = (int(color[i:i + 2], 16) / 255 for i in (1, 3, 5))
        lin = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Base Color'].default_value = (lin(r), lin(g), lin(b), 1)
        bsdf.inputs['Roughness'].default_value = .85
        MATERIALS[color] = mat
    return MATERIALS[color]


def finish(obj, color, smooth=False, bevel=0, segments=2):
    obj.data.materials.append(material(color))
    if bevel:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons:
        poly.use_smooth = smooth
    return obj


def box(size, at, color, bevel=.004, rot=(0, 0, 0), smooth=False):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=rot)
    obj = bpy.context.object
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    # Window frames and pinstripes are below a pixel from above. Keep the bevel budget for silhouettes.
    return finish(obj, color, smooth, bevel if bevel > .0015 else 0, 1 if bevel < .004 else 2)


def cyl(radius, depth, at, color, rot=(0, 0, 0), verts=16, top=None, bevel=0, smooth=True):
    if top is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=at, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=radius, radius2=top, depth=depth, location=at, rotation=rot)
    obj = finish(bpy.context.object, color, False, bevel)
    # Smooth the wall, keep the caps flat.
    for poly in obj.data.polygons:
        poly.use_smooth = smooth and len(poly.vertices) == 4
    return obj


def ball(radius, at, color, scale=(1, 1, 1), segments=16, rings=10, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=at, rotation=rot)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    return finish(obj, color, True)


def torus(major, minor, at, color, rot=(0, 0, 0), segments=24, ring=8):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=segments, minor_segments=ring, location=at, rotation=rot)
    return finish(bpy.context.object, color, True)


def prism(width, depth, height, at, color):
    """A pitched roof: ridge along X."""
    w, d = width / 2, depth / 2
    verts = [(-w, -d, 0), (w, -d, 0), (w, d, 0), (-w, d, 0), (-w, 0, height), (w, 0, height)]
    faces = [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)]
    mesh = bpy.data.meshes.new('roof')
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new('roof', mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = at
    return finish(obj, color, False, .003)


def capsule(radius, length, a, color, to=(0, 0, 1)):
    """A rounded stick from `a` along `to`."""
    direction = Vector(to).normalized()
    rot = direction.to_track_quat('Z', 'Y').to_euler()
    mid = Vector(a) + direction * length / 2
    parts = [cyl(radius, length, mid, color, rot=rot, verts=12), ball(radius, Vector(a), color, segments=12, rings=6), ball(radius, Vector(a) + direction * length, color, segments=12, rings=6)]
    return parts


def model(name, parts):
    flat = []
    for part in parts:
        flat.extend(part if isinstance(part, list) else [part])
    bpy.ops.object.select_all(action='DESELECT')
    for part in flat:
        part.select_set(True)
    bpy.context.view_layer.objects.active = flat[0]
    if len(flat) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    obj.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


WHITE, GLASS, DARK, DOOR = '#ffffff', '#2785a6', '#222449', '#6b4a3a'
ROOF_RED, ROOF_TEAL, ROOF_PLUM, SUN, CORAL, LIME, SKY = '#fa473c', '#19aa9d', '#8e5bd8', '#ffd24a', '#ff5748', '#78d955', '#28c6e7'
CREAM, MINT, INK = '#fff6e5', '#55f3de', '#242946'


def windows(count, width, z, y, color=GLASS, size=(.014, .004, .016)):
    return [box(size, ((i - (count - 1) / 2) * width / max(1, count), y, z), color, bevel=.0015) for i in range(count)]


# Buildings. Fronts face -Y so that a quarter turn in the game shows a different side to the giant.
model('cottage', [
    box((.088, .074, .04), (0, 0, .02), WHITE, .006),
    prism(.098, .086, .032, (0, 0, .039), ROOF_RED),
    box((.014, .014, .026), (.024, .012, .062), '#fff6e5', .003),
    box((.016, .004, .024), (-.018, -.0375, .012), DOOR, .002),
    windows(1, .03, .024, -.0375), [box((.016, .004, .016), (.02, -.0375, .022), GLASS, .0015)],
    box((.004, .014, .016), (.0445, 0, .022), GLASS, .0015), box((.004, .014, .016), (-.0445, 0, .022), GLASS, .0015),
    box((.099, .011, .012), (0, 0, .069), '#bd2d39', .002),
    box((.018, .018, .006), (.024, .012, .075), '#a73742', .001),
    [box((.092, .002, .003), (0, -.039, .035), CREAM, 0), box((.026, .012, .004), (-.018, -.043, .003), CREAM, 0)],
    [ball(.009, (s * .038, -.038, .008), '#63c143', (1, 1, .9), 7, 4) for s in (-1, 1)],
])
model('house', [
    box((.082, .078, .066), (0, 0, .033), WHITE, .006),
    box((.09, .086, .008), (0, 0, .07), ROOF_TEAL, .003),
    box((.03, .03, .012), (.014, .01, .08), '#fff6e5', .003),
    box((.086, .012, .006), (0, -.045, .034), SUN, .002),
    box((.018, .004, .026), (0, -.0395, .013), DOOR, .002),
    windows(3, .078, .052, -.0395), box((.016, .004, .016), (-.026, -.0395, .018), GLASS, .0015), box((.016, .004, .016), (.026, -.0395, .018), GLASS, .0015),
    [box((.004, .016, .016), (sx * .0415, sy, z), GLASS, .0015) for sx in (-1, 1) for sy in (-.018, .018) for z in (.02, .05)],
    [box((.026, .002, .017), (side * .023, .013, .076), '#3269a1', 0, rot=(0, 0, math.pi / 2)) for side in (-1, 1)],
])
model('tower', [
    box((.076, .076, .118), (0, 0, .059), WHITE, .006),
    box((.084, .084, .008), (0, 0, .122), ROOF_PLUM, .003),
    cyl(.016, .016, (-.014, .012, .134), '#fff6e5', verts=12), cyl(.0025, .03, (.02, -.016, .141), DARK, verts=6),
    ball(.005, (.02, -.016, .157), CORAL, segments=8, rings=6),
    [box((.064, .003, .012), (0, s * .0385, z), '#54bde6', .0015) for s in (-1, 1) for z in (.03, .054, .078, .102)],
    [box((.003, .064, .012), (s * .0385, 0, z), '#54bde6', .0015) for s in (-1, 1) for z in (.03, .054, .078, .102)],
    [box((.011, .004, .012), (.02 * s, s * .039, z), SUN, 0) for s in (-1, 1) for z in (.03, .078)],
    box((.02, .004, .018), (0, -.0385, .009), DOOR, .002),
])
model('shop', [
    box((.092, .084, .052), (0, 0, .026), WHITE, .006),
    box((.098, .09, .007), (0, 0, .055), DARK, .003),
    box((.07, .003, .026), (0, -.0425, .02), GLASS, .002),
    [box((.0135, .022, .006), ((i - 3) * .0135, -.05, .042), SUN if i % 2 else CORAL, .001, rot=(math.radians(-24), 0, 0)) for i in range(7)],
    # The sign: a battery lying on the roof, big enough to read from above.
    cyl(.015, .05, (0, 0, .074), SUN, rot=(0, math.radians(90), 0), verts=14), cyl(.0152, .012, (-.012, 0, .074), DARK, rot=(0, math.radians(90), 0), verts=14),
    cyl(.007, .008, (.029, 0, .074), '#fff6e5', rot=(0, math.radians(90), 0), verts=10),
    box((.006, .012, .012), (-.03, -.012, .064), DARK, .001), box((.006, .012, .012), (.03, .012, .064), DARK, .001),
    [box((.003, .057, .025), (s * .046, 0, .022), GLASS, 0) for s in (-1, 1)],
    [box((.0035, .004, .03), (s * .046, 0, .022), CREAM, 0) for s in (-1, 1)],
    [box((.015, .003, .016), (x, .042, .027), GLASS, 0) for x in (-.027, 0, .027)],
])
# Each district has a destructible tower with a different moving sculpture.
quarter = math.pi / 2
model('wheel_stand', [
    box((.09, .065, .018), (0, 0, .009), CORAL, .003),
    [cyl(.006, .09, (x * .017, y * .012, .056), CREAM, rot=(0, -x * .4, 0), verts=6) for x in (-1, 1) for y in (-1, 1)],
    cyl(.01, .046, (0, 0, .097), DARK, rot=(quarter, 0, 0), verts=8),
])
wheel = [torus(.052, .003, (0, 0, 0), SUN, rot=(quarter, 0, 0), segments=24, ring=5)]
for i in range(8):
    angle = i * math.pi / 4
    x, z = math.sin(angle), math.cos(angle)
    wheel += [
        cyl(.0017, .049, (x * .024, 0, z * .024), CREAM, rot=(0, angle, 0), verts=5),
        box((.019, .021, .016), (x * .052, 0, z * .052), (CORAL, SKY, ROOF_PLUM, '#64e592')[i % 4], .003),
        box((.012, .022, .007), (x * .052, 0, z * .052), CREAM, .001),
    ]
model('wheel', wheel)
model('lighthouse', [
    cyl(.047, .012, (0, 0, .006), GLASS, verts=12, top=.04),
    [cyl(.036 - i * .0035, .022, (0, 0, .023 + i * .022), CORAL if i % 2 == 0 else CREAM, verts=12, top=.0325 - i * .0035) for i in range(4)],
    cyl(.032, .008, (0, 0, .103), DARK, verts=12),
    [box((.004, .004, .026), (s * .014, t * .014, .12), DARK, 0) for s in (-1, 1) for t in (-1, 1)],
    cyl(.028, .023, (0, 0, .143), CORAL, verts=12, top=.004),
    ball(.006, (0, 0, .155), SUN, segments=8, rings=5),
])
model('beacon', [ball(.015, (0, 0, 0), SUN, segments=10, rings=6),
                 cyl(.013, .055, (0, .024, 0), '#fff9b7', rot=(-quarter, 0, 0), top=.003, verts=9)])
model('observatory', [
    cyl(.049, .053, (0, 0, .0265), '#7598ff', verts=10),
    cyl(.053, .009, (0, 0, .053), SUN, verts=10),
    ball(.045, (0, 0, .052), '#4a43af', (1, 1, .84), 12, 6),
    [box((.023, .004, .018), (.047 * math.sin(i), .047 * math.cos(i), .029), '#ffefac', .002, rot=(0, 0, -i)) for i in [n * math.pi / 5 for n in range(10)]],
    cyl(.005, .029, (0, 0, .098), CREAM, verts=8)
])
model('planet', [ball(.025, (0, 0, 0), '#f99460', segments=14, rings=8),
                 torus(.037, .004, (0, 0, 0), SUN, rot=(.48, .3, 0), segments=18, ring=5),
                 ball(.007, (.05, 0, -.01), MINT, segments=8, rings=5)])
model('balloon', [
    ball(.092, (0, 0, .18), WHITE, (1, 1, 1.18), 14, 8),
    ball(.093, (0, 0, .18), CREAM, (.5, 1.02, 1.18), 12, 8),
    ball(.093, (0, 0, .18), CREAM, (1.02, .5, 1.18), 12, 8),
    cyl(.027, .028, (0, 0, .08), INK, verts=8, top=.045),
    [cyl(.002, .045, (s * .017, t * .017, .05), DOOR, verts=5) for s in (-1, 1) for t in (-1, 1)],
    box((.042, .042, .033), (0, 0, .017), SUN, .003),
])
model('star', [
    [cyl(.014, .024, (.014 * math.sin(a), 0, .014 * math.cos(a)), SUN, verts=4, rot=(0, a, 0), top=0, smooth=False)
     for a in [i * math.tau / 5 for i in range(5)]],
    ball(.013, (0, -.005, 0), '#fff7b2', (1, .75, 1), 8, 4)
])

# The Tickle Ray: a plinth, a mast, and a dish that the game turns. Its three rings are separate so they can light up.
model('ray_base', [
    cyl(.03, .012, (0, 0, .006), '#fff6e5', verts=20, bevel=.002), cyl(.022, .012, (0, 0, .018), SKY, verts=20, bevel=.002),
    cyl(.011, .12, (0, 0, .084), '#fff6e5', verts=14, top=.007), cyl(.014, .008, (0, 0, .146), DARK, verts=14),
])
model('ray_ring', [torus(.021, .0045, (0, 0, 0), WHITE, segments=20, ring=8)])
model('ray_dish', [
    cyl(.004, .03, (0, 0, .012), DARK, verts=8),
    cyl(.034, .016, (0, .004, .034), '#fff6e5', rot=(math.radians(-68), 0, 0), verts=18, top=.008),
    cyl(.003, .03, (0, -.008, .04), DARK, rot=(math.radians(-68), 0, 0), verts=6), ball(.0075, (0, -.021, .0455), SUN, segments=10, rings=6),
])

# Vehicles: fronts face +Y. The body is white so it takes its driver's colour.
def wheels(xs, ys, radius=.0048, width=.004, z=None):
    return [cyl(radius, width, (sx * xs, y, radius if z is None else z), DARK, rot=(0, math.radians(90), 0), verts=8) for sx in (-1, 1) for y in ys]


model('car', [
    box((.021, .038, .009), (0, 0, .0088), WHITE, .0035), box((.017, .019, .008), (0, -.003, .0165), WHITE, .0035),
    box((.0175, .012, .0055), (0, -.003, .0165), GLASS, .001), box((.0145, .0196, .0055), (0, -.003, .0165), GLASS, .001),
    wheels(.0108, (-.0115, .0115)),
    box((.005, .002, .003), (-.006, .019, .0095), '#fff6e5', .0008), box((.005, .002, .003), (.006, .019, .0095), '#fff6e5', .0008),
    box((.017, .002, .0025), (0, -.019, .0085), CORAL, .0008),
    box((.005, .012, .001), (0, .011, .0133), CREAM, 0),
    box((.005, .014, .001), (0, -.003, .0205), CREAM, 0),
    box((.016, .002, .002), (0, -.019, .006), DARK, 0),
])
model('van', [
    box((.022, .04, .017), (0, -.001, .0125), WHITE, .004),
    box((.0225, .009, .007), (0, .011, .0155), GLASS, .001), box((.018, .002, .007), (0, .0195, .0155), GLASS, .0008),
    wheels(.0112, (-.012, .012)),
    box((.005, .002, .003), (-.0065, .0195, .008), '#fff6e5', .0008), box((.005, .002, .003), (.0065, .0195, .008), '#fff6e5', .0008),
    box((.018, .002, .003), (0, -.0212, .008), CORAL, .0008), box((.012, .018, .002), (0, -.006, .022), '#fff6e5', .0008),
])
model('truck', [
    box((.021, .014, .015), (0, .012, .0115), WHITE, .004), box((.0215, .006, .006), (0, .014, .015), GLASS, .001),
    box((.022, .024, .004), (0, -.008, .0075), DARK, .001), box((.022, .002, .008), (0, -.02, .012), WHITE, .0008),
    box((.002, .024, .008), (-.0105, -.008, .012), WHITE, .0008), box((.002, .024, .008), (.0105, -.008, .012), WHITE, .0008),
    wheels(.011, (-.012, .012)),
    box((.005, .002, .003), (-.0065, .0192, .008), '#fff6e5', .0008), box((.005, .002, .003), (.0065, .0192, .008), '#fff6e5', .0008),
])
model('battery', [cyl(.0058, .014, (0, 0, .007), SUN, verts=12), cyl(.006, .004, (0, 0, .005), DARK, verts=12), cyl(.0028, .003, (0, 0, .0155), '#fff6e5', verts=8)])
model('citizen', [cyl(.0034, .01, (0, 0, .006), WHITE, verts=6, top=.0027), ball(.0036, (0, 0, .0145), '#ffbf93', segments=6, rings=4),
                  ball(.0039, (0, 0, .016), DARK, (1, 1, .66), 6, 3),
                  [cyl(.0012, .008, (s * .004, 0, .01), WHITE, verts=5, rot=(0, s * .52, 0)) for s in (-1,1)]])
model('chute', [ball(.022, (0, 0, .03), CORAL, (1, 1, .55), 12, 6), ball(.0221, (0, 0, .03), '#fff6e5', (.45, 1.001, .551), 12, 6),
                [cyl(.0005, .034, (sx * .009, sy * .009, .015), '#fff6e5', rot=(math.radians(sy * 28), math.radians(-sx * 28), 0), verts=4) for sx in (-1, 1) for sy in (-1, 1)]])
model('cloud', [ball(.11, (0, 0, 0), WHITE, (1.2, .9, .55), 8, 5), ball(.085, (.12, .02, .01), WHITE, (1.1, .9, .6), 8, 5), ball(.07, (-.12, -.01, -.005), WHITE, (1.1, .9, .6), 8, 5), ball(.06, (.03, -.04, .045), WHITE, (1, .9, .7), 8, 5)])

# The island the town stands on: a grassy rim and a tapering clod of earth underneath. The game lays the streets on top.
model('island', [
    box((1.06, .68 / .66, .02), (0, 0, -.0102), '#3cc486', .008),
    box((1.044, .676 / .66, .012), (0, 0, -.025), SUN, .004),
    box((1.036, .664 / .66, .022), (0, 0, -.04), '#219c96', .008),
    [box((.027, .018, .012), (i * .06, side * .499, -.04), CREAM if i % 2 else '#4be5cc', .002) for side in (-1,1) for i in range(-8,9)],
    cyl(.5, .1, (0, 0, -.07), '#b9794c', verts=10, top=.34, rot=(math.radians(180), 0, 0), smooth=False), cyl(.34, .1, (.05, 0, -.17), '#9a5f3a', verts=8, top=.16, rot=(math.radians(180), 0, 0), smooth=False),
    cyl(.16, .08, (.02, .03, -.26), '#7f4b2e', verts=7, top=.03, rot=(math.radians(180), 0, 0), smooth=False),
])
bpy.data.objects['island'].scale = (1, .66, 1)
bpy.context.view_layer.objects.active = bpy.data.objects['island']
bpy.ops.object.select_all(action='DESELECT')
bpy.data.objects['island'].select_set(True)
bpy.ops.object.transform_apply(scale=True)

# The giant's hands, life size (about 19 cm). Origin at the palm centre, fingers along +Y, palm facing down.
SKIN, SKIN_DARK = '#ffb487', '#ff9467'


def finger(x, y, length, radius, lean=0, droop=0, color=SKIN):
    return capsule(radius, length, (x, y, 0), color, to=(math.sin(lean), math.cos(lean), -droop))


model('hand_open', [
    ball(.047, (0, -.005, 0), SKIN, (1, 1.05, .34), 16, 8), ball(.03, (0, -.058, 0), SKIN, (1, 1, .42), 12, 6),
    finger(-.031, .03, .062, .0105, -.12), finger(-.0105, .036, .072, .011, -.03), finger(.011, .036, .067, .0105, .05), finger(.031, .028, .05, .0095, .16),
    capsule(.0115, .045, (-.04, -.02, 0), SKIN, to=(-.75, .66, 0)),
])
model('hand_pinch', [
    ball(.047, (0, -.005, 0), SKIN, (1, 1.05, .34), 16, 8), ball(.03, (0, -.058, 0), SKIN, (1, 1, .42), 12, 6),
    capsule(.0105, .05, (-.031, .03, 0), SKIN, to=(.25, .75, -.62)), capsule(.0115, .05, (-.04, -.02, 0), SKIN, to=(-.05, .8, -.6)),
    finger(-.0105, .036, .03, .011, 0, 1.2), finger(.011, .036, .028, .0105, 0, 1.3), finger(.031, .028, .024, .0095, 0, 1.4),
])

# Our small-town menace. The face is turned toward +Y. The visor, eyes and laugh all read from above.
HAIR, LOCKS, HONEY, VEST = '#8f361d', '#be5527', '#ffa928', '#148b9c'
head = [
    ball(.139, (0, 0, -.003), SKIN, (1, .95, 1.03), 24, 14),
    ball(.146, (0, -.031, .047), HAIR, (1, .94, .94), 20, 12),
    torus(.137, .013, (0, 0, .018), INK, segments=24, ring=6),
    # Deep wraparound housing, luminous trim, tinted faceplate.
    box((.261, .085, .096), (0, .104, .019), INK, .032),
    box((.253, .068, .089), (0, .119, .019), '#25f6fa', .031),
    box((.242, .053, .079), (0, .131, .019), '#152b4c', .025),
    box((.029, .006, .004), (0, .158, .051), MINT, 0),
    ball(.019, (0, .134, -.031), SKIN_DARK, (1, .9, .8), 12, 6),
    ball(.005, (-.006, .15, -.026), '#ffceb1', (1, .4, .55), 8, 4),
]
for side in (-1, 1):
    head += [
        ball(.031, (side * .134, .004, -.018), SKIN, (.63, .76, 1.09), 10, 6),
        ball(.019, (side * .138, .019, -.018), SKIN_DARK, (.5, .55, 1), 8, 5),
        box((.01, .036, .029), (side * .132, .076, .022), MINT, .004),
        ball(.029, (side * .077, .103, -.047), '#ff866c', (.96, .3, .52), 12, 6, (0, 0, -side * .58)),
        [ball(.003, (side * (.061 + .011 * i), .122 - .006 * i, -.044 - .007 * (i % 2)), '#c04d32', segments=6, rings=4) for i in range(3)],
        capsule(.009, .049, (side * .023, .117, .067), '#61271d', (side, -.22, .37)),
        capsule(.007, .019, (side * .068, .108, .084), '#61271d', (side, -.33, -.37)),
        box((.006, .003, .035), (side * .094, .157, .025), '#3e5a80', .001, rot=(0, -.52, 0)),
        box((.003, .003, .026), (side * .102, .156, .025), '#3e5a80', .001, rot=(0, -.52, 0)),
    ]
    for i, (x, y, z, r) in enumerate([(.147, -.04, .047, .035), (.137, .03, .088, .04), (.109, .057, .128, .043), (.097, -.068, .135, .048), (.147, -.035, -.017, .024), (.155, .02, .113, .026)]):
        head.append(ball(r, (x * side, y, z - .008 * side), HAIR if i % 2 == 0 else LOCKS, (1, 1.09, .9), 12, 7))
for i, (x, y, z, r) in enumerate([(-.067, .076, .139, .04), (-.025, .02, .17, .044), (.04, .041, .16, .046), (.09, .077, .133, .036), (.016, .096, .128, .035), (.058, .097, .141, .032), (-.106, .079, .117, .029)]):
    head.append(ball(r, (x, y, z), LOCKS if i % 2 == 0 else HAIR, (1.32, .94, 1), 12, 7, (0, -.53, 0)))
model('giant_head', head)
model('giant_eyes', [ball(.012, (s * .05, 0, 0), '#70fff3', (.85, .36, 1.5), 10, 6) for s in (-1, 1)])
model('giant_grin', [
    ball(.042, (0, .111, -.071), '#622435', (1.1, .39, .51), 16, 8),
    ball(.039, (0, .123, -.062), CREAM, (1, .22, .22), 14, 6),
    ball(.016, (0, .123, -.081), '#ff7a86', (1.19, .23, .36), 10, 6),
])
model('giant_laugh', [
    ball(.045, (0, .105, -.081), '#622435', (1.18, .56, .87), 16, 8),
    ball(.043, (0, .125, -.059), CREAM, (1, .22, .25), 14, 6),
    ball(.02, (0, .121, -.102), '#ff7a86', (1.5, .38, .56), 10, 6),
])
model('giant_body', [
    cyl(.059, .1, (0, 0, .151), SKIN, verts=14),
    ball(.159, (0, -.003, -.081), SUN, (1.28, .84, 1.45), 20, 12),
    ball(.151, (0, -.044, .079), HONEY, (1.28, 1.1, .53), 18, 8),
    [ball(.123, (s * .115, -.01, -.075), VEST, (.82, 1.07, 1.83), 14, 9) for s in (-1, 1)],
    [ball(.083, (s * .119, .071, .039), '#2bc7c3', (.7, .5, 1.42), 12, 7, (0, s * .29, 0)) for s in (-1, 1)],
    [part for s in (-1, 1) for part in capsule(.005, .102, (s * .032, .106, .072), CREAM, (.07 * s, .32, -1))],
    [ball(.009, (s * .039, .139, -.025), HONEY, (1, 1, 1.3), 8, 5) for s in (-1, 1)],
    box((.077, .014, .012), (.113, .123, .007), SUN, .003, rot=(0, .29, 0)),
    box((.077, .014, .012), (-.113, .123, .007), SUN, .003, rot=(0, -.29, 0)),
])
# A cloud under the sneakers keeps the giant at the height of the floating town.
model('giant_feet', [
    ball(.16, (0, 0, -.017), '#274575', (1.14, .8, .61), 16, 8),
    box((.076, .023, .039), (0, .127, .011), HONEY, .007),
    [cyl(.075, .224, (s * .093, 0, -.153), '#2d5085', verts=12, top=.08) for s in (-1, 1)],
    [cyl(.076, .034, (s * .093, 0, -.231), '#527bbb', verts=12) for s in (-1, 1)],
    [ball(.084, (s * .093, .045, -.278), CORAL, (1, 1.53, .74), 12, 6) for s in (-1, 1)],
    [ball(.084, (s * .093, .045, -.309), CREAM, (1, 1.56, .34), 12, 6) for s in (-1, 1)],
    [ball(.127, (x, y, -.395), '#dcf8ff', (1.22, 1.14, .75), 10, 6) for x, y in [(-.127, 0), (0, .074), (.127, 0)]],
])
# The shoulder, elbow and wrist anchors determine the runtime segment lengths.
model('giant_upper', [
    cyl(.066, 1, (0, .5, 0), SUN, rot=(quarter, 0, 0), verts=12, top=.078),
    ball(.08, (0, 0, 0), SUN, (1, 3.33, 1), 12, 6),
    cyl(.08, .066, (0, .246, 0), HONEY, rot=(quarter, 0, 0), verts=12),
])
model('giant_lower', [
    ball(.067, (0, 0, 0), SUN, (1, 3.33, 1), 12, 6),
    cyl(.043, .91, (0, .455, 0), SUN, rot=(quarter, 0, 0), verts=12, top=.067),
    cyl(.044, .12, (0, .94, 0), HONEY, rot=(quarter, 0, 0), verts=12, top=.047),
    cyl(.047, .018, (0, .919, 0), CREAM, rot=(quarter, 0, 0), verts=12),
])

for obj in bpy.data.objects:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True, export_materials='EXPORT', export_normals=True, export_texcoords=False, export_animations=False, export_cameras=False, export_lights=False)
print('wrote', OUT, 'with', sorted(obj.name for obj in bpy.data.objects))
