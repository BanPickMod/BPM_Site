"""Independently authored, reference-led Crucio v6 Tank Mode Master (Reference #1: G01/G02, G04/G05).

Designed from the ground up around 100% exterior-structure reuse for Siege Mode:
- Zero invented external turret ladder rails or protruding side cages.
- D03/D04/D05 closed split-jaw cannon + red wing pods directly split & extend into the Siege Shock Cannon.
- D02 3-block modular turret (central '54' spine + L/R yellow-banded shoulder pods) directly expands in Siege Mode.
- B01-B04 / C01-C04 corner track pods + inboard swing trunnions directly splay & jack the hull up in Siege Mode.
- E01/E02 sleek stadium middle pods use flush 3-part outer armor (front/rear C-bolsters + center outrigger door)
  housing the internally folded knee & dual-claw foot.
- All objects have strictly unit (1, 1, 1) scale and exact X-reflection symmetry.
No extracted game geometry or textures. Blender Z up, front -Y.
"""
import bpy
import bmesh
import json
import math
import sys
import os
from pathlib import Path
from mathutils import Vector, Matrix, Euler

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/workshop/crucio'
SOURCE = ROOT / 'content/workshop'
if os.environ.get('WORKSHOP_V6_OUTPUT'):
    OUT = SOURCE = Path(os.environ['WORKSHOP_V6_OUTPUT']).resolve()
OUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(Path(__file__).resolve().parent))
from crucio_v6_subassemblies import (
    build_running_gear,
    build_middle_pod_armor_and_stowed_leg,
    build_crew_interior_and_hatch,
)
from crucio_surface_finish import configure_materials, finish_mesh
from crucio_turret_panels import crown_panel, mantlet_roof

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
parts, details, cache, mirror_cache = [], [], {}, {}


def material(name, color, metal, rough, glow=0.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1.0)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1.0)
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Emission'].default_value = (*color, 1.0)
    bs.inputs['Emission Strength'].default_value = glow
    return m


mats = {
    'armor': material('armor', (0.135, 0.146, 0.150), 0.35, 0.82),
    'steel': material('steel', (0.255, 0.270, 0.275), 0.72, 0.68),
    'dark': material('dark', (0.025, 0.028, 0.030), 0.15, 0.88),
    'accent': material('accent', (0.320, 0.042, 0.032), 0.12, 0.82),
    'light': material('light', (0.030, 0.620, 0.075), 0.10, 0.28, 1.4),
    'marking': material('marking', (0.740, 0.740, 0.680), 0.12, 0.55),
    'warning': material('warning', (0.520, 0.335, 0.070), 0.08, 0.84),
    'upholstery': material('upholstery', (0.072, 0.037, 0.024), 0.04, 0.86),
    'indicator': material('indicator', (0.018, 0.260, 0.680), 0.05, 0.25, 1.8),
}
configure_materials(mats, OUT)


def obj(name):
    return bpy.data.objects[name]


def empty(name, loc=(0.0, 0.0, 0.0), parent=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(o)
    o.parent = parent
    o.location = loc
    return o


def group(gid, ko, en, loc, deps, symmetry=None):
    o = empty(gid, loc)
    entry = dict(id=gid, node=gid, name={'ko': ko, 'en': en}, dependsOn=deps, slots=[], detailIds=[])
    if symmetry:
        entry['symmetry'] = symmetry
    parts.append(entry)
    return o


def detail(p, label, loc=(0.0, 0.0, 0.0), family=None):
    entry = next(v for v in parts if v['id'] == p.name)
    serial = max([int(value.rsplit('_', 1)[-1]) for value in entry['detailIds']] + [0]) + 1
    did = f'{p.name}_{serial:03d}'
    entry['detailIds'].append(did)
    d_entry = dict(id=did, node=did, group=p.name, label=label, slots=[])
    if family:
        d_entry['family'] = family
    details.append(d_entry)
    return empty(did, loc, p)


def register_slot(detail_obj, slot):
    d = next(v for v in details if v['id'] == detail_obj.name)
    g = next(v for v in parts if v['id'] == d['group'])
    for v in (d, g):
        if slot not in v['slots']:
            v['slots'].append(slot)


def geometry(p, verts, faces, slot='armor', bevel=0.008, loc=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0), smooth=False):
    key = (
        tuple(tuple(round(v, 6) for v in pt) for pt in verts),
        tuple(tuple(f) for f in faces),
        slot,
        round(bevel, 6),
        smooth,
    )
    data = cache.get(key)
    if data is None:
        data = bpy.data.meshes.new('ManufacturedPart')
        data.from_pydata(verts, [], faces)
        data.update()
        bm = bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(data)
        bm.free()
        base_normals = [face.normal.copy() for face in data.polygons]
        data.use_auto_smooth = True
        for face in data.polygons:
            face.use_smooth = bool(bevel) or smooth
        if bevel:
            temp = bpy.data.objects.new('bevel_bake', data)
            bpy.context.collection.objects.link(temp)
            mod = temp.modifiers.new('EdgeBevel', 'BEVEL')
            mod.width, mod.segments = bevel, 2
            mod.affect = 'EDGES'
            temp.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL')
            ev = temp.evaluated_get(bpy.context.evaluated_depsgraph_get())
            data = bpy.data.meshes.new_from_object(ev)
            bpy.data.objects.remove(temp, do_unlink=True)
        data.materials.append(mats[slot])
        finish_mesh(data, base_normals, slot)
        cache[key] = data
    o = bpy.data.objects.new(f'{p.name}__{slot}_{len(p.children)}', data)
    bpy.context.collection.objects.link(o)
    o.parent, o.location, o.rotation_euler = p, loc, rotation
    register_slot(p, slot)
    return o


def box(p, size, loc=(0.0, 0.0, 0.0), slot='armor', bevel=0.008, rotation=(0.0, 0.0, 0.0)):
    x, y, z = (v / 2 for v in size)
    verts = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return geometry(p, verts, faces, slot, min(bevel, min(size) * 0.22), loc, rotation)


