# The Vaults home cabinet, rendered in Blender (plan cabinet-3d.md, Phase 1B).
# Builds a 2-drawer steel filing cabinet (proportions from the user's reference photos), top drawer
# pulled out, lit for brushed steel, ink outlines via Freestyle, transparent background.
#
# Run:  blender -b --factory-startup --python tools/cabinet/build_cabinet.py -- <out_dir> [samples] [passes]
# passes (comma list, default back,front,preview): back, front, preview, clip, layout (just layout.json)
#   back.png    the whole cabinet with an EMPTY drawer: the live HTML folders sit on top of it
#   front.png   only what covers the folders (open drawer's front panel, label, handle, near side wall),
#               everything else cut out (holdout), so it lines up pixel for pixel with back.png
#   preview.png everything plus placeholder folders, to check the layering by eye
#   layout.json the camera as a 3x4 matrix (pixel = P . [x y z 1]) plus the drawer/folder dimensions, written on
#               every run, so the page can project live folders onto the render (js/cabinet/rendered.js)
#   clip/0000-0048.png  the opening (30 fps): closed cabinet far off, tilted and bobbing -> camera zooms in ->
#               top drawer slides out. Empty drawer; the last frame is the pose of back.png. CLIP_FRAMES=0,24,48
#               in the environment renders only those frames (quick check).
# Environment: VARIANT=desk|phone picks the camera (phone: portrait frame, closer and higher, so the tabs read on a
#   390 px screen); SCALE=1|2 renders the same picture at 2x the pixels (layout.json stays in 1x units, so one layout
#   serves both). Output goes in <out_dir>, so use one folder per variant/scale (tools/cabinet/render_all.sh does).
# Page stack: back.png  <  HTML folders  <  front.png
import bpy, math, sys, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT_DIR = os.path.abspath(argv[0]) if argv else '/tmp/cabinet'
VARIANT = os.environ.get('VARIANT', 'desk')
SCALE = float(os.environ.get('SCALE', '1'))
SAMPLES = int(argv[1]) if len(argv) > 1 else 64
PASSES = argv[2].split(',') if len(argv) > 2 else ['back', 'front', 'preview']
os.makedirs(OUT_DIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def hexcol(h, a=1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, a)

# ---------- materials ----------
def mat_steel(name, col='#c3c9cf', rough=0.32, brushed=True):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hexcol(col)
    b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = rough
    if brushed:  # fine vertical streaks in the roughness
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (900, 900, 6)
        nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.0; nz.inputs['Detail'].default_value = 4
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['To Min'].default_value = rough - 0.08; mr.inputs['To Max'].default_value = rough + 0.08
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])
    return m

def mat_toon(name, col, own=0.75):
    # Holds the exact colour: mostly its own colour (emission 1.0 shows the hex as-is under 'Standard'),
    # with some real diffuse light on top for shading.
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; out = nt.nodes['Material Output']; nt.nodes.remove(nt.nodes['Principled BSDF'])
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = hexcol(col); em.inputs['Strength'].default_value = 1.0
    df = nt.nodes.new('ShaderNodeBsdfDiffuse'); df.inputs['Color'].default_value = hexcol(col)
    mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs['Fac'].default_value = 1 - own
    nt.links.new(em.outputs[0], mx.inputs[1]); nt.links.new(df.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs['Surface'])
    return m

