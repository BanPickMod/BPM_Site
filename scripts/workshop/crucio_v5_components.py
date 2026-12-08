"""Authored internal parts and rigid inspection endpoints, not real vehicle plans."""
import bpy
import math
from mathutils import Vector, Matrix, Euler

def enhance(ctx):
    parts, details=ctx['parts'],ctx['details']
    detail,box,shell,cylinder,ring,side,plan,fastener,hose,empty,geometry=[ctx[k] for k in ('detail','box','shell','cylinder','ring','side','plan','fastener','hose','empty','geometry')]
    controlled=[]
    siege={}
    covers=[]
    fitted={}
    def fit_width(root,axis,factor):
        """Permanent part redesign, baked into shared geometry; never a pose-dependent scale."""
        stretch=Matrix.Identity(3); stretch[axis][axis]=factor
        for o in root.children_recursive:
            o.location[axis]*=factor
            if o.name in siege: siege[o.name][axis][3]*=factor
            if o.type=='MESH':
                rotation=o.rotation_euler.to_matrix()
                local=rotation.inverted()@stretch@rotation
                key=(o.data.name,axis,factor,tuple(round(v,6) for row in local for v in row))
                if key not in fitted:
                    data=o.data.copy(); data.transform(local.to_4x4()); fitted[key]=data
                o.data=fitted[key]

    def group(id): return bpy.data.objects[id]
    def discard(entry):
        root=group(entry['node'])
        for child in list(root.children): bpy.data.objects.remove(child,do_unlink=True)
        bpy.data.objects.remove(root,do_unlink=True)
        next(p for p in parts if p['id']==entry['group'])['detailIds'].remove(entry['id'])
        details.remove(entry)
    def clear(entry):
        root=group(entry['node'])
        for child in list(root.children): bpy.data.objects.remove(child,do_unlink=True)
        root.location=(0,0,0); root.rotation_euler=(0,0,0); root.scale=(1,1,1)
        return root
    def find(label,gid): return next(d for d in details if d['group']==gid and d['label']==label)
    def basis(o):
        loc = Vector(o.location)
        rot = o.rotation_euler.to_matrix()
        sc = Vector(o.scale)
        m = Matrix.Identity(4)
        for r in range(3):
            m[r][0] = rot[r][0] * sc.x
            m[r][1] = rot[r][1] * sc.y
            m[r][2] = rot[r][2] * sc.z
            m[r][3] = loc[r]
        return m
    def keep_parent(obj,parent):
        def world(o):
            return world(o.parent)@o.matrix_parent_inverse@basis(o) if o.parent else basis(o)
        matrix=world(obj); target=world(parent)
        obj.parent=parent; obj.matrix_parent_inverse=Matrix.Identity(4)
        obj.matrix_basis=target.inverted()@matrix
    def pivot(name,parent=None,loc=(0,0,0),rot=(0,0,0)):
        o=empty(name,loc,parent); o.rotation_euler=rot; controlled.append(o); return o
    def endpoint(o,location=None,rotation=None,scale=None):
        loc = Vector(location) if location is not None else o.location
        rot = Euler(rotation).to_matrix() if rotation is not None else o.rotation_euler.to_matrix()
        sc = Vector(scale) if scale is not None else o.scale
        m = Matrix.Identity(4)
        for r in range(3):
            m[r][0] = rot[r][0] * sc.x
            m[r][1] = rot[r][1] * sc.y
            m[r][2] = rot[r][2] * sc.z
            m[r][3] = loc[r]
        siege[o.name]=m
    def cavity(root,outline,height,loc,slot='armor',inner=.55,circular=None):
        n=len(outline)
        vertices=[]
        for z,scale in [(-height/2,1),(height/2,.89),(-height/2,inner),(height/2,inner)]:
            if circular and scale==inner:
                rx,ry=circular if isinstance(circular,tuple) else (circular,circular)
                vertices.extend((rx*math.cos(math.atan2(y,x)),ry*math.sin(math.atan2(y,x)),z) for x,y in outline)
            else: vertices.extend((x*scale,y*scale,z) for x,y in outline)
        faces=[]
        for a,b in [(0,1),(3,2),(2,0),(1,3)]:
            for i in range(n):
                j=(i+1)%n
                faces.append((a*n+i,a*n+j,b*n+j,b*n+i))
        geometry(root,vertices,faces,slot,.009,loc)
    def loft_x(root,stations,slot='armor',bevel=.010,loc=(0,0,0),rotation=(0,0,0)):
        m=len(stations[0][1])
        k=len(stations)
        verts=[(x,y,z) for x,ring_pts in stations for y,z in ring_pts]
        faces=[tuple(range(m)),tuple(reversed(range((k-1)*m,k*m)))]
        for s_idx in range(k-1):
            for i in range(m):
                j=(i+1)%m
                faces.append((s_idx*m+i,s_idx*m+j,(s_idx+1)*m+j,(s_idx+1)*m+i))
        return geometry(root,verts,faces,slot,bevel,loc,rotation)

    # Every short track gets a compact, plausible running gear aligned to its trapezoidal belt.
    for gid in ['B01','B02','B03','B04','E01','E02']:
        p=group(gid)
        middle=gid.startswith('E')
        rear=gid in ['B03','B04']
        for old in list(details):
            if old['group']==gid and old['label'] in ['concealed road wheel','track inner load frame']:
                discard(old)
        d=detail(p,'open suspension carrier',family='C01')
        carrier_len = 1.50 if middle else 1.32
        for x in (-.33,.33): box(d,(.065,carrier_len,.12),(x,0,-.06),'dark')
        for yy in (-.48,0,.48): box(d,(.68,.065,.11),(0,yy,-.06),'steel')
        wheel_ys = (-.42,0,.42) if middle else (-.34,0,.34)
        for j,yy in enumerate(wheel_ys):
            for x in (-.265,.265):
                d=detail(p,'paired road wheel rubber tire',(x,yy,-.24),'C05'); ring(d,.195,.15,.17,slot='dark',axis='X',n=32)
                d=detail(p,'paired road wheel rim',(x,yy,-.24),'C05'); cylinder(d,.147,.145,slot='armor',axis='X'); ring(d,.143,.095,.16,slot='steel',axis='X')
            d=detail(p,'road wheel axle',(0,yy,-.24),'C06'); cylinder(d,.06,.70,slot='steel',axis='X')
            d=detail(p,'wheel hub dust cover',(-.37,yy,-.24),'C06'); cylinder(d,.072,.042,slot='armor',axis='X',n=16)
            for k in range(6):
                a=k*math.tau/6
                d=detail(p,'wheel captive hub nut',(-.39,yy+.105*math.cos(a),-.24+.105*math.sin(a)),'H05'); fastener(d,(0,0,0),'X',.013)
            d=detail(p,'swing suspension arm',(0,yy+.22,-.08),'C07'); box(d,(.13,math.hypot(.22,.16),.065),(0,-.11,-.08),'steel',rotation=(math.atan2(.16,.22),0,0)); cylinder(d,.055,.40,slot='armor',axis='X',n=16)
            d=detail(p,'compact damper cylinder',(.28,yy,.02),'C08'); cylinder(d,.044,.20,(0,0,.10),slot='armor'); ring(d,.048,.036,.022,(0,0,.20),'steel','Z',12)
            d=detail(p,'damper chrome piston',(.28,yy,-.12),'C08'); cylinder(d,.023,.16,(0,0,-.08),slot='steel')
            d=detail(p,'suspension bump stop',(-.13,yy,.02),'C09'); box(d,(.09,.11,.08),slot='dark')
        if middle:
            end_specs = [(-.72,.13,'compensating idler'),(.72,.13,'drive sprocket')]
        elif rear:
            end_specs = [(.74,.11,'compensating idler'),(-.58,.15,'drive sprocket')]
        else:
            end_specs = [(-.74,.11,'compensating idler'),(.58,.15,'drive sprocket')]
        for yy,zz,label in end_specs:
            d=detail(p,label,(0,yy,zz),'C04'); ring(d,.225,.16,.66,slot='steel',axis='X',n=32)
            for x in (-.27,.27): cylinder(d,.155,.065,(x,0,0),'armor','X')
            cylinder(d,.085,.74,slot='dark',axis='X')
            if label=='drive sprocket':
                drive_y, drive_z = yy, zz
                for k in range(14):
                    a=k*math.tau/14
                    d=detail(p,'sprocket replaceable tooth',(0,yy+.225*math.cos(a),zz+.225*math.sin(a)),'C04')
                    box(d,(.68,.06,.06),slot='steel',rotation=(a,0,0))
            else:
                sgn = -1 if yy < 0 else 1
                d=detail(p,'idler tension adjusting arm',(.12,yy+sgn*.05,zz-.12),'C10'); box(d,(.13,.30,.10),slot='steel')
                d=detail(p,'idler tension actuator',(.12,yy-sgn*.02,zz-.03),'C10'); cylinder(d,.04,.24,slot='dark',axis='Y'); cylinder(d,.022,.16,(0,sgn*.16,0),'steel','Y')
        for yy in (-.24,.24):
            d=detail(p,'upper return roller',(0,yy,.24),'C05'); cylinder(d,.095,.56,slot='dark',axis='X'); cylinder(d,.055,.60,slot='steel',axis='X')
        d=detail(p,'brake rotor twin friction faces',(-.39,drive_y,drive_z),'C06')
        for x in (-.02,.02): ring(d,.195,.098,.012,(x,0,0),'steel','X',48)
        for k in range(18):
            a=k*math.tau/18
            box(d,(.032,.088,.015),(0,.145*math.cos(a),.145*math.sin(a)),'dark',.002,(a,0,0))
            if k%2==0: box(d,(.002,.06,.003),(-.028,.155*math.cos(a),.155*math.sin(a)),'dark',.001,(a,0,0))
        d=detail(p,'floating brake rotor hat',(-.39,drive_y,drive_z),'C06'); cylinder(d,.095,.07,slot='dark',axis='X'); ring(d,.108,.084,.082,slot='steel',axis='X')
        for k in range(8):
            a=k*math.tau/8
            d=detail(p,'rotor floating bobbin',(-.44,drive_y+.098*math.cos(a),drive_z+.098*math.sin(a)),'H05'); cylinder(d,.016,.028,slot='steel',axis='X',n=8)
        d=detail(p,'brake caliper bridge',(-.40,drive_y,drive_z+.15),'C06'); shell(d,(.14,.22,.08),slot='armor')
        for x in (-.425,-.36):
            d=detail(p,'brake friction pad',(x,drive_y,drive_z+.12),'C06'); box(d,(.018,.16,.07),slot='dark')
        # Brake service hose is generated between fixed and moving sockets with the rig below.
        for shoe in [d for d in list(details) if d['group']==gid and d['label'].startswith('tread shoe ')]:
            original=group(shoe['node'])
            d=detail(p,'track center guide',family='C02'); d.location=original.location; d.rotation_euler=original.rotation_euler
            side(d,[(-.036,-.11),(.036,-.11),(.032,-.035),(-.032,-.035)],.07,slot='steel',bevel=.003)
            for x in (-.46,.46):
                d=detail(p,'rubber bushed track end connector',family='C03'); d.location=original.location; d.rotation_euler=original.rotation_euler
                box(d,(.09,.095,.064),(x,.04,-.004),'armor',.004); ring(d,.022,.012,.10,(x,.04,-.004),'dark','X',10)

    # Hollow structural tubs; their outer envelope remains recognizably SC2.
    entry=find('concealed model keel','A01'); d=clear(entry)
    box(d,(2.32,3.45,.10),(0,0,-.15),'dark')
    for x in (-1.14,1.14): box(d,(.09,3.45,.42),(x,0,.08),'dark')
    entry=find('layered upper hull tub','A02'); d=clear(entry)
    outline=[(-.84,-1.95),(.84,-1.95),(1.35,-1.35),(1.38,.85),(.98,1.82),(-.98,1.82),(-1.38,.85),(-1.35,-1.35)]
    cavity(d,outline,.42,(0,0,0),inner=.61,circular=(.72,.90))
    d=clear(find('turret seating flange','A02')); d.location=(0,.2,.25); d.scale=(1/1.14,1/.80,1)
    ring(d,.96,.80,.12,slot='dark',axis='Z',n=48); ring(d,.98,.83,.045,(0,0,.07),'steel','Z',48)
    turret_outline=[(-.78,-1.04),(.78,-1.04),(1.26,-.64),(1.34,.18),(.98,.92),(.62,1.04),(-.62,1.04),(-.98,.92),(-1.34,.18),(-1.26,-.64)]
    for label,h,loc,slot in [('low overlapping turret skirt',.30,(0,0,0),'dark'),('sculpted shoulder shell',.31,(0,.03,.15),'steel')]:
        d=clear(find(label,'D02')); cavity(d,turret_outline,h,loc,slot,.58)
    # Brushed-steel watertight roof deck around the hatchway matching G04/G05 turret top (zero dark shadow pits).
    d=clear(find('raised central roof saddle','D02'))
    # Continuous deck outside the hatch; leave the aft service-cap sweep free.
    for x in (-.645/.88,.645/.88): box(d,(.67/.88,.47/.86,.10),(x,(.365-.24)/.86,.325),'steel')
    box(d,(1.96/.88,.68/.86,.10),(0,(-.21-.24)/.86,.325),'steel')
    box(d,(.62/.88,.29/.86,.10),(0,(.955-.24)/.86,.325),'steel')
    d=clear(find('central red inspection cover','D02')); shell(d,(.45,.34,.04),(0,-.26,.385),'accent')

    # An authored three-position cabin, with no canonical crew-count claim.
    ctx['mats']['upholstery']=ctx['material']('upholstery',(.072,.037,.024),.04,.86)
    ctx['mats']['indicator']=ctx['material']('indicator',(.018,.26,.68),.05,.25,1.8)
    p=group('A01')
    d=detail(p,'crew compartment raised floor',(0,-.12,.04),'I01'); box(d,(1.68,2.32,.07),slot='steel')
    for x in (-.64,0,.64):
        d=detail(p,'floor non slip panel',(x,-.12,.084),'I01'); box(d,(.55,2.19,.018),slot='dark')
        for j in range(9): box(d,(.43,.025,.012),(0,-.94+j*.235,.014),'steel',.001)
    for x,yy,zz,name in [(0,-1.13,.15,'driver'),(-.43,.1,.45,'commander'),(.43,.1,.45,'gunner')]:
        d=detail(p,name+' seat pedestal',(x,yy,zz),'I01'); cylinder(d,.1,.27,slot='steel'); box(d,(.39,.4,.04),(0,0,-.13),'dark')
        d=detail(p,name+' seat cushion',(x,yy,zz+.18),'I01'); shell(d,(.38,.46,.12),slot='upholstery',inset=.9)
        d=detail(p,name+' seat back',(x,yy+.18,zz+.45),'I01'); box(d,(.38,.12,.5),slot='upholstery',bevel=.035)
        d=detail(p,name+' seat head bolster',(x,yy+.18,zz+.75),'I01'); shell(d,(.34,.16,.15),slot='upholstery',inset=.9)
        for dx in (-.23,.23):
            d=detail(p,name+' padded side bolster',(x+dx,yy+.15,zz+.43),'I01'); shell(d,(.09,.18,.4),slot='upholstery',inset=.88)
        for dx in (-.13,.13):
            d=detail(p,name+' safety harness',(x+dx,yy+.12,zz+.45),'H02'); box(d,(.034,.018,.37),slot='warning',bevel=.002)
        d=detail(p,name+' seat adjuster',(x-.22,yy,zz+.18),'H05'); cylinder(d,.025,.13,slot='steel',axis='X'); cylinder(d,.045,.04,(-.07,0,0),'dark','X')
    d=detail(p,'driver dashboard',(0,-1.48,.51),'I01'); box(d,(.72,.18,.32),slot='armor',rotation=(.2,0,0))
    for x in (-.22,0,.22):
        d=detail(p,'dashboard inset display',(x,-1.592,.56),'H06'); box(d,(.16,.025,.12),slot='dark'); box(d,(.13,.01,.075),(0,-.019,0),'light',.003)
    for x in (-.12,.12):
        d=detail(p,'driver control grip',(x,-1.25,.38),'I01'); cylinder(d,.022,.24,slot='steel'); cylinder(d,.038,.11,(0,0,.13),'dark')
        d=detail(p,'driver foot pedal',(x,-1.47,.15),'I01'); box(d,(.12,.19,.04),slot='steel',rotation=(.35,0,0))
    for x in (-.77,.77):
        d=detail(p,'side console cabinet',(x,.08,.42),'I01'); box(d,(.24,.9,.35),slot='armor')
        for j in range(3):
            d=detail(p,'console access cover',(x,-.2+j*.28,.61),'I02'); box(d,(.2,.22,.026),slot='dark'); fastener(d,(0,0,.02),radius=.012)
    d=detail(p,'aft crew compartment bulkhead',(0,.98,.41),'I01'); box(d,(1.81,.08,.74),slot='dark')
    d=detail(p,'bulkhead service door',(0,.927,.47),'I02'); shell(d,(.68,.04,.57),slot='armor'); box(d,(.06,.035,.19),(.2,-.04,0),'steel')
    for x in (-.8,-.63,-.46,.46,.63,.8):
        d=detail(p,'portrait inspired vertical service pipe',(x,.895,.52),'H02'); cylinder(d,.035,.66,slot='steel')
        for z in (-.23,.23): ring(d,.044,.034,.05,(0,0,z),'armor','Z',12)
    for x in (-.89,.89):
        d=detail(p,'ribbed cabin side wall',(x,.1,.56),'I01'); box(d,(.045,1.63,.79),slot='armor')
        for j in range(7):
            d=detail(p,'cabin vertical reinforcing rib',(x,-.6+j*.22,.56),'I01'); box(d,(.07,.038,.73),slot='steel')
        for z in (.34,.61,.85):
            d=detail(p,'portrait inspired cyan status lamp',(x*.96,-.43,z),'H06'); box(d,(.04,.08,.05),slot='indicator',bevel=.01)
    d=detail(p,'overhead cabin service header',(0,.9,.95),'I01'); box(d,(1.66,.12,.11),slot='steel')
    for x in (-.85,.85):
        d=detail(p,'interior cable trunk',family='H02'); hose(d,[(x,-1.32,.12),(x,-.7,.3),(x,.4,.32),(x,.9,.65)],.028,'dark')
        for yy in (-1,-.2,.6):
            d=detail(p,'interior cable clamp',(x,yy,.25),'H04'); box(d,(.09,.035,.085),slot='steel')
    p=group('D01')
    d=clear(find('low recessed azimuth bearing','D01')); ring(d,.90,.80,.16,slot='dark',axis='Z',n=48)
    d=detail(p,'opaque turret basket enclosure',(0,0,-.03),'I01'); ring(d,.86,.80,.40,slot='dark',axis='Z',n=40); covers.append(d.name)
    d=detail(p,'turret basket safety rim',(0,0,-.13),'I01'); ring(d,.86,.82,.05,slot='steel',axis='Z',n=40)
    for x in (-.54,.54):
        d=detail(p,'turret basket side rail',(x,0,-.30),'I01'); box(d,(.04,1.06,.28),slot='dark')

    # Flush hinged dorsal commander hatch that opens cleanly without inflating tank height.
    p=group('F02')
    for old in list(details):
        if old['group']=='F02': discard(old)
    p.location=(0,.77,2.415)
    d=detail(p,'commander hatch outer lid',(0,-.30,.015),'I02'); shell(d,(.58,.60,.055),slot='steel',inset=.9)
    d=detail(p,'hatch inside liner',(0,-.30,-.02),'I02'); shell(d,(.48,.49,.022),slot='dark',inset=.95)
    d=detail(p,'hatch locking handle',(0,-.44,.048),'H05'); box(d,(.18,.05,.028),slot='dark'); cylinder(d,.02,.14,(0,0,.02),'steel','X')
    for x in (-.18,.18):
        d=detail(p,'hatch hinge barrel',(x,0,0),'H05'); cylinder(d,.034,.12,slot='steel',axis='X',n=16)
        d=detail(p,'hatch inner latch',(x,-.54,-.03),'H05'); box(d,(.06,.11,.04),slot='steel')
    p=group('D02')
    for entry in [d for d in details if d['group']=='D02' and d['label']=='inspection cover screw']:
        o=group(entry['node']); o.location.y=((- .10 if o.location.y<0 else .10)-.24)/.86
    rear_frame=empty('rig_rear_cap_frame'); keep_parent(rear_frame,p)
    for entry in [d for d in details if d['group']=='D02' and d['label']=='rear bustle layered cap']:
        s=1 if group(entry['node']).location.x>0 else -1
        d=clear(entry); shell(d,(.62,.54,.28),(s*.78,.72,.21),'armor',.83)
        cap=pivot('pose_rear_cap_'+('right' if s>0 else 'left'),rear_frame,(s*.9592,.8592,2.2416))
        keep_parent(d,cap); endpoint(cap,rotation=(0,s*math.radians(75),0))
    d=detail(p,'hatch fixed coaming',(0,(.47-.24)/.86,.345),'I02')
    for x in (-.34/.88,.34/.88): box(d,(.06/.88,.80/.86,.06),(x,0,0),'steel')
    for yy in (-.37/.86,.37/.86): box(d,(.74/.88,.06/.86,.06),(0,yy,0),'steel')

    # Corner track pods splay outward and tilt down onto ground in siege mode.
    for i in range(1,5):
        b,c=group(f'B0{i}'),group(f'C0{i}')
        s=-1 if i%2 else 1; front=-1 if i<=2 else 1
        carrier=pivot(f'pose_track_{i}',loc=tuple(b.location))
        keep_parent(b,carrier); keep_parent(c,carrier)
        endpoint(carrier,(s*1.58,front*1.74,.65),(-front*math.radians(14),0,-s*front*math.radians(34)))

    # Middle pods (E01/E02): in Siege Mode the outer middle armor retracts cleanly under the hull shoulder
    # (preventing any duplicate floating flap below A02's red winglet), the track cassette retracts into the bay
    # (max.x < -0.91), C-shaped beveled bay bolsters frame the dark hydraulic bay, and a heavy 3-tier articulated
    # hydraulic leg with prominent curved exterior hoses and massive 3D wedge talons plants onto the ground.
    for gid in ['E01','E02']:
        p=group(gid)
        old_support=[d for d in list(details) if d['group']==gid and ('folded' in d['label'] or d['label'] in ['support arm inset','support flexible hose','support hose coupling','exposed actuator rod'])]
        for old in old_support: discard(old)
        guard=pivot('pose_middle_guard_'+gid,p,(-.22,0,.27))
        pack=pivot('pose_middle_pack_'+gid,p)
        for entry in [d for d in list(details) if d['group']==gid]:
            obj=group(entry['node'])
            if entry['label']=='middle wrist locking rail': obj.location.x=-.61
            if entry['label'].startswith('middle ') and 'upper tread guard' not in entry['label']:
                keep_parent(obj,guard); covers.append(entry['id'])
            elif entry['label']!='track support yoke': keep_parent(obj,pack)
        fit_width(guard,1,.80)
        endpoint(guard,(-.72,0,.57),(0,math.pi/2,0))
        # The complete cassette rises in its external shoulder bay; never squeeze it into the crew tub.
        endpoint(pack,(0,0,.20),(0,0,0))

        # Fixed-size C-shaped outrigger bay; its complete collar slides on the shoulder rail.
        bay=pivot('pose_support_bay_'+gid,p,(-.50,0,-.02))
        d=detail(p,'outrigger bay recessed backplate',family='B07')
        for ry in (-.66,.66): box(d,(.12,.06,.62),(-.20,ry,.02),'dark')
        box(d,(.12,1.30,.06),(-.20,0,.74),'dark')
        for ry in (-.66,.66): box(d,(.12,.14,.06),(-.20,ry,-.28),'dark')
        keep_parent(d,bay); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        for s_y in (-1,1):
            d=detail(p,'outrigger bay curved cheek',family='B02')
            c_prof=[(s_y*.26,.70),(s_y*.78,.70),(s_y*.92,.14),(s_y*.92,-.18),(s_y*.74,-.34),(s_y*.30,-.34),(s_y*.42,-.20),(s_y*.54,-.10),(s_y*.54,.12),(s_y*.40,.22)]
            if s_y < 0: c_prof = list(reversed(c_prof))
            side(d,c_prof,.18,(-.08,0,.02),'armor',.014)
            outer_trim=[(s_y*.52,.24),(s_y*.80,.24),(s_y*.88,.08),(s_y*.88,-.12),(s_y*.74,-.24),(s_y*.52,-.24)]
            if s_y < 0: outer_trim = list(reversed(outer_trim))
            side(d,outer_trim,.22,(-.25,0,.02),'steel',.010)
            box(d,(.10,.18,.26),(-.20,s_y*.68,.02),'dark',.005)
            keep_parent(d,bay); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        d=detail(p,'outrigger bay upper cowl',family='B03')
        shell(d,(.4857,.88,.11),(-.1714,0,.745),'armor',.88)
        box(d,(.04,.32,.032),(-.35,0,.745),'accent',.003)
        keep_parent(d,bay); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        fit_width(bay,0,.70)
        endpoint(bay,(-1.45,0,-.02),(0,0,0),(1,1,1))

        # Heavy 3-tier articulated outrigger leg + sweeping exterior hoses + massive 3D anchor foot & wedge claws.
        leg=pivot('pose_support_arm_'+gid,p,(-.34,0,.28),(0,-math.radians(92),math.pi/2))
        d=detail(p,'support upper joint',family='G01')
        cylinder(d,.16,.62,slot='dark',axis='Y',n=32)
        ring(d,.18,.13,.66,slot='steel',axis='Y',n=32)
        for y_rib in (-.20,-.07,.07,.20):
            ring(d,.185,.16,.055,(0,y_rib,0),'armor','Y',28)
        keep_parent(d,leg); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)

        d=detail(p,'support upper shoulder housing',family='G02')
        shell(d,(.40,.54,.50),(-.02,0,-.25),'steel',.84)
        box(d,(.44,.38,.30),(-.04,0,-.25),'armor',.012)
        keep_parent(d,leg); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        for y in (-.26,.26):
            d=detail(p,'support shoulder rib',family='G03')
            box(d,(.34,.075,.46),(-.02,y,-.25),'armor',.008)
            keep_parent(d,leg); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        # Flexible service lines are socket-constrained by crucio_kinematic_rig, not rigid children of this arm.

        # Tier 2: Ribbed cylindrical-boxy knee drum (3 outer vertical ribs + circular end caps) & angled twin-piston shin.
        elbow=pivot('pose_support_elbow_'+gid,leg,(0,0,-.52),(0,math.radians(176),0))
        endpoint(elbow,rotation=(0,-math.radians(32),0))
        d=detail(p,'support knee knuckle',family='G04')
        cylinder(d,.19,.60,slot='dark',axis='Y',n=28)
        shell(d,(.38,.52,.34),(-.03,0,0),'steel',.86)
        for r_y in (-.14,0,.14):
            box(d,(.065,.065,.28),(-.21,r_y,0),'armor',.008)
        for s_y in (-1,1):
            cylinder(d,.16,.07,(-.01,s_y*.30,0),'armor','Y',24)
            ring(d,.18,.13,.06,(-.01,s_y*.31,0),'steel','Y',24)
            fastener(d,(-.01,s_y*.355,0),'Y',.028)
        keep_parent(d,elbow); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        for x in (-.12,.11):
            d=detail(p,'open support structural side rail',family='G03')
            box(d,(.12,.46,.38),(x,0,-.22),'steel',.010)
            keep_parent(d,elbow); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        d=detail(p,'support lower armored shin',family='G03')
        shell(d,(.36,.44,.34),(-.06,0,-.23),'armor',.84)
        shell(d,(.12,.34,.28),(-.22,0,-.23),'steel',.86)
        keep_parent(d,elbow); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        d=detail(p,'support actuator housing',family='G06')
        for ay in (-.13,.13):
            cylinder(d,.072,.24,(.17,ay,-.13),'armor',n=18)
            ring(d,.082,.058,.045,(.17,ay,-.23),'steel','Z',18)
        keep_parent(d,elbow); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        d=detail(p,'support actuator polished rod',family='G07')
        for ay in (-.13,.13):
            cylinder(d,.040,.24,(.17,ay,-.31),'steel',n=16)
        keep_parent(d,elbow); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
        for y in (-.24,.24):
            d=detail(p,'support guide link',family='G05')
            box(d,(.07,.05,.32),(-.08,y,-.23),'warning',.005)
            keep_parent(d,elbow); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)

        # Tier 3: Level horizontal ankle pedestal (52 - 32 - 20 = 0 deg) + massive 3D stomp base + twin 3D wedge talons.
        folded_parent=Euler((0,0,math.pi/2)).to_matrix()@Euler((0,math.radians(84),0)).to_matrix()
        wrist_fold=(folded_parent.inverted()@Euler((0,-math.pi/2,0)).to_matrix()).to_euler()
        wrist=pivot('pose_support_wrist_'+gid,elbow,(0,0,-.42),tuple(wrist_fold))
        endpoint(wrist,rotation=(0,math.radians(7),0))
        d=detail(p,'wrist knuckle',family='G08')
        collar_pts=[(-.30,-.38),(.24,-.34),(.30,-.18),(.30,.18),(.24,.34),(-.30,.38),(-.38,.20),(-.38,-.20)]
        plan(d,collar_pts,.11,(-.03,0,.075),'steel',.84)
        shell(d,(.42,.50,.05),(-.02,0,.095),'dark',.90)
        cylinder(d,.065,.56,(0,0,.055),'dark','Y',24)
        ring(d,.075,.050,.60,(0,0,.055),'steel','Y',24)
        keep_parent(d,wrist); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)

        # Massive 3D trapezoidal armored stomp base (bottom sole at z = -0.085, solid central wedge between claw roots).
        d=detail(p,'ground shoe center',family='G09')
        base_pts=[(-.48,-.26),(-.36,-.55),(.24,-.50),(.36,-.28),(.36,.28),(.24,.50),(-.36,.55),(-.48,.26),(-.54,0)]
        plan(d,base_pts,.036,(-.05,0,-.067),'dark',.96)
        plan(d,base_pts,.125,(-.05,0,-.005),'armor',.80)
        for s_y in (-1,1):
            shell(d,(.38,.18,.055),(-.06,s_y*.40,.065),'steel',.86)
        shell(d,(.24,.28,.075),(-.34,0,.015),'steel',.82)
        keep_parent(d,wrist); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)

        d=detail(p,'ground heel pad',family='G11')
        shell(d,(.26,.62,.115),(.26,0,-.027),'dark',.86)
        shell(d,(.20,.48,.05),(.24,0,.042),'armor',.88)
        keep_parent(d,wrist); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)

        # Splayed 3D tapered wedge talons with hardened dark spade soles & sloped raised steel top armor caps.
        claw_stations=[
            (.10,  [(-.18,-.085),(-.21,-.025),(-.14,.115),(.14,.115),(.21,-.025),(.18,-.085)]),
            (-.34, [(-.17,-.085),(-.195,-.028),(-.13,.085),(.13,.085),(.195,-.028),(.17,-.085)]),
            (-.78, [(-.105,-.085),(-.12,-.045),(-.08,.005),(.08,.005),(.12,-.045),(.105,-.085)]),
        ]
        cap_stations=[
            (-.04, [(-.12,.085),(-.095,.135),(.095,.135),(.12,.085)]),
            (-.34, [(-.11,.058),(-.085,.105),(.085,.105),(.11,.058)]),
            (-.66, [(-.07,.002),(-.055,.038),(.055,.038),(.07,.002)]),
        ]
        sole_pts=[(.08,-.20),(-.36,-.195),(-.80,-.115),(-.80,.115),(-.36,.195),(.08,.20)]
        for s_y,y_off in ((-1,-.36),(1,.36)):
            d=detail(p,'ground claw fork toe',family='G10')
            rot_z=(0,0,-s_y*math.radians(13))
            loc_c=(-.14,y_off,0)
            plan(d,sole_pts,.032,(-.14,y_off,-.069),'dark',.95,rotation=rot_z)
            loft_x(d,claw_stations,'armor',.011,loc_c,rot_z)
            loft_x(d,cap_stations,'steel',.008,loc_c,rot_z)
            cylinder(d,.068,.22,(-.12,y_off*.92,.02),'dark','X',18)
            keep_parent(d,wrist); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)

            toe=pivot(f'pose_support_toe_{gid}_{s_y}',wrist,(-.12,y_off,0))
            keep_parent(d,toe)
            toe.rotation_euler.z=s_y*math.radians(100)
            endpoint(toe,rotation=(0,0,0))

        fit_width(leg,1,.36)
        fit_width(pack,0,.68)
        for obj in list(pack.children): obj.location.x+=.15
        endpoint(leg,(-.53,0,.24),(0,math.radians(25),0),(1,1,1))

    # Common gun pivot (-28 deg authentic G05 artillery elevation), symmetric retracted red-pod 90mm side barrels,
    # and full-width straight-topped twin-jaw Crucio Shock Cannon.
    for gid,s in [('D04',-1),('D05',1)]:
        p=group(gid)
        p.scale=(p.scale.x*.70, 1.0, .88)
        p.location.x=s*.54
        o=group(find('inner guide rail',gid)['node']); o.location.x=0
        entry=find('inner barrel conduit',gid); d=clear(entry)
        hose(d,[(0,-.02,-.09),(0,-.35,-.10),(0,-.68,-.11),(0,-1.10,-.10)],.019,'steel')
        entry=find('side red badge',gid); position=tuple(group(entry['node']).location); d=clear(entry)
        shell(d,(.20,.72,.28),position,'accent',.86)
    gun=pivot('pose_gun',loc=(0,-.62,2.09))
    keep_parent(group('D03'),gun)
    endpoint(gun,rotation=(-math.radians(28),0,0))
    for gid,s in [('D04',-1),('D05',1)]:
        p=group(gid)
        side_piv=pivot('pose_side_gun_'+gid,gun,(s*.54,-.05,0))
        keep_parent(p,side_piv)
        endpoint(side_piv,(s*1.08,side_piv.location.y+.38,side_piv.location.z-.09),(0,0,-s*math.radians(2)))
        # Fixed-length inner sleeve and sliding forward jacket: the tank muzzle
        # clears the front track noses by about .19 model units; siege retracts it.
        barrel=pivot('pose_tank_barrel_'+gid,p)
        moving={'hollow faceted cannon shroud','deep rectangular bore shadow','upper shroud panel gap',
                'sculpted top cannon cover','inset front face channel','front channel rib',
                'narrow green muzzle slot','barrel front shroud seam','shroud lock bracket','shroud lower seam'}
        for entry in [d for d in details if d['group']==gid and d['label'] in moving]:
            keep_parent(group(entry['node']),barrel)
        barrel.location.y=-1.04
        endpoint(barrel,location=(0,0,0))
        d=detail(p,'fixed telescopic tank cannon sleeve',family='F04')
        for x in (-.0675,.0675): box(d,(.025,1.08,.10),(x,-.42,0),'steel',.004)
        for z in (-.046,.046): box(d,(.16,1.08,.018),(0,-.42,z),'steel',.003)
        for x in (-.04,.04): box(d,(.014,.94,.008),(x,-.44,.05),'dark',.001)

    p=group('D03')
    d=clear(find('broad recessed gun cradle','D03'))
    for x in (-1.54,1.54): box(d,(.12,1.80,.44),(x,.54,0),'dark')
    box(d,(3.0,.10,.10),(0,1.42,-.16),'steel')
    d=clear(find('trunnion shaft','D03'))
    for x in (-1.58,1.58): cylinder(d,.18,.18,(x,0,0),'steel','X',32)
    for entry in [d for d in details if d['group']=='D03' and d['label']=='trunnion outer cap']:
        o=group(entry['node']); o.location.x=math.copysign(1.67,o.location.x)
    # The central spine follows the tank muzzle line with its own fixed-size nested slide.
    d=clear(find('central spine','D03'))
    for x in (-.12,.12): box(d,(.02,1.42,.14),(x,-.58,.04),'armor',.003)
    for z in (-.02,.10): box(d,(.22,1.42,.02),(0,-.58,z),'steel',.003)
    receiver=pivot('pose_central_receiver',p)
    keep_parent(d,receiver); endpoint(receiver,location=(0,1.25,0))
    spine=pivot('pose_tank_central_spine',receiver,(0,-1.04,0))
    endpoint(spine,location=(0,0,0))
    d=detail(p,'sliding central cannon spine',family='F03')
    box(d,(.18,1.265,.065),(0,-.7525,.04),'steel',.005)
    box(d,(.20,.07,.085),(0,-1.35,.04),'armor',.004)
    for y in (-.45,-.65,-.85,-1.05): box(d,(.12,.025,.012),(0,y,.078),'dark',.002)
    keep_parent(d,spine); d.location=(0,0,0)
    stage1=pivot('pose_shock_stage_1',p,(0,1.12,-.10))
    stage2=pivot('pose_shock_stage_2',stage1,(0,-.02,.01))
    # Stage 1: Wide stepped breech cheeks with sleek longitudinal red accent stripes, front vertical red heat-sink
    # slits (G05 front), central armored spine rib, and twin glowing green plasma channels.
    for s in (-1,1):
        d=detail(p,'shock cannon breech cheek',family='F10'); covers.append(d.name)
        shell(d,(.16,.98,.36),(s*.72,-.48,.02),'armor',.86)
        shell(d,(.16,.88,.13),(s*.72,-.48,.19),'steel',.88)
        box(d,(.06,.72,.20),(s*.63,-.48,.02),'steel',.008)
        box(d,(.035,.58,.052),(s*.652,-.46,.07),'accent',.003)
        box(d,(.12,.04,.20),(s*.72,-.97,-.02),'dark',.004)
        for rx in (-.028,.028):
            box(d,(.022,.045,.14),(s*.72+rx,-.975,-.02),'accent',.002)
        keep_parent(d,stage1); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
    d=detail(p,'shock cannon breech trough',family='F07'); covers.append(d.name)
    box(d,(.48,.92,.08),(0,-.46,-.26),'dark')
    shell(d,(.15,.86,.03),(0,-.48,-.20),'steel',.88)
    for x in (-.205,.205): shell(d,(.04,.32,.11),(x,-.16,.13),'steel',.86)
    for x_line in (-.12,.12):
        box(d,(.028,.76,.012),(x_line,-.52,-.177),'light',.002)
    keep_parent(d,stage1); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)

    # Stage 2: Overlapping telescopic tail (zero seam gap with Stage 1), straight-topped massive rectangular twin jaws,
    # outer vertical muzzle fin blades (G05 front), horizontal outer barrel groove, and 2x5 inner perforated shock grids.
    for s in (-1,1):
        d=detail(p,'telescopic shock cannon rail',family='F10'); covers.append(d.name)
        jaw_prof=[(-1.14,-.15),(.12,-.15),(.12,.18),(-1.08,.18),(-1.18,.06),(-1.18,-.05)]
        side(d,jaw_prof,.21,(s*.35,0,.02),'steel',.011)
        box(d,(.17,1.10,.07),(s*.35,-.50,.175),'armor',.008)
        box(d,(.19,1.10,.08),(s*.35,-.45,-.105),'armor',.008)
        # Outer vertical muzzle blade crest (G05 front & top views).
        fin_prof=[(-1.12,.16),(-.72,.16),(-.80,.245),(-1.08,.245)]
        side(d,fin_prof,.055,(s*.425,0,.02),'steel',.006)
        box(d,(.04,1.02,.052),(s*.448,-.58,.03),'dark',.003)
        box(d,(.036,.58,.23),(s*.25,-.84,.02),'dark',.003)
        for r in range(2):
            for c_idx in range(5):
                box(d,(.042,.052,.048),(s*.245,-.64-c_idx*.10,-.03+r*.10),'armor',.003)
        box(d,(.035,.018,.045),(s*.35,-1.182,.01),'light',.001)
        keep_parent(d,stage2); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
    d=detail(p,'shock cannon forward cradle bridge',family='F04'); covers.append(d.name)
    shell(d,(.52,.72,.14),(0,-.28,-.105),'armor',.88)
    box(d,(.48,.28,.18),(0,-.52,-.04),'dark',.006)
    for c_idx in range(5):
        box(d,(.052,.045,.065),(-.16+c_idx*.08,-.665,-.04),'steel',.003)
    for x_line in (-.10,.10):
        box(d,(.026,.58,.022),(x_line,-.22,-.028),'light',.002)
    keep_parent(d,stage2); d.location=(0,0,0); d.rotation_euler=(0,0,0); d.scale=(1,1,1)
    endpoint(stage1,(0,-.58,-.10),(0,0,0),(1,1,1))
    endpoint(stage2,(0,-.96,.01),(0,0,0),(1,1,1))

    # The load-bearing U frame and trunnions belong to the stationary turret,
    # while all three cannon groups remain siblings on the elevation carrier.
    fixed=empty('rig_static_gun_cradle',(0,-.62,2.09))
    keep_parent(fixed,group('D02'))
    old_part=next(v for v in parts if v['id']=='D03'); new_part=next(v for v in parts if v['id']=='D02')
    for entry in [d for d in details if d['group']=='D03' and d['label'] in ('broad recessed gun cradle','trunnion shaft','trunnion outer cap')]:
        obj=group(entry['node']); keep_parent(obj,fixed)
        old_part['detailIds'].remove(entry['id'])
        serial=max(int(v.rsplit('_',1)[-1]) for v in new_part['detailIds'])+1
        name=f'D02_{serial:03d}'; obj.name=name
        entry.update(id=name,node=name,group='D02'); new_part['detailIds'].append(name)
        new_part['slots']=sorted(set(new_part['slots']+entry['slots']))

    from crucio_kinematic_rig import build_rig,solve_rig
    kinematics=build_rig(ctx,group,keep_parent)
    kinematics['motionRanges']={}
    for o in controlled:
        n=o.name
        bounds=([.05,.20] if 'rear_cap' in n else [0,.40] if n.startswith('pose_track_') else [0,.16] if 'middle_guard' in n else
                [.12,.27] if 'middle_pack' in n else [.16,.24] if 'support_bay' in n else [.25,.75] if 'support_arm' in n else
                [.42,.80] if 'support_elbow' in n else [.55,.85] if 'support_wrist' in n else
                [.80,.96] if 'support_toe' in n else [.20,.40] if 'tank_barrel' in n else
                [.20,.40] if 'tank_central' in n or 'central_receiver' in n else [0,.20] if 'side_gun' in n else
                [.45,.80] if 'shock_stage_1' in n else [.65,.95] if 'shock_stage_2' in n else
                [.70,1] if n=='pose_gun' else [0,1])
        kinematics['motionRanges'][n]=bounds
    kinematics['supportSwing']={'start':.24,'end':.96,'outward':.60,'lift':.10}
    kinematics['guardSwing']=.25
    kinematics['positionRanges']={name:{'0':[0,.08],'2':[.10,.20]} for name in ('pose_side_gun_D04','pose_side_gun_D05')}
    for name in ('pose_middle_guard_E01','pose_middle_guard_E02'):
        kinematics['motionRanges'][name]=[.06,.16]
        kinematics['positionRanges'][name]={'0':[0,.05]}
    kinematics['footCeiling']=1.26
    from crucio_clearance_ports import cut_clearance_ports,cut_guard_frame_slots,lighten_static_frame
    cut_guard_frame_slots(ctx)
    cut_clearance_ports()
    lighten_static_frame()
    # A roof bridge supports the reseated rear armor above the real pod wells.
    d=detail(group('C06'),'rear wheelwell roof bridge',family='A07')
    for x in (-.76,.76): box(d,(.72,1.02,.03),(x,0,.225),'steel',.006)
    for y in (-.48,.48): box(d,(.80,.06,.03),(0,y,.225),'steel',.004)

    # Ground each tilted pod and claw precisely at the static siege endpoint.
    rest={o.name:basis(o) for o in controlled}
    for name,m in siege.items(): group(name).matrix_basis=m
    bpy.context.view_layer.update()
    for i in range(1,5):
        carrier=group(f'pose_track_{i}')
        b=group(f'B0{i}')
        points=[]
        dynamic={name for c in kinematics['chains'] for name in c['nodes']} | {c[key] for c in kinematics['actuators'] for key in ('barrel','rod')}
        for child in b.children_recursive:
            if child.type=='MESH' and child.parent.name not in dynamic: points.extend(child.matrix_world@Vector(c) for c in child.bound_box)
        carrier.location.z-=min(v.z for v in points)
        siege[carrier.name]=basis(carrier)
    for gid in ['E01','E02']:
        shoulder=group('pose_support_arm_'+gid)
        claw_pts=[]
        for d_entry in details:
            if d_entry['group']==gid and any(w in d_entry['label'] for w in ('ground shoe center','ground claw fork toe','ground heel pad')):
                for child in group(d_entry['node']).children_recursive:
                    if child.type=='MESH': claw_pts.extend(child.matrix_world@Vector(c) for c in child.bound_box)
        shoulder.location.z-=min(v.z for v in claw_pts)
        siege[shoulder.name]=basis(shoulder)
    for o in controlled: o.matrix_basis=rest[o.name]
    bpy.context.view_layer.update()
    solve_rig(kinematics)

    # glTF local transform conversion: Blender +Z up -> glTF +Y up.
    convert=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
    def encode(m):
        t,r,s=(convert@m@convert.inverted()).decompose()
        return {'position':list(t),'quaternion':[r.x,r.y,r.z,r.w],'scale':list(s)}
    poses={'tank':{k:encode(v) for k,v in rest.items()},'siege':{k:encode(siege.get(k,v)) for k,v in rest.items()}}
    closed=encode(basis(group('F02')))
    opened=encode(Matrix.LocRotScale(Vector(group('F02').location),Euler((-math.radians(105),0,0)),Vector((1,1,1))))
    inspection={'coverGroups':['C05','C06','D02','F02','F03'],'coverDetails':covers,'hatches':[{'id':'commander_hatch','node':'F02','closed':closed,'open':opened}]}
    return poses,inspection,kinematics