def plan(p, outline, height, loc=(0.0, 0.0, 0.0), slot='armor', inset=0.90, bevel=0.012, rotation=(0.0, 0.0, 0.0)):
    n = len(outline)
    verts = [(x, y, -height / 2) for x, y in outline] + [(x * inset, y * inset, height / 2) for x, y in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return geometry(p, verts, faces, slot, bevel, loc, rotation)


def loft_z(p, lower_outline, upper_outline, z0, z1, loc=(0.0, 0.0, 0.0), slot='armor', bevel=0.012, rotation=(0.0, 0.0, 0.0)):
    """Loft two arbitrary N-point XY outlines between z0 and z1."""
    n = len(lower_outline)
    assert len(upper_outline) == n
    verts = [(x, y, z0) for x, y in lower_outline] + [(x, y, z1) for x, y in upper_outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return geometry(p, verts, faces, slot, bevel, loc, rotation)


def shell(p, size, loc=(0.0, 0.0, 0.0), slot='armor', inset=0.86, bevel=0.012, rotation=(0.0, 0.0, 0.0)):
    w, l, h = size
    x, y, c = w / 2, l / 2, min(w, l) * 0.16
    outline = [(-x + c, -y), (x - c, -y), (x, -y + c), (x, y - c), (x - c, y), (-x + c, y), (-x, y - c), (-x, -y + c)]
    return plan(p, outline, h, loc, slot, inset, bevel, rotation)


def side(p, profile, width, loc=(0.0, 0.0, 0.0), slot='armor', bevel=0.012, rotation=(0.0, 0.0, 0.0)):
    n = len(profile)
    verts = [(-width / 2, y, z) for y, z in profile] + [(width / 2, y, z) for y, z in profile]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    return geometry(p, verts, faces, slot, bevel, loc, rotation)


def cylinder(p, radius, length, loc=(0.0, 0.0, 0.0), slot='steel', axis='Z', n=24):
    verts = [(radius * math.cos(i * math.tau / n), radius * math.sin(i * math.tau / n), z) for z in (-length / 2, length / 2) for i in range(n)]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    rot = {'X': (0.0, math.pi / 2, 0.0), 'Y': (math.pi / 2, 0.0, 0.0), 'Z': (0.0, 0.0, 0.0)}[axis]
    return geometry(p, verts, faces, slot, 0.003, loc, rot)


def ring(p, radius, inner, length, loc=(0.0, 0.0, 0.0), slot='steel', axis='X', n=32):
    verts = [
        (r * math.cos(i * math.tau / n), r * math.sin(i * math.tau / n), z)
        for z, r in [(-length / 2, radius), (length / 2, radius), (-length / 2, inner), (length / 2, inner)]
        for i in range(n)
    ]
    faces = []
    for a, b in [(0, 1), (3, 2), (2, 0), (1, 3)]:
        for i in range(n):
            j = (i + 1) % n
            faces.append((a * n + i, a * n + j, b * n + j, b * n + i))
    rot = {'X': (0.0, math.pi / 2, 0.0), 'Y': (math.pi / 2, 0.0, 0.0), 'Z': (0.0, 0.0, 0.0)}[axis]
    return geometry(p, verts, faces, slot, 0.002, loc, rot)


def cavity(root, outline, height, loc=(0.0, 0.0, 0.0), slot='armor', outer_top=0.88, inner=0.58, circular=None):
    n = len(outline)
    vertices = []
    for z, sc in [(-height / 2, 1.0), (height / 2, outer_top), (-height / 2, inner), (height / 2, inner)]:
        if circular and sc == inner:
            vertices.extend((circular * math.cos(math.atan2(y, x)), circular * math.sin(math.atan2(y, x)), z) for x, y in outline)
        else:
            vertices.extend((x * sc, y * sc, z) for x, y in outline)
    faces = []
    for a, b in [(0, 1), (3, 2), (2, 0), (1, 3)]:
        for i in range(n):
            j = (i + 1) % n
            faces.append((a * n + i, a * n + j, b * n + j, b * n + i))
    return geometry(root, vertices, faces, slot, 0.010, loc)


def fastener(p, loc=(0.0, 0.0, 0.0), axis='Z', radius=0.020):
    return cylinder(p, radius, 0.020, loc, 'steel', axis, 6)


def hose(p, controls, radius=0.036, slot='dark'):
    points = []
    a, b, c, d_pt = map(Vector, controls)
    for j in range(25):
        t = j / 24
        points.append((1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t * t * (1 - t) * c + t ** 3 * d_pt)
    verts = []
    for j, point in enumerate(points):
        tangent = (points[min(24, j + 1)] - points[max(0, j - 1)]).normalized()
        u = tangent.cross(Vector((0, 0, 1))).normalized()
        if u.length < 0.1:
            u = tangent.cross(Vector((0, 1, 0))).normalized()
        v = tangent.cross(u).normalized()
        verts.extend(tuple(point + radius * (math.cos(i * math.tau / 10) * u + math.sin(i * math.tau / 10) * v)) for i in range(10))
    faces = [(j * 10 + i, j * 10 + (i + 1) % 10, (j + 1) * 10 + (i + 1) % 10, (j + 1) * 10 + i) for j in range(24) for i in range(10)]
    return geometry(p, verts, faces, slot, 0.0, smooth=True)


def closed_belt_samples(circles, count):
    m = len(circles)
    tangents = []
    for i in range(m):
        y1, z1, r1 = circles[i]
        y2, z2, r2 = circles[(i + 1) % m]
        dy, dz = y2 - y1, z2 - z1
        L = math.hypot(dy, dz)
        ux, uz = dy / L, dz / L
        nx, nz = -uz, ux
        c = max(-0.999, min(0.999, (r1 - r2) / L))
        s = math.sqrt(max(0.0, 1.0 - c * c))
        my, mz = c * ux + s * nx, c * uz + s * nz
        tangents.append(((y1 + r1 * my, z1 + r1 * mz), (y2 + r2 * my, z2 + r2 * mz), math.atan2(mz, my)))
    segs, total = [], 0.0
    for i in range(m):
        p1, p2, ang_out = tangents[i]
        _, _, ang_in = tangents[(i - 1) % m]
        yc, zc, rc = circles[i]
        d_ang = (ang_in - ang_out) % math.tau
        arc_len = rc * d_ang
        if arc_len > 1e-5:
            segs.append(('arc', yc, zc, rc, ang_in, d_ang, arc_len))
            total += arc_len
        line_len = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        if line_len > 1e-5:
            segs.append(('line', p1[0], p1[1], p2[0], p2[1], ang_out, line_len))
            total += line_len
    pitch = total / count
    samples = []
    for j in range(count):
        u = (j + 0.5) * pitch
        acc = 0.0
        for seg in segs:
            slen = seg[-1]
            if u <= acc + slen or seg is segs[-1]:
                t = max(0.0, min(1.0, (u - acc) / slen))
                if seg[0] == 'arc':
                    _, yc, zc, rc, a0, da, _ = seg
                    a = a0 - t * da
                    ny, nz = math.cos(a), math.sin(a)
                    samples.append((yc + rc * ny, zc + rc * nz, math.atan2(-ny, nz)))
                else:
                    _, y1, z1, y2, z2, a_out, _ = seg
                    ny, nz = math.cos(a_out), math.sin(a_out)
                    samples.append((y1 + (y2 - y1) * t, z1 + (z2 - z1) * t, math.atan2(-ny, nz)))
                break
            acc += slen
    return samples, pitch


def mirror_mesh_x(src):
    """Reflect a baked mesh across X=0 with positive determinant and preserved weighted normals."""
    mirrored = mirror_cache.get(src.name)
    if mirrored is not None:
        return mirrored
    verts = [(-v.co.x, v.co.y, v.co.z) for v in src.vertices]
    faces = [tuple(reversed(p.vertices)) for p in src.polygons]
    mirrored = bpy.data.meshes.new(src.name + '_mx')
    mirrored.from_pydata(verts, [], faces)
    mirrored.update()
    mirrored.use_auto_smooth = src.use_auto_smooth
    mirrored.auto_smooth_angle = src.auto_smooth_angle
    for fp, sp in zip(mirrored.polygons, src.polygons):
        fp.use_smooth = sp.use_smooth
    src.calc_normals_split()
    loop_normals = []
    for sp in src.polygons:
        poly_normals = [src.loops[li].normal for li in sp.loop_indices]
        for n in reversed(poly_normals):
            loop_normals.append((-n.x, n.y, n.z))
    mirrored.normals_split_custom_set(loop_normals)
    for m in src.materials:
        mirrored.materials.append(m)
    uv = mirrored.uv_layers.new(name='SurfaceUV')
    colors = mirrored.color_attributes.new(name='SurfaceWear', type='FLOAT_COLOR', domain='CORNER')
    uv = mirrored.uv_layers['SurfaceUV']
    for sp,dp in zip(src.polygons,mirrored.polygons):
        for si,di in zip(reversed(list(sp.loop_indices)),dp.loop_indices):
            uv.data[di].uv = src.uv_layers.active.data[si].uv
            colors.data[di].color = src.color_attributes['SurfaceWear'].data[si].color
    mirrored.color_attributes.active_color = colors
    mirror_cache[src.name] = mirrored
    return mirrored


MX = Matrix(((-1, 0, 0), (0, 1, 0), (0, 0, 1)))


def mirror_euler_x(eul):
    R = Euler(eul, 'XYZ').to_matrix()
    return (MX @ R @ MX).to_euler('XYZ')


def mirror_group_x(left_id, right_id, ko, en, deps):
    """Clone a left-side assembly across X=0 with strictly unit (1,1,1) scale on every node."""
    src_group = obj(left_id)
    dst_group = group(right_id, ko, en, (-src_group.location.x, src_group.location.y, src_group.location.z), deps, left_id)
    src_details = [d for d in details if d['group'] == left_id]
    for sd in src_details:
        so = obj(sd['node'])
        do = detail(dst_group, sd['label'], (-so.location.x, so.location.y, so.location.z), sd.get('family'))
        for key in so.keys():
            do[key] = so[key]
        do.rotation_euler = mirror_euler_x(so.rotation_euler)
        for mc in so.children:
            slot = mc.data.materials[0].name
            mo = bpy.data.objects.new(f'{do.name}__{slot}_{len(do.children)}', mirror_mesh_x(mc.data))
            bpy.context.collection.objects.link(mo)
            mo.parent = do
            mo.location = (-mc.location.x, mc.location.y, mc.location.z)
            mo.rotation_euler = mirror_euler_x(mc.rotation_euler)
            register_slot(do, slot)
    return dst_group


# ==============================================================================
# 1. A01: LOWER CHASSIS, FRONT/REAR SWING BEAMS & 3-CREW CABIN
# ==============================================================================
p = group('A01', '하부 섀시', 'Lower chassis', (0.0, 0.0, 0.48), [])
d = detail(p, 'hollow lower hull keel', family='I01')
box(d, (1.62, 2.56, 0.10), (0.0, -0.06, -0.14), 'dark')
for s in (-1, 1):
    box(d, (0.10, 2.56, 0.42), (s * 0.78, -0.06, 0.08), 'dark')
for fy, yc in [(-1, -1.16), (1, 1.08)]:
    d = detail(p, 'swing chassis carrier beam', (0.0, yc, 0.14), 'A02')
    shell(d, (1.54, 0.44, 0.32), slot='dark', inset=0.88)
    for s in (-1, 1):
        cylinder(d, 0.14, 0.24, (s * 0.68, 0.0, -0.02), 'steel', 'X', 24)

# ==============================================================================
# 2. A02: SCULPTED UPPER HULL COLLAR & TRAPEZOIDAL RED-TRIMMED SHOULDER WINGLETS
# ==============================================================================
p = group('A02', '차체 프레임', 'Chassis frame', (0.0, -0.04, 1.34), ['A01'])
hull_outline = [
    (-0.76, -1.36), (0.76, -1.36), (1.36, -0.78), (1.42, 0.64),
    (0.92, 1.32), (-0.92, 1.32), (-1.42, 0.64), (-1.36, -0.78),
]
d = detail(p, 'layered upper hull tub', family='A03')
cavity(d, hull_outline, 0.44, (0.0, 0.0, 0.0), 'armor', outer_top=0.84, inner=0.58, circular=0.68)
d = detail(p, 'upper hull chamfered deck trim', (0.0, 0.02, 0.22), 'A04')
cavity(d, [(x * 0.88, y * 0.88) for x, y in hull_outline], 0.08, (0.0, 0.0, 0.0), 'steel', outer_top=0.92, inner=0.66, circular=0.70)
d = detail(p, 'turret seating flange', (0.0, 0.10, 0.28), 'A08')
ring(d, 0.86, 0.70, 0.08, (0.0, 0.0, 0.0), 'dark', 'Z', 44)
ring(d, 0.89, 0.76, 0.04, (0.0, 0.0, 0.05), 'steel', 'Z', 44)

# Signature SC2 lateral shoulder winglets overhanging the middle pods (tank-front-quarter & tank-top):
# Trapezoidal winglet with U-shaped red border around a recessed grey louvered center plate.
for s in (-1, 1):
    w_base = [(1.12, -0.44), (2.08, -0.22), (2.04, 0.36), (1.12, 0.50)]
    w_red = [(1.24, -0.39), (2.10, -0.19), (2.06, 0.33), (1.24, 0.45)]
    w_grey = [(1.22, -0.27), (1.92, -0.12), (1.89, 0.23), (1.22, 0.33)]
    pts = lambda poly: [(s * x, y) for x, y in (poly if s > 0 else list(reversed(poly)))]
    d = detail(p, 'hull lateral shoulder winglet', (0.0, 0.08, -0.02), 'A03')
    plan(d, pts(w_base), 0.15, slot='armor', inset=0.90, bevel=0.012)
    d = detail(p, 'shoulder winglet red U-trim', (0.0, 0.08, 0.048), 'A03')
    plan(d, pts(w_red), 0.048, slot='accent', inset=0.93, bevel=0.006)
    d = detail(p, 'shoulder winglet recessed louver plate', (0.0, 0.08, 0.068), 'A04')
    plan(d, pts(w_grey), 0.036, slot='steel', inset=0.95, bevel=0.005)
    for ry in (-0.08, 0.04, 0.16):
        box(d, (0.34, 0.034, 0.020), (s * 1.56, ry, 0.016), 'dark', 0.002)
    d = detail(p, 'hull upper shoulder cheek rail', (s * 1.06, 0.06, 0.15), 'A04')
    shell(d, (0.36, 1.82, 0.12), slot='steel', inset=0.88)

# ==============================================================================
# 3. B01-B04 & E01-E02: SIX CATERPILLAR TRACK PODS (EXACT 2.0x REFERENCE BOUNDS)
# ==============================================================================
def populate_track_belt(p, circles, count, shoe_width):
    samples, pitch = closed_belt_samples(circles, count)
    for j, (yy, zz, angle) in enumerate(samples):
        d = detail(p, f'tread shoe {j + 1:02d}', (0.0, yy, zz), 'C02')
        d.rotation_euler.x = angle
        # Closely-pitched wide beveled dark-steel shoe matching the clean chunky SC2 tread silhouette
        box(d, (shoe_width, pitch * 0.91, 0.062), slot='dark', bevel=0.009)
        box(d, (shoe_width * 0.76, pitch * 0.68, 0.022), (0.0, 0.0, 0.038), 'armor', 0.004)
        for edge in (-1, 1):
            box(d, (0.11, pitch * 0.86, 0.024), (edge * (shoe_width * 0.41), 0.0, 0.040), 'steel', 0.004)
        d = detail(p, f'tread hinge pin {j + 1:02d}', (0.0, yy, zz), 'C03')
        d.rotation_euler.x = angle
        cylinder(d, 0.018, shoe_width * 1.03, (0.0, pitch * 0.46, 0.0), 'steel', 'X', 8)


ctx_helpers = dict(
    parts=parts, details=details, obj=obj, empty=empty, group=group, detail=detail,
    geometry=geometry, box=box, plan=plan, shell=shell, side=side, cylinder=cylinder,
    ring=ring, fastener=fastener, hose=hose,
)

# B01: Front Left Track (y in [-2.968, -0.64], z_min ~ +0.004)
b01 = group('B01', '좌전방 궤도', 'Front left track', (-0.98, -1.80, 0.54), ['A01'], 'B02')
front_circles = [(-0.88, 0.06, 0.256), (0.66, 0.22, 0.276), (0.40, -0.25, 0.252), (-0.52, -0.25, 0.252)]
populate_track_belt(b01, front_circles, 38, 0.78)
build_running_gear(ctx_helpers, b01, 'front')
mirror_group_x('B01', 'B02', '우전방 궤도', 'Front right track', ['A01'])

# B03: Rear Left Track (y in [+0.76, +2.698], z_min ~ +0.004)
b03 = group('B03', '좌후방 궤도', 'Rear left track', (-0.92, 1.72, 0.54), ['A01'], 'B04')
rear_circles = [(-0.68, 0.20, 0.266), (0.70, 0.04, 0.246), (0.44, -0.25, 0.252), (-0.40, -0.25, 0.252)]
populate_track_belt(b03, rear_circles, 38, 0.76)
build_running_gear(ctx_helpers, b03, 'rear')
mirror_group_x('B03', 'B04', '우후방 궤도', 'Rear right track', ['A01'])

# E01: Middle Left Track & Flush Integrated Outrigger Pod (x_min = -2.168, y in [-1.14, +1.40], z_min ~ +0.004)
e01 = group('E01', '좌중앙 궤도·지지 모듈', 'Middle left track', (-1.78, 0.13, 0.54), ['A01'], 'E02')
mid_circles = [(-0.92, 0.06, 0.262), (0.92, 0.06, 0.262), (0.58, -0.25, 0.252), (-0.58, -0.25, 0.252)]
populate_track_belt(e01, mid_circles, 40, 0.68)
build_running_gear(ctx_helpers, e01, 'middle')
build_middle_pod_armor_and_stowed_leg(ctx_helpers, e01)
mirror_group_x('E01', 'E02', '우중앙 궤도·지지 모듈', 'Middle right track', ['A01'])

# ==============================================================================
# 4. C01-C04: SCULPTED FRONT & REAR TRACK FENDERS & HEXAGONAL PIVOT HOUSINGS
# ==============================================================================
# C01: Front Left Track Armor (matches tank-front-quarter, tank-left, tank-top:
# 22-deg sweeping sloped red top fender + silver brow + large rear-outer hexagonal pivot joint!)
c01 = group('C01', '좌전방 궤도 장갑', 'Front left track armor', (-0.98, -1.80, 0.54), ['B01'], 'C02')
f_slope = math.atan2(.46,1.30)  # rise/run of the canopy, not its opposite
# Sweeping upper fender canopy leaving front tread face boldly exposed (tank-front & tank-front-quarter)
f_canopy_side = [(-0.88, 0.44), (-0.76, 0.58), (0.54, 1.04), (0.92, 1.02), (0.96, 0.72), (0.64, 0.68), (-0.68, 0.34)]
d = detail(c01, 'sloped front fender canopy', family='B01')
side(d, f_canopy_side, 0.94, (0.0, 0.0, 0.0), 'steel', bevel=0.016)
# Large recessed RED team-color trapezoid covering the sloped fender deck
d = detail(c01, 'front fender dark seam', (0.0, -0.06, 0.846), 'B03')
shell(d, (0.76, 1.24, 0.05), slot='dark', inset=0.94, rotation=(f_slope, 0.0, 0.0))
d = detail(c01, 'front fender red armor deck', (0.0, -0.06, 0.872), 'B03')
plan(d, [(-0.31, -0.56), (0.31, -0.56), (0.35, 0.54), (-0.35, 0.54)], 0.048, slot='accent', inset=0.92, bevel=0.008, rotation=(f_slope, 0.0, 0.0))
# 3 recessed upper vent slots + lower silver lip tab (tank-top & tank-front-quarter)
d = detail(c01, 'front fender upper vent teeth', (0.0, 0.38, 1.04), 'B07')
box(d, (0.38, 0.16, 0.036), slot='dark', rotation=(f_slope, 0.0, 0.0))
for vx in (-0.11, 0.0, 0.11):
    box(d, (0.048, 0.13, 0.042), (vx, 0.0, 0.006), 'steel', 0.004, rotation=(f_slope, 0.0, 0.0))
d = detail(c01, 'front fender forward silver lip', (0.0, -0.74, 0.52), 'B04')
shell(d, (0.86, 0.24, 0.10), slot='steel', inset=0.88, rotation=(math.radians(-30), 0.0, 0.0))
box(d, (0.44, 0.10, 0.045), (0.0, -0.02, 0.045), 'armor', 0.005, rotation=(math.radians(-30), 0.0, 0.0))

# Outer side cheek plate + diagonal cooling louver bay + LARGE hexagonal rear pivot housing (tank-left-color.png)
f_cheek = [(-0.82, -0.22), (-0.90, 0.22), (-0.58, 0.52), (0.58, 0.92), (0.86, 0.62), (0.76, -0.22)]
d = detail(c01, 'front outer track cheek', (-0.43, 0.0, 0.0), 'B02')
side(d, f_cheek, 0.10, slot='steel', bevel=0.012)
d = detail(c01, 'front inner track bay frame', (0.42, 0.0, 0.0), 'B07')
side(d, [(y * 0.92, z * 0.92) for y, z in f_cheek], 0.07, slot='dark', bevel=0.008)
d = detail(c01, 'front cheek louver recess', (-0.47, -0.26, 0.08), 'B06')
side(d, [(-0.42, -0.22), (0.14, -0.22), (0.20, 0.20), (-0.28, 0.10)], 0.032, slot='dark', bevel=0.005)
for j in range(5):
    d = detail(c01, 'front cheek cooling louver', (-0.482, -0.14, -0.10 + j * 0.062), 'B07')
    box(d, (0.022, 0.34, 0.024), slot='armor', bevel=0.003)

# Prominent sculpted hexagonal pivot joint housing at rear of front pod (tank-left-color.png)
hex_joint = [(-0.26, -0.24), (0.0, -0.36), (0.26, -0.24), (0.28, 0.26), (0.0, 0.38), (-0.28, 0.26)]
d = detail(c01, 'front hexagonal pivot housing', (-0.46, 0.44, 0.28), 'D03')
side(d, hex_joint, 0.12, slot='steel', bevel=0.012)
side(d, [(y * 0.76, z * 0.76) for y, z in hex_joint], 0.15, slot='dark', bevel=0.008)
side(d, [(y * 0.60, z * 0.62) for y, z in hex_joint], 0.17, slot='armor', bevel=0.008)
for zz in (-0.11, 0.11):
    box(d, (0.18, 0.14, 0.042), (-0.01, 0.0, zz), 'dark', 0.003)
d = detail(c01,'front fender service stencil',(.16,-.28,.872-.22*math.tan(f_slope)+.027),'H06')
for j,width in enumerate((.09,.065,.08)):
    box(d,(width,.008,.002),(0,j*.025,j*.025*math.tan(f_slope)),'marking',.0003,rotation=(f_slope,0,0))
mirror_group_x('C01', 'C02', '우전방 궤도 장갑', 'Front right track armor', ['B02'])

# C03: Rear Left Track Armor (matches tank-left & tank-rear-quarter:
# Overhanging flat-topped upper canopy + massive front hexagonal pivot hub + sloped red rear fender deck!)
c03 = group('C03', '좌후방 궤도 장갑', 'Rear left track armor', (-0.92, 1.72, 0.54), ['B03'], 'C04')
r_canopy = [(-0.92, 0.64), (-0.86, 0.88), (0.18, 0.88), (0.86, 0.46), (0.80, 0.30), (0.14, 0.66), (-0.84, 0.60)]
d = detail(c03, 'rear overhanging fender canopy', family='B01')
side(d, r_canopy, 0.94, (0.0, 0.0, 0.0), 'steel', bevel=0.016)
r_slope = 0.0
# The rear canopy has a flat shoulder followed by a descending facet.
# Follow both surfaces rather than burying a backwards-tilted red plate.
d = detail(c03, 'rear fender dark seam', family='B03')
side(d,[(-.12,.900),(.18,.900),(.76,.542),(.76,.530),(.18,.888),(-.12,.888)],.70,slot='dark',bevel=.003)
d = detail(c03, 'rear fender red armor deck', family='B03')
side(d,[(-.12,.914),(.18,.914),(.76,.556),(.76,.542),(.18,.900),(-.12,.900)],.62,slot='accent',bevel=.003)
d = detail(c03, 'rear fender upper vent teeth', (0.0, -0.06, 0.932), 'B07')
box(d, (0.36, 0.14, 0.032), slot='dark', rotation=(r_slope, 0.0, 0.0))
for vx in (-0.10, 0.0, 0.10):
    box(d, (0.045, 0.11, 0.038), (vx, 0.0, 0.005), 'steel', 0.003, rotation=(r_slope, 0.0, 0.0))

r_cheek = [(-0.74, -0.22), (-0.78, 0.56), (0.16, 0.66), (0.76, 0.28), (0.72, -0.22)]
d = detail(c03, 'rear outer track cheek', (-0.42, 0.0, 0.0), 'B02')
side(d, r_cheek, 0.10, slot='steel', bevel=0.012)
d = detail(c03, 'rear inner track bay frame', (0.41, 0.0, 0.0), 'B07')
side(d, [(y * 0.92, z * 0.92) for y, z in r_cheek], 0.07, slot='dark', bevel=0.008)
d = detail(c03, 'rear cheek armored inset', (-0.46, 0.24, 0.04), 'B06')
side(d, [(-0.24, -0.20), (0.36, -0.20), (0.42, 0.14), (-0.18, 0.32)], 0.036, slot='armor', bevel=0.007)
for j in range(4):
    d = detail(c03, 'rear cheek vent slot', (-0.48, 0.20, -0.10 + j * 0.058), 'B07')
    box(d, (0.022, 0.16, 0.022), slot='dark', bevel=0.002)

# Prominent front hexagonal pivot joint under rear fender overhang (tank-left-color.png)
d = detail(c03, 'rear hexagonal pivot housing', (-0.45, -0.42, 0.16), 'D03')
side(d, hex_joint, 0.12, slot='steel', bevel=0.012)
side(d, [(y * 0.76, z * 0.76) for y, z in hex_joint], 0.15, slot='dark', bevel=0.008)
side(d, [(y * 0.60, z * 0.62) for y, z in hex_joint], 0.17, slot='armor', bevel=0.008)
for zz in (-0.10, 0.10):
    box(d, (0.18, 0.14, 0.042), (-0.01, 0.0, zz), 'dark', 0.003)
mirror_group_x('C03', 'C04', '우후방 궤도 장갑', 'Rear right track armor', ['B04'])

# ==============================================================================
# 5. C05: CENTRAL FRONT SPINE & LOWER PERFORATED NOSE GRILLE (BETWEEN C01/C02)
# ==============================================================================
p = group('C05', '전면 경사 장갑', 'Sloped glacis', (0.0, -1.96, 1.06), ['A02'])
d = detail(p, 'central glacis spine housing', family='A05')
glacis_side = [(-0.56, -0.58), (-0.64, -0.08), (-0.36, 0.36), (0.58, 0.50), (0.62, 0.16), (0.18, -0.58)]
side(d, glacis_side, 0.94, (0.0, 0.0, 0.0), 'armor', bevel=0.016)
for s in (-1, 1):
    d = detail(p, 'glacis lateral steel rib', (s * 0.38, -0.02, 0.24), 'A06')
    box(d, (0.14, 1.02, 0.14), slot='steel', bevel=0.010, rotation=(math.radians(-22), 0.0, 0.0))
d = detail(p, 'glacis dorsal port channel', (0.0, 0.02, 0.34), 'A06')
box(d, (0.44, 0.86, 0.06), slot='dark', bevel=0.006, rotation=(math.radians(-16), 0.0, 0.0))
for j in range(3):
    d = detail(p, 'glacis dorsal circular port', (0.0, -0.24 + j * 0.22, 0.38 - (0.24 - j * 0.22) * 0.28), 'A07')
    ring(d, 0.056, 0.032, 0.032, slot='steel', axis='Z', n=18)
d = detail(p, 'glacis upper chevron warning badge', (0.0, 0.40, 0.49), 'H06')
plan(d, [(-0.11, 0.05), (0.11, 0.05), (0.0, -0.07)], 0.024, slot='warning', inset=0.90, bevel=0.003)

# Lower perforated front grille plate (2x6 circular dark holes + lower armored bumper lip, tank-front-color.png)
d = detail(p, 'front nose grille frame', (0.0, -0.58, -0.26), 'A07')
box(d, (0.76, 0.14, 0.54), slot='steel', bevel=0.012, rotation=(math.radians(8), 0.0, 0.0))
d = detail(p, 'front nose perforated plate', (0.0, -0.635, -0.25), 'A07')
box(d, (0.60, 0.05, 0.32), slot='armor', bevel=0.006, rotation=(math.radians(8), 0.0, 0.0))
for r_idx in (-0.065, 0.065):
    for c_idx in range(6):
        cylinder(d, 0.030, 0.065, (-0.225 + c_idx * 0.09, -0.01, r_idx), 'dark', 'Y', 14)
d = detail(p, 'front lower bumper lip', (0.0, -0.61, -0.50), 'A05')
shell(d, (0.74, 0.22, 0.12), slot='dark', inset=0.88)

# ==============================================================================
# 6. C06, F01, F03: CENTRAL REAR SPINE, EXHAUST BLOCK & TOW CABLES (BETWEEN C03/C04)
# ==============================================================================
p = group('C06', '후면 엔진 커버', 'Rear deck cover', (0.0, 1.66, 1.12), ['A02'])
d = detail(p, 'central rear spine housing', family='A07')
rear_spine_side = [(-0.46, 0.44), (0.28, 0.34), (0.68, -0.06), (0.64, -0.44), (-0.42, -0.44)]
side(d, rear_spine_side, 0.80, (0.0, 0.0, 0.0), 'armor', bevel=0.016)
for s in (-1, 1):
    d = detail(p, 'rear spine steel rail', (s * 0.33, 0.04, 0.22), 'A07')
    box(d, (0.13, 0.88, 0.12), slot='steel', bevel=0.010, rotation=(math.radians(20), 0.0, 0.0))
d = detail(p, 'rear dorsal port plate', (0.0, 0.04, 0.27), 'A07')
box(d, (0.40, 0.78, 0.055), slot='dark', bevel=0.006, rotation=(math.radians(20), 0.0, 0.0))
for j in range(4):
    yy = -0.22 + j * 0.16
    d = detail(p, 'rear dorsal oval port', (0.0, yy, 0.305 - yy * 0.34), 'A07')
    shell(d, (0.16, 0.075, 0.032), slot='steel', inset=0.86, rotation=(math.radians(20), 0.0, 0.0))
d = detail(p, 'rear upper collar bridge', (0.0, -0.44, 0.38), 'A07')
shell(d, (1.56, 0.32, 0.14), slot='steel', inset=0.88)

p = group('F01', '후방 배기 모듈', 'Exhaust module', (0.0, 2.28, 0.78), ['C06'])
d = detail(p, 'recessed rear engine exhaust block', family='A09')
shell(d, (0.76, 0.26, 0.42), slot='dark', inset=0.88)
box(d, (0.64, 0.08, 0.30), (0.0, 0.11, 0.0), 'armor', 0.006)
for j in range(4):
    d = detail(p, 'rear exhaust louver', (0.0, 0.145, -0.09 + j * 0.06), 'A09')
    box(d, (0.52, 0.035, 0.022), slot='steel', bevel=0.003)

p = group('F03', '후면 견인 케이블', 'Rear towing cable', (0.0, 1.24, 1.54), ['D02'])
for s in (-1, 1):
    d = detail(p, 'aft collar tow cable', family='H02')
    hose(d, [(s * 0.24, -0.04, 0.0), (s * 0.56, 0.04, 0.02), (s * 0.76, -0.02, 0.01), (s * 0.86, -0.16, -0.01)], 0.020, 'steel')
    d = detail(p, 'tow cable clamp', (s * 0.52, 0.02, 0.02), 'H04')
    box(d, (0.08, 0.055, 0.048), slot='armor', bevel=0.004)
    box(d, (0.06, 0.032, 0.018), (0.0, 0.0, 0.024), 'accent', 0.002)

# ==============================================================================
# 7. D01, D02, F02: 3-BLOCK EXPANDABLE TURRET (ZERO EXTERNAL SCAFFOLDING!)
# ==============================================================================
p = group('D01', '포탑 회전 베이스', 'Turret bearing', (0.0, 0.08, 1.66), ['A02'])
d = detail(p, 'low recessed azimuth bearing', family='E01')
ring(d, 0.78, 0.62, 0.16, slot='dark', axis='Z', n=44)
d = detail(p, 'exposed bearing rim', (0.0, 0.0, 0.075), 'E02')
ring(d, 0.81, 0.68, 0.045, slot='steel', axis='Z', n=44)

# D02: Turret Housing - Central Spine Core + Left & Right Yellow-Banded Red-Bustle Shoulder Pods
p = group('D02', '포탑 본체', 'Turret housing', (0.0, 0.12, 2.02), ['D01'])
turret_core_outline = [
    (-0.56, -0.58), (0.56, -0.58), (0.72, -0.14), (0.68, 0.66),
    (0.32, 0.86), (-0.32, 0.86), (-0.68, 0.66), (-0.72, -0.14),
]
d = detail(p, 'central turret hollow collar', family='E03')
cavity(d, turret_core_outline, 0.36, (0.0, 0.0, -0.06), 'dark', outer_top=0.92, inner=0.64)

# Central raised dome frame & rear pointed V-fin between the two red rear bustle pods (tank-top & tank-rear)
d = detail(p, 'central spine raised cowl', (0.0, 0.22, 0.22), 'E07')
crown_panel(geometry,d,[(-0.34,-0.52),(0.34,-0.52),(0.36,0.34),(0.14,0.76),(-0.14,0.76),(-0.36,0.34)],.22)
d = detail(p, 'central rear pointed V-fin', (0.0, 0.84, 0.20), 'E08')
plan(d, [(-0.14, -0.22), (0.14, -0.22), (0.08, 0.20), (0.0, 0.32), (-0.08, 0.20)], 0.24, slot='steel', inset=0.78, bevel=0.010)
box(d, (0.036, 0.38, 0.26), (0.0, 0.04, -0.01), 'dark', 0.004)
d = detail(p, 'hatch fixed coaming', (0.0, 0.14, 0.33), 'I02')
for sx in (-0.25, 0.25):
    box(d, (0.055, 0.56, 0.05), (sx, 0.0, 0.0), 'dark')
for sy in (-0.26, 0.26):
    box(d, (0.55, 0.055, 0.05), (0.0, sy, 0.0), 'dark')

# Left & Right Turret Shoulder/Bustle Pods (TurretSide_L / TurretSide_R - directly slide outward in Siege Mode!)
for s in (-1, 1):
    # Dark mechanical rotary neck drum behind mantlet (tank-left-color.png)
    d = detail(p, 'turret trunnion neck drum', (s * 0.58, -0.32, 0.02), 'E03')
    cylinder(d, 0.20, 0.26, slot='dark', axis='X', n=28)
    shell(d, (0.24, 0.34, 0.34), (0.0, 0.18, 0.0), 'armor', inset=0.88)

    # Front angled shoulder cheek + diagonal red top-outer edge trim (tank-top-color.png)
    sh_front = [(0.36, -0.38), (0.72, -0.34), (1.00, -0.04), (1.00, 0.14), (0.36, 0.14)]
    pts_sf = [(s * x, y) for x, y in (sh_front if s > 0 else list(reversed(sh_front)))]
    d = detail(p, 'turret forward shoulder block', (0.0, 0.0, 0.08), 'E04')
    crown_panel(geometry,d,pts_sf,.44)
    d = detail(p, 'turret shoulder diagonal red trim', (s * 0.78, -0.20, 0.28), 'E05')
    box(d, (0.10, 0.42, 0.075), slot='accent', bevel=0.008, rotation=(0.0, 0.0, s * math.radians(-42)))

    # Iconic vertical YELLOW hazard band wrapping outer wall & top shoulder (tank-left & tank-top)
    d = detail(p, 'turret vertical yellow shoulder band', (s * 0.70, 0.18, 0.08), 'E05')
    box(d, (0.64, 0.095, 0.46), slot='dark', bevel=0.006)
    box(d, (0.66, 0.070, 0.475), (s * 0.01, 0.0, 0.005), 'warning', 0.006)

    # Chunky rear bustle pod with recessed RED rectangular panels on BOTH outer side AND rear face!
    sh_rear = [(0.26, 0.23), (1.02, 0.23), (1.02, 0.84), (0.86, 0.96), (0.26, 0.96)]
    pts_sr = [(s * x, y) for x, y in (sh_rear if s > 0 else list(reversed(sh_rear)))]
    d = detail(p, 'turret rear bustle housing', (0.0, 0.0, 0.08), 'E08')
    crown_panel(geometry,d,pts_sr,.44)
    # Top cap ridge on rear bustle
    d = detail(p, 'turret rear bustle top cap', (s * 0.62, 0.60, 0.32), 'E08')
    # Separate recessed service cover with a small crown, not a thick flat lid.
    shell(d,(.54,.58,.018),(0,0,-.024),'dark',inset=.92,bevel=.004)
    crown_panel(geometry,d,[(-.25,-.27),(.25,-.27),(.27,.18),(.16,.27),(-.25,.27)],.026,slot='armor')
    # Outer side recessed RED rectangle (tank-left-color.png)
    d = detail(p, 'turret bustle side red panel', (s * 1.005, 0.58, 0.08), 'E05')
    box(d, (0.05, 0.54, 0.26), slot='dark', bevel=0.005)
    box(d, (0.055, 0.48, 0.21), (s * 0.008, 0.0, 0.0), 'accent', 0.007)
    # Rear face recessed RED rectangle (tank-rear-color.png & tank-rear-quarter-color.png)
    d = detail(p, 'turret bustle rear red panel', (s * 0.62, 0.945, 0.08), 'E05')
    box(d, (0.58, 0.05, 0.26), slot='dark', bevel=0.005)
    box(d, (0.52, 0.055, 0.21), (0.0, 0.008, 0.0), 'accent', 0.007)

# F02: Flush Hinged Dorsal Service Hatch with Red Badge & '54' Stencil (tank-top & tank-front-quarter)
f02 = group('F02', '포탑 상부 서비스 커버', 'Turret service cover', (0.0, 0.52, 2.37), ['D02'])
d = detail(f02, 'commander hatch outer lid', (0.0, -0.26, 0.01), 'I02')
shell(d, (0.48, 0.54, 0.055), slot='steel', inset=0.88)
d = detail(f02, 'hatch inside liner', (0.0, -0.26, -0.022), 'I02')
shell(d, (0.40, 0.44, 0.022), slot='dark', inset=0.94)
d = detail(f02, 'hatch red identification plate', (0.0, -0.24, 0.036), 'E07')
shell(d, (0.30, 0.38, 0.028), slot='accent', inset=0.90, bevel=0.005)
# Crisp geometric '54' stencil bars on the red roof plate (marking slot)
d = detail(f02, 'unit numeral 54 stencil', (0.0, -0.18, 0.052), 'E07')
# '5' (left side from front view -> x > 0 when viewed from front -Y, facing forward)
for bx, by, bw, bl in [
    (0.065, -0.045, 0.075, 0.018), (0.094, -0.022, 0.018, 0.045), (0.065, 0.0, 0.075, 0.018),
    (0.036, 0.022, 0.018, 0.045), (0.065, 0.045, 0.075, 0.018),
    # '4'
    (-0.036, -0.022, 0.018, 0.052), (-0.065, 0.0, 0.078, 0.018), (-0.082, 0.0, 0.018, 0.095),
]:
    box(d, (bw, bl, 0.008), (bx, by, 0.0), 'marking', 0.001)
for sx in (-0.16, 0.16):
    d = detail(f02, 'hatch hinge barrel', (sx, 0.0, 0.0), 'H05')
    cylinder(d, 0.028, 0.10, slot='dark', axis='X', n=14)

# ==============================================================================
# 8. D03, D04, D05: SPLIT-JAW CANNON + RED WING PODS (100% EXTERIOR REUSE!)
# ==============================================================================
# D03: Mantlet Hood (crested at z ~ 2.548 matching tank-left-color.png!) & Concealed Central Plasma Breech
d03 = group('D03', '포신 요동축', 'Gun cradle', (0.0, -0.52, 2.08), ['D02'])
d = detail(d03, 'compact elevation trunnion hub', family='F01')
shell(d, (0.96, 0.56, 0.36), (0.0, 0.06, -0.02), 'dark', inset=0.88)
cylinder(d, 0.17, 1.08, (0.0, 0.04, 0.0), 'steel', 'X', 32)

# Forward-swept armored mantlet brow hood (tank-front-quarter, tank-left, tank-top)
mantlet_side = [(-0.78, 0.10), (-0.54, 0.34), (0.18, 0.455), (0.28, 0.455), (0.18, 0.14), (-0.74, 0.04)]
d = detail(d03, 'sculpted mantlet forehead hood', (0.0, -0.14, 0.0), 'F06')
side(d,[(-.78,.10),(-.54,.34),(-.54,.285),(-.74,.04)],1.04,slot='steel',bevel=.006)
for label,ys in [('mantlet forward crown panel',[-.54,-.40,-.23]),('mantlet center crown panel',[-.224,-.10,.03]),('mantlet aft crown panel',[.036,.16,.28])]:
    d=detail(d03,label,(0,-.14,0),'F06')
    mantlet_roof(geometry,d,ys)
for sx in (-.12,0,.12):
    d=detail(d03,'mantlet recessed crest port',(sx,-.65,.352),'F06')
    box(d,(.038,.082,.008),slot='dark',bevel=.003,rotation=(math.radians(14),0,0))
m_rot = (math.radians(45), 0.0, 0.0)  # follows the hood's 1:1 rise/run face
for s in (-1,1):
    d = detail(d03, 'mantlet recessed side cheek', (s*.475,-.14,0), 'F06')
    side(d,[(-.74,.04),(-.54,.26),(.18,.38),(.24,-.15),(-.36,-.17),(-.74,-.09)],.055,slot='dark',bevel=.006)
    d = detail(d03,'mantlet curved side skirt',(s*.505,-.14,0),'F06')
    side(d,[(-.54,.335),(-.23,.35),(.18,.39),(.28,.38),(.22,.15),(-.36,.13),(-.54,.17)],.03,slot='steel',bevel=.004)
d = detail(d03, 'mantlet yellow chevron frame', (0.0, -0.812, 0.24), 'F07')
plan(d, [(-0.38, -0.17), (0.38, -0.17), (0.46, 0.16), (-0.46, 0.16)], 0.036, slot='warning', inset=0.93, bevel=0.005, rotation=m_rot)
d = detail(d03, 'mantlet crimson trapezoid plate', (0.0, -0.832, 0.249), 'F07')
plan(d, [(-0.33, -0.13), (0.33, -0.13), (0.40, 0.13), (-0.40, 0.13)], 0.034, slot='accent', inset=0.92, bevel=0.005, rotation=m_rot)
d = detail(d03, 'mantlet center warning triangle', (0.0, -0.853, 0.259), 'F07')
plan(d, [(-0.08, 0.04), (0.08, 0.04), (0.0, -0.05)], 0.018, slot='warning', inset=0.92, bevel=0.002, rotation=m_rot)

# No separate shock barrel in the turret/hull. The visible halves below own
# their liners, extension rails and nose halves; the mantlet only supports them.

# D04: Left Split Shock-Jaw + Nested Extension + Red Wing Pod + Short 90mm Rectangular Muzzle
# (Meets D05 right along the x = 0 centerline seam! Total muzzle y_min ~ -2.58, cleanly behind front track -2.968)
d04 = group('D04', '좌측 포신', 'Left cannon shell', (-0.22, -1.42, 2.08), ['D03'], 'D05')

# 1) Main Split Shroud Half (world x in [-0.40, -0.004], touching D05 along x = 0!)
d = detail(d04, 'split shock-cannon main shroud half', (0.0, 0.0, 0.02), 'F04')
d['mechanismRole'] = 'split-channel'
# A real C section, open inboard. Unlike plan(inset), the top and bottom
# center edges stay on x=.216: the two halves keep the same .008 seam.
section = [(-.18,-.11),(-.14,-.16),(.216,-.16),(.216,-.11),
           (-.125,-.11),(-.125,.11),(.216,.11),(.216,.16),
           (-.14,.16),(-.18,.11)]
n = len(section)
verts = [(x,y,z) for y in (-1.14,.56) for x,z in section]
faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]
faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
geometry(d, verts, faces, 'steel', .003)
# Central hexagonal pointed nose half (tank-top & tank-front-quarter: forms unified central nose block when closed!)
nose_half = [(-0.06, -1.18), (0.216, -1.18), (0.216, -0.48), (0.08, -0.34), (-0.06, -0.48)]
d = detail(d04, 'split central hexagonal nose cap', (0.0, 0.0, 0.183), 'F06')
d['mechanismRole'] = 'nested-extension'
# Thin roof skin, not a solid block occupying the rail cavity. Taper away
# from the seam so the two half caps read as one hexagonal central nose.
upper = [(.216+(x-.216)*.94,y) for x,y in nose_half]
loft_z(d, nose_half, upper, -.017, .017, slot='steel', bevel=.002)

def nose_face(p, outline, y, thickness, slot):
    n = len(outline)
    verts = [(x,yy,z) for yy in (y-thickness/2,y+thickness/2) for x,z in outline]
    faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return geometry(p,verts,faces,slot,.002)

d = detail(d04, 'unified central nose half face', family='F06')
d['mechanismRole'] = 'nested-extension'
nose_face(d,[(.216,-.14),(-.015,-.14),(-.06,-.095),(-.06,.095),(-.015,.14),(.216,.14)],-1.17,.036,'steel')
# One closed central insert bisected by the seam; only the outer 90mm
# jackets have bores in Tank Mode. Avoid the previous four-muzzle face.
nose_face(d,[(.216,-.102),(-.004,-.102),(-.025,-.077),(-.025,.077),(-.004,.102),(.216,.102)],-1.191,.012,'dark')
nose_face(d,[(.216,-.078),(.012,-.078),(-.003,-.060),(-.003,.060),(.012,.078),(.216,.078)],-1.199,.008,'armor')

# 2) Nested Telescopic Shock-Jaw Extension (tucked inside main shroud in Tank Mode, extends forward in Siege Mode!)
d = detail(d04, 'nested telescopic shock jaw rail', (-0.02, -0.26, 0.01), 'F10')
d['mechanismRole'] = 'nested-extension'
box(d, (0.18, 1.24, 0.16), slot='armor', bevel=0.005)
# 2x5 inner perforated shock-grid slots on inboard face (concealed against x=0 in Tank Mode, exposed in Siege Mode!)
for r_i in (-0.045, 0.045):
    for c_i in range(5):
        box(d, (0.008, 0.048, 0.034), (0.102, -0.52 + c_i * 0.10, r_i), 'dark', 0.001)
# Recessed green liner is attached to this half, not to a hidden center gun.
box(d, (.008,.92,.012), (.105,0,.0), 'light', .001)
# Carry the visible nose with the rail: no floating cap after separation.
d = detail(d04, 'nested nose coupling', family='F10')
d['mechanismRole'] = 'nested-extension'
box(d,(.17,.30,.16),(-.02,-1.015,.01),'armor',.003)
box(d,(.20,.026,.09),(.04,-1.171,.14),'steel',.002)
# Short pads guide the nested rail inside the channel without plugging it.
for yy in (-.54,.28):
    d = detail(d04, 'internal split jaw guide pad', (-.12,yy,.02), 'F10')
    box(d,(.006,.12,.16),slot='dark',bevel=.001)

# 3) Chunky Red Outer Wing Saddle Pod (Bone_Wing_L: tank-front-quarter, tank-left, tank-top)
d = detail(d04, 'outer cannon wing dark mount', (-0.24, -0.02, 0.01), 'F08')
box(d, (0.24, 0.94, 0.30), slot='dark', bevel=0.008)
d = detail(d04, 'outer crimson wing armor pod', (-0.28, -0.10, 0.02), 'F08')
shell(d, (0.24, 0.78, 0.31), slot='accent', inset=0.88, bevel=0.012)
# Stepped upper red wing tab overlapping the upper shroud edge (tank-top-color.png)
d = detail(d04, 'upper crimson wing shoulder tab', (-0.18, 0.08, 0.175), 'F08')
plan(d, [(-0.20, -0.38), (0.06, -0.34), (0.06, 0.34), (-0.20, 0.34)], 0.055, slot='accent', inset=0.90, bevel=0.007)
# Dark vertical rear band & tiny yellow triangle pip on red wing pod (tank-left-color.png)
d = detail(d04, 'wing rear charcoal band', (-0.285, 0.16, 0.02), 'F08')
box(d, (0.248, 0.065, 0.315), slot='dark', bevel=0.003)
d = detail(d04, 'wing yellow tactical triangle', (-0.398, -0.16, 0.13), 'H06')
box(d, (0.018, 0.042, 0.036), slot='warning', bevel=0.002)

# 4) Short Rectangular-Chamfered 90mm Muzzle Tube (BarrelFire_L: tank-front & tank-front-quarter)
d = detail(d04, '90mm outer barrel jacket', (-0.25, -0.82, 0.01), 'F04')
shell(d, (0.24, 0.68, 0.22), slot='dark', inset=0.92, bevel=0.010)
d = detail(d04, '90mm beveled muzzle collar', (-0.25, -1.11, 0.01), 'F04')
shell(d, (0.25, 0.12, 0.21), slot='steel', inset=0.88, bevel=0.010)
d = detail(d04, '90mm rectangular dark bore', (-0.25, -1.155, 0.01), 'F05')
box(d, (0.16, 0.045, 0.12), slot='dark', bevel=0.003)

mirror_group_x('D04', 'D05', '우측 포신', 'Right cannon shell', ['D03'])

# ==============================================================================
# 9. CREW CABIN INTERIOR & INSPECTION METADATA
# ==============================================================================
interior_covers = build_crew_interior_and_hatch(ctx_helpers)

for d_entry in details:
    assert obj(d_entry['node']).children, f"Empty detail node: {d_entry['id']}"
assert len(parts) == 22 and all(p_entry['detailIds'] for p_entry in parts)

bpy.context.view_layer.update()
all_pts = []
for o in bpy.context.scene.objects:
    if o.type == 'MESH':
        all_pts.extend(o.matrix_world @ Vector(c) for c in o.bound_box)
lo = Vector(tuple(min(pt[i] for pt in all_pts) for i in range(3)))
hi = Vector(tuple(max(pt[i] for pt in all_pts) for i in range(3)))
span = hi - lo
print(f'V6 BOUNDS Blender (X/Y/Z): min={tuple(round(v,4) for v in lo)} max={tuple(round(v,4) for v in hi)} size={tuple(round(v,4) for v in span)}')
print(f'V6 RATIOS: H/W={span.z/span.x:.4f} (ref {1.274777/2.168242:.4f}), L/W={span.y/span.x:.4f} (ref {2.833109/2.168242:.4f})')

# Encode F02 hatch inspection transforms in glTF (+Y up) local basis
C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def encode_trs(loc, rot_euler):
    m = Matrix.LocRotScale(Vector(loc), Euler(rot_euler, 'XYZ'), Vector((1.0, 1.0, 1.0)))
    t, r, s = (C @ m @ C.inverted()).decompose()
    return {'position': [round(v, 6) for v in t], 'quaternion': [round(r.x, 6), round(r.y, 6), round(r.z, 6), round(r.w, 6)], 'scale': [1.0, 1.0, 1.0]}


from crucio_v6_motion import build_motion
poses, kinematics = build_motion(ctx_helpers, encode_trs)
f02_loc = tuple(obj('F02').location)
inspection = {
    'coverGroups': ['C05', 'C06', 'D02', 'F02', 'F03'],
    'coverDetails': interior_covers,
    'hatches': [{
        'id': 'commander_hatch',
        'node': 'F02',
        'closed': encode_trs(f02_loc, (0.0, 0.0, 0.0)),
        'open': encode_trs(f02_loc, (math.radians(75), 0.0, 0.0)),
    }],
}

scene = bpy.context.scene
scene.frame_start = scene.frame_end = 1
scene.render.fps = 24
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / 'crucio.blend'))
bpy.ops.export_scene.gltf(
    filepath=str(OUT / 'crucio-v6.glb'),
    export_format='GLB',
    export_animations=False,
    export_extras=True,
)

