"""Original fan kit v2: expert physical parts / normal assembly groups.
Blender 3.6 --background --python scripts/workshop/build_crucio.py
Blender Z up, front -Y. No extracted game assets. See quality notes for references.
"""
import bpy
import json
import math
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/workshop/crucio'
SOURCE = ROOT / 'content/workshop'
OUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.frame_start, scene.frame_end, scene.render.fps = 1, 193, 24
parts, details, rigs = [], [], {}

def material(name, color, metallic, rough, emission=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Metallic'].default_value = metallic
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Emission'].default_value = (*color, 1)
    bs.inputs['Emission Strength'].default_value = emission
    return m

mats = {
    'armor': material('armor', (.12, .22, .28), .48, .43),
    'steel': material('steel', (.29, .34, .36), .78, .33),
    'dark': material('dark', (.024, .034, .039), .24, .68),
    'light': material('light', (.12, .72, .53), .18, .25, 1.4),
    'accent': material('accent', (.65, .26, .07), .32, .52),
}

def empty(name, loc=(0,0,0), parent=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(o)
    o.parent = parent
    o.location = loc
    return o

def rig(name, loc=(0,0,0), parent=None):
    o = empty('rig_' + name, loc, parent)
    rigs[name] = o
    return o

def group(id, ko, en, loc, deps, symmetry=None, parent=None):
    o = empty(id, loc, parent)
    p = {'id': id, 'node': id, 'name': {'ko': ko, 'en': en}, 'dependsOn': deps,
         'slots': [], 'detailIds': []}
    if symmetry: p['symmetry'] = symmetry
    parts.append(p)
    return o

def detail(group, name, loc=(0,0,0), parent=None):
    p = next(p for p in parts if p['id'] == group.name)
    id = f"{group.name}_{len(p['detailIds']) + 1:02d}"
    o = empty(id, loc, parent if parent is not None else group)
    p['detailIds'].append(id)
    details.append({'id': id, 'node': id, 'group': group.name, 'label': name, 'slots': []})
    return o

def finish(o, parent, slot, bevel=0):
    if bevel:
        mod = o.modifiers.new('Molded bevel', 'BEVEL')
        mod.width, mod.segments = bevel, 1 if bevel <= .01 else 2
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)
        o.data.use_auto_smooth = True
        mod = o.modifiers.new('Weighted panel normals', 'WEIGHTED_NORMAL')
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.parent = parent
    o.data.materials.append(mats[slot])
    o.name = parent.name + '__' + slot + str(len(parent.children))
    d = next(d for d in details if d['id'] == parent.name)
    p = next(p for p in parts if p['id'] == d['group'])
    for target in (d,p):
        if slot not in target['slots']: target['slots'].append(slot)
    return o

def box(p, size, loc=(0,0,0), slot='armor', bevel=.018):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.location, o.scale = loc, size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, p, slot, min(bevel, min(size)*.23))

def armor(p, size, loc=(0,0,0), taper=.78, sweep=.12, slot='armor'):
    """Eight-sided sloped shell; bevels don't substitute for the primary silhouette."""
    w,l,h = size
    def ring(width, length, z, dy):
        x,y,c=width/2,length/2,min(width,length)*.13
        return [(a,b+dy,z) for a,b in [(-x+c,-y),(x-c,-y),(x,-y+c),(x,y-c),(x-c,y),(-x+c,y),(-x,y-c),(-x,-y+c)]]
    vertices=ring(w,l,-h/2,0)+ring(w*taper,l*.87,h/2,sweep)
    faces=[tuple(reversed(range(8))),tuple(range(8,16))]+[(i,(i+1)%8,(i+1)%8+8,i+8) for i in range(8)]
    data=bpy.data.meshes.new('Faceted shell')
    data.from_pydata(vertices,[],faces); data.update()
    o=bpy.data.objects.new('shell',data); bpy.context.collection.objects.link(o)
    o.location=loc
    return finish(o,p,slot,.016)

