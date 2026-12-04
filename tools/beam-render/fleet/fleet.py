# Four more ships, each based on ONE of the cabinet reference images.
#   blender -b -P fleet.py -- <crescent|enforcer|raptor|halo> <outdir>
# Nose +X, up +Z, wings along +-Y. Smooth plating, no poles, cones or stacked boxes.
import bpy, bmesh, math, sys, os
import numpy as np

_i = sys.argv.index('--')
WHICH, OUT = sys.argv[_i + 1], sys.argv[_i + 2]
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 72; sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.004, 0.004, 0.005, 1)


# ------------------------------------------------------------------ materials
# Depth-map detail (DEPTH=1): the reference's depth + luminance, aligned to the ship's plan view.
DEPTH_DIR = os.environ.get('DEPTH_DIR', '')
DETAIL = None
if DEPTH_DIR and WHICH in ('crescent', 'raptor'):
    EXT = {'crescent': (-1.95, 3.65, -2.8, 2.8), 'raptor': (-2.15, 4.85, -2.65, 2.65)}[WHICH]
    DETAIL = dict(h=os.path.join(DEPTH_DIR, WHICH + '_top_h.png'), c=os.path.join(DEPTH_DIR, WHICH + '_top_col.png'), ext=EXT,
                  bump=float(os.environ.get('BUMP', '1.6')), tone=float(os.environ.get('TONE', '0.6')))


def add_detail(nt, base_in_node, base_in_sock, normal_in):
    """Wire depth-driven bump and a luminance tone into a plating material."""
    x0, x1, y0, y1 = DETAIL['ext']
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Location'].default_value = (-x0 / (x1 - x0), -y0 / (y1 - y0), 0)
    mp.inputs['Scale'].default_value = (1 / (x1 - x0), 1 / (y1 - y0), 1)
    nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])
    def img(path, nonc):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path); t.extension = 'CLIP'; t.interpolation = 'Cubic'
        if nonc: t.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mp.outputs[0], t.inputs['Vector']); return t
    ht = img(DETAIL['h'], True); ct = img(DETAIL['c'], False)
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = DETAIL['bump']; bp.inputs['Distance'].default_value = 0.08
    nt.links.new(ht.outputs['Color'], bp.inputs['Height']); nt.links.new(normal_in, bp.inputs['Normal'])
    lum = nt.nodes.new('ShaderNodeRGBToBW'); nt.links.new(ct.outputs['Color'], lum.inputs['Color'])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.15; mr.inputs['From Max'].default_value = 0.85
    mr.inputs['To Min'].default_value = 1.0 - DETAIL['tone']; mr.inputs['To Max'].default_value = 1.0 + DETAIL['tone'] * 0.25
    nt.links.new(lum.outputs[0], mr.inputs['Value'])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
    nt.links.new(base_in_sock, mx.inputs['A']); nt.links.new(mr.outputs[0], mx.inputs['B'])
    return mx.outputs['Result'], bp.outputs[0]