previous = json.loads((ROOT / 'public/workshop/crucio/kit.json').read_text(encoding='utf-8'))
# Model construction order need not be assembly order (F03 needs D02).
# Preserve the established normal instructions, then enforce prerequisites.
previous_order = {p['id']: i for i,p in enumerate(previous['parts'])}
pending = sorted(parts, key=lambda p: previous_order.get(p['id'],len(parts)))
parts, mounted = [], set()
while pending:
    ready = next((p for p in pending if set(p['dependsOn']) <= mounted), None)
    assert ready is not None, 'Cyclic assembly dependencies'
    parts.append(ready)
    mounted.add(ready['id'])
    pending.remove(ready)
legacy = previous.get('legacySlots', {})
for p_prev in previous['parts']:
    legacy[p_prev['id']] = sorted(set(legacy.get(p_prev['id'], []) + p_prev['slots']))

kit = dict(
    kitId='terran.crucio.fan.v1',
    assetVersion=6,
    compatibleAssetVersions=[1, 2, 3, 4, 5],
    asset='/workshop/crucio/crucio-v6.glb',
    parts=parts,
    details=details,
    clips=[],
    supportedPoses=['tank', 'siege'],
    poses=poses,
    kinematics=kinematics,
    mechanism=dict(duration=14, phases=[
        dict(at=0, ko='제동 · 코너 궤도 벌림', en='Brake & corner track splay'),
        dict(at=.14, ko='측면 덮개 개방 · 중앙 궤도 수납', en='Open side armor & stow middle tracks'),
        dict(at=.28, ko='지지대 회전 · 발톱 접지', en='Unfold supports & ground claws'),
        dict(at=.45, ko='포탑 어깨 · 기존 포신 분할', en='Turret shoulders & existing barrel split'),
        dict(at=.66, ko='포신 레일 확장 · 고각 고정', en='Extend barrel rails & lock elevation'),
        dict(at=.95, ko='공성 자세 고정', en='Siege stance locked'),
    ]),
    legacySlots=legacy,
    modelingStage='exterior-reuse-siege-motion',
    inspection=inspection,
)
(OUT / 'kit.json').write_text(json.dumps(kit, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('WORKSHOP V6:', len(parts), 'normal groups;', len(details), 'physical detail parts;', len(cache) + len(mirror_cache), 'shared geometries; TANK EXTERIOR-REUSE MASTER')
