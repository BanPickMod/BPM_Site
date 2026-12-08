"""Exterior-reuse siege rig. Authored interpretation, not extracted game animation.

All animated details keep their assembly owner. Tracks are sampled rigid TRS;
links, pistons and hoses solve between actual moving sockets at runtime.
"""
import math
import bpy
from mathutils import Vector, Matrix, Euler, Quaternion


def build_motion(ctx, encode):
    obj, detail, empty = (ctx[k] for k in ('obj', 'detail', 'empty'))
    box, cylinder, ring = (ctx[k] for k in ('box', 'cylinder', 'ring'))
    tracks = {}
    rig = dict(profile='split-v6', chains=[], actuators=[], telescopes=[], belts=[], tracks=tracks)
    original = {o.name: o.matrix_basis.copy() for o in bpy.context.scene.objects}
    smooth = lambda u, a, b: (lambda t: t * t * (3 - 2 * t))(max(0.0, min(1.0, (u - a) / (b - a))))
    lift = lambda u: 0.36 * smooth(u, 0.57, 0.76)

    def matrix(loc=(0, 0, 0), rot=(0, 0, 0)):
        return Matrix.LocRotScale(Vector(loc), Euler(rot).to_quaternion(), Vector((1, 1, 1)))

    def pivot(center, rot, shift=(0, 0, 0)):
        return Matrix.Translation(Vector(shift) + Vector(center)) @ matrix(rot=rot) @ Matrix.Translation(-Vector(center))

    def author(node, fn):
        base = original.get(node.name, node.matrix_basis.copy())
        frames = []
        # Exact contact/lift boundaries prevent interpolation from lifting early.
        times = sorted(
            {i / 40 for i in range(41)}
            | {0.02, 0.14, 0.18, 0.19, 0.22, 0.28, 0.29, 0.32, 0.38, 0.40, 0.42, 0.45, 0.49, 0.56, 0.57, 0.66, 0.68, 0.70, 0.76, 0.88, 0.95}
        )
        for u in times:
            m = fn(u) @ base
            if node.parent is None and node.name not in ('B01', 'B02', 'B03', 'B04', 'C01', 'C02', 'C03', 'C04'):
                m.translation.z += lift(u)
            frames.append(dict(at=u, **encode(tuple(m.translation), tuple(m.to_euler()))))
        # Drop redundant stationary samples; retain the boundary on each side.
        same = lambda a, b: all(a[k] == b[k] for k in ('position', 'quaternion', 'scale'))
        tracks[node.name] = [
            f for i, f in enumerate(frames)
            if i in (0, len(frames) - 1) or not (same(frames[i - 1], f) and same(f, frames[i + 1]))
        ]

    # 1. Corner pods & fenders: splay outward on ground (0.02..0.32), then pitch nose/tail-down (0.57..0.76)
    # so all 4 outer track pods remain planted on the ground (6-point artillery stance) while their inboard
    # trunnions rise +0.36 in lockstep with the jacked central hull!
    for i in range(1, 5):
        gid = f'B0{i}'
        cover = f'C0{i}'
        s = -1 if i % 2 else 1
        front = -1 if i < 3 else 1
        center = (s * 0.72, front * 1.10, 0.68)
        dy_splay = -0.24 if front < 0 else 0.35

        def corner(u, s=s, front=front, center=center, gid=gid, dy_splay=dy_splay):
            v = smooth(u, 0.02, 0.32)
            w = smooth(u, 0.57, 0.76)
            pitch = -front * math.radians(2.5 * v + 13.0 * w)
            yaw = -s * front * math.radians(37.0 * v)
            m = pivot(center, (pitch, 0.0, yaw), (s * 0.34 * v, dy_splay * v, 0.0))
            low = min(
                (m @ obj(gid).matrix_basis @ child.matrix_basis @ mesh.matrix_basis @ Vector(c)).z
                for child in obj(gid).children if child.name in shoe_nodes[gid]
                for mesh in child.children if mesh.type == 'MESH' for c in mesh.bound_box
            )
            m.translation.z += 0.004 - low
            return m

        shoe_nodes = {g: [d['node'] for d in ctx['details'] if d['group'] == g and d['label'].startswith('tread shoe ')] for g in (gid,)}
        author(obj(gid), corner)
        author(obj(cover), corner)

    # 2. Middle pods & heavy outrigger legs (E01, E02):
    # - Broad twin-claw spade feet swing out to |x| ~ 3.24 (W_siege / W_tank ~ 1.485) and lock flat on ground.
    # - Front & rear rounded C-bolsters retract beneath A02's shoulder winglet to frame the open outrigger bay.
    # - Center outrigger door hinges up/out as an armored upper-leg thigh shield over the heavy ribbed knee block.
    for gid, s in [('E01', -1), ('E02', 1)]:
        owner = obj(gid)
        entries = [d for d in ctx['details'] if d['group'] == gid]
        for d in entries:
            node = obj(d['node'])
            label = d['label']
            loc = node.location.copy()
            if label.startswith('stowed '):
                if 'ground ' in label or 'ankle' in label:
                    meshes = [m for m in node.children if m.type == 'MESH']
                    base = node.matrix_basis.copy()
                    owner_base = owner.matrix_basis.copy()
                    initial_low = min((owner_base @ base @ m.matrix_basis @ Vector(c)).z for m in meshes for c in m.bound_box)
                    toe_sign = math.copysign(1, loc.y) if 'fork toe' in label else 0.0

                    def foot(u, s=s, loc=loc, base=base, owner_base=owner_base, meshes=meshes, initial_low=initial_low, toe_sign=toe_sign):
                        v = smooth(u, 0.28, 0.57)
                        opening = smooth(u, 0.40, 0.57)
                        # Unfold X (+-74 deg -> 0 horizontal) BEFORE Z-yaw so unfolded toes lie strictly flat on ground!
                        unfold_x = pivot(loc, (-toe_sign * math.radians(74.0) * opening, 0.0, 0.0))
                        fan_z = pivot(loc, (0.0, 0.0, -s * toe_sign * math.radians(24.0) * opening))
                        turn = fan_z @ unfold_x
                        low = min((owner_base @ turn @ base @ m.matrix_basis @ Vector(c)).z for m in meshes for c in m.bound_box)
                        height = initial_low * (1.0 - v) + 0.008 * v + 0.15 * math.sin(math.pi * v)
                        turn.translation += Vector((s * 1.13 * v, 0.0, height - low - lift(u)))
                        return turn

                    author(node, foot)
                    continue
                elif 'shoulder' in label:
                    delta = Vector((s * 0.14, 0.0, 0.04))
                else:
                    # Heavy ribbed knee block, twin vertical dampers & curved manifolds deploy into the upper leg knee
                    delta = Vector((s * 0.72, 0.0, -0.14))
                author(
                    node,
                    lambda u, delta=delta: Matrix.Translation(
                        delta * smooth(u, 0.28, 0.57) + Vector((0.0, 0.0, 0.14 * math.sin(math.pi * smooth(u, 0.28, 0.57))))
                    ),
                )
            elif 'outrigger ' in label:
                # Hinge center door upward & outward to form the angled upper-thigh armor hood over the outrigger knee
                def door_hood(u, s=s):
                    t = smooth(u, 0.18, 0.42)
                    return pivot((s * 0.28, 0.0, 0.46), (0.0, -s * math.radians(46.0) * t, 0.0), (-s * 0.22 * t, 0.0, 0.10 * t))

                author(node, door_hood)
            elif 'bolster' in label or 'cheek bolt' in label or 'rub rail' in label:
                # Retract C-bolsters beneath A02's shoulder winglet (|x| ~ 1.77) to frame the open Siege bay cleanly
                end = -1 if 'front' in label else 1 if 'rear' in label else 0

                def bay_bolster(u, s=s, end=end):
                    t = smooth(u, 0.19, 0.40)
                    return pivot(
                        (s * 0.31, end * 0.34, 0.02),
                        (0.0, 0.0, s * end * math.radians(11.0) * t),
                        (-s * 0.38 * t, -end * 0.14 * t, 0.10 * t),
                    )

                author(node, bay_bolster)
            elif 'upper tread fender' in label:
                author(node, lambda u, s=s: Matrix.Translation(Vector((-s * 0.42, 0.0, 0.12)) * smooth(u, 0.18, 0.38)))
            else:
                # Middle track belt & running gear retract cleanly inside the hull bay
                author(node, lambda u, s=s: Matrix.Translation(Vector((-s * 0.82, 0.0, 0.40)) * smooth(u, 0.14, 0.32)))

    # 3. Turret cast shoulder/bustle pods slide outward, preserving the peaked central '54' dome.
    entries = [d for d in ctx['details'] if d['group'] == 'D02']
    side_labels = (
        'turret shoulder',
        'turret forward shoulder',
        'turret vertical yellow',
        'turret rear bustle',
        'turret bustle',
        'turret trunnion neck',
    )
    for d in entries:
        if not d['label'].startswith(side_labels):
            continue
        node = obj(d['node'])
        points = [node.matrix_basis @ m.matrix_basis @ Vector(v) for m in node.children if m.type == 'MESH' for v in m.bound_box]
        s = 1 if sum(v.x for v in points) > 0 else -1
        author(node, lambda u, s=s: Matrix.Translation(Vector((s * 0.22, 0.08, 0.0)) * smooth(u, 0.45, 0.66)))

    # 4. Layered Split Shock-Cannon + Interlocking Breech Bridge & Crossbar Grille (P0: zero empty center hole!)
    for gid, s in [('D04', -1), ('D05', 1)]:
        owner = obj(gid)
        author(
            owner,
            lambda u, s=s: pivot(
                (0.0, -0.48, 2.08),
                (-math.radians(28.0) * smooth(u, 0.68, 0.95), 0.0, 0.0),
                (s * 0.22 * smooth(u, 0.49, 0.70), -0.14 * smooth(u, 0.56, 0.76), 0.0),
            ),
        )
        for node in owner.children:
            role = node.get('mechanismRole')
            if role == 'nested-extension':
                rise = 0.045 if node.get('hornRise') else 0.0
                author(node, lambda u, rise=rise: Matrix.Translation((0.0, -0.64 * smooth(u, 0.66, 0.88), rise * smooth(u, 0.66, 0.88))))
            elif role == 'breech-bridge':
                author(
                    node,
                    lambda u, s=s: Matrix.Translation((-s * 0.219 * smooth(u, 0.49, 0.70), -0.24 * smooth(u, 0.66, 0.88), 0.0)),
                )
            elif role == 'crossbar-bridge':
                author(
                    node,
                    lambda u, s=s: Matrix.Translation((-s * 0.219 * smooth(u, 0.49, 0.70), -0.42 * smooth(u, 0.66, 0.88), 0.0)),
                )
    author(obj('D03'), lambda u: pivot((0.0, -0.48, 2.08), (-math.radians(28.0) * smooth(u, 0.68, 0.95), 0.0, 0.0)))

    # 5. Hull, turret and middle bay roots rise +0.36 once outrigger spades lock on ground (0.57..0.76).
    for gid in ('A01', 'A02', 'C05', 'C06', 'D01', 'D02', 'E01', 'E02', 'F01', 'F02', 'F03'):
        author(obj(gid), lambda u: Matrix.Identity(4))

    def socket(name, parent, world):
        bpy.context.view_layer.update()
        return empty(name, tuple(parent.matrix_world.inverted() @ Vector(world)), parent).name

    def chain(owner, label, a, b, lengths, pole, radius, kind='yoke', heavy=False):
        names = []
        for length in lengths:
            n = detail(owner, label + ' segment', family='H01' if kind == 'hose' else 'G03')
            cylinder(n, radius, length, (0, 0, length / 2), 'dark' if kind == 'hose' else 'steel', n=10 if kind == 'hose' else 16)
            if kind != 'hose':
                ring(n, radius * 1.65, radius, 0.060, slot='armor', axis='Y', n=16)
                if heavy:
                    # Heavy armored box-strut girder shell giving industrial load-bearing mass to Siege outriggers
                    box(n, (0.16, 0.28, length * 0.76), (0.0, 0.0, length / 2), 'armor', 0.008)
                    box(n, (0.20, 0.19, length * 0.54), (0.0, 0.0, length / 2), 'steel', 0.006)
                    for fy in (-0.10, 0.10):
                        box(n, (0.22, 0.032, length * 0.62), (0.0, fy, length / 2), 'dark', 0.003)
            names.append(n.name)
        rig['chains'].append(dict(kind=kind, start=a, end=b, nodes=names, lengths=lengths, pole=pole, radius=radius))

    def actuator(owner, a, b):
        barrel = detail(owner, 'deployment hydraulic barrel', family='G06')
        cylinder(barrel, 0.095, 0.45, (0, 0, 0.225), 'armor', n=20)
        box(barrel, (0.22, 0.26, 0.36), (0, 0, 0.22), 'steel', 0.008)
        ring(barrel, 0.11, 0.078, 0.050, (0, 0, 0.45), 'dark', n=20)
        stages = []
        for i, radius in enumerate((0.076, 0.058, 0.042)):
            rod = detail(owner, f'deployment hydraulic telescopic stage {i + 1}', family='G07')
            cylinder(rod, radius, 0.45, (0, 0, -0.225), 'steel', n=16)
            ring(rod, radius + 0.007, radius - 0.006, 0.026, (0, 0, -0.024), 'dark', n=16)
            stages.append(rod.name)
        rig['telescopes'].append(dict(start=a, end=b, barrel=barrel.name, stages=stages, length=0.45, overlap=0.020))

    for i in range(1, 5):
        s = -1 if i % 2 else 1
        front = -1 if i < 3 else 1
        owner = obj(f'B0{i}')
        a = socket(f'socket_v6_corner_hull_{i}', obj('A01'), (s * 0.70, front * 1.26, 0.66))
        b = socket(f'socket_v6_corner_pod_{i}', owner, (s * 0.98, front * 1.46, 0.68))
        chain(owner, 'corner swing yoke', a, b, [0.66, 0.66], [0, 1, 0], 0.052)
        barrel = detail(owner, 'corner hydraulic cylinder', family='G06')
        cylinder(barrel, 0.068, 0.20, (0, 0, 0.10), 'armor', n=16)
        rod = detail(owner, 'corner hydraulic piston', family='G07')
        cylinder(rod, 0.036, 0.88, (0, 0, -0.44), 'steel', n=14)
        rig['actuators'].append(dict(start=a, end=b, barrel=barrel.name, rod=rod.name, barrelLength=0.20, rodLength=0.88))

    for gid, s in [('E01', -1), ('E02', 1)]:
        owner = obj(gid)
        foot = obj(next(d['node'] for d in ctx['details'] if d['group'] == gid and d['label'] == 'stowed ground shoe center'))
        a = socket(f'socket_v6_support_hull_{gid}', obj('A01'), (s * 1.38, 0.13, 0.91))
        b = socket(f'socket_v6_support_foot_{gid}', foot, (s * 1.50, 0.13, 0.46))
        # pole=[0,0,1] folds the stowed load link fore/aft inside E01/E02's bay rather than sideways out of the door!
        chain(owner, 'articulated outrigger load link', a, b, [0.92, 0.92], [0, 0, 1], 0.082, heavy=True)
        actuator(owner, a, b)
        chain(owner, 'two anchor support service hose', a, b, [0.068] * 28, [s, 0, 0], 0.028, 'hose')

    from crucio_kinematic_rig import solve_rig
    solve_rig(rig)
    poses = {p: {name: frames[index] | {} for name, frames in tracks.items()} for p, index in [('tank', 0), ('siege', -1)]}
    for p in poses.values():
        for frame in p.values():
            frame.pop('at', None)
    return poses, rig


def apply_motion(kit, u):
    """Blender review uses exactly the same piecewise TRS as the web viewer."""
    C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    for name, frames in kit['kinematics']['tracks'].items():
        i = next((i for i in range(len(frames) - 1) if frames[i + 1]['at'] >= u), len(frames) - 2)
        a, b = frames[i:i + 2]
        t = max(0.0, min(1.0, (u - a['at']) / (b['at'] - a['at'])))
        q = lambda f: Quaternion((f['quaternion'][3], *f['quaternion'][:3]))
        m = Matrix.LocRotScale(Vector(a['position']).lerp(Vector(b['position']), t), q(a).slerp(q(b), t), Vector((1, 1, 1)))
        bpy.data.objects[name].matrix_basis = C.inverted() @ m @ C
    bpy.context.view_layer.update()
    from crucio_kinematic_rig import solve_rig
    solve_rig(kit['kinematics'])
