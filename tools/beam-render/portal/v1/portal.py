# The portal the ship leaves through: three sprite sheets (open 12, loop 16, close 10), face-on, transparent.
#   blender -b -P portal.py -- <outdir>
# Emission only. The vortex is a spiral that turns, dark at the centre so the star behind is hidden,
# ringed by a white-hot rim, cyan inner ring and tick marks (a few red, like the UI's accents).
import bpy, bmesh, math, os, sys

OUT = sys.argv[sys.argv.index('--') + 1]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24; sc.cycles.use_denoising = False
sc.view_settings.view_transform = 'Standard'
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 384; sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)

cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = 2.5
co = bpy.data.objects.new('cam', cam); co.location = (0, 0, 8); sc.collection.objects.link(co); sc.camera = co

root = bpy.data.objects.new('portal', None); sc.collection.objects.link(root)


def emit(name, color, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    return m, e


def child(me, name, mat, loc=(0, 0, 0), rot=(0, 0, 0)):
    ob = bpy.data.objects.new(name, me); ob.parent = root; ob.location = loc; ob.rotation_euler = rot
    sc.collection.objects.link(ob); ob.data.materials.append(mat)
    for p in ob.data.polygons: p.use_smooth = True
    return ob


def torus_mesh(major, minor, S=96, Rg=10):
    me = bpy.data.meshes.new('t'); bm = bmesh.new(); v = []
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
    bm.to_mesh(me); bm.free(); return me


# ---- rim, inner ring
rim_m, rim_e = emit('rim', (0.9, 0.98, 1.0), 3.2)
ring2_m, ring2_e = emit('ring2', (0.1, 0.6, 1.0), 2.6)
child(torus_mesh(1.0, 0.028), 'rim', rim_m)
child(torus_mesh(0.93, 0.012), 'ring2', ring2_m)

# ---- tick marks: 24 bars, every sixth one red; the whole set spins (period 15 degrees, so it loops in the loop sheet)
ticks = bpy.data.objects.new('ticks', None); ticks.parent = root; sc.collection.objects.link(ticks)
tick_m, tick_e = emit('tick', (0.9, 0.97, 1.0), 2.4)
red_m, red_e = emit('tickred', (1.0, 0.03, 0.08), 1.5)
for k in range(24):
    a = 2 * math.pi * k / 24
    me = bpy.data.meshes.new('b'); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free()
    red = (k % 6 == 0)
    ob = bpy.data.objects.new('tk', me); ob.parent = ticks
    ob.location = (1.13 * math.cos(a), 1.13 * math.sin(a), 0); ob.rotation_euler = (0, 0, a)
    ob.scale = (0.16 if red else 0.09, 0.035, 0.01); sc.collection.objects.link(ob); ob.data.materials.append(red_m if red else tick_m)

# ---- the vortex: a spiral that turns, dark in the middle
disc = bpy.data.meshes.new('d'); bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=True, cap_tris=True, segments=96, radius=0.93)
bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
bm.to_mesh(me := disc); bm.free()
vm = bpy.data.materials.new('vortex'); vm.use_nodes = True; nt = vm.node_tree; nt.nodes.clear()
N = nt.nodes
tc = N.new('ShaderNodeTexCoord'); sep = N.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
vl = N.new('ShaderNodeVectorMath'); vl.operation = 'LENGTH'; nt.links.new(tc.outputs['Object'], vl.inputs[0])
at = N.new('ShaderNodeMath'); at.operation = 'ARCTAN2'; nt.links.new(sep.outputs['Y'], at.inputs[0]); nt.links.new(sep.outputs['X'], at.inputs[1])
tw = N.new('ShaderNodeMath'); tw.operation = 'MULTIPLY_ADD'; tw.inputs[1].default_value = 3.4           # angle + twist * r
nt.links.new(vl.outputs['Value'], tw.inputs[0]); nt.links.new(at.outputs[0], tw.inputs[2])
arms = N.new('ShaderNodeMath'); arms.operation = 'MULTIPLY'; arms.inputs[1].default_value = 3.0
nt.links.new(tw.outputs[0], arms.inputs[0])
ph = N.new('ShaderNodeValue'); ph.name = 'PHASE'; ph.outputs[0].default_value = 0.0
add = N.new('ShaderNodeMath'); add.operation = 'ADD'; nt.links.new(arms.outputs[0], add.inputs[0]); nt.links.new(ph.outputs[0], add.inputs[1])
sn = N.new('ShaderNodeMath'); sn.operation = 'SINE'; nt.links.new(add.outputs[0], sn.inputs[0])
h = N.new('ShaderNodeMath'); h.operation = 'MULTIPLY_ADD'; h.inputs[1].default_value = 0.5; h.inputs[2].default_value = 0.5
nt.links.new(sn.outputs[0], h.inputs[0])
sh = N.new('ShaderNodeMath'); sh.operation = 'POWER'; sh.inputs[1].default_value = 4.0; nt.links.new(h.outputs[0], sh.inputs[0])   # thinner arms
mp = N.new('ShaderNodeMapping'); mp.name = 'NOISEROT'; nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
nz = N.new('ShaderNodeTexNoise'); nz.noise_dimensions = '3D'; nz.inputs['Scale'].default_value = 4.0; nz.inputs['Detail'].default_value = 7; nz.inputs['Roughness'].default_value = 0.6
nt.links.new(mp.outputs[0], nz.inputs['Vector'])
nm = N.new('ShaderNodeMath'); nm.operation = 'MULTIPLY_ADD'; nm.inputs[1].default_value = 1.6; nm.inputs[2].default_value = 0.1
nt.links.new(nz.outputs['Fac'], nm.inputs[0])
mu = N.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; nt.links.new(sh.outputs[0], mu.inputs[0]); nt.links.new(nm.outputs[0], mu.inputs[1])
rad = N.new('ShaderNodeMapRange'); rad.inputs['From Min'].default_value = 0.12; rad.inputs['From Max'].default_value = 0.95
rad.inputs['To Min'].default_value = 0.0; rad.inputs['To Max'].default_value = 1.0; nt.links.new(vl.outputs['Value'], rad.inputs['Value'])
rsm = N.new('ShaderNodeMath'); rsm.operation = 'POWER'; rsm.inputs[1].default_value = 1.5; nt.links.new(rad.outputs[0], rsm.inputs[0])
br = N.new('ShaderNodeMath'); br.operation = 'MULTIPLY'; nt.links.new(mu.outputs[0], br.inputs[0]); nt.links.new(rsm.outputs[0], br.inputs[1])
cr = N.new('ShaderNodeValToRGB'); nt.links.new(br.outputs[0], cr.inputs['Fac'])
cr.color_ramp.elements[0].position = 0.0; cr.color_ramp.elements[0].color = (0.0, 0.01, 0.05, 1)
e1 = cr.color_ramp.elements.new(0.30); e1.color = (0.01, 0.12, 0.5, 1)
e2 = cr.color_ramp.elements.new(0.62); e2.color = (0.05, 0.55, 1.0, 1)
cr.color_ramp.elements[-1].position = 1.0; cr.color_ramp.elements[-1].color = (0.9, 1.0, 1.0, 1)
em = N.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 2.2; nt.links.new(cr.outputs[0], em.inputs['Color'])
# alpha: nearly opaque so the star behind is hidden, soft at the very edge, scaled by 'OPEN'
op = N.new('ShaderNodeValue'); op.name = 'OPEN'; op.outputs[0].default_value = 1.0
ed = N.new('ShaderNodeMapRange'); ed.inputs['From Min'].default_value = 0.93; ed.inputs['From Max'].default_value = 0.84
ed.inputs['To Min'].default_value = 0.0; ed.inputs['To Max'].default_value = 1.0; nt.links.new(vl.outputs['Value'], ed.inputs['Value'])
am = N.new('ShaderNodeMath'); am.operation = 'MULTIPLY'; am.inputs[1].default_value = 0.96
a2 = N.new('ShaderNodeMath'); a2.operation = 'MULTIPLY'; nt.links.new(ed.outputs[0], a2.inputs[0]); nt.links.new(op.outputs[0], a2.inputs[1])
nt.links.new(a2.outputs[0], am.inputs[0])
tr = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader')
nt.links.new(am.outputs[0], mx.inputs['Fac']); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
o = N.new('ShaderNodeOutputMaterial'); nt.links.new(mx.outputs[0], o.inputs[0])
child(disc, 'vortex', vm, loc=(0, 0, -0.01))

