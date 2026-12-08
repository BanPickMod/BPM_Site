"""Independently authored, reference-aligned Crucio v6 Master (Reference #1: G01/G02, G04/G05).

Stage 2 aligned refinements (SC2_Crucio_v6_Aligned_Findings.md P0 & P1 #1-4):
- P0: Layered thick outer shock-cannon jaws, dorsal muzzle horns, and interlocking inboard breech bridge
  + perforated lower crossbar grille owned by D04/D05 (eliminating the empty black rectangle in Siege Mode
  while keeping 100% exterior-structure reuse without any hidden hull cannon).
- P1-2: Peaked central turret cupola, asymmetric overlapping cast glacis brow, hexagonal-waisted cast
  turret shoulders/bustles, corrected '54' stencil, and curved/tapered wraparound mantlet hood.
- P1-3: Low-profile flush armored track shoes, deep rounded-hexagonal middle sponson rim shrouding the middle
  belt, and low wraparound front/rear fenders uniting the three track modules into one cohesive lower hull.
- P1-4: Heavy ribbed outrigger knee drum, curved hydraulic manifolds, and broad twin-claw artillery spade.
- Strictly unit (1, 1, 1) scale and exact X-reflection symmetry on all symmetric pairs.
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
from crucio_surface_finish import configure_materials, finish_mesh, surface_family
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
    label = next((d['label'] for d in reversed(details) if d['id'] == p.name), '')
    family = surface_family(label, slot)
    key = (
        tuple(tuple(round(v, 6) for v in pt) for pt in verts),
        tuple(tuple(f) for f in faces),
        slot,
        family,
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
        finish_mesh(data, base_normals, slot, family)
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
    for sp, dp in zip(src.polygons, mirrored.polygons):
        for si, di in zip(reversed(list(sp.loop_indices)), dp.loop_indices):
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
box(d, (1.72, 2.74, 0.12), (0.0, -0.04, -0.14), 'dark')
for s in (-1, 1):
    box(d, (0.14, 2.68, 0.56), (s * 0.82, -0.04, 0.14), 'dark')
    box(d, (0.48, 2.26, 0.48), (s * 1.12, 0.04, 0.18), 'dark')
for fy, yc in [(-1, -1.16), (1, 1.08)]:
    d = detail(p, 'swing chassis carrier beam', (0.0, yc, 0.14), 'A02')
    shell(d, (1.66, 0.52, 0.36), slot='dark', inset=0.88)
    for s in (-1, 1):
        cylinder(d, 0.15, 0.28, (s * 0.72, 0.0, -0.02), 'steel', 'X', 24)

# ==============================================================================
# 2. A02: SCULPTED UPPER HULL COLLAR & TRAPEZOIDAL RED-TRIMMED SHOULDER WINGLETS
# ==============================================================================
p = group('A02', '차체 프레임', 'Chassis frame', (0.0, -0.04, 1.34), ['A01'])
hull_outline = [
    (-0.82, -1.44), (0.82, -1.44), (1.46, -0.84), (1.52, 0.72),
    (0.98, 1.38), (-0.98, 1.38), (-1.52, 0.72), (-1.46, -0.84),
]
d = detail(p, 'layered upper hull tub', family='A03')
cavity(d, hull_outline, 0.54, (0.0, 0.0, -0.05), 'armor', outer_top=0.83, inner=0.56, circular=0.68)
# Lower dark sponson skirt closing side daylight gaps between C01, E01 and C03
cavity(d, [(x * 1.03, y * 1.01) for x, y in hull_outline], 0.22, (0.0, 0.0, -0.36), 'dark', outer_top=0.98, inner=0.62)
d = detail(p, 'upper hull chamfered deck trim', (0.0, 0.02, 0.23), 'A04')
cavity(d, [(x * 0.87, y * 0.87) for x, y in hull_outline], 0.09, (0.0, 0.0, 0.0), 'steel', outer_top=0.92, inner=0.66, circular=0.70)
d = detail(p, 'turret seating flange', (0.0, 0.10, 0.29), 'A08')
ring(d, 0.88, 0.70, 0.08, (0.0, 0.0, 0.0), 'dark', 'Z', 44)
ring(d, 0.91, 0.77, 0.04, (0.0, 0.0, 0.05), 'steel', 'Z', 44)

# Signature SC2 lateral shoulder winglets overhanging the middle pods (tank-front-quarter & tank-top):
for s in (-1, 1):
    w_base = [(1.14, -0.48), (1.96, -0.32), (2.10, -0.18), (2.08, 0.24), (1.94, 0.38), (1.14, 0.52)]
    w_red = [(1.26, -0.43), (1.95, -0.29), (2.11, -0.16), (2.09, 0.22), (1.93, 0.35), (1.26, 0.47)]
    w_grey = [(1.24, -0.30), (1.88, -0.18), (1.96, -0.09), (1.95, 0.14), (1.86, 0.23), (1.24, 0.33)]
    pts = lambda poly: [(s * x, y) for x, y in (poly if s > 0 else list(reversed(poly)))]
    d = detail(p, 'hull lateral shoulder winglet', (0.0, 0.08, -0.04), 'A03')
    plan(d, pts(w_base), 0.18, slot='armor', inset=0.89, bevel=0.014)
    d = detail(p, 'shoulder winglet red U-trim', (0.0, 0.08, 0.042), 'A03')
    plan(d, pts(w_red), 0.050, slot='accent', inset=0.93, bevel=0.006)
    d = detail(p, 'shoulder winglet recessed louver plate', (0.0, 0.08, 0.064), 'A04')
    plan(d, pts(w_grey), 0.036, slot='steel', inset=0.95, bevel=0.005)
    for ry in (-0.08, 0.03, 0.14):
        box(d, (0.36, 0.034, 0.020), (s * 1.56, ry, 0.016), 'dark', 0.002)
    d = detail(p, 'hull upper shoulder cheek rail', (s * 1.12, 0.06, 0.15), 'A04')
    shell(d, (0.40, 1.94, 0.14), slot='steel', inset=0.87)

# ==============================================================================
# 3. B01-B04 & E01-E02: SIX CATERPILLAR TRACK PODS (LOW-PROFILE FLUSH BELTS)
# ==============================================================================
def populate_track_belt(p, circles, count, shoe_width):
    samples, pitch = closed_belt_samples(circles, count)
    for j, (yy, zz, angle) in enumerate(samples):
        d = detail(p, f'tread shoe {j + 1:02d}', (0.0, yy, zz), 'C02')
        d.rotation_euler.x = angle
        box(d, (shoe_width, pitch * 0.96, 0.044), (0.0, 0.0, -0.008), slot='dark', bevel=0.007)
        box(d, (shoe_width * 0.78, pitch * 0.72, 0.012), (0.0, 0.0, 0.016), 'armor', 0.003)
        for edge in (-1, 1):
            box(d, (0.09, pitch * 0.92, 0.014), (edge * (shoe_width * 0.43), 0.0, 0.015), 'steel', 0.003)
        d = detail(p, f'tread hinge pin {j + 1:02d}', (0.0, yy, zz), 'C03')
        d.rotation_euler.x = angle
        cylinder(d, 0.016, shoe_width * 1.02, (0.0, pitch * 0.47, -0.008), 'steel', 'X', 8)


ctx_helpers = dict(
    parts=parts, details=details, obj=obj, empty=empty, group=group, detail=detail,
    geometry=geometry, box=box, plan=plan, shell=shell, side=side, cylinder=cylinder,
    ring=ring, fastener=fastener, hose=hose,
)

# B01: Front Left Track (y in [-2.96, -0.64], z_min ~ +0.004)
b01 = group('B01', '좌전방 궤도', 'Front left track', (-0.98, -1.80, 0.54), ['A01'], 'B02')
front_circles = [(-0.88, 0.03, 0.244), (0.66, 0.20, 0.266), (0.40, -0.266, 0.240), (-0.52, -0.266, 0.240)]
populate_track_belt(b01, front_circles, 38, 0.78)
build_running_gear(ctx_helpers, b01, 'front')
mirror_group_x('B01', 'B02', '우전방 궤도', 'Front right track', ['A01'])

# B03: Rear Left Track (y in [+0.76, +2.70], z_min ~ +0.004)
b03 = group('B03', '좌후방 궤도', 'Rear left track', (-0.92, 1.72, 0.54), ['A01'], 'B04')
rear_circles = [(-0.68, 0.18, 0.256), (0.70, 0.02, 0.236), (0.44, -0.266, 0.240), (-0.40, -0.266, 0.240)]
populate_track_belt(b03, rear_circles, 38, 0.76)
build_running_gear(ctx_helpers, b03, 'rear')
mirror_group_x('B03', 'B04', '우후방 궤도', 'Rear right track', ['A01'])

# E01: Middle Left Track & Deep Rounded-Hexagonal Sponson Pod (x_min ~ -2.17, z_min ~ +0.004)
e01 = group('E01', '좌중앙 궤도·지지 모듈', 'Middle left track', (-1.78, 0.13, 0.54), ['A01'], 'E02')
mid_circles = [(-0.78, 0.04, 0.238), (0.78, 0.04, 0.238), (0.54, -0.270, 0.234), (-0.54, -0.270, 0.234)]
populate_track_belt(e01, mid_circles, 40, 0.66)
build_running_gear(ctx_helpers, e01, 'middle')
build_middle_pod_armor_and_stowed_leg(ctx_helpers, e01)
mirror_group_x('E01', 'E02', '우중앙 궤도·지지 모듈', 'Middle right track', ['A01'])

# ==============================================================================
# 4. C01-C04: COHESIVE LOW-SLUNG FRONT & REAR TRACK FENDERS & PIVOT DRUMS
# ==============================================================================
c01 = group('C01', '좌전방 궤도 장갑', 'Front left track armor', (-0.98, -1.80, 0.54), ['B01'], 'C02')
f_slope = math.atan2(0.46, 1.30)
f_canopy_side = [(-0.98, 0.26), (-0.80, 0.56), (0.54, 1.03), (0.96, 1.01), (1.00, 0.62), (0.64, 0.58), (-0.76, 0.22)]
d = detail(c01, 'sloped front fender canopy', family='B01')
side(d, f_canopy_side, 0.96, (0.0, 0.0, 0.0), 'steel', bevel=0.018)
for sx in (-0.45, 0.45):
    side(d, [(-0.94, 0.16), (-0.78, 0.50), (0.56, 0.96), (0.94, 0.92), (0.92, 0.46), (-0.72, 0.08)], 0.09, (sx, 0.0, 0.0), 'armor', bevel=0.010)
d = detail(c01, 'front fender dark seam', (0.0, -0.06, 0.840), 'B03')
shell(d, (0.78, 1.28, 0.05), slot='dark', inset=0.94, rotation=(f_slope, 0.0, 0.0))
d = detail(c01, 'front fender red armor deck', (0.0, -0.06, 0.868), 'B03')
plan(d, [(-0.32, -0.58), (0.32, -0.58), (0.36, 0.55), (-0.36, 0.55)], 0.048, slot='accent', inset=0.92, bevel=0.008, rotation=(f_slope, 0.0, 0.0))
d = detail(c01, 'front fender upper vent teeth', (0.0, 0.38, 1.036), 'B07')
box(d, (0.38, 0.16, 0.036), slot='dark', rotation=(f_slope, 0.0, 0.0))
for vx in (-0.11, 0.0, 0.11):
    box(d, (0.048, 0.13, 0.042), (vx, 0.0, 0.006), 'steel', 0.004, rotation=(f_slope, 0.0, 0.0))
d = detail(c01, 'front fender forward silver lip', (0.0, -0.84, 0.40), 'B04')
shell(d, (0.88, 0.26, 0.11), slot='steel', inset=0.88, rotation=(math.radians(-32), 0.0, 0.0))
box(d, (0.46, 0.11, 0.045), (0.0, -0.02, 0.045), 'armor', 0.005, rotation=(math.radians(-32), 0.0, 0.0))

f_cheek = [(-0.88, -0.36), (-0.98, 0.14), (-0.64, 0.48), (0.58, 0.92), (0.94, 0.58), (0.88, -0.36)]
d = detail(c01, 'front outer track cheek', (-0.435, 0.0, 0.0), 'B02')
side(d, f_cheek, 0.11, slot='steel', bevel=0.014)
d = detail(c01, 'front inner track bay frame', (0.425, 0.0, 0.0), 'B07')
side(d, [(y * 0.93, z * 0.93) for y, z in f_cheek], 0.08, slot='dark', bevel=0.008)
d = detail(c01, 'front cheek louver recess', (-0.478, -0.26, 0.02), 'B06')
side(d, [(-0.46, -0.26), (0.16, -0.26), (0.22, 0.20), (-0.30, 0.10)], 0.036, slot='dark', bevel=0.006)
for j in range(5):
    d = detail(c01, 'front cheek cooling louver', (-0.492, -0.15, -0.18 + j * 0.066), 'B07')
    box(d, (0.024, 0.36, 0.026), slot='armor', bevel=0.003)

hex_joint = [(-0.30, -0.28), (0.0, -0.42), (0.30, -0.28), (0.32, 0.30), (0.0, 0.44), (-0.32, 0.30)]
d = detail(c01, 'front hexagonal pivot housing', (-0.465, 0.48, 0.24), 'D03')
side(d, hex_joint, 0.13, slot='steel', bevel=0.014)
side(d, [(y * 0.78, z * 0.78) for y, z in hex_joint], 0.16, slot='dark', bevel=0.009)
side(d, [(y * 0.62, z * 0.64) for y, z in hex_joint], 0.18, slot='armor', bevel=0.009)
for zz in (-0.12, 0.12):
    box(d, (0.19, 0.15, 0.044), (-0.01, 0.0, zz), 'dark', 0.003)
d = detail(c01, 'front fender service stencil', (0.16, -0.28, 0.868 - 0.22 * math.tan(f_slope) + 0.027), 'H06')
for j, width in enumerate((0.09, 0.065, 0.08)):
    box(d, (width, 0.008, 0.002), (0, j * 0.025, j * 0.025 * math.tan(f_slope)), 'marking', 0.0003, rotation=(f_slope, 0, 0))
mirror_group_x('C01', 'C02', '우전방 궤도 장갑', 'Front right track armor', ['B02'])

c03 = group('C03', '좌후방 궤도 장갑', 'Rear left track armor', (-0.92, 1.72, 0.54), ['B03'], 'C04')
r_canopy = [(-0.98, 0.48), (-0.90, 0.80), (0.18, 0.80), (0.94, 0.32), (0.88, 0.16), (0.14, 0.54), (-0.88, 0.34)]
d = detail(c03, 'rear overhanging fender canopy', family='B01')
side(d, r_canopy, 0.96, (0.0, 0.0, 0.0), 'steel', bevel=0.018)
for sx in (-0.45, 0.45):
    side(d, [(-0.94, 0.26), (-0.88, 0.74), (0.18, 0.74), (0.90, 0.24), (0.84, 0.06), (0.14, 0.42), (-0.84, 0.18)], 0.09, (sx, 0.0, 0.0), 'armor', bevel=0.010)
r_slope = 0.0
d = detail(c03, 'rear fender dark seam', family='B03')
side(d, [(-0.14, 0.822), (0.18, 0.822), (0.80, 0.430), (0.80, 0.416), (0.18, 0.808), (-0.14, 0.808)], 0.72, slot='dark', bevel=0.003)
d = detail(c03, 'rear fender red armor deck', family='B03')
side(d, [(-0.14, 0.838), (0.18, 0.838), (0.80, 0.446), (0.80, 0.430), (0.18, 0.822), (-0.14, 0.822)], 0.64, slot='accent', bevel=0.003)
d = detail(c03, 'rear fender upper vent teeth', (0.0, -0.06, 0.854), 'B07')
box(d, (0.36, 0.14, 0.032), slot='dark', rotation=(r_slope, 0.0, 0.0))
for vx in (-0.10, 0.0, 0.10):
    box(d, (0.045, 0.11, 0.038), (vx, 0.0, 0.005), 'steel', 0.003, rotation=(r_slope, 0.0, 0.0))

r_cheek = [(-0.88, -0.36), (-0.90, 0.46), (0.16, 0.58), (0.86, 0.16), (0.80, -0.36)]
d = detail(c03, 'rear outer track cheek', (-0.425, 0.0, 0.0), 'B02')
side(d, r_cheek, 0.11, slot='steel', bevel=0.014)
d = detail(c03, 'rear inner track bay frame', (0.415, 0.0, 0.0), 'B07')
side(d, [(y * 0.93, z * 0.93) for y, z in r_cheek], 0.08, slot='dark', bevel=0.008)
d = detail(c03, 'rear cheek armored inset', (-0.468, 0.24, -0.02), 'B06')
side(d, [(-0.26, -0.26), (0.40, -0.26), (0.46, 0.12), (-0.18, 0.30)], 0.038, slot='armor', bevel=0.008)
for j in range(4):
    d = detail(c03, 'rear cheek vent slot', (-0.490, 0.22, -0.18 + j * 0.062), 'B07')
    box(d, (0.024, 0.17, 0.024), slot='dark', bevel=0.002)

d = detail(c03, 'rear hexagonal pivot housing', (-0.455, -0.44, 0.14), 'D03')
side(d, hex_joint, 0.13, slot='steel', bevel=0.014)
side(d, [(y * 0.78, z * 0.78) for y, z in hex_joint], 0.16, slot='dark', bevel=0.009)
side(d, [(y * 0.62, z * 0.64) for y, z in hex_joint], 0.18, slot='armor', bevel=0.009)
for zz in (-0.11, 0.11):
    box(d, (0.19, 0.15, 0.044), (-0.01, 0.0, zz), 'dark', 0.003)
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
# 7. D01, D02, F02: PEAKED CAST TURRET, ASYMMETRIC GLACIS BROW & HEX SHOULDERS
# ==============================================================================
p = group('D01', '포탑 회전 베이스', 'Turret bearing', (0.0, 0.08, 1.66), ['A02'])
d = detail(p, 'low recessed azimuth bearing', family='E01')
ring(d, 0.78, 0.62, 0.16, slot='dark', axis='Z', n=44)
d = detail(p, 'exposed bearing rim', (0.0, 0.0, 0.075), 'E02')
ring(d, 0.81, 0.68, 0.045, slot='steel', axis='Z', n=44)

p = group('D02', '포탑 본체', 'Turret housing', (0.0, 0.12, 2.02), ['D01'])
turret_core_outline = [
    (-0.56, -0.58), (0.56, -0.58), (0.76, -0.12), (0.72, 0.68),
    (0.34, 0.90), (-0.34, 0.90), (-0.72, 0.68), (-0.76, -0.12),
]
d = detail(p, 'central turret hollow collar', family='E03')
cavity(d, turret_core_outline, 0.40, (0.0, 0.0, -0.06), 'dark', outer_top=0.90, inner=0.62)

# Peaked cast central cupola spine & sharp rear V-fin (tank-top, siege-top, tank-rear)
d = detail(p, 'central spine raised cowl', (0.0, 0.22, 0.24), 'E07')
crown_panel(
    geometry, d,
    [(-0.34, -0.50), (0.34, -0.50), (0.38, 0.18), (0.28, 0.56), (0.10, 0.84), (-0.10, 0.84), (-0.28, 0.56), (-0.38, 0.18)],
    0.30, lower_taper=1.04, top_scale=0.72, top_shift=(0.0, -0.04), roof_slope=(0.0, -0.06),
)
d = detail(p, 'central rear pointed V-fin', (0.0, 0.86, 0.20), 'E08')
plan(d, [(-0.15, -0.24), (0.15, -0.24), (0.09, 0.22), (0.0, 0.36), (-0.09, 0.22)], 0.28, slot='steel', inset=0.72, bevel=0.010)
box(d, (0.036, 0.42, 0.29), (0.0, 0.05, -0.01), 'dark', 0.004)
d = detail(p, 'hatch fixed coaming', (0.0, 0.16, 0.36), 'I02')
for sx in (-0.24, 0.24):
    box(d, (0.052, 0.52, 0.045), (sx, 0.0, 0.0), 'dark')
for sy in (-0.24, 0.24):
    box(d, (0.52, 0.052, 0.045), (0.0, sy, 0.0), 'dark')

# Left & Right Hexagonal-Waisted Cast Turret Shoulder/Bustle Pods (slide outward in Siege Mode)
for s in (-1, 1):
    d = detail(p, 'turret trunnion neck drum', (s * 0.56, -0.32, 0.02), 'E03')
    cylinder(d, 0.20, 0.26, slot='dark', axis='X', n=28)
    shell(d, (0.24, 0.34, 0.34), (0.0, 0.18, 0.0), 'armor', inset=0.88)

    sh_front = [(0.34, -0.40), (0.68, -0.36), (1.04, -0.02), (1.04, 0.15), (0.34, 0.15)]
    pts_sf = [(s * x, y) for x, y in (sh_front if s > 0 else list(reversed(sh_front)))]
    d = detail(p, 'turret forward shoulder block', (0.0, 0.0, 0.07), 'E04')
    crown_panel(geometry, d, pts_sf, 0.46, lower_taper=0.84, top_scale=0.80, top_shift=(-s * 0.03, 0.01), roof_slope=(-s * 0.14, 0.08))
    red_trim = [(0.52, -0.33), (0.65, -0.32), (0.97, 0.0), (0.97, 0.12), (0.85, 0.12), (0.85, 0.02)]
    pts_rt = [(s * x, y) for x, y in (red_trim if s > 0 else list(reversed(red_trim)))]
    d = detail(p, 'turret shoulder diagonal red trim', (0.0, 0.0, 0.268), 'E05')
    plan(d, pts_rt, 0.050, slot='accent', inset=0.90, bevel=0.006, rotation=(0.0, s * math.radians(8), 0.0))

    y_band = [(0.36, -0.23), (0.90, -0.23), (1.03, -0.06), (1.03, 0.10), (0.89, 0.24), (0.36, 0.24)]
    d = detail(p, 'turret vertical yellow shoulder band', (0.0, 0.18, 0.07), 'E05')
    pts_yb_xz = [(s * x, z) for x, z in (y_band if s > 0 else list(reversed(y_band)))]
    nb = len(pts_yb_xz)
    for dy_half, slot_name, sc in [(0.048, 'dark', 0.99), (0.034, 'warning', 1.008)]:
        v_yb = [(x * sc, -dy_half, z * sc) for x, z in pts_yb_xz] + [(x * sc, dy_half, z * sc) for x, z in pts_yb_xz]
        f_yb = [tuple(reversed(range(nb))), tuple(range(nb, 2 * nb))] + [(i, (i + 1) % nb, (i + 1) % nb + nb, i + nb) for i in range(nb)]
        geometry(d, v_yb, f_yb, slot_name, 0.005)

    sh_rear = [(0.28, 0.22), (1.04, 0.22), (1.04, 0.78), (0.82, 0.96), (0.28, 0.96)]
    pts_sr = [(s * x, y) for x, y in (sh_rear if s > 0 else list(reversed(sh_rear)))]
    d = detail(p, 'turret rear bustle housing', (0.0, 0.0, 0.07), 'E08')
    crown_panel(geometry, d, pts_sr, 0.46, lower_taper=0.84, top_scale=0.80, top_shift=(-s * 0.04, -0.02), roof_slope=(-s * 0.14, -0.09))
    d = detail(p, 'turret rear bustle top cap', (s * 0.60, 0.58, 0.285), 'E08')
    cap_poly = [(-0.22, -0.25), (0.22, -0.25), (0.24, 0.14), (0.10, 0.25), (-0.22, 0.25)]
    pts_cp = [(s * x, y) for x, y in (cap_poly if s > 0 else list(reversed(cap_poly)))]
    crown_panel(geometry, d, pts_cp, 0.032, slot='armor', top_scale=0.88, roof_slope=(-s * 0.13, -0.08))
    d = detail(p, 'turret bustle side red panel', (s * 0.995, 0.54, 0.07), 'E05')
    box(d, (0.055, 0.48, 0.23), slot='dark', bevel=0.005)
    box(d, (0.060, 0.43, 0.185), (s * 0.008, 0.0, 0.0), 'accent', 0.007)
    d = detail(p, 'turret bustle rear red panel', (s * 0.56, 0.925, 0.07), 'E05')
    box(d, (0.50, 0.055, 0.23), slot='dark', bevel=0.005)
    box(d, (0.44, 0.060, 0.185), (0.0, 0.008, 0.0), 'accent', 0.007)

# Appended D02 details (after existing 18 IDs so D02_001..D02_018 stay 1:1 compatible):
d = detail(p, 'central turret diagonal glacis plate', (0.0, 0.16, 0.225), 'E07')
asym_apron = [(-0.50, -0.44), (0.48, -0.44), (0.58, 0.04), (0.34, 0.56), (-0.46, 0.48), (-0.54, -0.06)]
crown_panel(geometry, d, asym_apron, 0.18, slot='armor', lower_taper=1.05, top_scale=0.82, top_shift=(-0.03, 0.02), roof_slope=(-0.08, -0.05))
diag_seam = [(0.04, -0.34), (0.46, -0.30), (0.54, 0.10), (0.22, 0.46), (-0.10, 0.34)]
crown_panel(geometry, d, diag_seam, 0.12, loc=(0.04, 0.02, 0.075), slot='steel', top_scale=0.86, roof_slope=(-0.14, -0.06))
for s in (-1, 1):
    d = detail(p, 'turret bustle upper red collar', (s * 0.42, 0.84, 0.23), 'E05')
    box(d, (0.22, 0.06, 0.045), slot='accent', bevel=0.005, rotation=(0.0, s * math.radians(10), s * math.radians(-14)))

# F02: Dorsal Service Hatch on Central Peak with Red Badge & Correctly Oriented '54' Stencil
f02 = group('F02', '포탑 상부 서비스 커버', 'Turret service cover', (0.0, 0.52, 2.40), ['D02'])
d = detail(f02, 'commander hatch outer lid', (0.0, -0.24, 0.01), 'I02')
shell(d, (0.44, 0.52, 0.058), slot='steel', inset=0.86)
d = detail(f02, 'hatch inside liner', (0.0, -0.24, -0.022), 'I02')
shell(d, (0.38, 0.44, 0.022), slot='dark', inset=0.94)
d = detail(f02, 'hatch red identification plate', (0.0, -0.22, 0.038), 'E07')
shell(d, (0.28, 0.38, 0.028), slot='accent', inset=0.90, bevel=0.005)
d = detail(f02, 'unit numeral 54 stencil', (0.0, -0.15, 0.054), 'E07')
for bx, by, bw, bl in [
    (0.062, -0.044, 0.072, 0.017), (0.089, -0.022, 0.017, 0.045), (0.062, 0.0, 0.072, 0.017),
    (0.035, 0.022, 0.017, 0.045), (0.062, 0.044, 0.072, 0.017),
    (-0.034, -0.022, 0.017, 0.050), (-0.062, 0.002, 0.074, 0.017), (-0.082, 0.0, 0.017, 0.098),
]:
    box(d, (bw, bl, 0.008), (bx, by, 0.0), 'marking', 0.001)
for sx in (-0.15, 0.15):
    d = detail(f02, 'hatch hinge barrel', (sx, 0.0, 0.0), 'H05')
    cylinder(d, 0.028, 0.10, slot='dark', axis='X', n=14)

# ==============================================================================
# 8. D03, D04, D05: LAYERED SPLIT-JAW CANNON + INTERLOCKING BREECH BRIDGE (P0!)
# ==============================================================================
d03 = group('D03', '포신 요동축', 'Gun cradle', (0.0, -0.52, 2.08), ['D02'])
d = detail(d03, 'compact elevation trunnion hub', family='F01')
shell(d, (0.98, 0.58, 0.38), (0.0, 0.06, -0.02), 'dark', inset=0.88)
cylinder(d, 0.175, 1.10, (0.0, 0.04, 0.0), 'steel', 'X', 32)

d = detail(d03, 'sculpted mantlet forehead hood', (0.0, -0.14, 0.0), 'F06')
side(d, [(-0.78, 0.09), (-0.54, 0.335), (-0.54, 0.275), (-0.74, 0.03)], 0.80, slot='steel', bevel=0.008)
for label, ys in [
    ('mantlet forward crown panel', [-0.54, -0.40, -0.23]),
    ('mantlet center crown panel', [-0.224, -0.10, 0.03]),
    ('mantlet aft crown panel', [0.036, 0.16, 0.28]),
]:
    d = detail(d03, label, (0.0, -0.14, 0.0), 'F06')
    mantlet_roof(geometry, d, ys)
for sx in (-0.12, 0.0, 0.12):
    d = detail(d03, 'mantlet recessed crest port', (sx, -0.65, 0.350), 'F06')
    box(d, (0.038, 0.082, 0.008), slot='dark', bevel=0.003, rotation=(math.radians(14), 0, 0))
m_rot = (math.radians(45), 0.0, 0.0)
for s in (-1, 1):
    d = detail(d03, 'mantlet recessed side cheek', (s * 0.475, -0.14, 0.0), 'F06')
    side(d, [(-0.70, 0.03), (-0.52, 0.24), (0.18, 0.37), (0.24, -0.16), (-0.36, -0.18), (-0.70, -0.10)], 0.075, slot='dark', bevel=0.008)
    d = detail(d03, 'mantlet curved side skirt', (s * 0.515, -0.14, 0.0), 'F06')
    side(d, [(-0.48, 0.30), (-0.20, 0.34), (0.18, 0.37), (0.26, 0.32), (0.22, 0.08), (-0.34, 0.06), (-0.50, 0.14)], 0.055, slot='steel', bevel=0.008, rotation=(0.0, 0.0, -s * math.radians(6)))
d = detail(d03, 'mantlet yellow chevron frame', (0.0, -0.808, 0.236), 'F07')
plan(d, [(-0.34, -0.17), (0.34, -0.17), (0.41, 0.16), (-0.41, 0.16)], 0.036, slot='warning', inset=0.92, bevel=0.005, rotation=m_rot)
d = detail(d03, 'mantlet crimson trapezoid plate', (0.0, -0.828, 0.245), 'F07')
plan(d, [(-0.29, -0.13), (0.29, -0.13), (0.35, 0.13), (-0.35, 0.13)], 0.034, slot='accent', inset=0.91, bevel=0.005, rotation=m_rot)
d = detail(d03, 'mantlet center warning triangle', (0.0, -0.849, 0.255), 'F07')
plan(d, [(-0.08, 0.04), (0.08, 0.04), (0.0, -0.05)], 0.018, slot='warning', inset=0.92, bevel=0.002, rotation=m_rot)

# Appended D03 details (aft crimson trim bar, forward keystone tongue, and solid lower recoil saddle):
d = detail(d03, 'mantlet aft crimson collar trim', (0.0, 0.08, 0.322), 'F07')
plan(d, [(-0.24, -0.04), (0.24, -0.04), (0.28, 0.05), (-0.28, 0.05)], 0.036, slot='accent', inset=0.92, bevel=0.005, rotation=(math.radians(-8), 0.0, 0.0))
d = detail(d03, 'mantlet forward keystone nose', (0.0, -0.94, 0.08), 'F06')
shell(d, (0.28, 0.24, 0.16), slot='steel', inset=0.84, bevel=0.010)
box(d, (0.20, 0.16, 0.045), (0.0, -0.03, 0.075), 'armor', 0.005)
d = detail(d03, 'cradle lower recoil saddle', (0.0, -0.34, -0.14), 'F01')
shell(d, (0.68, 0.92, 0.18), slot='dark', inset=0.88, bevel=0.010)
for ry in (-0.30, -0.10, 0.10, 0.28):
    box(d, (0.56, 0.06, 0.08), (0.0, ry, 0.06), 'armor', 0.004)

# D04: Left Split Shock-Jaw + Nested Extension + Interlocking Breech Bridge + Red Wing Pod + 90mm Muzzle
d04 = group('D04', '좌측 포신', 'Left cannon shell', (-0.22, -1.42, 2.08), ['D03'], 'D05')

# 1) Thick Cast C-Section Main Shroud Half (D04_001 preserved, inner seam at x=.216, roof at z_world=2.26)
d = detail(d04, 'split shock-cannon main shroud half', (0.0, 0.0, 0.02), 'F04')
d['mechanismRole'] = 'split-channel'
section = [
    (-0.235, -0.12), (-0.18, -0.165), (0.216, -0.165), (0.216, -0.112),
    (-0.130, -0.112), (-0.130, 0.112), (0.216, 0.112), (0.216, 0.160),
    (-0.175, 0.160), (-0.235, 0.115),
]
n = len(section)
verts = [(x, y, z) for y in (-1.14, 0.56) for x, z in section]
faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
geometry(d, verts, faces, 'steel', 0.004)

nose_half = [(-0.08, -1.18), (0.216, -1.18), (0.216, -0.48), (0.08, -0.34), (-0.08, -0.48)]
d = detail(d04, 'split central hexagonal nose cap', (0.0, 0.0, 0.183), 'F06')
d['mechanismRole'] = 'nested-extension'
upper = [(0.216 + (x - 0.216) * 0.94, y) for x, y in nose_half]
loft_z(d, nose_half, upper, -0.017, 0.017, slot='steel', bevel=0.002)


def nose_face(p_obj, outline, y, thickness, slot):
    m_n = len(outline)
    v_nf = [(x, yy, z) for yy in (y - thickness / 2, y + thickness / 2) for x, z in outline]
    f_nf = [tuple(reversed(range(m_n))), tuple(range(m_n, 2 * m_n))]
    f_nf += [(i, (i + 1) % m_n, (i + 1) % m_n + m_n, i + m_n) for i in range(m_n)]
    return geometry(p_obj, v_nf, f_nf, slot, 0.002)


d = detail(d04, 'unified central nose half face', family='F06')
d['mechanismRole'] = 'nested-extension'
nose_face(d, [(0.216, -0.145), (-0.035, -0.145), (-0.085, -0.095), (-0.085, 0.095), (-0.035, 0.145), (0.216, 0.145)], -1.17, 0.038, 'steel')
nose_face(d, [(0.216, -0.105), (-0.010, -0.105), (-0.040, -0.077), (-0.040, 0.077), (-0.010, 0.105), (0.216, 0.105)], -1.192, 0.012, 'dark')
nose_face(d, [(0.216, -0.080), (0.010, -0.080), (-0.012, -0.060), (-0.012, 0.060), (0.010, 0.080), (0.216, 0.080)], -1.200, 0.008, 'armor')

# 2) Nested Telescopic Shock-Jaw Rail (stored inside split-channel C-cavity: bb.containsBox(rb)!)
d = detail(d04, 'nested telescopic shock jaw rail', (-0.010, -0.26, 0.015), 'F10')
d['mechanismRole'] = 'nested-extension'
box(d, (0.22, 1.24, 0.175), slot='armor', bevel=0.006)
for r_i in (-0.048, 0.048):
    for c_i in range(5):
        box(d, (0.010, 0.052, 0.036), (0.115, -0.52 + c_i * 0.105, r_i), 'dark', 0.001)
box(d, (0.010, 0.94, 0.016), (0.118, 0.0, 0.0), 'light', 0.001)

d = detail(d04, 'nested nose coupling', family='F10')
d['mechanismRole'] = 'nested-extension'
box(d, (0.20, 0.32, 0.175), (-0.02, -1.015, 0.015), 'armor', 0.004)
box(d, (0.22, 0.030, 0.095), (0.04, -1.171, 0.14), 'steel', 0.002)

for yy in (-0.54, 0.28):
    d = detail(d04, 'internal split jaw guide pad', (-0.125, yy, 0.02), 'F10')
    box(d, (0.006, 0.12, 0.16), slot='dark', bevel=0.001)

# 3) Chunky Layered Red Outer Wing Saddle Pod & Hexagonal-Beveled 90mm Side Barrel (D04_008..D04_015)
d = detail(d04, 'outer cannon wing dark mount', (-0.25, -0.02, 0.005), 'F08')
shell(d, (0.26, 0.96, 0.32), slot='dark', inset=0.90, bevel=0.010)
d = detail(d04, 'outer crimson wing armor pod', (-0.295, -0.10, 0.015), 'F08')
shell(d, (0.26, 0.80, 0.33), slot='accent', inset=0.86, bevel=0.014)
d = detail(d04, 'upper crimson wing shoulder tab', (-0.19, 0.08, 0.18), 'F08')
plan(d, [(-0.22, -0.38), (0.06, -0.34), (0.06, 0.34), (-0.22, 0.34)], 0.058, slot='accent', inset=0.89, bevel=0.008)
d = detail(d04, 'wing rear charcoal band', (-0.30, 0.16, 0.015), 'F08')
box(d, (0.268, 0.068, 0.335), slot='dark', bevel=0.003)
d = detail(d04, 'wing yellow tactical triangle', (-0.425, -0.16, 0.13), 'H06')
box(d, (0.018, 0.044, 0.038), slot='warning', bevel=0.002)

d = detail(d04, '90mm outer barrel jacket', (-0.265, -0.82, 0.005), 'F04')
shell(d, (0.25, 0.70, 0.23), slot='dark', inset=0.90, bevel=0.012)
d = detail(d04, '90mm beveled muzzle collar', (-0.265, -1.115, 0.005), 'F04')
shell(d, (0.265, 0.14, 0.225), slot='steel', inset=0.84, bevel=0.012)
d = detail(d04, '90mm rectangular dark bore', (-0.265, -1.165, 0.005), 'F05')
box(d, (0.165, 0.050, 0.125), slot='dark', bevel=0.003)

# 4) Appended D04 details (after D04_015) — Thick Layered Outer Prong Cheek, Dorsal Horn & Interlocking Breech Core!
# Flush inside/along outer shroud in Tank Mode; telescopes forward (-0.64) and rises (+0.045) in Siege Mode
d = detail(d04, 'nested outer shock jaw armor cheek', (-0.150, -0.39, 0.0), 'F10')
d['mechanismRole'] = 'nested-extension'
d['hornRise'] = 1
jaw_profile = [(-0.74, -0.14), (-0.72, 0.14), (-0.38, 0.15), (0.34, 0.13), (0.38, -0.14)]
side(d, jaw_profile, 0.16, slot='steel', bevel=0.010)
box(d, (0.17, 0.82, 0.072), (-0.006, -0.20, -0.01), 'dark', 0.004)
# Sculpted upper-outer beveled muzzle horn blade (flush <=0.176 with roof in Tank Mode; telescopes forward & rises into tall twin Siege horns!)
horn_profile = [(-0.74, 0.04), (-0.72, 0.176), (-0.54, 0.176), (-0.34, 0.11), (-0.26, 0.04)]
side(d, horn_profile, 0.085, (-0.025, 0.0, 0.0), 'steel', bevel=0.007)
for sx_slit in (0.04, 0.08):
    box(d, (0.022, 0.06, 0.072), (sx_slit, -0.24, -0.125), 'accent', 0.002)

# Interlocking inboard breech bridge (100% stowed inside D04's C-channel x in [-0.122, +0.214] in Tank Mode;
# counter-slides +0.219 in Siege Mode so L/R halves meet at x = +-0.007 while overlapping the outer prongs with zero gap!)
d = detail(d04, 'split jaw inboard breech bridge', (0.046, -0.28, -0.020), 'F09')
d['mechanismRole'] = 'breech-bridge'
box(d, (0.336, 1.56, 0.12), slot='dark', bevel=0.006)
box(d, (0.310, 1.48, 0.052), (0.004, 0.0, 0.068), 'armor', 0.005)
for ry in (-0.64, -0.44, -0.24, -0.04, 0.16, 0.36, 0.56):
    box(d, (0.326, 0.070, 0.165), (0.0, ry, 0.028), 'steel', 0.005)
    box(d, (0.285, 0.038, 0.185), (-0.010, ry, 0.038), 'dark', 0.003)
box(d, (0.010, 0.96, 0.016), (0.162, -0.06, 0.070), 'light', 0.001)

# Forward lower perforated shock-crossbar grille (stowed inside D04 in Tank Mode; slides inboard +0.219 & forward -0.42
# in Siege Mode, overlapping breech-bridge and forming the solid perforated shock-muzzle bridge across [-0.343, +0.343]!)
d = detail(d04, 'split jaw lower crossbar grille', (0.046, -0.88, -0.070), 'F09')
d['mechanismRole'] = 'crossbar-bridge'
box(d, (0.336, 0.42, 0.115), slot='steel', bevel=0.006)
box(d, (0.338, 0.34, 0.072), (0.0, -0.015, 0.0), 'dark', 0.003)
for gx in (-0.095, 0.0, 0.095):
    cylinder(d, 0.024, 0.43, (gx, -0.01, 0.0), 'armor', 'Y', 12)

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
print(f'V6 RATIOS: W/L={span.x/span.y:.4f} (ref {2.168242/2.833109:.4f}), H/L={span.z/span.y:.4f} (ref {1.274777/2.833109:.4f})')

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
previous_order = {p['id']: i for i, p in enumerate(previous['parts'])}
pending = sorted(parts, key=lambda p: previous_order.get(p['id'], len(parts)))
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
    assetVersion=7,
    compatibleAssetVersions=[1, 2, 3, 4, 5, 6],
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
    modelingStage='reference-aligned-exterior-reuse-v7',
    inspection=inspection,
)
(OUT / 'kit.json').write_text(json.dumps(kit, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('WORKSHOP V6:', len(parts), 'normal groups;', len(details), 'physical detail parts;', len(cache) + len(mirror_cache), 'shared geometries; REFERENCE-ALIGNED MASTER')