def cyl(p, r, length, loc=(0,0,0), slot='steel', axis='Z', vertices=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=r,depth=length)
    o=bpy.context.object; o.location=loc
    if axis=='X': o.rotation_euler[1]=math.pi/2
    if axis=='Y': o.rotation_euler[0]=math.pi/2
    return finish(o,p,slot,.008 if r >= .05 else 0)

def tube(p, outer, inner, length, loc=(0,0,0), slot='steel', axis='Y'):
    # True annular muzzle, with visible bore; four concentric rings.
    verts=[]; n=24
    for y,r in [(-length/2,outer),(length/2,outer),(-length/2,inner),(length/2,inner)]:
        verts.extend([(r*math.cos(i*2*math.pi/n), y, r*math.sin(i*2*math.pi/n)) for i in range(n)])
    faces=[]
    for a,b in [(0,1),(2,3),(0,2),(1,3)]:
        for i in range(n):
            j=(i+1)%n; faces.append((a*n+i,a*n+j,b*n+j,b*n+i))
    data=bpy.data.meshes.new('Bored sleeve'); data.from_pydata(verts,[],faces); data.update()
    o=bpy.data.objects.new('tube',data); bpy.context.collection.objects.link(o); o.location=loc
    if axis=='X': o.rotation_euler[2]=math.pi/2
    if axis=='Z': o.rotation_euler[0]=math.pi/2
    return finish(o,p,slot)

def bolts(p, points, axis='Z'):
    for pt in points: cyl(p,.027,.025,pt,'steel',axis,6)

# Low central hull with separate frame, bulkheads and service modules.
p=group('A01','하부 섀시','Lower chassis',(0,0,.59),[])
d=detail(p,'keel tub'); armor(d,(2.22,3.42,.4),taper=.87,slot='dark')
for s in (-1,1):
    d=detail(p,'longitudinal frame rail',(s*.94,0,0)); box(d,(.16,3.3,.28),slot='steel'); bolts(d,[(0,y,.15) for y in (-1.3,-.5,.5,1.3)])
for y in (-1.2,0,1.2):
    d=detail(p,'suspension crossmember',(0,y,-.04)); box(d,(2.55,.22,.18),slot='steel')
p=group('A02','차체 프레임','Chassis frame',(0,0,1.02),['A01'])
d=detail(p,'upper deck'); armor(d,(2.18,3.25,.31),taper=.92,slot='dark')
d=detail(p,'engine block',(0,.85,.22)); box(d,(1.24,.8,.44),slot='steel'); bolts(d,[(x,y,.24) for x in (-.5,.5) for y in (-.3,.3)])
d=detail(p,'power cell',(0,-.15,.18)); cyl(d,.36,.8,axis='Y',slot='dark'); tube(d,.39,.35,.08,(0,-.35,0),slot='accent')
for y in (-.73,.4):
    d=detail(p,'bulkhead',(0,y,.18)); box(d,(1.9,.12,.35),slot='steel')
d=detail(p,'turret coupling flange',(0,0,.25)); cyl(d,.8,.12,vertices=32); cyl(d,.65,.14,slot='dark',vertices=32)
for s in (-1,1):
    d=detail(p,'equipment pack',(s*.73,-.35,.2)); box(d,(.26,.6,.25),slot='accent'); box(d,(.3,.1,.28),slot='dark')