NODE = vm.node_tree.nodes


def frame(path, s, phase, boost, openv, tick_rot):
    root.scale = (max(s, 0.02),) * 3
    NODE['PHASE'].outputs[0].default_value = phase
    NODE['NOISEROT'].inputs['Rotation'].default_value = (0, 0, phase * 0.5)
    NODE['OPEN'].outputs[0].default_value = openv
    rim_e.inputs['Strength'].default_value = 3.2 * boost
    ring2_e.inputs['Strength'].default_value = 2.6 * boost
    tick_e.inputs['Strength'].default_value = 2.4 * boost
    red_e.inputs['Strength'].default_value = 1.5 * boost
    ticks.rotation_euler = (0, 0, tick_rot)
    bpy.context.view_layer.update()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


D = 2 * math.pi / 16          # one loop frame of swirl
TICK = math.radians(15) / 16  # ticks have 15 degree symmetry, so the loop spans exactly one tick period
smooth = lambda x: x * x * (3 - 2 * x)
back_out = lambda t: 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2
back_in = lambda t: 2.2 * t ** 3 - 1.2 * t * t

# OPEN: 12 frames; the swirl is already turning at loop speed and arrives at phase 0 exactly where the loop begins
for k in range(12):
    t = k / 11
    frame(os.path.join(OUT, 'open_%02d.png' % k), back_out(t), -(12 - k) * D, 1 + 2.4 * (1 - t) ** 2, smooth(min(1, t / 0.5)), -(12 - k) * TICK * 3)
# LOOP: 16 frames, seamless
for k in range(16):
    frame(os.path.join(OUT, 'loop_%02d.png' % k), 1.0, k * D, 1.0, 1.0, k * TICK)
# CLOSE: 10 frames, collapses to a point with a white flash
for k in range(10):
    t = (k + 1) / 10
    frame(os.path.join(OUT, 'close_%02d.png' % k), 1 - back_in(t), (16 + k) * D, 1 + 4.5 * t * t, 1.0 - smooth(max(0, (t - 0.6) / 0.4)), (16 + k) * TICK * 2)
print('done portal')
