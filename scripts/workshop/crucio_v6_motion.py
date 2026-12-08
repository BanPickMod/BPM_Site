"""Exterior-reuse siege rig. Authored interpretation, not extracted game animation.

All animated details keep their assembly owner. Tracks are sampled rigid TRS;
links, pistons and hoses solve between actual moving sockets at runtime.
"""
import math
import bpy
from mathutils import Vector, Matrix, Euler, Quaternion


def build_motion(ctx, encode):
    obj, detail, empty = (ctx[k] for k in ('obj', 'detail', 'empty'))
    cylinder, ring = (ctx[k] for k in ('cylinder', 'ring'))
    tracks = {}
    rig = dict(profile='split-v6', chains=[], actuators=[], telescopes=[], belts=[], tracks=tracks)
    original = {o.name: o.matrix_basis.copy() for o in bpy.context.scene.objects}
    smooth = lambda u,a,b: (lambda t:t*t*(3-2*t))(max(0,min(1,(u-a)/(b-a))))
    lift = lambda u:.36*smooth(u,.57,.76)
    def matrix(loc=(0,0,0), rot=(0,0,0)):
        return Matrix.LocRotScale(Vector(loc), Euler(rot).to_quaternion(), Vector((1,1,1)))
    def pivot(center, rot, shift=(0,0,0)):
        return Matrix.Translation(Vector(shift)+Vector(center)) @ matrix(rot=rot) @ Matrix.Translation(-Vector(center))
    def author(node, fn):
        base = original.get(node.name, node.matrix_basis.copy())
        frames=[]
        # Exact contact/lift boundaries prevent interpolation from lifting early.
        times=sorted({i/40 for i in range(41)} | {.02,.14,.19,.22,.28,.29,.32,.38,.40,.45,.49,.56,.57,.66,.68,.70,.76,.88,.95})
        for u in times:
            m=fn(u) @ base
            if node.parent is None and node.name not in ('B01','B02','B03','B04','C01','C02','C03','C04'):
                m.translation.z+=lift(u)
            frames.append(dict(at=u, **encode(tuple(m.translation),tuple(m.to_euler()))))
        # Drop redundant stationary samples; retain the boundary on each side.
        same=lambda a,b:all(a[k]==b[k] for k in ('position','quaternion','scale'))
        tracks[node.name]=[f for i,f in enumerate(frames) if i in (0,len(frames)-1) or not (same(frames[i-1],f) and same(f,frames[i+1]))]
    # Corner pods and their fenders share a physical inboard pivot and path.
    for i in range(1,5):
        gid=f'B0{i}'; cover=f'C0{i}'
        s=-1 if i%2 else 1; front=-1 if i<3 else 1
        center=(s*.72,front*1.10,.68)
        def corner(u,s=s,front=front,center=center,gid=gid):
            v=smooth(u,.02,.29)
            # Opposite fore/aft pitch: front noses and rear tails drop.
            # A side-roll about Y leaves both pod length axes horizontal.
            m=pivot(center,(-front*math.radians(14)*v,0,-s*front*math.radians(34)*v),(s*.26*v,0,.10*v))
            # Analytic ground offset from authored belt vertices; same for armor.
            low=min((m @ obj(gid).matrix_basis @ child.matrix_basis @ mesh.matrix_basis @ Vector(c)).z
                    for child in obj(gid).children if child.name in shoe_nodes[gid]
                    for mesh in child.children if mesh.type=='MESH' for c in mesh.bound_box)
            m.translation.z += max(0,.004-low)
            # Once feet carry the hull, all four corner pods lift with it.
            m.translation.z += lift(u)
            return m
        shoe_nodes={g:[d['node'] for d in ctx['details'] if d['group']==g and d['label'].startswith('tread shoe ')] for g in (gid,)}
        # Capture the per-pod node list before the next loop iteration.
        author(obj(gid),corner); author(obj(cover),corner)
    # The old central cassette remains visible inside its opened C bolsters.
    for gid,s in [('E01',-1),('E02',1)]:
        owner=obj(gid)
        entries=[d for d in ctx['details'] if d['group']==gid]
        for d in entries:
            node=obj(d['node']); label=d['label']; loc=node.location.copy()
            if label.startswith('stowed '):
                if 'ground ' in label or 'ankle' in label:
                    # Feet land first, then remain world-locked as the hull rises.
                    meshes=[m for m in node.children if m.type=='MESH']
                    base=node.matrix_basis.copy(); owner_base=owner.matrix_basis.copy()
                    initial_low=min((owner_base @ base @ m.matrix_basis @ Vector(c)).z for m in meshes for c in m.bound_box)
                    toe_sign=math.copysign(1,loc.y) if 'fork toe' in label else 0
                    def foot(u,s=s,loc=loc,base=base,owner_base=owner_base,meshes=meshes,initial_low=initial_low,toe_sign=toe_sign):
                        v=smooth(u,.28,.57); opening=smooth(u,.40,.57)
                        turn=pivot(loc,(-toe_sign*math.radians(70)*opening,0,-s*toe_sign*math.radians(30)*opening))
                        low=min((owner_base @ turn @ base @ m.matrix_basis @ Vector(c)).z for m in meshes for c in m.bound_box)
                        height=initial_low*(1-v)+.008*v+.15*math.sin(math.pi*v)
                        turn.translation+=Vector((s*1.15*v,0,height-low-lift(u)))
                        return turn
                    author(node,foot)
                    continue
                elif 'shoulder' in label: delta=Vector((s*.12,0,0))
                else: delta=Vector((s*.68,0,-.18))
                author(node,lambda u,delta=delta: Matrix.Translation(delta*smooth(u,.28,.57)+Vector((0,0,.15*math.sin(math.pi*smooth(u,.28,.57))))))
            elif 'outrigger ' in label:
                # All three skirt sections close against the hull side.
                author(node,lambda u,s=s: Matrix.Translation(Vector((-s*.69,0,.18))*smooth(u,.19,.40)))
            elif 'bolster' in label or 'cheek bolt' in label or 'rub rail' in label:
                end=-1 if 'front' in label else 1 if 'rear' in label else 0
                author(node,lambda u,s=s,end=end: pivot((s*.31,end*.34,.02),(0,0,s*end*math.radians(23)*smooth(u,.19,.40)),Vector((-s*.69,0,.18))*smooth(u,.19,.40)))
            else:
                author(node,lambda u,s=s: Matrix.Translation(Vector((-s*.82,0,.40))*smooth(u,.14,.32)))
    # Shoulder armor slides independently, preserving the central cast dome.
    entries=[d for d in ctx['details'] if d['group']=='D02']
    side_labels=('turret shoulder','turret vertical yellow','turret rear bustle','turret bustle','turret trunnion neck')
    for index,d in enumerate(entries):
        if not d['label'].startswith(side_labels): continue
        node=obj(d['node'])
        # Some outline meshes are centered at x=0; use their actual geometry.
        points=[node.matrix_basis @ m.matrix_basis @ Vector(v) for m in node.children if m.type=='MESH' for v in m.bound_box]
        s=1 if sum(v.x for v in points)>0 else -1
        author(node,lambda u,s=s: Matrix.Translation(Vector((s*.24,.10,0))*smooth(u,.45,.66)))
    # The visible C-section shells and their own nested rails form the shock gun.
    for gid,s in [('D04',-1),('D05',1)]:
        owner=obj(gid)
        author(owner,lambda u,s=s: pivot((0,-.48,2.08),(-math.radians(28)*smooth(u,.68,.95),0,0),(s*.30*smooth(u,.49,.70),-.14*smooth(u,.56,.76),0)))
        for node in owner.children:
            if node.get('mechanismRole')=='nested-extension':
                author(node,lambda u: Matrix.Translation((0,-.62*smooth(u,.66,.88),0)))
    author(obj('D03'),lambda u:pivot((0,-.48,2.08),(-math.radians(28)*smooth(u,.68,.95),0,0)))
    # Hull, turret and middle bays rise; corner paths carry the same lift.
    for gid in ('A01','A02','C05','C06','D01','D02','E01','E02','F01','F02','F03'):
        author(obj(gid),lambda u:Matrix.Identity(4))

    def socket(name,parent,world):
        bpy.context.view_layer.update()
        return empty(name,tuple(parent.matrix_world.inverted() @ Vector(world)),parent).name
    def chain(owner,label,a,b,lengths,pole,radius,kind='yoke'):
        names=[]
        for length in lengths:
            n=detail(owner,label+' segment',family='H01' if kind=='hose' else 'G03')
            cylinder(n,radius,length,(0,0,length/2),'dark' if kind=='hose' else 'steel',n=10 if kind=='hose' else 16)
            if kind!='hose': ring(n,radius*1.6,radius,.055,slot='armor',axis='Y',n=16)
            names.append(n.name)
        rig['chains'].append(dict(kind=kind,start=a,end=b,nodes=names,lengths=lengths,pole=pole,radius=radius))
    def actuator(owner,a,b):
        barrel=detail(owner,'deployment hydraulic barrel',family='G06')
        cylinder(barrel,.085,.44,(0,0,.22),'armor',n=20)
        ring(barrel,.095,.073,.045,(0,0,.44),'steel',n=20)
        stages=[]
        for i,radius in enumerate((.070,.054,.038)):
            rod=detail(owner,f'deployment hydraulic telescopic stage {i+1}',family='G07')
            cylinder(rod,radius,.44,(0,0,-.22),'steel',n=16)
            ring(rod,radius+.006,radius-.006,.025,(0,0,-.025),'dark',n=16)
            stages.append(rod.name)
        rig['telescopes'].append(dict(start=a,end=b,barrel=barrel.name,stages=stages,length=.44,overlap=.025))
    for i in range(1,5):
        s=-1 if i%2 else 1; front=-1 if i<3 else 1
        owner=obj(f'B0{i}')
        a=socket(f'socket_v6_corner_hull_{i}',obj('A01'),(s*.70,front*1.30,.66))
        b=socket(f'socket_v6_corner_pod_{i}',owner,(s*1.00,front*1.50,.70))
        chain(owner,'corner swing yoke',a,b,[.64,.64],[0,1,0],.048)
        # Short-stroke ram, rather than an implausibly long rod inside the hull.
        barrel=detail(owner,'corner hydraulic cylinder',family='G06')
        cylinder(barrel,.065,.20,(0,0,.10),'armor',n=16)
        rod=detail(owner,'corner hydraulic piston',family='G07')
        cylinder(rod,.032,.85,(0,0,-.425),'steel',n=14)
        rig['actuators'].append(dict(start=a,end=b,barrel=barrel.name,rod=rod.name,barrelLength=.20,rodLength=.85))
    for gid,s in [('E01',-1),('E02',1)]:
        owner=obj(gid)
        foot=obj(next(d['node'] for d in ctx['details'] if d['group']==gid and d['label']=='stowed ground shoe center'))
        a=socket(f'socket_v6_support_hull_{gid}',obj('A01'),(s*1.45,.13,.93))
        b=socket(f'socket_v6_support_foot_{gid}',foot,(s*1.52,.13,.48))
        chain(owner,'articulated outrigger load link',a,b,[.90,.90],[0,0,1],.075)
        actuator(owner,a,b)
        chain(owner,'two anchor support service hose',a,b,[.065]*28,[s,0,0],.025,'hose')
    from crucio_kinematic_rig import solve_rig
    solve_rig(rig)
    poses={p:{name:frames[index] | {} for name,frames in tracks.items()} for p,index in [('tank',0),('siege',-1)]}
    for p in poses.values():
        for frame in p.values():frame.pop('at',None)
    return poses,rig


def apply_motion(kit,u):
    """Blender review uses exactly the same piecewise TRS as the web viewer."""
    C=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
    for name,frames in kit['kinematics']['tracks'].items():
        i=next((i for i in range(len(frames)-1) if frames[i+1]['at']>=u),len(frames)-2)
        a,b=frames[i:i+2]; t=max(0,min(1,(u-a['at'])/(b['at']-a['at'])))
        q=lambda f:Quaternion((f['quaternion'][3],*f['quaternion'][:3]))
        m=Matrix.LocRotScale(Vector(a['position']).lerp(Vector(b['position']),t),q(a).slerp(q(b),t),Vector((1,1,1)))
        bpy.data.objects[name].matrix_basis=C.inverted() @ m @ C
    bpy.context.view_layer.update()
    from crucio_kinematic_rig import solve_rig
    solve_rig(kit['kinematics'])