# Four pods. Both the track and its armor inherit ONE carrier pivot.
for i,(s,y) in enumerate([(-1,-1.05),(1,-1.05),(-1,1.05),(1,1.05)],1):
    pair=i+1 if i%2 else i-1
    label=['좌전방','우전방','좌후방','우후방'][i-1]
    en=['Front left','Front right','Rear left','Rear right'][i-1]
    carrier=rig(f'pod{i}',(s*1.64,y,.43))
    p=group(f'B0{i}',label+' 궤도',en+' track',(0,0,0),['A01'],f'B0{pair}',carrier)
    d=detail(p,'inner suspension cage'); box(d,(.72,1.75,.45),slot='dark',bevel=.1)
    d=detail(p,'outer wheel cheek',(s*.48,0,0)); armor(d,(.09,1.42,.34),taper=.9,slot='steel')
    for yy in (-.5,0,.5):
        d=detail(p,'road wheel',(0,yy,-.01)); cyl(d,.265,1.0,axis='X',vertices=24); cyl(d,.18,1.025,slot='dark',axis='X'); cyl(d,.075,1.04,slot='accent',axis='X',vertices=12)
    for yy in (-.72,.72):
        d=detail(p,'idler sprocket',(0,yy,.01)); cyl(d,.31,.94,slot='dark',axis='X',vertices=16); cyl(d,.19,.98,axis='X',vertices=16)
        for a in range(10):
            angle=a*math.tau/10
            o=box(d,(.96,.09,.07),(0,.3*math.cos(angle),.3*math.sin(angle)),'steel',.006); o.rotation_euler[0]=angle
    # Four physically separable belt runs, each assembled from repeated tread links.
    for top in (-1,1):
        d=detail(p,'upper belt run' if top>0 else 'lower belt run')
        for j in range(11):
            yy=-.72+j*.144
            box(d,(1.04,.115,.07),(0,yy,top*.385),'steel',.006)
            for s2 in (-1,1): box(d,(.15,.085,.025),(s2*.34,yy,top*.427),'dark',.003)
    for end in (-1,1):
        d=detail(p,'curved belt run')
        for j in range(9):
            a=-math.pi/2+j*math.pi/8
            o=box(d,(1.04,.12,.07),(0,end*(.72+.31*math.cos(a)),.385*math.sin(a)),'steel',.006)
            o.rotation_euler[0]=-end*a
    for yy in (-.5,0,.5):
        d=detail(p,'axle bearing',(0,yy,-.01)); cyl(d,.12,1.09,axis='X',slot='dark'); bolts(d,[(s*.56,.07,.06),(s*.56,-.07,-.06)],'X')
    d=detail(p,'telescoping carrier arm',(-s*.62,0,.13)); box(d,(.72,.28,.2),slot='steel'); box(d,(.38,.16,.1),(-s*.44,0,0),'dark')
    # Detailed independent shell pieces over the same carrier pivot.
    p=group(f'C0{i}',label+' 궤도 장갑',en+' track armor',(0,0,.51),[f'B0{i}'],f'C0{pair}',carrier)
    d=detail(p,'fender underframe'); armor(d,(1.18,1.98,.12),taper=.96,slot='dark')
    d=detail(p,'sloped crown shell',(0,0,.14)); armor(d,(1.18,1.9,.28),taper=.73,sweep=.06)
    d=detail(p,'outer skirt',(s*.53,0,-.02)); armor(d,(.16,1.6,.3),taper=.75); bolts(d,[(s*.09,yy,0) for yy in (-.55,0,.55)],'X')
    d=detail(p,'front bumper',(0,-.93,-.02)); armor(d,(1.12,.24,.27),taper=.8,sweep=0,slot='steel')
    d=detail(p,'rear bumper',(0,.89,-.02)); armor(d,(1.08,.19,.2),taper=.85,slot='steel')
    d=detail(p,'marker lamp',(0,-1.065,.04)); box(d,(.38,.055,.13),slot='dark'); box(d,(.26,.025,.065),(0,-.033,0),'light',.005)
    d=detail(p,'cooling grille',(0,.12,.29)); box(d,(.56,.85,.025),slot='dark',bevel=.006)
    for j in range(7): box(d,(.5,.035,.025),(0,-.23+j*.105,.02),'steel',.005)
    d=detail(p,'service access panel',(0,-.47,.28)); armor(d,(.54,.26,.035),taper=.92,sweep=0); bolts(d,[(x,y,.025) for x in (-.19,.19) for y in (-.07,.07)])

p=group('C05','전면 경사 장갑','Sloped glacis',(0,-1.25,1.12),['A02'])
d=detail(p,'glacis main shell'); armor(d,(1.94,1.05,.38),taper=.72,sweep=.17)
for s in (-1,1):
    d=detail(p,'reinforcement rib',(s*.68,0,.2)); armor(d,(.14,.74,.12),taper=.8,slot='steel')
