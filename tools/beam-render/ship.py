# A simple low-poly ship for the Vaults sky. Nose points +X, up is +Z, wings along +-Y.
#   blender -b -P ship.py -- <outdir>
import bpy, bmesh, math, sys, os
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1]
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 96
sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.004, 0.004, 0.005, 1)


def mat(name, base, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*base, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def plume_mat():
    """Engine plume: bright at the nozzle, fading to nothing along its length."""
    m = bpy.data.materials.new('plume'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -0.5; mr.inputs['From Max'].default_value = 0.5
    mr.inputs['To Min'].default_value = 0.0; mr.inputs['To Max'].default_value = 1.0
    pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 1.6
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 6.0
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(tc.outputs['Object'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], pw.inputs[0]); nt.links.new(pw.outputs[0], mx.inputs['Fac'])
    nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])
    return m


def emit_mat(name, s):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = s
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    return m



def plating(name, base, grime=0.08, scale=2.2, rough=0.38, metal=0.35, seam=0.0055):
    """Smooth armour plating: irregular plate seams (Voronoi edges), faint grime, no tiles or studs."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord')
    vo = nt.nodes.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = scale
    nt.links.new(tc.outputs['Object'], vo.inputs['Vector'])
    rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position = seam * 0.5; rp.color_ramp.elements[1].position = seam * 1.6
    rp.color_ramp.elements[0].color = (0.02, 0.02, 0.025, 1); rp.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(vo.outputs['Distance'], rp.inputs['Fac'])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 7.0; nz.inputs['Detail'].default_value = 8
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    gr = nt.nodes.new('ShaderNodeMapRange'); gr.inputs['To Min'].default_value = 1.0; gr.inputs['To Max'].default_value = 1.0 - grime
    nt.links.new(nz.outputs['Fac'], gr.inputs['Value'])
    col = nt.nodes.new('ShaderNodeMix'); col.data_type = 'RGBA'; col.blend_type = 'MULTIPLY'; col.inputs['Factor'].default_value = 1.0
    col.inputs['A'].default_value = (*base, 1)
    nt.links.new(rp.outputs['Color'], col.inputs['B'])
    col2 = nt.nodes.new('ShaderNodeMix'); col2.data_type = 'RGBA'; col2.blend_type = 'MULTIPLY'; col2.inputs['Factor'].default_value = 1.0
    nt.links.new(col.outputs['Result'], col2.inputs['A']); nt.links.new(gr.outputs[0], col2.inputs['B'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.12; bump.inputs['Distance'].default_value = 0.01
    nt.links.new(rp.outputs['Color'], bump.inputs['Height'])
    b = nt.nodes.new('ShaderNodeBsdfPrincipled'); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    nt.links.new(col2.outputs['Result'], b.inputs['Base Color']); nt.links.new(bump.outputs[0], b.inputs['Normal'])
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0], o.inputs[0])
    return m


def plume_mat():
    m = bpy.data.materials.new('plume'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -0.5; mr.inputs['From Max'].default_value = 0.5
    pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 1.5
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 7.0; em.inputs['Color'].default_value = (0.55, 0.85, 1.0, 1)
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(tc.outputs['Object'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], pw.inputs[0]); nt.links.new(pw.outputs[0], mx.inputs['Fac'])
    nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs[0])
    return m


def emit_mat(name, s, color=(0.6, 0.88, 1.0)):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = s; e.inputs['Color'].default_value = (*color, 1)
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    return m


WHITE = plating('white', (0.84, 0.84, 0.82), grime=0.10, scale=1.25)
WHITE2 = plating('white2', (0.72, 0.72, 0.71), grime=0.14, scale=2.2)
CHAR = plating('charcoal', (0.085, 0.087, 0.095), grime=0.10, scale=1.7, metal=0.6, seam=0.009)
RED = plating('red', (0.62, 0.025, 0.05), grime=0.10, scale=2.4, metal=0.15, seam=0.008)
DARK = mat('dark', (0.03, 0.03, 0.035), 0.5, 0.7)
GLASS = mat('glass', (0.008, 0.01, 0.018), 0.05, 0.0)
PLUME = plume_mat()
GLOW = emit_mat('glow', 14.0)
import random
rng = random.Random(7)


def put(me, name, material, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), smooth=True, bevel=0.0):
    ob = bpy.data.objects.new(name, me)
    ob.location, ob.rotation_euler, ob.scale = loc, rot, scale
    sc.collection.objects.link(ob)
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = smooth
    if bevel:
        md = ob.modifiers.new('bev', 'BEVEL'); md.width = bevel; md.segments = 2; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(35)
    return ob


def slab(outline, thick, name, material, z=0.0, bevel=0.022):
    """A plate from a top-view outline, thickened, bevelled, at height z (centre)."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); top, bot = [], []
    for (a, b) in outline:
        top.append(bm.verts.new((a, b, z + thick / 2))); bot.append(bm.verts.new((a, b, z - thick / 2)))
    n = len(outline)
    bm.faces.new(top); bm.faces.new(bot[::-1])
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    return put(me, name, material, smooth=False, bevel=bevel)


