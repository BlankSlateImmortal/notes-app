# Portal v2: a solid plated gate ring (the ship's charcoal / white / red), lock-blocks that light up one by one,
# a water-like event horizon (caustic network, outward ripples, hot core), lightning arcs, a turning glyph ring.
# References: the Stargate Atlantis gate (heavy ring, glowing chevrons, caustic horizon), a dark gate with a point of light and radiating arcs,
# and the layered breakdown on 80.lv (same texture panned over itself at different speeds, rim glow, ripples moving away from the centre).
#   blender -b -P portal2.py -- <outdir> [quick]
import bpy, bmesh, math, os, sys, random

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]; QUICK = 'quick' in args
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24 if QUICK else 56; sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'Standard'
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 384; sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.05, 0.065, 0.10, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = 0.55

cam = bpy.data.cameras.new('cam'); cam.lens = 66.7; cam.sensor_width = 36
co = bpy.data.objects.new('cam', cam); co.location = (0, 0, 5.0); sc.collection.objects.link(co); sc.camera = co
grp = bpy.data.objects.new('grp', None); sc.collection.objects.link(grp)


# ------------------------------------------------------------------ materials
def emit(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    return m, e


def plating(name, base, scale=2.0, rough=0.4, metal=0.5, seam=0.009):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord')
    vo = nt.nodes.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = scale
    nt.links.new(tc.outputs['Object'], vo.inputs['Vector'])
    rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position = seam * 0.5; rp.color_ramp.elements[1].position = seam * 1.6
    rp.color_ramp.elements[0].color = (0.02, 0.02, 0.025, 1); rp.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(vo.outputs['Distance'], rp.inputs['Fac'])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 7.0; nz.inputs['Detail'].default_value = 8
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    gr = nt.nodes.new('ShaderNodeMapRange'); gr.inputs['To Min'].default_value = 1.0; gr.inputs['To Max'].default_value = 0.78
    nt.links.new(nz.outputs['Fac'], gr.inputs['Value'])
    c1 = nt.nodes.new('ShaderNodeMix'); c1.data_type = 'RGBA'; c1.blend_type = 'MULTIPLY'; c1.inputs['Factor'].default_value = 1.0
    c1.inputs['A'].default_value = (*base, 1); nt.links.new(rp.outputs['Color'], c1.inputs['B'])
    c2 = nt.nodes.new('ShaderNodeMix'); c2.data_type = 'RGBA'; c2.blend_type = 'MULTIPLY'; c2.inputs['Factor'].default_value = 1.0
    nt.links.new(c1.outputs['Result'], c2.inputs['A']); nt.links.new(gr.outputs[0], c2.inputs['B'])
    b = nt.nodes.new('ShaderNodeBsdfPrincipled'); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    nt.links.new(c2.outputs['Result'], b.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.12; bump.inputs['Distance'].default_value = 0.01
    nt.links.new(rp.outputs['Color'], bump.inputs['Height']); nt.links.new(bump.outputs[0], b.inputs['Normal'])
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0], o.inputs[0])
    return m


CHAR = plating('charcoal', (0.035, 0.036, 0.045), scale=2.2, metal=0.6, rough=0.45)
RED = plating('red', (0.40, 0.012, 0.03), scale=3.0, metal=0.2, rough=0.4, seam=0.007)
WHITE = plating('white', (0.80, 0.80, 0.82), scale=3.0, metal=0.25, rough=0.38, seam=0.007)
DARK = plating('dark', (0.016, 0.017, 0.022), scale=4.0, metal=0.7, rough=0.55)


# ------------------------------------------------------------------ geometry helpers
def put(me, name, mat, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), bevel=0.0, smooth=False):
    ob = bpy.data.objects.new(name, me); ob.parent = grp; ob.location = loc; ob.rotation_euler = rot; ob.scale = scale
    sc.collection.objects.link(ob); ob.data.materials.append(mat)
    for p in ob.data.polygons: p.use_smooth = smooth
    if bevel:
        md = ob.modifiers.new('bev', 'BEVEL'); md.width = bevel; md.segments = 2; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(30)
    return ob


