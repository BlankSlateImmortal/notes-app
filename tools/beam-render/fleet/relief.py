# A reference image lifted into 3D by its depth map (a 2.5D relief), rendered from the
# original view and two orbit angles.
#   blender -b -P relief.py -- <crescent|raptor> <depth_dir> <outdir>
import bpy, bmesh, math, sys, os
import numpy as np

_i = sys.argv.index('--')
WHICH, DDIR, OUT = sys.argv[_i + 1], sys.argv[_i + 2], sys.argv[_i + 3]
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 64; sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'Standard'
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.004, 0.004, 0.005, 1)


def load_gray(path):
    im = bpy.data.images.load(path); w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[:, :, 0]
    return a[::-1]   # row 0 = top of the picture


H = load_gray(os.path.join(DDIR, WHICH + '_rel_h.png'))
M = load_gray(os.path.join(DDIR, WHICH + '_rel_m.png')) > 0.5
ih, iw = H.shape
GX, GY = 360, int(360 * ih / iw)
ys = np.linspace(0, ih - 1, GY).astype(int); xs = np.linspace(0, iw - 1, GX).astype(int)
h = H[np.ix_(ys, xs)]; m = M[np.ix_(ys, xs)]
SC = 6.0 / iw                      # picture width -> 6 units
DEPTH = 1.5                        # how far the nearest part comes out
bm = bmesh.new(); vid = {}
uv_layer = bm.loops.layers.uv.new('uv')
for j in range(GY):
    for i in range(GX):
        if m[j, i]:
            vid[(i, j)] = bm.verts.new(((xs[i] - iw / 2) * SC, -h[j, i] * DEPTH, (ih / 2 - ys[j]) * SC))
for j in range(GY - 1):
    for i in range(GX - 1):
        q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
        if all(k in vid for k in q):
            hs = [h[k[1], k[0]] for k in q]
            if max(hs) - min(hs) > 0.10:      # a depth cliff: leave a gap instead of a stretched wall
                continue
            f = bm.faces.new([vid[k] for k in q])
            for l, k in zip(f.loops, q):
                l[uv_layer].uv = (xs[k[0]] / iw, 1 - ys[k[1]] / ih)
me = bpy.data.meshes.new('relief'); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new('relief', me); sc.collection.objects.link(ob)
for p in me.polygons: p.use_smooth = True
m1 = bpy.data.materials.new('ref'); m1.use_nodes = True; nt = m1.node_tree
t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(DDIR, WHICH + '_rel_col.png')); t.interpolation = 'Cubic'
b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.55
nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
me.materials.append(m1)
sm = ob.modifiers.new('sm', 'SUBSURF'); sm.levels = 1; sm.render_levels = 1

target = bpy.data.objects.new('target', None); target.location = (0, -0.6, 0); sc.collection.objects.link(target)


def area(name, loc, energy, size, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.size = size; l.color = color
    o = bpy.data.objects.new(name, l); o.location = loc; sc.collection.objects.link(o)
    c = o.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'


K = 0.55 if WHICH == "raptor" else 1.0
area("key", (-4, -9, 7), 1800 * K, 6); area("rim", (6, 3, 4), 900 * K, 5, (0.85, 0.92, 1.0)); area("fill", (5, -8, -2), 300 * K, 6)
sc.render.image_settings.file_format = 'PNG'


def shot(name, az, el, dist=11.5, lens=50):
    cam = bpy.data.cameras.new(name); cam.lens = lens
    co = bpy.data.objects.new(name, cam); sc.collection.objects.link(co)
    a, e = math.radians(az), math.radians(el)
    co.location = (dist * math.sin(a) * math.cos(e), -dist * math.cos(a) * math.cos(e), dist * math.sin(e))
    c = co.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = 1200, 760
    sc.render.filepath = os.path.join(OUT, '%s_relief_%s.png' % (WHICH, name))
    bpy.ops.render.render(write_still=True)


shot('front', 0, 0)
shot('left', -48, 14)
shot('right', 52, 20)
print('done')