def mat(name, base, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*base, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    return m


def emit_mat(name, s, color=(0.6, 0.88, 1.0)):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = s; e.inputs['Color'].default_value = (*color, 1)
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    return m


def plating(name, base, grime=0.10, scale=1.6, rough=0.38, metal=0.35, seam=0.0075):
    """Smooth armour plating: irregular plate seams (Voronoi edges), faint grime."""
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
    c1 = nt.nodes.new('ShaderNodeMix'); c1.data_type = 'RGBA'; c1.blend_type = 'MULTIPLY'; c1.inputs['Factor'].default_value = 1.0
    c1.inputs['A'].default_value = (*base, 1); nt.links.new(rp.outputs['Color'], c1.inputs['B'])
    c2 = nt.nodes.new('ShaderNodeMix'); c2.data_type = 'RGBA'; c2.blend_type = 'MULTIPLY'; c2.inputs['Factor'].default_value = 1.0
    nt.links.new(c1.outputs['Result'], c2.inputs['A']); nt.links.new(gr.outputs[0], c2.inputs['B'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.12; bump.inputs['Distance'].default_value = 0.01
    nt.links.new(rp.outputs['Color'], bump.inputs['Height'])
    b = nt.nodes.new('ShaderNodeBsdfPrincipled'); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if DETAIL:
        col, nrm = add_detail(nt, c2, c2.outputs['Result'], bump.outputs[0])
        nt.links.new(col, b.inputs['Base Color']); nt.links.new(nrm, b.inputs['Normal'])
    else:
        nt.links.new(c2.outputs['Result'], b.inputs['Base Color']); nt.links.new(bump.outputs[0], b.inputs['Normal'])
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0], o.inputs[0])
    return m


# ------------------------------------------------------------------ geometry helpers
def put(me, name, material, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), smooth=True, bevel=0.0):
    ob = bpy.data.objects.new(name, me)
    ob.location, ob.rotation_euler, ob.scale = loc, rot, scale
    sc.collection.objects.link(ob); ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = smooth
    if bevel:
        md = ob.modifiers.new('bev', 'BEVEL'); md.width = bevel; md.segments = 2; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(35)
    return ob


def slab(outline, thick, name, material, z=0.0, bevel=0.02):
    """Top-view outline, thickened, bevelled, centred at height z."""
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


def slab_xz(outline, thick, name, material, y=0.0, bevel=0.015):
    """Side-view outline (x, z), thin in y: fins."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); a_, b_ = [], []
    for (x, z) in outline:
        a_.append(bm.verts.new((x, y + thick / 2, z))); b_.append(bm.verts.new((x, y - thick / 2, z)))
    n = len(outline)
    bm.faces.new(a_); bm.faces.new(b_[::-1])
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a_[i], b_[i], b_[j], a_[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    return put(me, name, material, smooth=False, bevel=bevel)


def side(pts, sd):
    """Right-side points -> that side (sd = +1 or -1), keeping a consistent winding."""
    q = [(x, y * sd) for (x, y) in pts]
    return q if sd > 0 else q[::-1]


def mirror(pts):
    return list(pts) + [(x, -y) for (x, y) in reversed(pts)]


def arc_outline(cx, cy, r_in, r_out, a0, a1, n=18):
    outer = [(cx + r_out * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r_out * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
    inner = [(cx + r_in * math.cos(math.radians(a1 - (a1 - a0) * i / n)), cy + r_in * math.sin(math.radians(a1 - (a1 - a0) * i / n))) for i in range(n + 1)]
    return outer + inner


def cyl(name, material, loc, radius, length, rot=(0, math.pi / 2, 0), r2=None, segs=32, bevel=0.0):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=radius, radius2=(radius if r2 is None else r2), depth=length)
    bm.to_mesh(me); bm.free()
    return put(me, name, material, loc=loc, rot=rot, bevel=bevel)


def sphere(name, material, loc, scale):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=20, radius=1.0)
    bm.to_mesh(me); bm.free()
    return put(me, name, material, loc=loc, scale=scale)


def torus(name, material, loc, major, minor, rot=(0, math.pi / 2, 0)):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); S, Rg = 72, 12; v = []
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


def loft(name, material, x0, x1, hw, hh, zc, rings=28, segs=32, nose=1.0, tail=0.9):
    """A smooth fuselage tapering to a point at x1 (superellipse sections)."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); rs = []
    for i in range(rings):
        t = i / (rings - 1); x = x0 + (x1 - x0) * t
        if t < 0.4:
            sw = sh = tail + (1 - tail) * math.sin(t / 0.4 * math.pi / 2)
        else:
            u = (t - 0.4) / 0.6
            sw = max(math.cos(u * math.pi / 2) ** (0.9 * nose), 0.04); sh = max(math.cos(u * math.pi / 2) ** (1.4 * nose), 0.03)
        r = []
        for k in range(segs):
            a = 2 * math.pi * k / segs; c, s_ = math.cos(a), math.sin(a); n = 3.0
            r.append(bm.verts.new((x, hw * sw * math.copysign(abs(c) ** (2 / n), c), zc + hh * sh * math.copysign(abs(s_) ** (2 / n), s_))))
        rs.append(r)
    for i in range(rings - 1):
        for k in range(segs):
            bm.faces.new((rs[i][k], rs[i][(k + 1) % segs], rs[i + 1][(k + 1) % segs], rs[i + 1][k]))
    bm.faces.new(rs[0][::-1]); bm.faces.new(rs[-1])
    bm.to_mesh(me); bm.free()
    return put(me, name, material)