def annulus(r_in, r_out, z0, z1, segs=120):
    me = bpy.data.meshes.new('an'); bm = bmesh.new()
    ot, ob_, it, ib = [], [], [], []
    for i in range(segs):
        a = 2 * math.pi * i / segs; c, s = math.cos(a), math.sin(a)
        ot.append(bm.verts.new((r_out * c, r_out * s, z1))); ob_.append(bm.verts.new((r_out * c, r_out * s, z0)))
        it.append(bm.verts.new((r_in * c, r_in * s, z1))); ib.append(bm.verts.new((r_in * c, r_in * s, z0)))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((ot[i], ot[j], it[j], it[i]))            # top
        bm.faces.new((ib[i], ib[j], ob_[j], ob_[i]))          # bottom
        bm.faces.new((ob_[i], ob_[j], ot[j], ot[i]))          # outer wall
        bm.faces.new((it[i], it[j], ib[j], ib[i]))            # inner wall
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free(); return me


def poly_slab(outline, z0, z1):
    me = bpy.data.meshes.new('ps'); bm = bmesh.new(); top, bot = [], []
    for x, y in outline:
        top.append(bm.verts.new((x, y, z1))); bot.append(bm.verts.new((x, y, z0)))
    bm.faces.new(top); bm.faces.new(bot[::-1])
    for i in range(len(outline)):
        j = (i + 1) % len(outline); bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free(); return me


def box_mesh():
    me = bpy.data.meshes.new('bx'); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free(); return me