def mirror(pts):
    """Right-side outline (y>0, nose to back) -> full closed outline, counter-clockwise."""
    return list(pts) + [(x, -y) for (x, y) in reversed(pts)]


def cyl(name, material, loc, radius, length, rot=(0, math.pi / 2, 0), r2=None, segs=32, bevel=0.0):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=radius, radius2=(radius if r2 is None else r2), depth=length)
    bm.to_mesh(me); bm.free()
    return put(me, name, material, loc=loc, rot=rot, bevel=bevel)


def box(name, material, loc, size, rot=(0, 0, 0), bevel=0.008):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bm.to_mesh(me); bm.free()
    return put(me, name, material, loc=loc, rot=rot, scale=size, smooth=False, bevel=bevel / max(size))


def sphere(name, material, loc, scale):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=20, radius=1.0)
    bm.to_mesh(me); bm.free()
    return put(me, name, material, loc=loc, scale=scale)


def torus(name, material, loc, major, minor, rot=(0, math.pi / 2, 0)):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); S, Rg = 64, 12; v = []
    for i in range(S):
        a = 2 * math.pi * i / S; ring = []
        for j in range(Rg):
            b = 2 * math.pi * j / Rg; r = major + minor * math.cos(b)
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b))))
        v.append(ring)
    for i in range(S):
        for j in range(Rg):
            a0, a1 = v[i], v[(i + 1) % S]
            bm.faces.new((a0[j], a1[j], a1[(j + 1) % Rg], a0[(j + 1) % Rg]))
    bm.to_mesh(me); bm.free()
    return put(me, name, material, loc=loc, rot=rot)