# ------------------------------------------------------------------ the four ships
def crescent():
    """Reference spaceship1: white hull, orange accents, two long blade arms, C-shaped armour arcs round the engines."""
    WHITE = plating('white', (0.78, 0.78, 0.80), grime=0.10, scale=1.3)
    GREY = plating('grey', (0.20, 0.20, 0.22), scale=2.0, metal=0.5, seam=0.009)
    ORANGE = plating('orange', (0.80, 0.25, 0.02), scale=2.4, metal=0.1, seam=0.008)
    DARK = mat('dark', (0.03, 0.03, 0.035), 0.5, 0.7)
    GLASS = mat('glass', (0.01, 0.02, 0.03), 0.05)
    GLOW = emit_mat('glow', 12.0, (0.65, 0.9, 1.0))
    loft('spine', WHITE, -1.5, 2.4, 0.32, 0.22, 0.12, nose=1.0)
    sphere('canopy_frame', ORANGE, (1.0, 0, 0.29), (0.66, 0.25, 0.15))
    sphere('canopy', GLASS, (1.02, 0, 0.315), (0.58, 0.2, 0.13))
    slab(mirror([(1.7, 0.0), (0.3, 0.9), (-0.9, 1.25), (-1.3, 0.7)]), 0.14, 'centre_deck', WHITE, z=-0.02, bevel=0.03)
    for sd in (1, -1):
        slab(side([(2.45, 0.16), (-0.35, 0.52), (-0.5, 0.4), (2.0, 0.1)], sd), 0.06, 'blade%d' % sd, ORANGE, z=0.34, bevel=0.01)
        slab(side([(3.6, 0.95), (2.0, 1.2), (-0.7, 1.65), (-1.05, 1.05), (2.4, 0.72)], sd), 0.17, 'arm%d' % sd, WHITE, z=0.0, bevel=0.03)
        slab(side([(2.7, 0.9), (1.5, 1.05), (-0.2, 1.35), (-0.5, 1.0), (1.8, 0.8)], sd), 0.06, 'arm_inset%d' % sd, GREY, z=0.11, bevel=0.015)
        slab(side([(1.0, 0.98), (0.65, 1.4), (0.4, 1.42), (0.75, 0.93)], sd), 0.05, 'arm_band%d' % sd, ORANGE, z=0.13, bevel=0.01)
        slab(side([(3.6, 0.95), (3.05, 1.03), (3.0, 0.88), (3.25, 0.82)], sd), 0.19, 'arm_tip%d' % sd, ORANGE, z=0.0, bevel=0.01)
        cy = 1.9 * sd
        slab(arc_outline(-1.0, cy, 0.42, 0.85, -115, 115), 0.24, 'crescent%d' % sd, WHITE, z=0.1, bevel=0.03)
        slab(arc_outline(-1.0, cy, 0.42, 0.52, -115, 115), 0.26, 'crescent_liner%d' % sd, GREY, z=0.1, bevel=0.01)
        slab(arc_outline(-1.0, cy, 0.62, 0.86, 35, 80), 0.27, 'crescent_mark%d' % sd, ORANGE, z=0.1, bevel=0.01)
        cyl('engine%d' % sd, DARK, (-1.0, cy, 0.1), 0.27, 0.9, bevel=0.01)
        torus('ring%d' % sd, GLOW, (-1.46, cy, 0.1), 0.26, 0.03)
        cyl('core%d' % sd, GLOW, (-1.42, cy, 0.1), 0.17, 0.03)
    return dict(ext=9.0, aim=(0.8, 0, 0.1), hero=(6.4, -5.8, 4.2))


