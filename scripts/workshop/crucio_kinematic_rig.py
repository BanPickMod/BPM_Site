"""Fixed-size linkage parts, sockets and belt paths. Authored fan-model mechanisms."""
import math
import bpy
from mathutils import Vector

def apply_review(kit,u):
    from mathutils import Matrix,Quaternion
    C=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
    for name,a in kit['poses']['tank'].items():
        lo,hi=kit.get('kinematics',{}).get('motionRanges',{}).get(name,[0,1])
        t=max(0,min(1,(u-lo)/(hi-lo)))
        if kit.get('kinematics',{}).get('motionRanges'): t=t*t*(3-2*t)
        b=kit['poses']['siege'][name]; qa=a['quaternion']; qb=b['quaternion']
        q=Quaternion((qa[3],*qa[:3])).slerp(Quaternion((qb[3],*qb[:3])),t)
        position=Vector(a['position']).lerp(Vector(b['position']),t)
        for axis,bounds in kit.get('kinematics',{}).get('positionRanges',{}).get(name,{}).items():
            v=max(0,min(1,(u-bounds[0])/(bounds[1]-bounds[0]))); v=v*v*(3-2*v); i=int(axis)
            position[i]=a['position'][i]+(b['position'][i]-a['position'][i])*v
        if 'middle_guard' in name: position.x-=kit.get('kinematics',{}).get('guardSwing',0)*math.sin(math.pi*t)
        transform=Matrix.LocRotScale(position,q,Vector((1,1,1)))
        bpy.data.objects[name].matrix_basis=C.inverted()@transform@C
    t=max(0,min(1,(u-.25)/(.50-.25))); t=t*t*(3-2*t)
    def orientation(pose,names):
        q=Quaternion()
        for name in names:
            v=kit['poses'][pose][name]['quaternion']; r=Quaternion((v[3],*v[:3]))
            q=q@(C.inverted().to_3x3()@r.to_matrix()@C.to_3x3()).to_quaternion()
        return q
    for gid in ('E01','E02'):
        names=['pose_support_arm_'+gid,'pose_support_elbow_'+gid,'pose_support_wrist_'+gid]
        desired=orientation('tank',names).slerp(orientation('siege',names),t)
        parent=bpy.data.objects[names[0]].matrix_basis.to_quaternion()@bpy.data.objects[names[1]].matrix_basis.to_quaternion()
        wrist=bpy.data.objects[names[2]]
        wrist.matrix_basis=Matrix.LocRotScale(wrist.location,parent.conjugated()@desired,Vector((1,1,1)))
    bpy.context.view_layer.update()
    if 0<u<1:
        for i in range(1,5):
            low=min((o.matrix_world@Vector(c)).z for node in kit['kinematics']['belts'][i-1]['nodes'] for o in bpy.data.objects[node].children_recursive if o.type=='MESH' for c in o.bound_box)
            if low<0: bpy.data.objects[f'pose_track_{i}'].location.z-=low
        swing=kit.get('kinematics',{}).get('supportSwing',dict(start=0,end=1,outward=0,lift=.3))
        t=max(0,min(1,(u-swing['start'])/(swing['end']-swing['start'])))
        for gid in ('E01','E02'):
            shoulder=bpy.data.objects['pose_support_arm_'+gid]
            shoulder.location.z+=swing['lift']*math.sin(math.pi*t); shoulder.location.x-=swing['outward']*math.sin(math.pi*t)
            bpy.context.view_layer.update()
            low=min((o.matrix_world@Vector(c)).z for d in kit['details'] if d['group']==gid and d['label'] in ('ground shoe center','ground claw fork toe','ground heel pad') for o in bpy.data.objects[d['node']].children_recursive if o.type=='MESH' for c in o.bound_box)
            ceiling=kit.get('kinematics',{}).get('footCeiling')
            if ceiling is not None and u>.16:
                high=max((o.matrix_world@Vector(c)).z for d in kit['details'] if d['group']==gid and d['label'] in ('ground shoe center','ground claw fork toe','ground heel pad') for o in bpy.data.objects[d['node']].children_recursive if o.type=='MESH' for c in o.bound_box)
                shift=max(0,high-ceiling); shoulder.location.z-=shift; low-=shift
            if low<0: shoulder.location.z-=low
    solve_rig(kit['kinematics'])