for s in (-1,1):
    d=detail(p,'headlight',(s*.55,-.5,-.05)); box(d,(.27,.08,.15),slot='dark'); box(d,(.19,.025,.075),(0,-.052,0),'light',.005)
p=group('C06','후면 엔진 커버','Engine cover',(0,1.14,1.2),['A02'])
d=detail(p,'engine cowling'); armor(d,(1.95,1.04,.22),taper=.86)
d=detail(p,'engine vent insert',(0,0,.13)); box(d,(1.4,.8,.04),slot='dark')
for j in range(8): box(d,(1.3,.045,.035),(0,-.35+j*.1,.035),'steel',.006)
for s in (-1,1):
    d=detail(p,'side engine guard',(s*.86,.04,.1)); armor(d,(.18,.89,.2),taper=.8)

lift=rig('turret_lift',(0,0,1.42))
p=group('D01','포탑 회전 베이스','Turret bearing',(0,0,0),['A02'],parent=lift)
d=detail(p,'bearing lower ring'); cyl(d,.87,.18,vertices=40,slot='dark')
d=detail(p,'bearing upper flange',(0,0,.14)); cyl(d,.79,.12,vertices=40); tube(d,.8,.66,.08,axis='Z')
d=detail(p,'azimuth gear'); cyl(d,.91,.09,(0,0,-.04),slot='steel',vertices=32)
for j in range(16):
    a=j*math.tau/16; box(d,(.065,.065,.1),(.9*math.cos(a),.9*math.sin(a),-.03),'dark',.005)
p=group('D02','포탑 본체','Turret housing',(0,.14,.48),['D01'],parent=lift)
d=detail(p,'turret lower basket'); armor(d,(1.82,1.82,.4),taper=.84,slot='dark')
d=detail(p,'sloped turret crown',(0,.08,.3)); armor(d,(1.96,1.69,.48),taper=.69,sweep=.17)
for s in (-1,1):
    d=detail(p,'turret cheek',(s*.87,-.13,.06)); armor(d,(.38,1.26,.44),taper=.8,sweep=.1); box(d,(.024,.37,.065),(s*.18,-.15,.05),'light',.005)
for s in (-1,1):
    d=detail(p,'rear bustle',(s*.49,.81,.12)); armor(d,(.56,.44,.4),taper=.84,slot='steel')
    for j in range(3): box(d,(.35,.035,.035),(0,.2,-.07+j*.09),'dark',.004)
d=detail(p,'roof hatch',(0,.24,.57)); cyl(d,.3,.07,vertices=16); box(d,(.24,.055,.05),(0,0,.06),'steel')
d=detail(p,'front sight housing',(0,-.56,.48)); armor(d,(.48,.36,.15),taper=.8); box(d,(.29,.025,.05),(0,-.17,.04),'light',.005)

# A common trunnion, not separately interpolated barrel world positions.
gun=rig('gun_elevation',(0,-.62,.52),lift)
p=group('D03','포신 요동축','Gun cradle',(0,0,0),['D02'],parent=gun)
d=detail(p,'cradle saddle'); armor(d,(1.27,.7,.48),taper=.84)
d=detail(p,'trunnion shaft'); cyl(d,.2,1.48,axis='X'); cyl(d,.13,1.52,axis='X',slot='dark')
d=detail(p,'shock cannon chamber',(0,-.26,.04)); tube(d,.25,.17,.64); box(d,(.35,.35,.18),(0,-.07,.23),'dark')
shock=rig('shock_extension',(0,-.47,0),p)
d=detail(p,'shock cannon telescopic sleeve',parent=shock); tube(d,.21,.14,.96,(0,-.48,0)); tube(d,.28,.17,.22,(0,-1.03,0)); tube(d,.17,.135,.25,(0,-1.18,0),'dark')
for i,s in enumerate((-1,1),1):
    slide=rig(f'barrel{i}',(s*.39,-.42,0),gun)
    p=group(f'D0{i+3}','좌측 포신' if s<0 else '우측 포신','Left barrel' if s<0 else 'Right barrel',(0,0,0),['D03'],f'D0{5 if s<0 else 4}',slide)
    d=detail(p,'barrel breech'); armor(d,(.47,.61,.42),taper=.85,slot='steel')
    d=detail(p,'tapered barrel shroud',(0,-.72,0)); armor(d,(.43,1.06,.34),taper=.8,sweep=.03)
    d=detail(p,'vented thermal rail',(0,-.66,.21)); box(d,(.16,1.05,.07),slot='dark')
    for j in range(6): box(d,(.17,.035,.025),(0,-.42+j*.15,.05),'steel',.004)
    d=detail(p,'barrel energy conduit',(0,-.66,.29)); box(d,(.06,.84,.025),slot='light',bevel=.004)
    d=detail(p,'bored muzzle brake',(0,-1.34,0)); armor(d,(.53,.36,.42),taper=.91,slot='steel'); tube(d,.16,.108,.21,(0,-.25,0),'dark'); tube(d,.145,.108,.08,(0,-.365,0))