def enforcer():
    """Reference spaceship: a chunky red body, grey claw wings, one big centre engine, a '01' mark."""
    RED = plating('red', (0.58, 0.03, 0.04), scale=1.4, metal=0.15, seam=0.007)
    GREY = plating('grey', (0.15, 0.15, 0.165), scale=1.8, metal=0.5, seam=0.009)
    WHITE = plating('white', (0.9, 0.9, 0.88), scale=3.0, grime=0.06)
    DARK = mat('dark', (0.025, 0.025, 0.03), 0.5, 0.7)
    GLASS = mat('glass', (0.01, 0.012, 0.02), 0.05)
    GLOW = emit_mat('glow', 10.0, (1.0, 0.7, 0.3))
    slab(mirror([(2.4, 0.0), (1.3, 0.85), (-0.5, 1.3), (-1.4, 0.9)]), 0.32, 'body', RED, z=0.05, bevel=0.04)
    slab(mirror([(1.7, 0.0), (0.95, 0.6), (-0.9, 0.85), (-1.25, 0.55)]), 0.2, 'upper', RED, z=0.31, bevel=0.03)
    slab([(1.05, 0.0), (0.1, 0.48), (0.4, 0.0), (0.1, -0.48)], 0.02, 'chevron', WHITE, z=0.42, bevel=0.004)
    cu = bpy.data.curves.new('n01', 'FONT'); cu.body = '01'; cu.size = 0.3; cu.extrude = 0.008; cu.align_x = 'CENTER'
    t = bpy.data.objects.new('n01', cu); t.location = (-0.45, 0.62, 0.425); sc.collection.objects.link(t); t.data.materials.append(WHITE)
    for sd in (1, -1):
        slab(side([(2.9, 1.5), (2.0, 2.0), (-0.4, 2.0), (-0.95, 1.0), (1.4, 0.85)], sd), 0.2, 'wing%d' % sd, GREY, z=0.0, bevel=0.035)
        slab(side([(0.95, 0.92), (0.75, 2.0), (0.38, 2.0), (0.55, 0.9)], sd), 0.04, 'wing_band%d' % sd, RED, z=0.11, bevel=0.01)
        slab(side([(2.7, 1.52), (2.05, 1.88), (1.6, 1.85), (2.2, 1.45)], sd), 0.05, 'wing_inset%d' % sd, RED, z=0.11, bevel=0.01)
        for k in range(3):
            cyl('thruster%d_%d' % (sd, k), DARK, (-0.15 - k * 0.32, (1.15 + k * 0.28) * sd, -0.2), 0.1, 0.22, rot=(0, 0, 0), bevel=0.01)
    sphere('canopy_frame', RED, (0.65, 0, 0.5), (0.55, 0.26, 0.15))
    sphere('canopy', GLASS, (0.68, 0, 0.53), (0.46, 0.2, 0.12))
    cyl('nacelle', GREY, (-0.9, 0, 0.48), 0.4, 1.7, bevel=0.012)
    cyl('cowl', RED, (-0.1, 0, 0.48), 0.43, 0.25, bevel=0.01)
    cyl('band', WHITE, (-1.2, 0, 0.48), 0.415, 0.08)
    cyl('nozzle', DARK, (-1.85, 0, 0.48), 0.33, 0.3, r2=0.4)
    cyl('glow', GLOW, (-2.0, 0, 0.48), 0.3, 0.03)
    return dict(ext=8.4, aim=(0.4, 0, 0.2), hero=(5.8, -5.4, 4.0))