def build_rig(ctx, group, keep_parent):
    detail, box, cylinder, ring, empty = [ctx[k] for k in ('detail','box','cylinder','ring','empty')]
    rig={'chains':[], 'actuators':[], 'belts':[]}
    spaces={}
    def space(owner):
        if owner.name not in spaces:
            o=empty('rig_space_'+owner.name,(0,0,0),owner)
            # Fixed compensation for the original authored mirrored/width-scaled group.
            # Driven rods rotate in an orthonormal metric, never inside a stretched frame.
            o.scale=tuple(1/v for v in owner.scale)
            spaces[owner.name]=o
        return spaces[owner.name]
    def socket(name, parent, loc):
        return empty(name,loc,parent).name
    def chain(label, owner, start, end, lengths, pole, radius, kind='yoke'):
        nodes=[]
        for i,length in enumerate(lengths):
            d=detail(owner,label+' segment',family='H01' if kind=='hose' else 'G03')
            d.parent=space(owner)
            cylinder(d,radius,length,(0,0,length/2),'dark' if kind=='hose' else 'steel',n=10 if kind=='hose' else 16)
            if kind!='hose':
                ring(d,radius*1.6,radius,.065,slot='armor',axis='Y',n=16)
                box(d,(radius*1.4,radius*1.2,length*.70),(0,0,length/2),'armor',.005)
            nodes.append(d.name)
        rig['chains'].append(dict(kind=kind,start=start,end=end,nodes=nodes,lengths=lengths,pole=pole,radius=radius))
    for i in range(1,5):
        s=-1 if i%2 else 1
        front=-1 if i<=2 else 1
        owner=group(f'B0{i}')
        chassis=group('A01')
        # Both yoke rails attach to explicit hull and inboard pod trunnions.
        for j,dy in enumerate((-.14,.14)):
            a=socket(f'socket_yoke_hull_{i}_{j}',chassis,(s*.76,front*1.22+dy,.30))
            b=socket(f'socket_yoke_pod_{i}_{j}',owner,(.30,dy,.10))
            chain('corner swing yoke',owner,a,b,[.64,.64],[0,1,0],.055)
        a=socket(f'socket_ram_hull_{i}',chassis,(s*.40,front*.94,.22))
        b=socket(f'socket_ram_pod_{i}',owner,(.25,0,.15))
        barrel=detail(owner,'corner deployment cylinder',family='G06')
        barrel.parent=space(owner)
        cylinder(barrel,.085,.50,(0,0,.25),'armor',n=20)
        ring(barrel,.10,.05,.06,(0,0,.50),'steel',n=20)
        rod=detail(owner,'corner deployment piston',family='G07')
        rod.parent=space(owner)
        cylinder(rod,.043,.78,(0,0,-.39),'steel',n=16)
        rig['actuators'].append(dict(start=a,end=b,barrel=barrel.name,rod=rod.name,barrelLength=.50,rodLength=.78))
        d=detail(owner,'inboard hydraulic valve manifold',(.37,.12,.22),'H02')
        box(d,(.13,.37,.18),slot='dark')
        for yy in (-.12,0,.12):
            cylinder(d,.032,.18,(.07,yy,.04),'steel','X',12)
            box(d,(.028,.07,.07),(.10,yy,-.03),'warning',.003)
        d=detail(owner,'inboard wiring protection frame',(.40,0,.04),'H04')
        for yy in (-.42,.42): box(d,(.045,.06,.42),(0,yy,0),'steel')
        for zz in (-.18,.18): box(d,(.045,.90,.045),(0,0,zz),'steel')
        a=socket(f'socket_corner_hose_hull_{i}',chassis,(s*.86,front*1.24,.40))
        b=socket(f'socket_corner_hose_pod_{i}',owner,(.42,.12,.27))
        chain('corner hydraulic service loop',owner,a,b,[.055]*28,[s,.3,0],.021,'hose')
    for gid in ('E01','E02'):
        owner=group(gid)
        for j,yy in enumerate((-.55,.55)):
            a=socket(f'socket_bay_carrier_base_{gid}_{j}',owner,(0,yy,.44))
            b=socket(f'socket_bay_carrier_outer_{gid}_{j}',group('pose_support_bay_'+gid),(0,yy,.46))
            chain('bay carriage folding support',owner,a,b,[.80,.80],[0,-1,0],.027)
        for j,yy in enumerate((-.60,.60)):
            a=socket(f'socket_guard_base_{gid}_{j}',owner,(0,yy,.20))
            b=socket(f'socket_guard_slider_{gid}_{j}',group('pose_middle_guard_'+gid),(0,yy*.80,0))
            chain('armor cover sliding yoke',owner,a,b,[.55,.55],[0,1,0],.025)
        for j,yy in enumerate((-.30,.30)):
            a=socket(f'socket_leg_hose_bay_{gid}_{j}',group('pose_support_bay_'+gid),(-.10,yy,.16))
            b=socket(f'socket_leg_hose_knee_{gid}_{j}',group('pose_support_elbow_'+gid),(.04,yy*.36,.08))
            chain('support two socket flexible line',owner,a,b,[.075]*24,[0,0,1 if yy<0 else -1],.032,'hose')
            rig['chains'][-1]['plane']='side-up'
    for gid in ('B01','B02','B03','B04','E01','E02'):
        owner=group(gid)
        entries=[d for d in ctx['details'] if d['group']==gid]
        authored={d['node']:group(d['node']).location.copy() for d in entries}
        parents={d['node']:group(d['node']).parent for d in entries}
        shoes=[d for d in entries if d['label'].startswith('tread shoe ')]
        carriers=[]
        for j,shoe in enumerate(shoes):
            obj=group(shoe['node'])
            carrier=empty(f'belt_carrier_{gid}_{j}',tuple(obj.location),obj.parent)
            carrier.rotation_euler=obj.rotation_euler
            companions=[d for d in entries if d['label']==f'tread hinge pin {j+1:02d}' or
                        d['label'] in ('track center guide','rubber bushed track end connector') and
                        (authored[d['node']]-authored[shoe['node']]).length<.0001]
            for d in [shoe]+companions: keep_parent(group(d['node']),carrier)
            carriers.append(carrier.name)
        middle=gid.startswith('E'); rear=gid in ('B03','B04')
        width=.68 if middle else 1; center_x=.15 if middle else 0
        circles=([[-.72,.13,.265],[.72,.13,.265],[.42,-.24,.255],[-.42,-.24,.255]] if middle else
                 [[-.58,.15,.265],[.74,.11,.265],[.34,-.24,.255],[-.34,-.24,.255]] if rear else
                 [[-.74,.11,.265],[.58,.15,.265],[.34,-.24,.255],[-.34,-.24,.255]])
        wheels=[]
        arms=[]
        for j,yy in enumerate((-.42,0,.42) if middle else (-.34,0,.34)):
            tire=next(d for d in entries if d['label']=='paired road wheel rubber tire' and abs(authored[d['node']].y-yy)<.001)
            carrier=empty(f'wheel_spin_{gid}_{j}',(center_x,yy,-.24),parents[tire['node']])
            for d in entries:
                if d['label'] in ('paired road wheel rubber tire','paired road wheel rim','wheel hub dust cover','wheel captive hub nut') and abs(authored[d['node']].y-yy)<.13:
                    keep_parent(group(d['node']),carrier)
            wheels.append(carrier.name)
            arm=group(next(d['node'] for d in entries if d['label']=='swing suspension arm' and abs(group(d['node']).location.y-(yy+.22))<.001))
            arms.append(arm.name)
            barrel=group(next(d['node'] for d in entries if d['label']=='compact damper cylinder' and abs(group(d['node']).location.y-yy)<.001))
            rod=group(next(d['node'] for d in entries if d['label']=='damper chrome piston' and abs(group(d['node']).location.y-yy)<.001))
            mount=empty(f'damper_mount_{gid}_{j}',(.28*width+center_x,yy,.10),carrier.parent)
            a=socket(f'socket_damper_top_{gid}_{j}',mount,(0,0,0))
            b=socket(f'socket_damper_axle_{gid}_{j}',carrier,(.28*width,0,.02))
            barrel.parent=space(owner); rod.parent=space(owner)
            rig['actuators'].append(dict(start=a,end=b,barrel=barrel.name,rod=rod.name,barrelLength=.20,rodLength=.16))
        idlers=[]
        for j,(yy,zz,_) in enumerate(circles[:2]):
            end=next(d for d in entries if d['label'] in ('compensating idler','drive sprocket') and abs(group(d['node']).location.y-yy)<.001)
            names=('compensating idler','idler tension adjusting arm','idler tension actuator') if end['label']=='compensating idler' else ('drive sprocket','brake rotor twin friction faces','floating brake rotor hat','rotor floating bobbin','brake caliper bridge','brake friction pad','sprocket replaceable tooth')
            matches=[d for d in entries if d['label'] in names]
            if not matches: raise ValueError((gid,names))
            carrier=empty(f'idler_slide_{gid}_{j}',(center_x,yy,zz),group(matches[0]['node']).parent)
            for d in matches: keep_parent(group(d['node']),carrier)
            idlers.append(carrier.name)
            if end['label']=='drive sprocket':
                mount=empty(f'brake_line_mount_{gid}',(.25*width+center_x,-.18,.10),parents[tire['node']])
                a=socket(f'socket_brake_supply_{gid}',mount,(0,0,0))
                b=socket(f'socket_brake_caliper_{gid}',carrier,(-.37*width,0,.19))
                chain('brake two socket service line',owner,a,b,[.05]*24,[0,1,0],.011,'hose')
        rig['belts'].append(dict(group=gid,nodes=carriers,circles=circles,wheels=wheels,arms=arms,idlers=idlers,radius=.195,centerX=center_x))
    return rig