def loft(name, material, x0, x1, hw, hh, zc, rings=26, segs=32, nose=1.0):
    """A smooth spine/fuselage that tapers to a point at x1."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); rs = []
    for i in range(rings):
        t = i / (rings - 1); x = x0 + (x1 - x0) * t
        if t < 0.4:
            sw = sh = 0.9 + 0.1 * math.sin(t / 0.4 * math.pi / 2)
        else:
            u = (t - 0.4) / 0.6; sw = max(math.cos(u * math.pi / 2) ** (0.9 * nose), 0.04); sh = max(math.cos(u * math.pi / 2) ** (1.4 * nose), 0.03)
        r = []
        for k in range(segs):
            a = 2 * math.pi * k / segs; c, s_ = math.cos(a), math.sin(a)
            n = 3.0
            r.append(bm.verts.new((x, hw * sw * math.copysign(abs(c) ** (2 / n), c), zc + hh * sh * math.copysign(abs(s_) ** (2 / n), s_))))
        rs.append(r)
    for i in range(rings - 1):
        for k in range(segs):
            bm.faces.new((rs[i][k], rs[i][(k + 1) % segs], rs[i + 1][(k + 1) % segs], rs[i + 1][k]))
    bm.faces.new(rs[0][::-1]); bm.faces.new(rs[-1])
    bm.to_mesh(me); bm.free()
    return put(me, name, material)


# ---- the arrowhead: a deck, layered armour, a raised spine ----
deck = mirror([(3.5, 0.0), (0.9, 1.08), (-1.2, 2.3), (-2.05, 2.12), (-1.15, 1.12), (-1.05, 0.7), (-1.62, 0.56)])
slab(deck, 0.16, 'deck', WHITE, z=0.0, bevel=0.03)
slab(mirror([(3.3, 0.0), (0.95, 0.95), (-0.9, 2.0), (-1.55, 1.9), (-0.95, 1.0), (-0.9, 0.6), (-1.5, 0.5)]), 0.07, 'underplate', CHAR, z=-0.1, bevel=0.02)
# upper armour plates over the leading edges, charcoal, with a red inlay each
for sd in (1, -1):
    plate = [(2.75, 0.16), (0.95, 0.98), (-0.95, 2.0), (-1.2, 1.56), (-0.05, 0.62), (1.15, 0.2)]
    plate = [(x, y * sd) for (x, y) in plate]
    if sd < 0:
        plate = plate[::-1]
    slab(plate, 0.085, 'plate%d' % sd, CHAR, z=0.12, bevel=0.022)
    inl = [(1.95, 0.34), (0.95, 0.80), (0.55, 0.68), (1.25, 0.3)]
    inl = [(x, y * sd) for (x, y) in inl]
    if sd < 0:
        inl = inl[::-1]
    slab(inl, 0.09, 'inlay%d' % sd, RED, z=0.135, bevel=0.012)
    # a second, smaller overlapping plate toward the barb
    p2 = [(-0.2, 1.25), (-1.0, 1.9), (-1.35, 1.78), (-0.75, 1.05)]
    p2 = [(x, y * sd) for (x, y) in p2]
    if sd < 0:
        p2 = p2[::-1]
    slab(p2, 0.07, 'plateb%d' % sd, WHITE2, z=0.185, bevel=0.018)
    # barb tip band and a long antenna
    band = [(-1.35, 1.88), (-1.62, 1.97), (-2.02, 2.1), (-1.8, 1.9)]
    band = [(x, y * sd) for (x, y) in band]
    if sd < 0:
        band = band[::-1]
    slab(band, 0.09, 'tip%d' % sd, RED, z=0.015, bevel=0.012)

# raised spine, cockpit, nose needle
loft('spine', WHITE, -1.5, 2.9, 0.36, 0.2, 0.2, nose=1.1)
sphere('cockpit_frame', DARK, (0.85, 0, 0.36), (0.72, 0.27, 0.16))
sphere('canopy', GLASS, (0.9, 0, 0.385), (0.62, 0.22, 0.13))
box('dorsal', CHAR, (-0.55, 0, 0.45), (1.7, 0.16, 0.1))
# vents and small greebles on the rear deck
for i in range(6):
    box('vent%d' % i, DARK, (-0.55 - i * 0.075, 0.0, 0.5), (0.04, 0.5, 0.025))

# ---- twin ring engines, glowing blue, in the rear notch ----
for sd in (1, -1):
    ey = 0.62 * sd
    cyl('nac%d' % sd, CHAR, (-1.15, ey, 0.1), 0.3, 1.2, bevel=0.01)
    cyl('cowl%d' % sd, WHITE2, (-0.68, ey, 0.1), 0.325, 0.22, bevel=0.01)
    cyl('stripe%d' % sd, RED, (-1.0, ey, 0.1), 0.312, 0.07)
    cyl('nozzle%d' % sd, DARK, (-1.82, ey, 0.1), 0.26, 0.28, r2=0.32)
    torus('ring%d' % sd, GLOW, (-1.97, ey, 0.1), 0.295, 0.028)
    cyl('core%d' % sd, GLOW, (-1.9, ey, 0.1), 0.2, 0.03)

# lights
def area(name, loc, energy, size, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.size = size; l.color = color
    ob = bpy.data.objects.new(name, l); ob.location = loc; sc.collection.objects.link(ob)
    c = ob.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    return ob
target = bpy.data.objects.new('target', None); target.location = (0.2, 0, 0); sc.collection.objects.link(target)
area('key', (3.0, -4.0, 6.0), 1100, 5.0)
area('rim', (-5.0, 4.0, 2.5), 600, 3.5, (0.85, 0.92, 1.0))
area('fill', (4.0, 4.5, 1.0), 120, 4.0)
area('under', (0.0, -1.0, -4.0), 60, 4.0)


def camera(name, loc, rot=None, ortho=None, lens=50, track=False):
    cam = bpy.data.cameras.new(name)
    if ortho:
        cam.type = 'ORTHO'; cam.ortho_scale = ortho
    else:
        cam.lens = lens
    co = bpy.data.objects.new(name, cam); co.location = loc
    if rot:
        co.rotation_euler = rot
    sc.collection.objects.link(co)
    if track:
        c = co.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    return co


def shot(cam, path, w, h, transparent=False):
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


# optional: blender -b -P ship.py -- <outdir> <file.blend> [only]  saves the model (and stops before rendering with 'only')
_ix = sys.argv.index('--')
if len(sys.argv) > _ix + 2:
    cam0 = camera('hero', (5.6, -5.2, 3.6), track=True, lens=38); sc.camera = cam0
    bpy.ops.wm.save_as_mainfile(filepath=sys.argv[_ix + 2], compress=True)
    if len(sys.argv) > _ix + 3 and sys.argv[_ix + 3] == 'only':
        print('saved only'); sys.exit(0)
shot(camera('hero', (5.6, -5.2, 3.6), track=True, lens=38), os.path.join(OUT, 'hero.png'), 1200, 760)
shot(camera('top', (0.2, 0, 12), ortho=8.4), os.path.join(OUT, 'top.png'), 1280, 800, transparent=True)
shot(camera('side', (0.2, -12, 0.0), rot=(math.pi / 2, 0, 0), ortho=8.4), os.path.join(OUT, 'side.png'), 1200, 420)
shot(camera('front', (12, 0, 0), rot=(math.pi / 2, 0, math.pi / 2), ortho=5.8), os.path.join(OUT, 'front.png'), 700, 420)
print('done')