def raptor():
    """Reference spaceshp2: black hull over a red underlay, twin long forward prongs, tall tail fin, white swooshes."""
    BLACK = plating('black', (0.045, 0.045, 0.05), scale=1.6, metal=0.6, seam=0.011)
    RED = plating('red', (0.62, 0.03, 0.05), scale=2.0, seam=0.009)
    WHITE = plating('white', (0.78, 0.78, 0.76), grime=0.28, scale=2.5, seam=0.011)
    GLASS = mat('glass', (0.008, 0.01, 0.015), 0.05)
    DARK = mat('dark', (0.02, 0.02, 0.025), 0.5, 0.7)
    GLOW = emit_mat('glow', 10.0, (1.0, 0.25, 0.2))
    loft('under', RED, -1.4, 2.0, 0.42, 0.2, -0.05, nose=1.1)
    loft('hull', BLACK, -1.9, 2.9, 0.42, 0.26, 0.14, nose=1.2)
    sphere('canopy', GLASS, (1.1, 0, 0.36), (0.6, 0.2, 0.12))
    for sd in (1, -1):
        slab(side([(4.8, 0.7), (0.8, 1.0), (-0.6, 1.05), (-0.6, 0.5), (2.2, 0.45)], sd), 0.12, 'prong%d' % sd, BLACK, z=0.0, bevel=0.02)
        slab(side([(4.55, 0.66), (0.8, 1.12), (-0.7, 1.17), (-0.7, 0.4), (2.0, 0.36)], sd), 0.05, 'prong_red%d' % sd, RED, z=-0.09, bevel=0.01)
        slab(side([(3.7, 0.66), (0.6, 0.97), (0.2, 0.93), (3.4, 0.58)], sd), 0.125, 'prong_stripe%d' % sd, WHITE, z=0.0, bevel=0.01)
        slab(side([(1.0, 0.5), (-0.4, 2.3), (-1.8, 2.5), (-2.0, 2.0), (-1.0, 0.7)], sd), 0.1, 'wing%d' % sd, BLACK, z=0.1, bevel=0.02)
        slab(side([(1.1, 0.5), (-0.4, 2.4), (-1.9, 2.6), (-2.1, 2.0), (-1.0, 0.65)], sd), 0.05, 'wing_red%d' % sd, RED, z=0.01, bevel=0.01)
        slab(side([(0.1, 1.0), (-0.9, 2.2), (-1.3, 2.2), (-0.15, 0.8)], sd), 0.108, 'wing_swoosh%d' % sd, WHITE, z=0.1, bevel=0.008)
    slab_xz([(-0.8, 0.3), (-1.55, 1.75), (-2.0, 1.75), (-1.95, 0.3)], 0.09, 'fin', BLACK, bevel=0.015)
    slab_xz([(-1.2, 0.85), (-1.45, 1.5), (-1.68, 1.5), (-1.55, 0.85)], 0.1, 'fin_red', RED, bevel=0.01)
    cyl('nozzle', DARK, (-1.95, 0, 0.14), 0.3, 0.35, r2=0.34)
    cyl('glow', GLOW, (-2.12, 0, 0.14), 0.26, 0.03)
    return dict(ext=9.6, aim=(1.1, 0, 0.1), hero=(7.4, -6.2, 4.0))