# Four deployable feet in two normal groups. Each leg has a rotating beam,
# a sliding jack and a foot whose bottom reaches ground after the pod clears.
for i,s in enumerate((-1,1),1):
    p=group(f'E0{i}','좌측 공성 지지대' if s<0 else '우측 공성 지지대','Left siege braces' if s<0 else 'Right siege braces',(0,0,0),['A01'],f'E0{2 if s<0 else 1}')
    for j,y in enumerate((-1.1,1.1),1):
        pivot=rig(f'brace{i}{j}',(s*.74,y,.73),p)
        d=detail(p,'outrigger hinge',parent=pivot); cyl(d,.17,.34,axis='Z'); bolts(d,[(x,0,.18) for x in (-.1,.1)])
        d=detail(p,'outrigger box beam',parent=pivot); armor(d,(1.12,.24,.23),(s*.51,0,0),taper=.88,slot='steel'); box(d,(.68,.1,.1),(s*.5,0,.14),'dark')
        jack=rig(f'jack{i}{j}',(s*1.04,0,0),pivot)
        d=detail(p,'telescopic jack',parent=jack); cyl(d,.095,.49,(0,0,-.12)); cyl(d,.135,.22,(0,0,.08),'dark'); cyl(d,.055,1.0,(-s*.5,0,.08),'steel','X')
        d=detail(p,'stabilizer ground shoe',parent=jack); armor(d,(.6,.43,.12),(0,0,-.41),taper=.9,slot='dark'); box(d,(.42,.26,.03),(0,0,-.325),'accent',.01)

p=group('F01','후방 배기 모듈','Exhaust module',(0,1.66,1.16),['C06'])
for s in (-1,1):
    d=detail(p,'exhaust housing',(s*.61,0,0)); armor(d,(.46,.4,.49),taper=.86,slot='dark')
    d=detail(p,'exhaust slatted cap',(s*.61,.21,0))
    for j in range(4): box(d,(.34,.06,.035),(0,0,-.14+j*.09),'steel',.005)
p=group('F02','상부 센서','Sensor hatch',(0,.51,1.12),['D02'],parent=lift)
d=detail(p,'sensor plinth'); cyl(d,.22,.08,vertices=16)
d=detail(p,'sensor shell',(0,-.04,.12)); armor(d,(.33,.27,.18),taper=.78,slot='dark')
d=detail(p,'sensor lens',(0,-.176,.14)); box(d,(.21,.018,.065),slot='light',bevel=.003)
p=group('F03','안테나','Antenna',(.69,.65,.98),['D02'],parent=lift)
d=detail(p,'antenna socket'); cyl(d,.075,.14); cyl(d,.045,.1,(0,0,.12),'dark')
d=detail(p,'antenna mast'); cyl(d,.016,.69,(0,0,.47),'dark',vertices=8); cyl(d,.03,.06,(0,0,.83),'accent',vertices=8)

