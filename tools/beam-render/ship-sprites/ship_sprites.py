# Sprite sheets of the (edited) ship for the warp: roll frames for banking, pitch frames for emerging / diving.
#   blender -b ship_edited.blend -P ship_sprites.py -- <outdir> [roll|pitch|both]
# Camera is above, looking straight down, with a slightly perspective lens so a banked wing really is closer.
# Nose +X, up +Z. roll<0 = left wing (+Y, screen-up) down. pitch>0 = nose up toward the camera.
import bpy, bmesh, math, sys, os
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]; WHICH = args[1] if len(args) > 1 else 'both'
os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene

# ---- clean: drop everything that is not the ship
for ob in list(bpy.data.objects):
    if ob.type in ('LIGHT', 'CAMERA', 'EMPTY') or ob.name == 'Cube':
        bpy.data.objects.remove(ob, do_unlink=True)
ship = [o for o in bpy.data.objects if o.type == 'MESH']

PIV = Vector((0.7, 0.0, 0.1))
pivot = bpy.data.objects.new('pivot', None); pivot.location = PIV; sc.collection.objects.link(pivot)
bpy.context.view_layer.update()
inv = pivot.matrix_world.inverted()
for o in ship:
    o.parent = pivot; o.matrix_parent_inverse = inv


# ---- engine flames: soft tapered jets, bright at the nozzle and fading to nothing (alpha gradient)
def flame(name, y):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=0.20, radius2=0.0, depth=1.35)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.location = (-1.97 - 0.675, y, 0.1); ob.rotation_euler = (0, -math.pi / 2, 0)   # cone axis +Z -> -X, wide end at the nozzle
    ob.parent = pivot; ob.matrix_parent_inverse = inv
    ob.visible_shadow = False
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -0.675; mr.inputs['From Max'].default_value = 0.675   # 1 at the narrow tip? -> flip below
    mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = 0.0
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    cr = nt.nodes.new('ShaderNodeValToRGB')                      # white-hot at the nozzle -> cyan -> deep blue
    cr.color_ramp.elements[0].position = 0.0; cr.color_ramp.elements[0].color = (0.02, 0.30, 1.0, 1)
    cr.color_ramp.elements[1].position = 1.0; cr.color_ramp.elements[1].color = (0.45, 0.9, 1.0, 1)
    nt.links.new(mr.outputs[0], cr.inputs['Fac'])
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 5.0
    nt.links.new(cr.outputs[0], em.inputs['Color'])
    pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 1.6
    nt.links.new(mr.outputs[0], pw.inputs[0])
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(pw.outputs[0], mx.inputs['Fac']); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(mx.outputs[0], o.inputs[0])
    me.materials.append(m)
    for p in me.polygons: p.use_smooth = True


flame('flameL', 0.62); flame('flameR', -0.62)

# ---- light: mostly overhead and soft, so the shading does not look wrong when the sprite turns on screen
target = bpy.data.objects.new('target', None); target.location = (0.2, 0, 0); sc.collection.objects.link(target)


def area(name, loc, energy, size, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.size = size; l.color = color
    ob = bpy.data.objects.new(name, l); ob.location = loc; sc.collection.objects.link(ob)
    c = ob.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'


area('key', (1.0, -2.0, 10.0), 1200, 7.0)
area('fill', (-2.0, 4.0, 7.0), 420, 6.0)
area('rim', (-7.0, 0.0, 3.0), 520, 4.0, (0.7, 0.9, 1.0))
area('under', (0.0, 0.0, -5.0), 90, 5.0)
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.03, 0.03, 0.04, 1)

# ---- camera straight above
cam = bpy.data.cameras.new('cam'); cam.lens = 55.0; cam.sensor_width = 36.0
co = bpy.data.objects.new('cam', cam); co.location = (0.2, 0, 12.0); co.rotation_euler = (0, 0, 0)
sc.collection.objects.link(co); sc.camera = co

sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 40; sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'Standard'
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 320; sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'

ROLL = [-60 + 7.5 * i for i in range(17)]
if os.environ.get('QUICK'): ROLL = [-60, 0, 60]
PITCH = [75, 60, 45, 30, 15, 0, -15, -30, -45, -60]
if os.environ.get('QUICK'): PITCH = [75, 0, -60]


def shot(path, roll=0.0, pitch=0.0):
    pivot.rotation_euler = (math.radians(roll), -math.radians(pitch), 0)
    bpy.context.view_layer.update()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if WHICH in ('roll', 'both'):
    for i, r in enumerate(ROLL):
        shot(os.path.join(OUT, 'roll_%02d.png' % i), roll=r)
if WHICH in ('pitch', 'both'):
    for i, p in enumerate(PITCH):
        shot(os.path.join(OUT, 'pitch_%02d.png' % i), pitch=p)
print('done sprites')