def solve_rig(rig):
    """Same fixed-length endpoint constraints as the web evaluator, for master/review renders."""
    bpy.context.view_layer.update()
    def world(name): return bpy.data.objects[name].matrix_world.translation.copy()
    def aim(name,a,b):
        node=bpy.data.objects[name]; inv=node.parent.matrix_world.inverted()
        p,q=inv@a,inv@b
        node.location=p; node.rotation_euler=(q-p).to_track_quat('Z','Y').to_euler()
    for c in rig['chains']:
        a,b=world(c['start']),world(c['end'])
        delta=b-a; distance=delta.length; axis=delta.normalized()
        # Metadata poles are glTF +Y-up vectors.
        x,y,z=c['pole']; normal=Vector((x,-z,y)); normal-=axis*normal.dot(axis); normal.normalize()
        if c.get('plane')=='side-up':
            normal=Vector((0,-axis.z,axis.y))
            if normal.z<0: normal=-normal
            if normal.length<1e-8: normal=Vector((0,0,1))
            normal.normalize()
        if c['kind']=='hose':
            n=len(c['lengths']); step=c['lengths'][0]
            assert distance<=n*step+1e-5,(c['start'],distance,n*step)
            lo,hi=0,math.tau-1e-5
            for _ in range(45):
                angle=(lo+hi)/2
                if step*math.sin(angle/2)/math.sin(angle/(2*n))>distance: lo=angle
                else: hi=angle
            angle=(lo+hi)/2; radius=step/(2*math.sin(angle/(2*n)))
            points=[]
            for i in range(n+1):
                t=angle*(i/n-.5)
                points.append(a+axis*(distance/2+radius*math.sin(t))+normal*(radius*(math.cos(t)-math.cos(angle/2))))
        else:
            l1,l2=c['lengths']; assert abs(l1-l2)<distance<l1+l2,(c['start'],distance)
            along=(l1*l1-l2*l2+distance*distance)/(2*distance)
            points=[a,a+axis*along+normal*math.sqrt(max(0,l1*l1-along*along)),b]
        for i,name in enumerate(c['nodes']): aim(name,points[i],points[i+1])
    for c in rig['actuators']:
        a,b=world(c['start']),world(c['end'])
        assert c['barrelLength']<=(b-a).length<=c['barrelLength']+c['rodLength'],(c['start'],(b-a).length)
        aim(c['barrel'],a,b); aim(c['rod'],b,b+(b-a))
    for c in rig.get('telescopes',[]):
        a,b=world(c['start']),world(c['end'])
        distance=(b-a).length; axis=(b-a).normalized()
        assert c['length']<=distance<=c['length']+len(c['stages'])*(c['length']-c['overlap']),(c['start'],distance)
        aim(c['barrel'],a,b)
        for i,name in enumerate(c['stages']):
            eye=a+axis*(c['length']+(distance-c['length'])*(i+1)/len(c['stages']))
            aim(name,eye,eye+axis)
    bpy.context.view_layer.update()
