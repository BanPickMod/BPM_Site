"""Independently authored, reference-led Crucio static tank master.

G01 defines silhouette; cinematic references inform exposed surface construction.
No extracted game geometry/textures. Blender Z up, front -Y. Animation deferred.
"""
import bpy
import bmesh
import json
import math
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/workshop/crucio'
SOURCE = ROOT / 'content/workshop'
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
parts, details, cache = [], [], {}

def material(name, color, metal, rough, glow=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Emission'].default_value = (*color, 1)
    bs.inputs['Emission Strength'].default_value = glow
    return m

mats = {
    'armor': material('armor', (.055, .071, .078), .62, .42),
    'steel': material('steel', (.19, .215, .23), .72, .4),
    'dark': material('dark', (.018, .024, .025), .25, .68),
    'accent': material('accent', (.19, .012, .009), .38, .47),
    'light': material('light', (.025, .6, .012), .1, .28, 1.2),
    'marking': material('marking', (.72, .73, .63), .15, .55),
    'warning': material('warning', (.64, .38, .045), .35, .5),
}

def empty(name, loc=(0,0,0), parent=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(o)
    o.parent = parent
    o.location = loc
    return o

def group(id, ko, en, loc, deps, symmetry=None):
    o = empty(id, loc)
    entry = dict(id=id, node=id, name={'ko':ko, 'en':en}, dependsOn=deps, slots=[], detailIds=[])
    if symmetry: entry['symmetry'] = symmetry
    parts.append(entry)
    return o

def detail(p, label, loc=(0,0,0), family=None):
    entry = next(v for v in parts if v['id'] == p.name)
    id = f'{p.name}_{len(entry["detailIds"])+1:03d}'
    entry['detailIds'].append(id)
    details.append(dict(id=id, node=id, group=p.name, label=label, slots=[], family=family))
    return empty(id, loc, p)

def geometry(p, verts, faces, slot='armor', bevel=.008, loc=(0,0,0), rotation=(0,0,0), smooth=False):
    key = (tuple(tuple(round(v,6) for v in pt) for pt in verts), tuple(tuple(f) for f in faces), slot, bevel, smooth)
    data = cache.get(key)
    if data is None:
        data = bpy.data.meshes.new('Reusable manufactured part')
        data.from_pydata(verts, [], faces)
        data.update()
        # Custom silhouettes can have opposite outline winding. Normalize outward
        # faces before baking normals so WebGL back-face culling matches the master.
        bm = bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(data)
        bm.free()
        data.use_auto_smooth = True
        for face in data.polygons: face.use_smooth = bool(bevel) or smooth
        if bevel:
            temporary = bpy.data.objects.new('bevel bake', data)
            bpy.context.collection.objects.link(temporary)
            modifier = temporary.modifiers.new('Machined edge radius', 'BEVEL')
            modifier.width, modifier.segments = bevel, 2
            modifier.affect = 'EDGES'
            modifier = temporary.modifiers.new('Weighted face normals', 'WEIGHTED_NORMAL')
            evaluated = temporary.evaluated_get(bpy.context.evaluated_depsgraph_get())
            data = bpy.data.meshes.new_from_object(evaluated)
            bpy.data.objects.remove(temporary, do_unlink=True)
        # Preserve baked weighted split normals on bevelled hard surfaces.
        if not bevel:
            for face in data.polygons: face.use_smooth = smooth
        data.materials.append(mats[slot])
        cache[key] = data
    o = bpy.data.objects.new(p.name+'__'+slot+'_'+str(len(p.children)), data)
    bpy.context.collection.objects.link(o)
    o.parent, o.location, o.rotation_euler = p, loc, rotation
    d = next(v for v in details if v['id'] == p.name)
    g = next(v for v in parts if v['id'] == d['group'])
    for v in (d,g):
        if slot not in v['slots']: v['slots'].append(slot)
    return o

def box(p, size, loc=(0,0,0), slot='armor', bevel=.008, rotation=(0,0,0)):
    x,y,z = (v/2 for v in size)
    verts = [(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    faces = [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    return geometry(p, verts, faces, slot, min(bevel,min(size)*.22), loc, rotation)

def plan(p, outline, height, loc=(0,0,0), slot='armor', inset=.9, bevel=.012):
    """Custom plan outline, lower and inset upper rings; not a generic box."""
    n = len(outline)
    verts = [(x,y,-height/2) for x,y in outline] + [(x*inset,y*inset,height/2) for x,y in outline]
    faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return geometry(p,verts,faces,slot,bevel,loc)

def shell(p, size, loc=(0,0,0), slot='armor', inset=.85):
    w,l,h = size
    x,y,c=w/2,l/2,min(w,l)*.16
    outline=[(-x+c,-y),(x-c,-y),(x,-y+c),(x,y-c),(x-c,y),(-x+c,y),(-x,y-c),(-x,-y+c)]
    return plan(p,outline,h,loc,slot,inset)

def side(p, profile, width, loc=(0,0,0), slot='armor', bevel=.012):
    n=len(profile)
    verts=[(-width/2,y,z) for y,z in profile]+[(width/2,y,z) for y,z in profile]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return geometry(p,verts,faces,slot,bevel,loc)

def cylinder(p, radius, length, loc=(0,0,0), slot='steel', axis='Z', n=24):
    verts=[(radius*math.cos(i*math.tau/n),radius*math.sin(i*math.tau/n),z) for z in (-length/2,length/2) for i in range(n)]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    rot={'X':(0,math.pi/2,0),'Y':(math.pi/2,0,0),'Z':(0,0,0)}[axis]
    return geometry(p,verts,faces,slot,.003,loc,rot)

def ring(p, radius, inner, length, loc=(0,0,0), slot='steel', axis='X', n=32):
    verts=[(r*math.cos(i*math.tau/n),r*math.sin(i*math.tau/n),z) for z,r in [(-length/2,radius),(length/2,radius),(-length/2,inner),(length/2,inner)] for i in range(n)]
    faces=[]
    for a,b in [(0,1),(3,2),(2,0),(1,3)]:
        for i in range(n):
            j=(i+1)%n
            faces.append((a*n+i,a*n+j,b*n+j,b*n+i))
    return geometry(p,verts,faces,slot,.002,loc,{'X':(0,math.pi/2,0),'Y':(math.pi/2,0,0),'Z':(0,0,0)}[axis])

def fastener(p, loc, axis='Z', radius=.025):
    cylinder(p,radius,.022,loc,'steel',axis,6)

def painted_line(p, a, b, width=.025):
    delta=Vector(b)-Vector(a)
    center=(Vector(a)+Vector(b))/2
    box(p,(width,delta.length,.002),tuple(center),'marking',0,(0,0,-math.atan2(delta.x,delta.y)))

def hose(p, controls, radius=.045, slot='dark'):
    points=[]
    a,b,c,d=map(Vector,controls)
    for j in range(25):
        t=j/24
        points.append((1-t)**3*a+3*t*(1-t)**2*b+3*t*t*(1-t)*c+t**3*d)
    verts=[]
    for j,point in enumerate(points):
        tangent=(points[min(24,j+1)]-points[max(0,j-1)]).normalized()
        u=tangent.cross(Vector((0,0,1))).normalized()
        if u.length<.1: u=tangent.cross(Vector((0,1,0))).normalized()
        v=tangent.cross(u).normalized()
        verts.extend(tuple(point+radius*(math.cos(i*math.tau/10)*u+math.sin(i*math.tau/10)*v)) for i in range(10))
    faces=[(j*10+i,j*10+(i+1)%10,(j+1)*10+(i+1)%10,(j+1)*10+i) for j in range(24) for i in range(10)]
    return geometry(p,verts,faces,slot,0,smooth=True)

# Assembly skeleton is a fan model support frame, not an invented original engine.
p=group('A01','하부 섀시','Lower chassis',(0,0,.55),[])
d=detail(p,'concealed model keel',family='I01'); shell(d,(2.6,3.8,.34),slot='dark')
for s in (-1,1):
    d=detail(p,'longitudinal model rail',(s*1.02,0,-.04),'I01'); box(d,(.16,3.6,.2),slot='steel')
for y in (-1.25,0,1.2):
    d=detail(p,'suspension bulkhead',(0,y,0),'A02'); shell(d,(3.35,.22,.25),slot='dark')
p=group('A02','차체 프레임','Chassis frame',(0,.02,1.03),['A01'])
outline=[(-.84,-1.95),(.84,-1.95),(1.35,-1.35),(1.38,.85),(.98,1.82),(-.98,1.82),(-1.38,.85),(-1.35,-1.35)]
d=detail(p,'layered upper hull tub',family='A03'); plan(d,outline,.42,slot='armor',inset=.86)
d=detail(p,'turret seating flange',(0,.2,.25),'A08'); cylinder(d,.93,.12,slot='dark',n=48); ring(d,.96,.83,.045,(0,0,.07),'steel','Z',48)
for s in (-1,1):
    d=detail(p,'hull shoulder ledge',(s*.99,.1,.18),'A04'); shell(d,(.5,2.9,.15),slot='steel',inset=.92)
    d=detail(p,'inset shoulder seam',(s*.99,.1,.26),'A04'); shell(d,(.34,2.62,.04),slot='dark',inset=.97)

# Reference orthographic views show narrower inboard front/rear tracks and a
# separate outboard middle track/support module, not four equal corner carts.
for i,(s,yc,half) in enumerate([(-1,-1.9,.45),(1,-1.9,.45),(-1,1.85,.4),(1,1.85,.4),(-1,0,.56),(1,0,.56)],1):
    partner=i+1 if i%2 else i-1
    label=['좌전방','우전방','좌후방','우후방','좌중앙','우중앙'][i-1]
    en=['Front left','Front right','Rear left','Rear right','Middle left','Middle right'][i-1]
    middle=i>=5
    track_id=f'E0{i-4}' if middle else f'B0{i}'
    paired_id=f'E0{partner-4}' if middle else f'B0{partner}'
    p=group(track_id,label+(' 궤도·지지 모듈' if middle else ' 궤도'),en+' track',(s*(1.46 if middle else .99),yc,.53),['A01'],paired_id)
    p.scale.x=1 if middle else .82
    d=detail(p,'track inner load frame',family='C01'); shell(d,(.84,half*2+.69,.55),slot='dark',inset=.91)
    for j,yy in enumerate([-half,-half/3,half/3,half]):
        d=detail(p,'concealed road wheel',(0,yy,-.02),'C05'); cylinder(d,.37,.89,slot='dark',axis='X',n=32)
        cylinder(d,.255,.91,slot='steel',axis='X'); ring(d,.24,.175,.94,slot='dark',axis='X')
    radius=.47
    perimeter=4*half+math.tau*radius
    count=42 if middle else 38
    pitch=perimeter/count
    for j in range(count):
        u=(j+.5)*pitch
        if u<2*half: yy,zz,angle=-half+u,radius,0
        elif u<2*half+math.pi*radius:
            a=(u-2*half)/radius
            yy,zz,angle=half+radius*math.sin(a),radius*math.cos(a),-a
        elif u<4*half+math.pi*radius:
            yy,zz,angle=half-(u-2*half-math.pi*radius),-radius,math.pi
        else:
            a=math.pi+(u-4*half-math.pi*radius)/radius
            yy,zz,angle=-half+radius*math.sin(a),radius*math.cos(a),-a
        d=detail(p,f'tread shoe {j+1:02d}',(0,yy,zz),'C02'); d.rotation_euler.x=angle
        box(d,(1.04,pitch*.83,.068),slot='steel',bevel=.006)
        box(d,(.65,pitch*.69,.025),(0,0,.046),'dark',.004)
        for edge in (-1,1): box(d,(.14,pitch*.92,.03),(edge*.43,0,.048),'armor',.004)
        d=detail(p,f'tread hinge pin {j+1:02d}',(0,yy,zz),'C03'); d.rotation_euler.x=angle
        cylinder(d,.023,1.09,(0,pitch*.44,0),'steel','X',8)
    d=detail(p,'track support yoke',(-s*.55,0,.08),'D01'); shell(d,(.5,.64,.4),slot='steel')
    if middle:
        # The broad middle side plate is a distinct structure with access panels.
        profile=[(-.98,-.23),(-1.06,.04),(-.82,.43),(.82,.43),(1.06,.04),(.98,-.23),(.64,-.38),(-.64,-.38)]
        d=detail(p,'middle track armored side plate',(s*.55,0,.01),'B02'); side(d,profile,.14,slot='steel')
        inset=[(y*.92,z*.8) for y,z in profile]
        d=detail(p,'middle side plate recessed gasket',(s*.632,0,.025),'B06'); side(d,inset,.03,slot='dark')
        d=detail(p,'middle side plate armor face',(s*.655,0,.03),'B06'); side(d,[(y*.95,z*.9) for y,z in inset],.025,slot='armor')
        for yy in (-.58,0,.58):
            d=detail(p,'middle service access panel',(s*.677,yy,.08),'B08'); side(d,[(-.22,-.21),(.22,-.21),(.22,.2),(-.22,.2)],.026,slot='armor')
            for zz in (-.15,.15):
                for dy in (-.16,.16): fastener(d,(s*.02,dy,zz),'X',.016)
        d=detail(p,'middle wrist locking rail',(s*.7,0,.07),'G08'); box(d,(.045,.075,.38),slot='steel')
        d=detail(p,'middle upper tread guard',(0,0,.48),'B01'); shell(d,(1.1,1.92,.11),slot='dark',inset=.94)
        continue
    p=group(f'C0{i}',label+' 궤도 장갑',en+' track armor',(s*1.63,yc,0),[f'B0{i}'],f'C0{partner}')
    p.location.x=s*.99; p.scale.x=.82
    length=half*2+.9
    profile=[(-length/2,.44),(-length/2+.03,.94),(-length/2+.26,1.23),(-.15,1.36),(length/2-.25,1.25),(length/2,1.03),(length/2,.49),(length/2-.22,.36)]
    d=detail(p,'sculpted outer track cheek',family='B02'); side(d,profile,.13,(s*.52,0,0),'armor')
    # A broad armored shoulder follows the capsule; no row of exposed cart wheels.
    d=detail(p,'raised curved crown',family='B01'); side(d,[(-length/2+.08,1.0),(-length/2+.3,1.3),(-.15,1.42),(length/2-.3,1.31),(length/2-.04,1.07),(length/2-.12,.96),(-length/2+.2,.94)],1.11,slot='steel')
    d=detail(p,'crown dark panel gasket',(0,-.1,1.405),'B03'); shell(d,(.87,length*.64,.035),slot='dark',inset=.97)
    d=detail(p,'team color crown inset',(0,-.1,1.43),'B03'); shell(d,(.7,length*.59,.045),slot='accent',inset=.93)
    # Painted insignia belongs to this existing panel, never counted as a part.
    painted_line(d,(0,-.075,.027),(0,.285,.027),.032)
    for sign in (-1,1):
        painted_line(d,(0,.175,.027),(sign*.145,-.005,.027),.025)
        painted_line(d,(0,.165,.027),(sign*.16,.235,.027),.028)
        painted_line(d,(sign*.16,.235,.027),(sign*.18,.145,.027),.022)
    # Tall end lip blends into shoulders and leaves the front belt visible.
    d=detail(p,'front downward armor lip',(0,-length/2+.19,1.04),'B04'); shell(d,(1.11,.35,.27),slot='steel',inset=.84)
    d=detail(p,'armored front cap inset',(0,-length/2+.07,1.07),'B04'); box(d,(.74,.035,.125),slot='armor',bevel=.009)
    d=detail(p,'rear cap',(0,length/2-.12,1.06),'B05'); shell(d,(1.03,.27,.25),slot='armor')
    hinge_y=half*.6*(-1 if i>=3 else 1)
    joint=[(-.23,-.26),(0,-.35),(.23,-.26),(.24,.27),(0,.35),(-.24,.27)]
    d=detail(p,'faceted suspension joint guard',(s*.61,hinge_y,.71),'D03'); side(d,joint,.07,slot='steel')
    side(d,[(y*.8,z*.82) for y,z in joint],.09,slot='dark')
    side(d,[(y*.67,z*.7) for y,z in joint],.1,slot='armor')
    d=detail(p,'side cover recessed panel',(s*.605,-half*.55,.83),'B06'); side(d,[(-.3,-.17),(.27,-.17),(.32,.12),(-.12,.24),(-.3,.16)],.018,slot='dark',bevel=.008)
    for j in range(4):
        d=detail(p,'recessed side cooling louver',(s*.62,-half*.55,.73+j*.07),'B07'); box(d,(.028,.4,.024),slot='steel',bevel=.004)
    for yy in (-length*.27,length*.27):
        for xx in (-.37,.37):
            d=detail(p,'crown captive bolt',(xx,yy,1.445),'H05'); fastener(d,(0,0,0))
    for yy,zz in [(-length*.34,.66),(-length*.24,1.05),(length*.32,1.0),(length*.35,.48)]:
        d=detail(p,'side cheek captive bolt',(s*.605,yy,zz),'H05'); fastener(d,(0,0,0),'X',.022)
    # Distinct raised flange around the side hub, and a separate service hatch.
    d=detail(p,'joint guard outer retainer',(s*.67,hinge_y,.71),'D04'); side(d,[(y*.6,z*.65) for y,z in joint],.028,slot='armor')
    for k in range(6):
        angle=k*math.tau/6
        d=detail(p,'joint guard screw',(s*.689,hinge_y+.16*math.cos(angle),.71+.23*math.sin(angle)),'H05'); fastener(d,(0,0,0),'X',.014)
    d=detail(p,'crown access rim',(0,-length*.3,1.433),'B08'); shell(d,(.37,.26,.033),slot='steel',inset=.91)
    d=detail(p,'crown access face',(0,-length*.3,1.457),'B08'); shell(d,(.29,.19,.018),slot='armor',inset=.93)
    d=detail(p,'recessed crown vent',(0,length*.22,1.398),'B07'); box(d,(.5,.22,.025),slot='dark')
    for j in range(5): box(d,(.045,.18,.025),(-.2+j*.1,0,.02),'steel',.004)

p=group('C05','전면 경사 장갑','Sloped glacis',(0,-1.35,1.15),['A02'])
d=detail(p,'pointed glacis lower lip',family='A05'); plan(d,[(-1.1,.4),(-.66,-.65),(.66,-.65),(1.1,.4),(.6,.52),(-.6,.52)],.23,slot='steel',inset=.83)
d=detail(p,'glacis dark inset',(0,0,.14),'A05'); plan(d,[(-.91,.33),(-.56,-.5),(.56,-.5),(.91,.33),(.53,.41),(-.53,.41)],.05,slot='dark',inset=.97)
for s in (-1,1):
    d=detail(p,'glacis split service plate',(s*.47,-.08,.19),'A06'); shell(d,(.67,.81,.07),slot='armor',inset=.9)
    d=detail(p,'narrow forward optic',(s*.67,-.53,.11),'H06'); box(d,(.1,.027,.035),slot='light',bevel=.002)
p=group('C06','후면 엔진 커버','Rear deck cover',(0,1.31,1.28),['A02'])
d=detail(p,'rear stepped deck',family='A07'); shell(d,(2.38,1.02,.21),slot='armor',inset=.87)
for s in (-1,1):
    d=detail(p,'rear armored ridge',(s*.81,0,.14),'A07'); shell(d,(.56,.93,.16),slot='steel',inset=.88)
    d=detail(p,'rear team panel',(s*.81,0,.24),'A07'); shell(d,(.37,.64,.045),slot='accent',inset=.94)
d=detail(p,'recessed rear radiator',(0,0,.12),'A07'); box(d,(.83,.79,.035),slot='dark')
for j in range(9):
    d=detail(p,'rear radiator blade',(0,-.33+j*.082,.16),'A07'); box(d,(.74,.035,.055),slot='steel',rotation=(.22,0,0))

p=group('D01','포탑 회전 베이스','Turret bearing',(0,.17,1.33),['A02'])
d=detail(p,'low recessed azimuth bearing',family='E01'); cylinder(d,.92,.19,slot='dark',n=48)
d=detail(p,'exposed bearing rim',(0,0,.1),'E02'); ring(d,.93,.82,.06,slot='steel',axis='Z',n=48)
for i in range(12):
    a=i*math.tau/12
    d=detail(p,'bearing retaining bolt',(.87*math.cos(a),.87*math.sin(a),.14),'H05'); fastener(d,(0,0,0))
p=group('D02','포탑 본체','Turret housing',(0,.25,1.65),['D01'])
outline=[(-.76,-1.08),(.76,-1.08),(1.23,-.69),(1.32,.18),(.96,.95),(.63,1.09),(-.63,1.09),(-.96,.95),(-1.32,.18),(-1.23,-.69)]
d=detail(p,'low overlapping turret skirt',family='E03'); plan(d,outline,.36,slot='dark',inset=.89)
d=detail(p,'sculpted shoulder shell',(0,.03,.19),'E04'); plan(d,outline,.37,slot='steel',inset=.84)
for s in (-1,1):
    d=detail(p,'shoulder team panel',(s*.85,-.12,.405),'E05')
    shape=[(-.22,-.68),(.2,-.52),(.25,.39),(.07,.63),(-.24,.48),(-.3,-.35)]
    plan(d,[(s*x,y) for x,y in (shape if s>0 else list(reversed(shape)))],.06,slot='accent',inset=.92)
    d=detail(p,'shoulder side panel rim',(s*1.2,-.1,.13),'E05')
    side(d,[(-.62,-.105),(.49,-.105),(.64,.015),(.4,.15),(-.47,.15),(-.62,.055)],.04,slot='dark')
    d=detail(p,'shoulder side panel keyline',(s*1.226,-.1,.13),'E05')
    side(d,[(-.57,-.08),(.47,-.08),(.59,.017),(.38,.126),(-.45,.126),(-.57,.05)],.014,slot='warning',bevel=.006)
    d=detail(p,'shoulder side red armor',(s*1.238,-.1,.13),'E05')
    side(d,[(-.54,-.063),(.45,-.063),(.56,.017),(.37,.109),(-.43,.109),(-.54,.045)],.018,slot='accent',bevel=.008)
    d=detail(p,'shoulder seam rail',(s*.58,-.05,.43),'E06'); box(d,(.055,1.19,.04),slot='dark')
    d=detail(p,'forward cheek chamfer',(s*1.02,-.69,.18),'E05'); shell(d,(.44,.68,.33),slot='steel',inset=.76)
    box(d,(.29,.1,.012),(s*.01,-.01,.185),'warning',rotation=(0,0,s*.2))
    for yy in (-.46,.32):
        d=detail(p,'shoulder panel fastener',(s*.96,yy,.45),'H05'); fastener(d,(0,0,0),radius=.019)
    d=detail(p,'rear bustle layered cap',(s*.66,.76,.29),'E08'); shell(d,(.92,.56,.31),slot='armor',inset=.83)
    for j in range(4):
        d=detail(p,'bustle cooling fin',(s*.66,.81+j*.08,.47),'E09'); box(d,(.63,.036,.03),slot='dark')
d=detail(p,'raised central roof saddle',(0,.2,.38),'E07'); plan(d,[(-.4,-.76),(.4,-.76),(.5,.54),(.28,.76),(-.28,.76),(-.5,.54)],.13,slot='armor',inset=.9)
d=detail(p,'central red inspection cover',(0,.03,.465),'E07'); shell(d,(.57,.74,.045),slot='accent',inset=.91)
for s in (-1,1):
    d=detail(p,'roof recessed cooling channel',(s*.36,.22,.46),'E09'); box(d,(.075,.84,.025),slot='dark')
    for j in range(6):
        d=detail(p,'roof inset cooling vane',(s*.36,-.1+j*.1,.48),'E09'); box(d,(.045,.028,.018),slot='steel',bevel=.002)
    d=detail(p,'rear service hinge',(s*.26,.88,.4),'E10'); cylinder(d,.035,.19,slot='dark',axis='X',n=12)
    for xx in (-.065,.065): ring(d,.038,.024,.025,(xx,0,0),'steel','X',12)
for x in (-.19,.19):
    for y in (-.23,.23):
        d=detail(p,'inspection cover screw',(x,y+.03,.494),'H05'); fastener(d,(0,0,0),radius=.02)

p=group('D03','포신 요동축','Gun cradle',(0,-.65,1.77),['D02'])
d=detail(p,'broad recessed gun cradle',family='F01'); shell(d,(1.56,.8,.51),slot='dark',inset=.84)
d=detail(p,'trunnion shaft',family='F02'); cylinder(d,.22,1.62,slot='steel',axis='X',n=40)
for s in (-1,1):
    d=detail(p,'trunnion outer cap',(s*.84,0,0),'F02'); cylinder(d,.25,.07,slot='armor',axis='X',n=32); ring(d,.22,.17,.08,slot='steel',axis='X')
d=detail(p,'central spine',(0,-.62,.14),'F03'); shell(d,(.19,1.71,.15),slot='armor',inset=.88)

def gun_shell(p):
    # Actual rectangular hollow aperture, bevelled corners, no extra central bore.
    verts=[]
    section=[(-.26,-.19),(.26,-.19),(.36,-.1),(.36,.1),(.24,.2),(-.24,.2),(-.36,.1),(-.36,-.1)]
    inside=[(-.2,-.078),(.2,-.078),(.24,-.045),(.24,.045),(.2,.078),(-.2,.078),(-.24,.045),(-.24,-.045)]
    for yy,profile in [(-1.43,section),(.12,section),(-1.43,inside),(.12,inside)]:
        verts.extend((x,yy,z) for x,z in profile)
    faces=[]
    for a,b in [(0,1),(3,2),(2,0),(1,3)]:
        for i in range(8):
            j=(i+1)%8
            faces.append((a*8+i,a*8+j,b*8+j,b*8+i))
    geometry(p,verts,faces,'steel',.009)

for i,s in enumerate((-1,1),4):
    p=group(f'D0{i}','좌측 포신' if s<0 else '우측 포신','Left cannon shell' if s<0 else 'Right cannon shell',(s*.42,-.7,1.79),['D03'],f'D0{5 if i==4 else 4}')
    d=detail(p,'hollow faceted cannon shroud',family='F04'); gun_shell(d)
    d=detail(p,'deep rectangular bore shadow',(0,-.53,0),'F05'); box(d,(.46,.045,.14),slot='dark',bevel=0)
    d=detail(p,'upper shroud panel gap',(0,-.64,.215),'F06'); shell(d,(.6,1.24,.045),slot='dark',inset=.96)
    d=detail(p,'sculpted top cannon cover',(0,-.64,.246),'F06'); plan(d,[(-.26,-.58),(.26,-.58),(.3,.37),(.18,.59),(-.18,.59),(-.3,.37)],.065,slot='armor',inset=.9)
    d=detail(p,'inset front face channel',(0,-1.1,.285),'F07'); shell(d,(.33,.44,.018),slot='dark',inset=.88)
    for j in range(3):
        d=detail(p,'front channel rib',(0,-1.22+j*.11,.3),'F07'); shell(d,(.27,.045,.022),slot='steel',inset=.86)
    d=detail(p,'narrow green muzzle slot',(s*.294,-1.44,.015),'H06'); box(d,(.065,.01,.028),slot='light',bevel=.001)
    d=detail(p,'outer cannon side plate',(s*.377,-.62,.02),'F08'); side(d,[(-.5,-.1),(.43,-.1),(.57,.02),(.28,.13),(-.49,.1)],.045,slot='armor')
    d=detail(p,'side red badge',(s*.403,-.63,.035),'F08'); side(d,[(-.3,-.065),(.3,-.065),(.34,.035),(.19,.065),(-.3,.065)],.018,slot='accent',bevel=.006)
    d=detail(p,'barrel front shroud seam',(0,-1.3,.221),'F06'); shell(d,(.55,.055,.02),slot='steel',inset=.97)
    for yy in (-.91,-.46):
        d=detail(p,'shroud lock bracket',(s*.278,yy,.235),'F06'); box(d,(.09,.08,.055),slot='armor'); fastener(d,(0,0,.036),radius=.016)
    d=detail(p,'inner barrel conduit',family='H02'); hose(d,[(-s*.32,-.02,-.1),(-s*.36,-.38,-.11),(-s*.35,-.72,-.13),(-s*.3,-1.19,-.12)],.021,'steel')
    for yy in (-.98,-.34):
        d=detail(p,'barrel captive screw',(s*.418,yy,.035),'H05'); fastener(d,(0,0,0),'X',.018)
    d=detail(p,'shroud lower seam',(0,-.61,-.202),'F09'); box(d,(.4,1.25,.025),slot='dark')
    d=detail(p,'inner guide rail',(-s*.324,-.59,-.035),'F10'); box(d,(.035,1.1,.06),slot='dark')

# Folded external mechanism interpretation only. Count and mounts are provisional.
for i,s in enumerate((-1,1),1):
    p=bpy.data.objects[f'E0{i}']
    support_start=len(details)
    d=detail(p,'folded support shoulder',family='G01'); cylinder(d,.29,.21,slot='dark',axis='X',n=40); ring(d,.28,.22,.24,slot='steel',axis='X')
    d=detail(p,'folded main support arm',(s*.12,-.16,.13),'G02'); shell(d,(.3,.94,.23),slot='steel',inset=.79)
    d=detail(p,'support arm inset',(s*.12,-.21,.26),'G03'); shell(d,(.2,.65,.026),slot='dark',inset=.85)
    for j,xx in enumerate((-.13,.13)):
        d=detail(p,'folded guide link',(s*.12+xx,-.2,.3),'G05'); box(d,(.035,.61,.04),slot='warning',rotation=(0,0,s*.1))
        for yy in (-.28,.28): cylinder(d,.041,.047,(0,yy,0),'steel','X',12)
    d=detail(p,'folded actuator cylinder',(s*.31,-.03,.03),'G06'); cylinder(d,.065,.32,slot='armor',axis='Y')
    d=detail(p,'exposed actuator rod',(s*.31,-.32,.03),'G07'); cylinder(d,.03,.3,slot='steel',axis='Y')
    d=detail(p,'folded wrist joint',(s*.13,-.57,.13),'G08'); cylinder(d,.11,.39,slot='dark',axis='X'); ring(d,.12,.075,.41,slot='steel',axis='X')
    for toe,xx in enumerate((-.19,.19)):
        d=detail(p,'folded fork claw',(s*.13+xx,-.73,.2),'G10')
        side(d,[(-.36,-.02),(-.23,-.12),(.27,-.1),(.36,.06),(.13,.17),(-.26,.1)],.16,slot='steel')
        box(d,(.12,.29,.027),(0,0,.14),'armor')
    for j in range(3):
        d=detail(p,'support flexible hose',family='H01')
        hose(d,[(0,.25,.05),(s*.55,.14,-.1),(s*.54,-.16,.2),(s*.1,-.42,.23)],.055-j*.013)
        for yy,xx,zz in [(.25,0,.05),(-.42,s*.1,.23)]:
            d=detail(p,'support hose coupling',(xx,yy,zz),'H03'); ring(d,.067-j*.013,.053-j*.013,.09,slot='steel',axis='Y',n=16)
    offset=Vector((s*1.13,-.02,.91))-p.location
    for entry in details[support_start:]: bpy.data.objects[entry['node']].location+=offset

p=group('F01','후방 배기 모듈','Exhaust module',(0,1.88,1.15),['C06'])
for s in (-1,1):
    d=detail(p,'rear exhaust block',(s*.67,0,0),'A09'); shell(d,(.55,.34,.34),slot='dark',inset=.86)
    d=detail(p,'exhaust armoured rim',(s*.67,.11,.02),'A09'); box(d,(.49,.11,.26),slot='steel')
    d=detail(p,'exhaust dark recess',(s*.67,.175,.02),'A09'); box(d,(.39,.025,.18),slot='dark')
    for j in range(4):
        d=detail(p,'exhaust louver',(s*.67,.198,-.055+j*.048),'A09'); box(d,(.35,.04,.018),slot='armor')
p=group('F02','포탑 상부 서비스 커버','Turret service cover',(0,.69,2.105),['D02'])
d=detail(p,'low dorsal hatch gasket',family='E07'); shell(d,(.7,.53,.055),slot='dark',inset=.9)
d=detail(p,'low dorsal hatch cover',(0,0,.045),'E07'); shell(d,(.6,.43,.045),slot='steel',inset=.88)
d=detail(p,'recessed hatch handle',(0,0,.073),'H05'); box(d,(.22,.055,.025),slot='dark'); box(d,(.14,.018,.02),(0,0,.015),'steel')
p=group('F03','후면 견인 케이블','Rear towing cable',(0,1.28,1.52),['D02'])
for s in (-1,1):
    d=detail(p,'deck cable',family='H02'); hose(d,[(s*.26,-.25,0),(s*1.01,-.26,.14),(s*1.13,.28,.1),(s*.3,.27,.01)],.026,'steel')
    for yy in (-.2,.23):
        d=detail(p,'cable clamp',(s*.46,yy,.035),'H04'); box(d,(.13,.07,.065),slot='armor')

# Restore the vertical stack and longer, narrower inboard footprint observed in
# source orthographic views. Values are independently authored approximation.
bpy.data.objects['A01'].scale.y=1.32
bpy.data.objects['A02'].location.z=1.31
bpy.data.objects['A02'].scale=(1.16,.78,1)
bpy.data.objects['C05'].location=(0,-1.98,1.25)
bpy.data.objects['C05'].scale=(.87,1.25,1)
bpy.data.objects['C06'].location.y=1.97
bpy.data.objects['F01'].location.y=2.49
bpy.data.objects['F03'].location.y=1.94
bpy.data.objects['D01'].location.z=1.72
bpy.data.objects['D02'].location.z=2.06
bpy.data.objects['D02'].scale=(.84,.82,1.12)
p=bpy.data.objects['D02']
for s in (-1,1):
    outline=[(.6,-.66),(1.15,-.4),(1.1,.3),(.8,.65),(.43,.65),(.43,.48),(.72,.48),(.91,.22),(.94,-.28),(.57,-.45)]
    d=detail(p,'raised C-shaped shoulder crown',(0,0,.44),'E04')
    plan(d,[(s*x,y) for x,y in outline],.105,slot='steel',inset=.99)
    d=detail(p,'shoulder crown panel fasteners',(s*.86,.3,.502),'H05'); fastener(d,(0,0,0),radius=.018)
d=detail(p,'central roof pointed nose',(0,-.63,.445),'E07')
plan(d,[(-.13,.19),(-.17,0),(0,-.3),(.17,0),(.13,.19)],.09,slot='steel',inset=.85)
bpy.data.objects['F02'].location.z=2.58
for id in ['D03','D04','D05']:
    bpy.data.objects[id].location.z+=.43
for id in ['D04','D05']:
    bpy.data.objects[id].scale.x=.84
    bpy.data.objects[id].location.x*=.92
p=bpy.data.objects['D03']
d=detail(p,'raised central shock cannon folded hood',(0,-.66,.29),'F06')
plan(d,[(-.35,-.64),(.35,-.64),(.42,.36),(.24,.68),(-.24,.68),(-.42,.36)],.14,slot='steel',inset=.86)
d=detail(p,'central hood recessed panel',(0,-.65,.38),'F07'); shell(d,(.43,.81,.03),slot='armor',inset=.84)
for s in (-1,1):
    d=detail(p,'folded shock cannon rail',(s*.36,-.61,.38),'F10'); box(d,(.04,.98,.05),slot='dark')

# Exact mirrored counterpart construction: remove incidental differences in the
# hand-authored sign offsets. Mirroring is at the group level, not per-instance.
for left,right in [('B01','B02'),('B03','B04'),('C01','C02'),('C03','C04'),('D04','D05'),('E01','E02')]:
    a,b=bpy.data.objects[left],bpy.data.objects[right]
    b.location=(-a.location.x,a.location.y,a.location.z)
    b.scale=(-a.scale.x,a.scale.y,a.scale.z)
    da=[d for d in details if d['group']==left]
    db=[d for d in details if d['group']==right]
    assert len(da)==len(db),(left,right)
    for ea,eb in zip(da,db):
        aa,bb=bpy.data.objects[ea['node']],bpy.data.objects[eb['node']]
        bb.location=aa.location; bb.rotation_euler=aa.rotation_euler; bb.scale=aa.scale
        assert len(aa.children)==len(bb.children)
        for ma,mb in zip(aa.children,bb.children):
            mb.data=ma.data; mb.location=ma.location; mb.rotation_euler=ma.rotation_euler; mb.scale=ma.scale

# Every physical detail retains its assembly parent. Repeated meshes share data.
for d in details:
    assert bpy.data.objects[d['node']].children, d['id']
assert len(parts)==22 and all(p['detailIds'] for p in parts)
scene=bpy.context.scene
scene.frame_start=scene.frame_end=1
scene.render.fps=24
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'crucio.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUT/'crucio-v4.glb'),export_format='GLB',export_animations=False,export_extras=True)
previous=json.loads((OUT/'kit.json').read_text(encoding='utf-8'))
legacy=previous.get('legacySlots',{})
for p in previous['parts']: legacy[p['id']]=sorted(set(legacy.get(p['id'],[])+p['slots']))
kit=dict(kitId='terran.crucio.fan.v1',assetVersion=4,compatibleAssetVersions=[1,2,3],
    asset='/workshop/crucio/crucio-v4.glb',parts=parts,details=details,clips=[],supportedPoses=['tank'],
    legacySlots=legacy,modelingStage='reference-static')
(OUT/'kit.json').write_text(json.dumps(kit,ensure_ascii=False,indent=2),encoding='utf-8')
print('WORKSHOP V4:',len(parts),'normal groups;',len(details),'physical detail parts;',len(cache),'shared geometries; STATIC tank pose')
