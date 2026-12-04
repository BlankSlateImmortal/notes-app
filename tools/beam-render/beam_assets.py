# Renders the beam sprites for the sky board (Blender 5.x, Cycles, emission only).
#   blender -b -P beam_assets.py -- <outdir>
# Writes raw renders on black; post.sh turns them into white-on-alpha sprites.
import bpy, math, random, sys, os

OUT = sys.argv[sys.argv.index('--') + 1]
os.makedirs(OUT, exist_ok=True)


def reset(w, h, samples=64):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.film_transparent = False
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    wd = bpy.data.worlds.new('w')
    sc.world = wd
    wd.use_nodes = True
    wd.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
    return sc


def ortho_cam(sc, scale, loc=(0, 0, 8)):
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = scale
    co = bpy.data.objects.new('cam', cam)
    co.location = loc
    sc.collection.objects.link(co)
    sc.camera = co
    return co


def emit(name, strength=6.0, color=(1, 1, 1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*color, 1)
    e.inputs['Strength'].default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


def depth_emit(name, base, zr):
    """Emission that is dimmer where the strand is behind (z low): gives the braid its weave."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -zr
    mr.inputs['From Max'].default_value = zr
    mr.inputs['To Min'].default_value = 0.22
    mr.inputs['To Max'].default_value = 1.0
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = base
    e = nt.nodes.new('ShaderNodeEmission')
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(geo.outputs['Position'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], e.inputs['Strength'])
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


def plasma_mat(f, n):
    """Turbulent plasma: two noise layers turning in opposite directions; loops after n frames."""
    m = bpy.data.materials.new('plasma%d' % f)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord')

    def layer(rot, scale, tilt):
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Rotation'].default_value = (tilt, 0.3, rot)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.noise_dimensions = '3D'
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = 7
        nz.inputs['Roughness'].default_value = 0.62
        nt.links.new(mp.outputs[0], nz.inputs['Vector'])
        return nz.outputs['Fac']

    a = layer(2 * math.pi * f / n, 3.0, 0.4)
    b = layer(-4 * math.pi * f / n, 5.2, 1.1)
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(a, mul.inputs[0])
    nt.links.new(b, mul.inputs[1])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.10
    ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 0.52
    ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(mul.outputs[0], ramp.inputs['Fac'])
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Strength'].default_value = 2.4
    nt.links.new(ramp.outputs['Color'], e.inputs['Color'])
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


def add_obj(ob, mat):
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def sphere(radius, loc=(0, 0, 0), scale=(1, 1, 1), mat=None, rot=(0, 0, 0)):
    me = bpy.data.meshes.new('sph')
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=32, radius=radius)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('sph', me)
    ob.location = loc
    ob.scale = scale
    ob.rotation_euler = rot
    return add_obj(ob, mat)


def torus(major, minor, loc=(0, 0, 0), mat=None):
    me = bpy.data.meshes.new('tor')
    import bmesh
    bm = bmesh.new()
    segs, rings = 128, 12
    verts = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        ring = []
        for j in range(rings):
            b = 2 * math.pi * j / rings
            r = major + minor * math.cos(b)
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b))))
        verts.append(ring)
    for i in range(segs):
        for j in range(rings):
            a0, a1 = verts[i], verts[(i + 1) % segs]
            bm.faces.new((a0[j], a1[j], a1[(j + 1) % rings], a0[(j + 1) % rings]))
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('tor', me)
    ob.location = loc
    return add_obj(ob, mat)


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- 1. cable tile (seamless in x)
def cable():
    sc = reset(1024, 128, 96)
    ortho_cam(sc, 8.0, (4, 0, 8))          # frames x = 0..8, y = -0.5..0.5
    R, bev = 0.27, 0.07
    period = 4.0                            # 2 full turns per 8 units: the tile repeats exactly
    for k in range(3):
        ph = 2 * math.pi * k / 3
        cu = bpy.data.curves.new('s%d' % k, 'CURVE')
        cu.dimensions = '3D'
        cu.bevel_depth = bev
        cu.bevel_resolution = 5
        sp = cu.splines.new('POLY')
        n = 480
        sp.points.add(n - 1)
        for i in range(n):
            x = -8 + 24 * i / (n - 1)
            a = 2 * math.pi * x / period + ph
            sp.points[i].co = (x, R * math.cos(a), R * math.sin(a), 1)
        ob = bpy.data.objects.new('s%d' % k, cu)
        sc.collection.objects.link(ob)
        ob.data.materials.append(depth_emit('strand%d' % k, 1.25, R + bev))
    # hot straight core down the middle
    cu = bpy.data.curves.new('core', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.045
    sp = cu.splines.new('POLY')
    sp.points.add(1)
    sp.points[0].co = (-8, 0, 0, 1)
    sp.points[1].co = (16, 0, 0, 1)
    ob = bpy.data.objects.new('core', cu)
    sc.collection.objects.link(ob)
    ob.data.materials.append(emit('core', 2.2))
    render(os.path.join(OUT, 'cable_raw.png'))


# ---------------------------------------------------------------- 2. plasma head (12-frame loop)
def head(frames=12, size=256):
    for f in range(frames):
        sc = reset(size, size, 64)
        ortho_cam(sc, 4.4)
        sphere(0.5, mat=plasma_mat(f, frames))
        flare = emit('flare', 1.6)
        sphere(1.0, scale=(1.9, 0.035, 0.035), mat=flare)              # horizontal spike
        sphere(1.0, scale=(0.035, 1.2, 0.035), mat=flare)              # vertical spike
        sphere(1.0, scale=(1.25, 0.02, 0.02), mat=flare, rot=(0, 0, math.pi / 4))
        sphere(1.0, scale=(1.25, 0.02, 0.02), mat=flare, rot=(0, 0, -math.pi / 4))
        torus(0.72, 0.012, mat=emit('ring', 1.3))
        torus(0.95, 0.008, mat=emit('ring2', 0.8))
        render(os.path.join(OUT, 'head_%02d_raw.png' % f))


# ---------------------------------------------------------------- 3. impact burst (10 frames)
def burst(frames=10, size=384):
    rnd = random.Random(7)
    sparks = [(2 * math.pi * i / 28 + rnd.uniform(-0.1, 0.1), rnd.uniform(0.7, 1.3)) for i in range(28)]
    ease = lambda t: 1 - (1 - t) ** 2.2
    for f in range(frames):
        t = f / (frames - 1)
        sc = reset(size, size, 48)
        ortho_cam(sc, 5.2)
        sphere(0.95 * (1 - t) ** 1.4 + 0.04, mat=emit('flash', 2.4))
        torus(0.25 + 1.9 * ease(t), 0.055 * (1 - t) + 0.006, mat=emit('ring', 1.6 * (1 - 0.6 * t)))
        if t > 0.25:
            u = (t - 0.25) / 0.75
            torus(0.2 + 1.5 * ease(u), 0.03 * (1 - u) + 0.004, mat=emit('ring2', 1.1 * (1 - u)))
        sm = emit('spark', 1.8 * (1 - 0.4 * t))
        for ang, v in sparks:
            d = 0.3 + (1.15 * v) * ease(t) * 1.5
            ln = 0.55 * (1 - t) * v + 0.05
            sphere(1.0, loc=(math.cos(ang) * d, math.sin(ang) * d, 0), scale=(ln, 0.02, 0.02), mat=sm, rot=(0, 0, ang))
        render(os.path.join(OUT, 'burst_%02d_raw.png' % f))


cable()
head()
burst()
print('done')