def arc_mesh(r_in, r_out, a0, a1, z0, z1, n=10):
    me = bpy.data.meshes.new('ar'); bm = bmesh.new(); top, bot = [], []
    pts = [(r_out * math.cos(math.radians(a0 + (a1 - a0) * i / n)), r_out * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
    pts += [(r_in * math.cos(math.radians(a1 - (a1 - a0) * i / n)), r_in * math.sin(math.radians(a1 - (a1 - a0) * i / n))) for i in range(n + 1)]
    for x, y in pts:
        top.append(bm.verts.new((x, y, z1))); bot.append(bm.verts.new((x, y, z0)))
    bm.faces.new(top); bm.faces.new(bot[::-1])
    for i in range(len(pts)):
        j = (i + 1) % len(pts); bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(me); bm.free(); return me


# ------------------------------------------------------------------ the ring
put(annulus(0.84, 1.10, -0.10, 0.12), 'ring', CHAR, bevel=0.02)
put(annulus(1.10, 1.145, -0.10, 0.125), 'ring_edge', WHITE, bevel=0.012)         # the ship's white hull edge
put(annulus(0.86, 0.92, 0.12, 0.15), 'ring_step', DARK, bevel=0.01)
lip_m, lip_e = emit('lip', (0.04, 0.62, 1.0), 2.4)
put(annulus(0.835, 0.862, -0.02, 0.10), 'lip', lip_m)

# 8 lock-panels: flush trapezoid blocks (white) with a lit inset; the top one is red like the ship's accent
CH_N = 8
chev_e = []
for k in range(CH_N):
    a = 2 * math.pi * k / CH_N + math.pi / 2
    put(poly_slab([(0.93, -0.105), (1.10, -0.16), (1.10, 0.16), (0.93, 0.105)], 0.12, 0.20), 'chev%d' % k, WHITE, rot=(0, 0, a), bevel=0.012)
    cm, ce = emit('chevlight%d' % k, (1.0, 0.012, 0.03) if k == 0 else (0.03, 0.62, 1.0), 0.2)
    put(poly_slab([(0.98, -0.055), (1.05, -0.09), (1.05, 0.09), (0.98, 0.055)], 0.20, 0.212), 'chevlight%d' % k, cm, rot=(0, 0, a))
    chev_e.append(ce)
# red inlays on the ring face between the panels, like the ship's armour inlays
for k in range(4):
    a0 = 45 + 90 * k - 14
    put(arc_mesh(0.95, 1.01, a0, a0 + 28, 0.12, 0.138), 'inlay%d' % k, RED, bevel=0.004)

# 40 small lights chasing around the face (every fourth shares a material, so a 4-frame chase loops)
dot_e = []
dot_mats = []
for j in range(4):
    dm, de = emit('dot%d' % j, (0.1, 0.7, 1.0), 0.3); dot_mats.append(dm); dot_e.append(de)
DOTS = 48
for i in range(DOTS):
    a = 2 * math.pi * i / DOTS
    d = abs(((a - math.pi / 2) % (2 * math.pi / CH_N)) - math.pi / CH_N)   # distance to the nearest lock-block
    if d < 0.2: continue
    put(box_mesh(), 'dot%d' % i, dot_mats[i % 4], loc=(1.0 * math.cos(a), 1.0 * math.sin(a), 0.137), rot=(0, 0, a), scale=(0.05, 0.02, 0.012))

# ------------------------------------------------------------------ glyph ring (12 bars) that turns just inside the lip
gly_m, gly_e = emit('glyph', (0.35, 0.85, 1.0), 2.0)
glyph = bpy.data.objects.new('glyph', None); glyph.parent = grp; sc.collection.objects.link(glyph)
for k in range(12):
    ob = put(arc_mesh(0.745, 0.775, k * 30 + 2, k * 30 + 20, 0.0, 0.012), 'g%d' % k, gly_m)
    ob.parent = glyph

# ------------------------------------------------------------------ the event horizon (water-like): caustic network, outward ripples, hot core
hz = bpy.data.meshes.new('hz'); bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=True, cap_tris=True, segments=96, radius=0.87)
bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
bm.to_mesh(hz); bm.free()
vm = bpy.data.materials.new('horizon'); vm.use_nodes = True; nt = vm.node_tree; nt.nodes.clear(); N = nt.nodes


def val(name, v=0.0):
    n = N.new('ShaderNodeValue'); n.name = name; n.outputs[0].default_value = v; return n


def math_(op, a=None, b=None, c=None):
    n = N.new('ShaderNodeMath'); n.operation = op
    for i, x in enumerate((a, b, c)):
        if x is None: continue
        if isinstance(x, (int, float)): n.inputs[i].default_value = x
        else: nt.links.new(x, n.inputs[i])
    return n.outputs[0]


tc = N.new('ShaderNodeTexCoord'); vec = tc.outputs['Object']
vl = N.new('ShaderNodeVectorMath'); vl.operation = 'LENGTH'; nt.links.new(vec, vl.inputs[0]); r = vl.outputs['Value']


def caustic(name, scale, rot_name, w_name):
    mp = N.new('ShaderNodeMapping'); mp.name = rot_name; nt.links.new(vec, mp.inputs['Vector'])
    vo = N.new('ShaderNodeTexVoronoi'); vo.voronoi_dimensions = '4D'; vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = scale
    nt.links.new(mp.outputs[0], vo.inputs['Vector']); nt.links.new(val(w_name).outputs[0], vo.inputs['W'])
    mr = N.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.0; mr.inputs['From Max'].default_value = 0.10
    mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = 0.0; mr.clamp = True
    nt.links.new(vo.outputs['Distance'], mr.inputs['Value']); return mr.outputs[0]


c1 = caustic('c1', 4.2, 'ROT1', 'W1')
c2 = caustic('c2', 8.0, 'ROT2', 'W2')
caus = math_('ADD', math_('MULTIPLY', c1, 0.9), math_('MULTIPLY', c2, 0.55))
rip = math_('POWER', math_('MULTIPLY_ADD', math_('SINE', math_('SUBTRACT', math_('MULTIPLY', r, 15.0), val('RIP').outputs[0])), 0.5, 0.5), 3.0)
core = N.new('ShaderNodeMapRange'); core.interpolation_type = 'SMOOTHSTEP'
core.inputs['From Min'].default_value = 0.34; core.inputs['From Max'].default_value = 0.0; core.inputs['To Min'].default_value = 0.0; core.inputs['To Max'].default_value = 1.0
nt.links.new(r, core.inputs['Value'])
rimm = N.new('ShaderNodeMapRange'); rimm.interpolation_type = 'SMOOTHSTEP'
rimm.inputs['From Min'].default_value = 0.62; rimm.inputs['From Max'].default_value = 0.87; rimm.inputs['To Min'].default_value = 0.0; rimm.inputs['To Max'].default_value = 1.0
nt.links.new(r, rimm.inputs['Value'])
b = math_('ADD', caus, math_('MULTIPLY', rip, 0.35))
b = math_('ADD', b, math_('MULTIPLY', core.outputs[0], 1.0))
b = math_('ADD', b, math_('MULTIPLY', rimm.outputs[0], 0.45))
bn = N.new('ShaderNodeMapRange'); bn.inputs['From Min'].default_value = 0.0; bn.inputs['From Max'].default_value = 2.3; bn.clamp = True
nt.links.new(b, bn.inputs['Value'])
ramp = N.new('ShaderNodeValToRGB'); nt.links.new(bn.outputs[0], ramp.inputs['Fac'])
ramp.color_ramp.elements[0].position = 0.0; ramp.color_ramp.elements[0].color = (0.0, 0.025, 0.22, 1)
e1 = ramp.color_ramp.elements.new(0.30); e1.color = (0.0, 0.20, 0.85, 1)
e2 = ramp.color_ramp.elements.new(0.62); e2.color = (0.12, 0.72, 1.0, 1)
ramp.color_ramp.elements[-1].position = 1.0; ramp.color_ramp.elements[-1].color = (1.0, 1.0, 1.0, 1)
fl = val('FLASH')
mixw = N.new('ShaderNodeMix'); mixw.data_type = 'RGBA'; mixw.blend_type = 'MIX'
nt.links.new(fl.outputs[0], mixw.inputs['Factor']); nt.links.new(ramp.outputs[0], mixw.inputs['A']); mixw.inputs['B'].default_value = (1, 1, 1, 1)
em = N.new('ShaderNodeEmission'); nt.links.new(mixw.outputs['Result'], em.inputs['Color'])
nt.links.new(math_('MULTIPLY_ADD', fl.outputs[0], 3.0, 2.0), em.inputs['Strength'])
# alpha: the horizon grows from the centre (ROPEN) with a soft edge
edge = N.new('ShaderNodeMapRange'); edge.clamp = True; edge.inputs['To Min'].default_value = 1.0; edge.inputs['To Max'].default_value = 0.0
nt.links.new(r, edge.inputs['Value']); nt.links.new(math_('SUBTRACT', val('ROPEN').outputs[0], 0.06), edge.inputs['From Min']); nt.links.new(val('ROPEN2').outputs[0], edge.inputs['From Max'])
al = math_('MULTIPLY', edge.outputs[0], 0.97)
tr = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader')
nt.links.new(al, mx.inputs['Fac']); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
oo = N.new('ShaderNodeOutputMaterial'); nt.links.new(mx.outputs[0], oo.inputs[0])
put(hz, 'horizon', vm, loc=(0, 0, -0.06), smooth=True)
NODE = vm.node_tree.nodes

# ------------------------------------------------------------------ lights
def area(name, loc, energy, size, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.size = size; l.color = color
    ob = bpy.data.objects.new(name, l); ob.location = loc; sc.collection.objects.link(ob)
    c = ob.constraints.new('TRACK_TO'); tgt = bpy.data.objects.get('tgt')
    if not tgt:
        tgt = bpy.data.objects.new('tgt', None); sc.collection.objects.link(tgt)
    c.target = tgt; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'


area('key', (-2.5, -3.0, 5.0), 170, 4.0); area('fill', (3.0, 2.0, 4.0), 40, 4.0, (0.8, 0.9, 1.0)); area('rim', (2.5, -2.5, 2.0), 90, 3.0, (0.6, 0.85, 1.0))

# ------------------------------------------------------------------ lightning arcs (rebuilt each frame)
arc_m, arc_e = emit('arc', (0.75, 0.95, 1.0), 10.0)
arc_objs = []


def clear_arcs():
    for o in arc_objs:
        d = o.data; bpy.data.objects.remove(o, do_unlink=True); bpy.data.curves.remove(d)
    arc_objs.clear()


def bolt(rng, ang, r0, r1, thick, jitter):
    cu = bpy.data.curves.new('b', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = thick; cu.bevel_resolution = 1
    sp = cu.splines.new('POLY'); n = 14; sp.points.add(n - 1)
    off = 0.0
    for i in range(n):
        t = i / (n - 1); rr = r0 + (r1 - r0) * t
        off = off * 0.55 + rng.uniform(-jitter, jitter) * (0.3 + t)
        a = ang + off / max(rr, 0.1)
        sp.points[i].co = (rr * math.cos(a), rr * math.sin(a), -0.035, 1)
    ob = bpy.data.objects.new('bolt', cu); ob.parent = grp; sc.collection.objects.link(ob); ob.data.materials.append(arc_m)
    arc_objs.append(ob)


def make_arcs(k, count, reach):
    clear_arcs(); rng = random.Random(1000 + k * 17)
    for i in range(count):
        ang = rng.uniform(0, 2 * math.pi)
        bolt(rng, ang, 0.03, reach * rng.uniform(0.6, 1.0), 0.0055, 0.11)
        if rng.random() < 0.6:
            bolt(rng, ang + rng.uniform(-0.5, 0.5), rng.uniform(0.15, 0.4), reach * rng.uniform(0.5, 0.9), 0.0035, 0.09)


# ------------------------------------------------------------------ frames
smooth = lambda x: x * x * (3 - 2 * x)
back_out = lambda t: 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2
back_in = lambda t: 2.0 * t ** 3 - 1.0 * t * t
DPH = 2 * math.pi / 16


def setv(name, v): NODE[name].outputs[0].default_value = v


def frame(path, s, ropen, phase, flash, chev_on, chase, glyph_rot, arcs, pulse=0.0, reach=0.85):
    grp.scale = (max(s, 0.02),) * 3
    setv('ROPEN', ropen); setv('ROPEN2', ropen)
    setv('W1', 0.6 * math.sin(phase)); setv('W2', 0.6 * math.cos(phase + 1.0))
    NODE['ROT1'].inputs['Rotation'].default_value = (0, 0, 0.18 * math.sin(phase))
    NODE['ROT2'].inputs['Rotation'].default_value = (0, 0, -0.22 * math.cos(phase))
    setv('RIP', phase * 2.0); setv('FLASH', flash)
    for k, ce in enumerate(chev_e):
        ce.inputs['Strength'].default_value = (2.4 + 0.5 * pulse) if chev_on[k] else 0.12
    for j, de in enumerate(dot_e):
        de.inputs['Strength'].default_value = 3.0 if j == chase % 4 else 0.25
    glyph.rotation_euler = (0, 0, math.radians(glyph_rot))
    gly_e.inputs['Strength'].default_value = 2.0 * (0.4 + 0.6 * min(1.0, ropen / 0.87))
    lip_e.inputs['Strength'].default_value = 2.4 + 5.0 * flash
    make_arcs(int(phase * 100) % 997, arcs, reach)
    bpy.context.view_layer.update()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


R0 = 0.87
def run_open(k, n=12, d=None):
    t = k / (n - 1)
    chev = [kk < t * (CH_N + 1) for kk in range(CH_N)]
    frame(os.path.join(OUT, 'open_%02d.png' % k), 0.55 + 0.45 * back_out(min(1.0, t * 1.15)), R0 * smooth(max(0, (t - 0.1) / 0.9)),
          -(n - k) * DPH, math.sin(math.pi * min(1.0, t * 1.1)) ** 2 * 0.22, chev, k, -(n - k) * (30 / 16.0), 4 + int(3 * t))


def run_loop(k):
    ph = k * DPH
    frame(os.path.join(OUT, 'loop_%02d.png' % k), 1.0, R0, ph, 0.0, [True] * CH_N, k, k * (30 / 16.0), 3, pulse=1.2 * math.sin(ph))


def run_close(k, n=10):
    t = (k + 1) / n
    chev = [kk > t * (CH_N + 1) for kk in range(CH_N)]
    frame(os.path.join(OUT, 'close_%02d.png' % k), 1 - back_in(t) * 0.9, R0 * (1 - smooth(min(1.0, t * 1.15))), (16 + k) * DPH, min(0.3, t * t * 0.35), chev, k, (16 + k) * (30 / 16.0), 5)


if QUICK:
    run_open(4); run_open(11); run_loop(0); run_loop(8); run_close(4)
else:
    for k in range(12): run_open(k)
    if 'skiploop' not in args:
        for k in range(16): run_loop(k)
    for k in range(10): run_close(k)
print('done portal2')