def halo():
    """Reference spaceship4: a long white wedge, swept stubs, big glowing blue ring engines, blue canopy, dark belly."""
    WHITE = plating('white', (0.88, 0.88, 0.9), grime=0.06, scale=1.2, metal=0.2, seam=0.0065)
    NAVY = plating('navy', (0.03, 0.05, 0.10), scale=2.0, metal=0.6, seam=0.011)
    GLASS = mat('glass', (0.02, 0.16, 0.65), 0.06)
    DARK = mat('dark', (0.01, 0.012, 0.02), 0.3, 0.7)
    GLOW = emit_mat('glow', 3.2, (0.04, 0.45, 1.0))
    loft('hull', WHITE, -1.7, 3.5, 0.5, 0.27, 0.0, nose=1.1)
    loft('belly', NAVY, -1.2, 2.6, 0.47, 0.2, -0.14, nose=1.1)
    sphere('canopy', GLASS, (1.55, 0, 0.2), (0.7, 0.22, 0.12))
    slab_xz([(-0.2, 0.22), (-1.2, 0.68), (-1.65, 0.68), (-1.55, 0.2)], 0.06, 'dorsal', WHITE, bevel=0.01)
    for sd in (1, -1):
        slab(side([(1.0, 0.4), (-0.6, 1.5), (-1.3, 1.55), (-1.5, 0.5)], sd), 0.1, 'stub%d' % sd, WHITE, z=0.0, bevel=0.025)
        slab(side([(0.5, 0.5), (-0.5, 1.3), (-0.9, 1.3), (-1.0, 0.55)], sd), 0.12, 'stub_inset%d' % sd, NAVY, z=0.0, bevel=0.012)
        slab(side([(2.5, 0.1), (0.3, 0.42), (0.3, 0.37), (2.5, 0.06)], sd), 0.02, 'strip%d' % sd, GLOW, z=0.2, bevel=0.003)
        ey = 1.6 * sd
        cyl('nac%d' % sd, WHITE, (-1.2, ey, 0.05), 0.38, 1.4, bevel=0.012)
        cyl('intake%d' % sd, DARK, (-0.49, ey, 0.05), 0.3, 0.04)
        cyl('band%d' % sd, NAVY, (-0.75, ey, 0.05), 0.395, 0.08)
        cyl('dish%d' % sd, DARK, (-1.9, ey, 0.05), 0.3, 0.08)
        torus('ring%d' % sd, GLOW, (-1.95, ey, 0.05), 0.31, 0.036)
        torus('ring_in%d' % sd, GLOW, (-1.94, ey, 0.05), 0.19, 0.016)
    return dict(ext=9.0, aim=(0.5, 0, 0.0), hero=(-6.4, -5.6, 3.2))


# ------------------------------------------------------------------ lights, cameras, render
info = {'crescent': crescent, 'enforcer': enforcer, 'raptor': raptor, 'halo': halo}[WHICH]()
target = bpy.data.objects.new('target', None); target.location = info['aim']; sc.collection.objects.link(target)


def area(name, loc, energy, size, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.size = size; l.color = color
    ob = bpy.data.objects.new(name, l); ob.location = loc; sc.collection.objects.link(ob)
    c = ob.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'


area('key', (3.0, -4.0, 6.5), 1200, 5.0)
area('rim', (-5.5, 4.5, 3.0), 700, 4.0, (0.85, 0.92, 1.0))
area('fill', (4.0, 5.0, 1.5), 150, 4.0)
area('under', (0.0, -1.0, -4.0), 60, 4.0)


def camera(name, loc, rot=None, ortho=None, lens=38, track=False):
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
    sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)




def displace_with_depth(amp):
    """Real geometry: subdivide every part, then push its upward-facing vertices by the depth map's local detail."""
    x0, x1, y0, y1 = DETAIL['ext']
    im = bpy.data.images.load(DETAIL['h'].replace('_top_h', '_top_hp')); w, h = im.size
    A = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[:, :, 0] * 2 - 1
    for ob in list(sc.objects):
        if ob.type != 'MESH' or not ob.data.polygons:
            continue
        bm = bmesh.new(); bm.from_mesh(ob.data)
        for _ in range(4):
            es = [e for e in bm.edges if e.calc_length() > 0.11]
            if not es:
                break
            bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
        bm.normal_update()
        for v in bm.verts:
            if v.normal.z > 0.35:
                u, t = (v.co.x - x0) / (x1 - x0), (v.co.y - y0) / (y1 - y0)
                if 0 <= u < 1 and 0 <= t < 1:
                    v.co.z += amp * A[int(t * (h - 1)), int(u * (w - 1))]
        bm.to_mesh(ob.data); bm.free()
        for p in ob.data.polygons:
            p.use_smooth = True


if DETAIL:
    import numpy as np
    displace_with_depth(float(os.environ.get('AMP', '0.07')))

TAG = WHICH + ('_depth' if DETAIL else '')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, TAG + '.blend'), compress=True)
shot(camera('hero', info['hero'], track=True), os.path.join(OUT, TAG + '_hero.png'), 1200, 760)
shot(camera('top', (info['aim'][0], 0, 12), ortho=info['ext']), os.path.join(OUT, TAG + '_top.png'), 1280, 800, transparent=True)
print('done', WHICH)
