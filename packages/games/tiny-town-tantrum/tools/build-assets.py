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
    return finish(obj, color, smooth, bevel)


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


WHITE, GLASS, DARK, DOOR = '#ffffff', '#8fe3ff', '#2b2f52', '#6b4a3a'
ROOF_RED, ROOF_TEAL, ROOF_PLUM, SUN, CORAL, LIME, SKY = '#ff5748', '#1fb8a6', '#8e5bd8', '#ffd24a', '#ff5748', '#78d955', '#28c6e7'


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
])
model('house', [
    box((.082, .078, .066), (0, 0, .033), WHITE, .006),
    box((.09, .086, .008), (0, 0, .07), ROOF_TEAL, .003),
    box((.03, .03, .012), (.014, .01, .08), '#fff6e5', .003),
    box((.086, .012, .006), (0, -.045, .034), SUN, .002),
    box((.018, .004, .026), (0, -.0395, .013), DOOR, .002),
    windows(3, .078, .052, -.0395), box((.016, .004, .016), (-.026, -.0395, .018), GLASS, .0015), box((.016, .004, .016), (.026, -.0395, .018), GLASS, .0015),
    [box((.004, .016, .016), (sx * .0415, sy, z), GLASS, .0015) for sx in (-1, 1) for sy in (-.018, .018) for z in (.02, .05)],
])
model('tower', [
    box((.076, .076, .118), (0, 0, .059), WHITE, .006),
    box((.084, .084, .008), (0, 0, .122), ROOF_PLUM, .003),
    cyl(.016, .016, (-.014, .012, .134), '#fff6e5', verts=12), cyl(.0025, .03, (.02, -.016, .141), DARK, verts=6),
    ball(.005, (.02, -.016, .157), CORAL, segments=8, rings=6),
    [box((.064, .003, .012), (0, s * .0385, z), GLASS, .0015) for s in (-1, 1) for z in (.03, .054, .078, .102)],
    [box((.003, .064, .012), (s * .0385, 0, z), GLASS, .0015) for s in (-1, 1) for z in (.03, .054, .078, .102)],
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
])
model('park', [
    box((.108, .108, .006), (0, 0, .003), LIME, .003),
    cyl(.026, .003, (-.016, -.012, .0075), SKY, verts=16), torus(.026, .003, (-.016, -.012, .007), '#fff6e5', segments=16, ring=6),
    cyl(.004, .016, (.03, .026, .014), DOOR, verts=8), ball(.02, (.03, .026, .036), '#3fbf5f', (1, 1, .9), 10, 6), ball(.013, (.03, .026, .054), '#57d273', (1, 1, .9), 10, 6),
    cyl(.0035, .012, (.034, -.03, .012), DOOR, verts=8), ball(.015, (.034, -.03, .028), '#57d273', (1, 1, .9), 10, 6),
    box((.026, .008, .004), (-.024, .034, .012), DOOR, .001), box((.026, .003, .009), (-.024, .0375, .017), DOOR, .001),
])
model('tree', [cyl(.004, .018, (0, 0, .009), DOOR, verts=8), ball(.017, (0, 0, .03), '#3fbf5f', (1, 1, .95), 10, 6), ball(.011, (0, 0, .047), '#57d273', (1, 1, .95), 10, 6)])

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
    return [cyl(radius, width, (sx * xs, y, radius if z is None else z), DARK, rot=(0, math.radians(90), 0), verts=10) for sx in (-1, 1) for y in ys]