def mat_flat(name, col, rough=0.6, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hexcol(col)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = hexcol(col); b.inputs['Emission Strength'].default_value = emit
    return m

STEEL = mat_steel('steel')
STEEL_SIDE = mat_steel('steel_side', '#aab1b8', 0.36)
CHROME = mat_steel('chrome', '#f2f4f6', 0.08, brushed=False)
DARK = mat_flat('interior', '#2a2f36', 0.8)
PLINTH = mat_flat('plinth', '#2a2f36', 0.5, 0.6)
CARD = mat_toon('card', '#fffdf6', 0.6)
INK = mat_toon('ink', '#121419', 0.95)

# ---------- helpers ----------
def box(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.004, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object; o.name = name
    o.scale = ((x1 - x0), (y1 - y0), (z1 - z0))
    o.location = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = bevel; bv.segments = 2; bv.limit_method = 'ANGLE'
    o.data.materials.append(mat)
    for p in o.data.polygons: p.use_smooth = True
    if parent: o.parent = parent
    return o

def cyl(name, loc, r, depth, axis, mat, parent=None):
    rot = {'x': (0, math.pi / 2, 0), 'y': (math.pi / 2, 0, 0), 'z': (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=24)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    if parent: o.parent = parent
    return o

NOINK = bpy.data.collections.new('noink'); scene.collection.children.link(NOINK)
def text(name, s, loc, size, mat, parent=None, align='CENTER'):
    bpy.ops.object.text_add(location=loc, rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.name = name
    for c in list(o.users_collection): c.objects.unlink(o)
    NOINK.objects.link(o)
    o.data.body = s; o.data.size = size; o.data.align_x = align; o.data.align_y = 'CENTER'
    o.data.extrude = 0.0008
    o.data.materials.append(mat)
    if parent: o.parent = parent
    return o

def empty(name, loc):
    o = bpy.data.objects.new(name, None); o.location = loc; scene.collection.objects.link(o); return o

# ---------- dimensions (cabinet width = 1) ----------
W, D = 1.0, 1.2
t = 0.02            # panel thickness
m = 0.055           # side stile width
p = 0.065           # plinth
g = 0.035           # rail between drawers
dh = 0.5            # drawer height
dt = 0.07           # top rail
dw = W - 2 * m
z_low0 = p + 0.8 * g
z_low1 = z_low0 + dh
z_top0 = z_low1 + g
z_top1 = z_top0 + dh
H = z_top1 + dt
dd = 1.1
PULL = dd * 0.8

# ---------- body ----------
box('side_L', -W / 2, -W / 2 + t, t, D, p, H, STEEL_SIDE)
box('side_R', W / 2 - t, W / 2, t, D, p, H, STEEL_SIDE)
box('back', -W / 2, W / 2, D - t, D, p, H, STEEL)
box('top', -W / 2 + t, W / 2 - t, t, D, H - t, H, STEEL)
box('lid', -W / 2 - 0.008, W / 2 + 0.008, -0.01, D + 0.004, H, H + 0.014, STEEL, bevel=0.005)
box('floor', -W / 2 + t, W / 2 - t, t, D - t, p, p + t, DARK, bevel=0)
box('plinth', -W / 2 + 0.012, W / 2 - 0.012, 0.018, D - 0.012, 0, p, PLINTH, bevel=0.002)
box('rail_top', -W / 2, W / 2, 0, t, z_top1, H, STEEL)
box('rail_mid', -W / 2, W / 2, 0, t, z_low1, z_top0, STEEL)
box('rail_bot', -W / 2, W / 2, 0, t, p, z_low0, STEEL)
box('stile_L', -W / 2, -W / 2 + m, 0, t, p, z_top1, STEEL)
box('stile_R', W / 2 - m, W / 2, 0, t, p, z_top1, STEEL)
box('interior_back', -W / 2 + t, W / 2 - t, D - t - 0.002, D - t, p, H - t, DARK, bevel=0)

# ---------- drawers ----------
def drawer(name, z0, pull, label):
    root = empty(name, (0, -pull, 0))
    s = 0.004  # seam
    fx0, fx1, fz0, fz1 = -dw / 2 + s, dw / 2 - s, z0 + s, z0 + dh - s
    box(name + '_front', fx0, fx1, -0.03, -0.005, fz0, fz1, STEEL, bevel=0.006, parent=root)
    zb = z0 + 0.03
    box(name + '_bottom', -dw / 2 + 0.012, dw / 2 - 0.012, 0, dd, zb, zb + 0.01, DARK, bevel=0, parent=root)
    for sx in (-1, 1):
        x = sx * (dw / 2 - 0.016)
        box(name + f'_side{sx}', x - 0.005, x + 0.005, -0.005, dd, zb, zb + 0.4, STEEL_SIDE, bevel=0.002, parent=root)
        box(name + f'_rail{sx}', x + sx * 0.005 - 0.003, x + sx * 0.005 + 0.003, 0.04, dd - 0.06, zb + 0.18, zb + 0.215, CHROME, bevel=0.002, parent=root)
    box(name + '_back', -dw / 2 + 0.012, dw / 2 - 0.012, dd - 0.01, dd, zb, zb + 0.4, STEEL_SIDE, bevel=0, parent=root)
    # label frame + card
    lz = fz1 - 0.06 - 0.065
    box(name + '_frame', -0.135, 0.135, -0.036, -0.03, lz - 0.065, lz + 0.065, CHROME, bevel=0.003, parent=root)
    box(name + '_card', -0.115, 0.115, -0.039, -0.035, lz - 0.048, lz + 0.048, CARD, bevel=0, parent=root)
    tx = text(name + '_label', label, (0, -0.0395, lz - 0.012), 0.042, INK, parent=root)
    # bar handle on standoffs
    hz = lz - 0.15
    cyl(name + '_bar', (0, -0.075, hz), 0.009, 0.3, 'x', CHROME, parent=root)
    for sx in (-1, 1):
        cyl(name + f'_post{sx}', (sx * 0.12, -0.052, hz), 0.006, 0.045, 'y', CHROME, parent=root)
    return root, zb

top_root, top_zb = drawer('drawer_top', z_top0, PULL, 'VAULTS')
drawer('drawer_low', z_low0, 0.0, 'ARCHIVE')

# ---------- placeholder folders (the real ones will be live HTML) ----------
FOLDERS = [('Epitaph', '01', '#1b1712', '#ffb238'), ('Business', '02', '#dddddb', '#111111'),
           ('YouTube', '03', '#f6c9b8', '#3a1d14'), ('Writing', '04', '#d9dcf0', '#1b1b3a'),
           ('School', '05', '#0b2545', '#ffffff'), ('+ New vault', '', '#1b2030', '#e9edf2')]
TAB_X = [0.04, 0.36, 0.62, 0.18, 0.5, 0.08]
n = len(FOLDERS)
fw, fh = dw * 0.9, dh * 1.0
ftop = z_top1 + dh * 0.06
for i, (nm, num, face, ink) in enumerate(FOLDERS):
    y = dd * (0.74 - i * 0.68 / (n - 1))
    fm = mat_toon('f_' + nm, face, 0.7)
    im = mat_toon('fi_' + nm, ink, 0.95)
    box('folder_' + nm, -fw / 2, fw / 2, y, y + 0.006, ftop - fh, ftop, fm, bevel=0.001, parent=top_root)
    tw = 0.3
    tx0 = -fw / 2 + min(TAB_X[i] * fw, fw - tw)
    box('tab_' + nm, tx0, tx0 + tw, y, y + 0.006, ftop - 0.002, ftop + 0.06, fm, bevel=0.001, parent=top_root)
    text('tabtxt_' + nm, nm, (tx0 + 0.018, y - 0.0015, ftop + 0.029), 0.033, im, parent=top_root, align='LEFT')
    if num:
        text('tabnum_' + nm, num, (tx0 + tw - 0.045, y - 0.0015, ftop + 0.029), 0.024, im, parent=top_root, align='LEFT')

# ---------- one root for the whole cabinet (pivot at its centre), so the opening can tilt and bob it ----------
cab_root = empty('cabinet_root', (0, D / 2, H / 2))
inv = Matrix.Translation(cab_root.location).inverted()   # matrix_world is not computed yet here
for o in list(bpy.data.objects):
    if o.parent is None and o is not cab_root and (o.type in ('MESH', 'FONT') or o.name.startswith('drawer_')):
        o.parent = cab_root; o.matrix_parent_inverse = inv

# ---------- lights: warm key, lavender rim (nebula side), cool fill, softbox for the lid ----------
def area(name, loc, target, energy, col, size):
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.color = hexcol(col)[:3]; ld.size = size
    o = bpy.data.objects.new(name, ld); o.location = loc; scene.collection.objects.link(o)
    d = Vector(target) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return o

C = (0, 0.2, H / 2)
area('key', (-2.2, -2.6, 3.4), C, 260, '#fff4e6', 2.2)
area('rim', (2.6, 2.4, 2.2), C, 420, '#7c83c9', 2.0)
area('fill', (2.4, -2.8, 0.6), C, 60, '#cfe0ff', 3.0)
area('softbox', (0.2, -0.4, 3.6), (0, 0.4, H), 140, '#ffffff', 3.5)
area('warm_kick', (-2.4, 1.5, 0.3), C, 90, '#e8845e', 1.5)

world = bpy.data.worlds.new('space'); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes['Background']; bg.inputs['Color'].default_value = hexcol('#a9afbb'); bg.inputs['Strength'].default_value = 0.85

# ---------- camera: from the front-right, looking down (matches the CSS cabinet's angle) ----------
if VARIANT == 'phone':
    # Portrait, nearer and higher: looks down into the drawer so the tab strip fills the width.
    az, el = math.radians(14), math.radians(38)
    target = Vector((0.02, -0.38, H * 0.73))
    dist = 3.0
    FRAME_PX = (900, 1200)
    CROP = {'x': 0, 'y': 0, 'w': 900, 'h': 1060}
else:
    az, el = math.radians(24), math.radians(28)
    target = Vector((0.06, -0.32, H * 0.74))
    dist = 3.55
    FRAME_PX = (1200, 1000)
    CROP = {'x': 130, 'y': 40, 'w': 960, 'h': 840}
cam_loc = target + dist * Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
cd = bpy.data.cameras.new('cam'); cd.lens = 58
cam = bpy.data.objects.new('cam', cd); scene.collection.objects.link(cam)
cam.location = cam_loc; cam.rotation_euler = (target - cam_loc).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam

# ---------- render ----------
r = scene.render
r.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = True
r.resolution_x, r.resolution_y, r.resolution_percentage = FRAME_PX[0], FRAME_PX[1], int(100 * SCALE)
r.film_transparent = True
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'
r.use_freestyle = True; r.line_thickness_mode = 'ABSOLUTE'; r.line_thickness = 1.0
vl = scene.view_layers[0]; vl.use_freestyle = True
fs = vl.freestyle_settings; fs.crease_angle = math.radians(140)
ls = fs.linesets[0] if fs.linesets else fs.linesets.new('ink')
ls.select_by_visibility = True; ls.select_by_edge_types = True
ls.select_by_collection = True; ls.collection = NOINK; ls.collection_negation = 'EXCLUSIVE'
ls.select_silhouette = True; ls.select_border = True; ls.select_crease = True
if ls.linestyle is None: ls.linestyle = bpy.data.linestyles.new('ink')
ls.linestyle.color = hexcol('#121419')[:3]; ls.linestyle.thickness = 3.4

# ---------- layers ----------
# Sort every object into a collection by what it is to the page (names come from the builders above).
FRONT_PARTS = ('_front', '_frame', '_card', '_bar', '_post', '_side1', '_rail1')   # +x side faces the camera
def layer_of(o):
    n = o.name
    if n.startswith(('folder_', 'tab_', 'tabtxt_', 'tabnum_')): return 'FOLDERS'
    if n == 'drawer_top_label': return 'FRONT_TEXT'
    if n.startswith('drawer_top') and any(n.startswith('drawer_top' + k) for k in FRONT_PARTS): return 'FRONT'
    if o.type == 'FONT': return 'BODY_TEXT'
    return 'BODY'
COLLS = {k: bpy.data.collections.new(k) for k in ('BODY', 'BODY_TEXT', 'FRONT', 'FRONT_TEXT', 'FOLDERS')}
for c in COLLS.values(): scene.collection.children.link(c)
for o in list(bpy.data.objects):
    if o.type not in ('MESH', 'FONT'): continue
    for c in list(o.users_collection): c.objects.unlink(o)
    COLLS[layer_of(o)].objects.link(o)
scene.collection.children.unlink(NOINK)

# One Freestyle line set per inked collection (text never gets outlines).
fs.linesets.remove(ls)
LINESETS = {}
for k in ('BODY', 'FRONT', 'FOLDERS'):
    l = fs.linesets.new('ink_' + k)
    l.select_by_visibility = True; l.select_by_edge_types = True
    l.select_by_collection = True; l.collection = COLLS[k]; l.collection_negation = 'INCLUSIVE'
    l.select_silhouette = True; l.select_border = True; l.select_crease = True
    l.linestyle = bpy.data.linestyles.get('ink')
    LINESETS[k] = l
ink = bpy.data.linestyles['ink']; ink.color = hexcol('#121419')[:3]; ink.thickness = 3.4

# What each pass shows: 'on' = rendered, 'cut' = holdout (lights/shadows/reflections stay, pixels go transparent),
# 'off' = left out entirely.
PASS_SETUP = {
    'clip':    {'BODY': 'on', 'BODY_TEXT': 'on', 'FRONT': 'on', 'FRONT_TEXT': 'on', 'FOLDERS': 'off'},
    'back':    {'BODY': 'on', 'BODY_TEXT': 'on', 'FRONT': 'on', 'FRONT_TEXT': 'on', 'FOLDERS': 'off'},
    'front':   {'BODY': 'cut', 'BODY_TEXT': 'cut', 'FRONT': 'on', 'FRONT_TEXT': 'on', 'FOLDERS': 'off'},
    'preview': {'BODY': 'on', 'BODY_TEXT': 'on', 'FRONT': 'on', 'FRONT_TEXT': 'on', 'FOLDERS': 'on'},
}
# ---------- the opening clip (keys on every frame, so the easing is exactly these functions) ----------
FPS, F_ZOOM, F_PULL0, F_END = 30, 30, 22, 48
def ease_out_cubic(x): return 1 - (1 - x) ** 3
def ease_out_back(x, k=1.15): return 1 + (k + 1) * (x - 1) ** 3 + k * (x - 1) ** 2   # a small settle past the stop
def clamp01(x): return max(0.0, min(1.0, x))
view_dir = (cam_loc - target).normalized()
top_rest = top_root.location.copy()
def pose(f):
    z = ease_out_cubic(clamp01(f / F_ZOOM))
    cam.location = target + view_dir * dist * (1 + 4.2 * (1 - z))            # starts ~5x as far away
    fade = 1 - z                                                             # tilt and bob die out as it arrives
    tt = f / FPS
    cab_root.rotation_euler = (math.radians(7) * fade, math.radians(-4) * fade * math.cos(tt * 4.1),
                               math.radians(-26) * fade)
    cab_root.location = (0, D / 2, H / 2 + 0.05 * fade * math.sin(tt * 5.0))
    pz = ease_out_back(clamp01((f - F_PULL0) / (F_END - F_PULL0))) if f > F_PULL0 else 0.0
    top_root.location = (top_rest.x, -PULL * pz, top_rest.z)
def key_clip():
    scene.render.fps = FPS; scene.frame_start, scene.frame_end = 0, F_END
    for f in range(0, F_END + 1):
        pose(f)
        cam.keyframe_insert('location', frame=f)
        cab_root.keyframe_insert('rotation_euler', frame=f); cab_root.keyframe_insert('location', frame=f)
        top_root.keyframe_insert('location', frame=f)
    scene.frame_set(F_END)

def write_layout():
    import json
    bpy.context.view_layer.update()
    Mw = cam.matrix_world.inverted()          # world -> camera (camera looks down -Z)
    W_PX, H_PX = r.resolution_x, r.resolution_y
    fx = cd.lens / cd.sensor_width * max(W_PX, H_PX)   # sensor_fit AUTO fits the sensor width to the longer side
    cx, cy = W_PX / 2, H_PX / 2
    row = lambda i: [Mw[i][j] for j in range(4)]
    wr = [-v for v in row(2)]
    P = [[cx * wr[j] + fx * row(0)[j] for j in range(4)],
         [cy * wr[j] - fx * row(1)[j] for j in range(4)], wr]
    # Folder geometry in cabinet space (x across, y depth: negative = toward the camera, z up). The top drawer is
    # pulled out PULL, and folder i of n stands at y = -PULL + dd * (0.74 - i * 0.68 / (n - 1)).
    layout = {'variant': VARIANT, 'size': [W_PX, H_PX], 'crop': CROP, 'P': P, 'pull': PULL, 'dd': dd,
              'folder': {'w': fw, 'h': fh, 'top': ftop, 'tab': 0.06, 'tabw': 0.3},
              'depth': {'near': 0.06, 'far': 0.74}}
    with open(os.path.join(OUT_DIR, 'layout.json'), 'w') as fh_:
        json.dump(layout, fh_, indent=1)

write_layout()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, 'cabinet.blend'))
for name in PASSES:
    if name == 'layout': continue
    setup = PASS_SETUP[name]
    for k, mode in setup.items():
        lc = vl.layer_collection.children[k]
        lc.exclude = mode == 'off'
        if mode != 'off': lc.holdout = mode == 'cut'
        if k in LINESETS: LINESETS[k].show_render = mode == 'on'
    if name == 'clip':
        key_clip()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, 'cabinet_clip.blend'), copy=True)
        os.makedirs(os.path.join(OUT_DIR, 'clip'), exist_ok=True)
        only = os.environ.get('CLIP_FRAMES')
        for f in ([int(x) for x in only.split(',')] if only else range(0, F_END + 1)):
            scene.frame_set(f)
            r.filepath = os.path.join(OUT_DIR, 'clip', f'{f:04d}.png')
            bpy.ops.render.render(write_still=True)
            print('RENDERED', r.filepath)
        scene.frame_set(F_END)
        continue
    r.filepath = os.path.join(OUT_DIR, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', r.filepath)