# Keep each physical detail selectable as a mesh, while joining its submeshes.
# Material groups are preserved; this lowers object traversal and draw overhead.
for d in details:
    root=bpy.data.objects[d['node']]
    meshes=[c for c in root.children if c.type=='MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active=meshes[0]
    bpy.ops.object.join()
    merged=bpy.context.object
    # Preserve the explicit part pivot by keeping its empty and a joined child mesh.
    merged.name=d['id']+'__mesh'

def smooth(t, a, b):
    x=max(0,min(1,(t-a)/(b-a)))
    return x*x*(3-2*x)

def animate(o, samples):
    for frame,loc,angle in samples:
        o.location=loc
        o.rotation_mode='QUATERNION'
        from mathutils import Euler
        o.rotation_quaternion=Euler(angle).to_quaternion()
        o.keyframe_insert(data_path='location',frame=frame)
        o.keyframe_insert(data_path='rotation_quaternion',frame=frame)
    action=o.animation_data.action
    for curve in action.fcurves:
        for point in curve.keyframe_points: point.interpolation='LINEAR'
    track=o.animation_data.nla_tracks.new(); track.name='deploy'
    track.strips.new('deploy',1,action); o.animation_data.action=None

rest={name: o.location.copy() for name,o in rigs.items()}
for name,o in rigs.items():
    samples=[]
    for frame in range(1,194,2):
        t=(frame-1)/192; loc=rest[name].copy(); rot=[0,0,0]
        if name.startswith('pod'):
            i=int(name[-1]); s=-1 if i%2 else 1; front=-1 if i<=2 else 1
            f=smooth(t,.06,.4)
            loc.x+=s*.6*f; loc.y+=front*.18*f
            rot[2]=-s*front*math.radians(10)*f
        elif name=='turret_lift':
            loc.z+=.2*smooth(t,.32,.56)
        elif name=='gun_elevation':
            # Forward is -Y: NEGATIVE rotation raises the barrel.
            rot[0]=-math.radians(38)*smooth(t,.45,.84)
        elif name=='shock_extension':
            loc.y-=.78*smooth(t,.65,.95)
        elif name.startswith('barrel'):
            s=-1 if name[-1]=='1' else 1
            loc.x+=s*.14*smooth(t,.4,.66)
            loc.y+=.13*smooth(t,.4,.66)
        elif name.startswith('brace'):
            s=-1 if name[5]=='1' else 1
            front=-1 if name[6]=='1' else 1
            rot[2]=s*front*math.radians(90-30*smooth(t,.48,.72))
        elif name.startswith('jack'):
            s=-1 if name[4]=='1' else 1
            loc.x+=s*.94*smooth(t,.3,.5)
            loc.z-=.26*smooth(t,.72,.9)
        samples.append((frame,loc,rot))
    animate(o,samples)

scene.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'crucio.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUT/'crucio-v2.glb'),export_format='GLB',export_animations=True,export_nla_strips=True,export_force_sampling=True)
kit={'kitId':'terran.crucio.fan.v1','assetVersion':2,'compatibleAssetVersions':[1],
     'asset':'/workshop/crucio/crucio-v2.glb','parts':parts,'details':details,'clips':['deploy'],
     'mechanism':{'duration':8,'phases':[{'at':0,'ko':'잠금 해제','en':'Unlock'}, {'at':.06,'ko':'궤도 전개','en':'Spread tracks'}, {'at':.3,'ko':'지지대 전개','en':'Deploy braces'}, {'at':.45,'ko':'포신 상승','en':'Elevate cannon'}, {'at':.65,'ko':'공성 포신 전개','en':'Extend shock cannon'}, {'at':.95,'ko':'자세 고정','en':'Lock pose'}]}}
# Migrate colors from v1 even when the newly split group changes its visible slots.
legacy=json.loads((OUT/'kit.json').read_text(encoding='utf-8')) if (OUT/'kit.json').exists() else None
if legacy and legacy.get('assetVersion')==1:
    kit['legacySlots']={p['id']:p['slots'] for p in legacy['parts']}
elif legacy:
    kit['legacySlots']=legacy.get('legacySlots',{})
(OUT/'kit.json').write_text(json.dumps(kit,ensure_ascii=False,indent=2),encoding='utf-8')
print('WORKSHOP:',len(parts),'normal groups;',len(details),'expert physical parts; duration 8 seconds')