model('car', [
    box((.021, .038, .009), (0, 0, .0088), WHITE, .0035), box((.017, .019, .008), (0, -.003, .0165), WHITE, .0035),
    box((.0175, .012, .0055), (0, -.003, .0165), GLASS, .001), box((.0145, .0196, .0055), (0, -.003, .0165), GLASS, .001),
    wheels(.0108, (-.0115, .0115)),
    box((.005, .002, .003), (-.006, .019, .0095), '#fff6e5', .0008), box((.005, .002, .003), (.006, .019, .0095), '#fff6e5', .0008),
    box((.017, .002, .0025), (0, -.019, .0085), CORAL, .0008),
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
model('citizen', [capsule(.0034, .006, (0, 0, .004), WHITE), ball(.0036, (0, 0, .0155), '#ffd9b8', segments=8, rings=6),
                  capsule(.0012, .006, (-.004, 0, .011), WHITE, to=(-.5, 0, 1)), capsule(.0012, .006, (.004, 0, .011), WHITE, to=(.5, 0, 1))])
model('chute', [ball(.022, (0, 0, .03), CORAL, (1, 1, .55), 12, 6), ball(.0221, (0, 0, .03), '#fff6e5', (.45, 1.001, .551), 12, 6),
                [cyl(.0005, .034, (sx * .009, sy * .009, .015), '#fff6e5', rot=(math.radians(sy * 28), math.radians(-sx * 28), 0), verts=4) for sx in (-1, 1) for sy in (-1, 1)]])
model('cloud', [ball(.11, (0, 0, 0), '#ffffff', (1.2, .9, .55), 12, 8), ball(.085, (.12, .02, .01), '#ffffff', (1.1, .9, .6), 12, 8), ball(.07, (-.12, -.01, -.005), '#ffffff', (1.1, .9, .6), 12, 8), ball(.06, (.03, -.04, .045), '#ffffff', (1, .9, .7), 12, 8)])

# The island the town stands on: a grassy rim and a tapering clod of earth underneath. The game lays the streets on top.
model('island', [
    box((1.06, .68 / .66, .02), (0, 0, -.0102), '#5fc86a', .008),
    cyl(.5, .1, (0, 0, -.07), '#b9794c', verts=10, top=.34, rot=(math.radians(180), 0, 0), smooth=False), cyl(.34, .1, (.05, 0, -.17), '#9a5f3a', verts=8, top=.16, rot=(math.radians(180), 0, 0), smooth=False),
    cyl(.16, .08, (.02, .03, -.26), '#7f4b2e', verts=7, top=.03, rot=(math.radians(180), 0, 0), smooth=False),
])
bpy.data.objects['island'].scale = (1, .66, 1)
bpy.context.view_layer.objects.active = bpy.data.objects['island']
bpy.ops.object.select_all(action='DESELECT')
bpy.data.objects['island'].select_set(True)
bpy.ops.object.transform_apply(scale=True)

# The giant's hands, life size (about 19 cm). Origin at the palm centre, fingers along +Y, palm facing down.
SKIN, SKIN_DARK = '#ffd9b8', '#f5b98e'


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

# The giant, as the town and the helicopter see them: a head in chunky goggles and a pyjama top. Face along +Y.
model('giant_head', [
    ball(.135, (0, 0, 0), SKIN, (1, .96, 1.04), 24, 14),
    ball(.03, (-.132, -.005, -.005), SKIN, (.5, 1, 1.2), 10, 6), ball(.03, (.132, -.005, -.005), SKIN, (.5, 1, 1.2), 10, 6),
    # Goggles: a strap, two rims, two bright lenses.
    torus(.133, .012, (0, 0, .03), DARK, segments=28, ring=6),
    cyl(.05, .03, (-.052, .118, .03), DARK, rot=(math.radians(90), 0, 0), verts=18), cyl(.05, .03, (.052, .118, .03), DARK, rot=(math.radians(90), 0, 0), verts=18),
    cyl(.04, .032, (-.052, .121, .03), SKY, rot=(math.radians(90), 0, 0), verts=18), cyl(.04, .032, (.052, .121, .03), SKY, rot=(math.radians(90), 0, 0), verts=18),
    ball(.012, (-.064, .137, .044), '#ffffff', (1, .3, 1), 8, 6), ball(.012, (.04, .137, .044), '#ffffff', (1, .3, 1), 8, 6),
    ball(.022, (0, .132, -.022), SKIN_DARK, (1, .9, .9), 10, 6),
    ball(.03, (-.082, .1, -.05), '#ff9a8a', (1, .4, .7), 10, 6), ball(.03, (.082, .1, -.05), '#ff9a8a', (1, .4, .7), 10, 6),
    # A mop of hair.
    ball(.1, (0, -.02, .085), '#7a4a2b', (1.15, 1.1, .62), 16, 8), ball(.05, (-.06, .05, .12), '#7a4a2b', (1, 1, .8), 10, 6), ball(.055, (.03, .06, .125), '#7a4a2b', (1, 1, .8), 10, 6), ball(.035, (.09, .02, .11), '#7a4a2b', (1, 1, .8), 10, 6),
])
model('giant_grin', [ball(.036, (0, .112, -.07), '#7a2b3a', (1.25, .5, .5), 12, 6), box((.05, .008, .01), (0, .128, -.062), '#ffffff', .002)])
model('giant_laugh', [ball(.042, (0, .106, -.074), '#7a2b3a', (1.1, .55, 1), 12, 8), box((.05, .008, .012), (0, .127, -.052), '#ffffff', .002), ball(.02, (0, .118, -.094), '#ff7e8e', (1.2, .5, .6), 8, 6)])
STRIPES = ['#28c6e7', '#fff6e5']
model('giant_body', [cyl(.2 - abs(i - 2.5) * .012, .1, (0, 0, -i * .1), STRIPES[i % 2], verts=20, top=.2 - abs(i - 1.5) * .012 if i else .13) for i in range(7)] + [ball(.2, (0, 0, .03), STRIPES[0], (1, 1, .32), 20, 8), cyl(.062, .07, (0, 0, .085), SKIN, verts=14)])
# One sleeve: a unit length along +Y, to be stretched from shoulder to wrist.
model('giant_sleeve', [cyl(.05, .25, (0, .125 + i * .25, 0), STRIPES[i % 2], rot=(math.radians(90), 0, 0), verts=12, top=.05) for i in range(4)] + [ball(.052, (0, 0, 0), STRIPES[0], segments=12, rings=6)])

for obj in bpy.data.objects:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True, export_materials='EXPORT', export_normals=True, export_texcoords=False, export_animations=False, export_cameras=False, export_lights=False)
print('wrote', OUT, 'with', sorted(obj.name for obj in bpy.data.objects))
