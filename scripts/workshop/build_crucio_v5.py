"""Independently authored, reference-led Crucio static tank master.

G01/G04/G05 define silhouette; cinematic references inform exposed surface construction.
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
    serial=max([int(value.rsplit('_',1)[-1]) for value in entry['detailIds']]+[0])+1
    id = f'{p.name}_{serial:03d}'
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

def plan(p, outline, height, loc=(0,0,0), slot='armor', inset=.9, bevel=.012, rotation=(0,0,0)):
    """Custom plan outline, lower and inset upper rings; not a generic box."""
    n = len(outline)
    verts = [(x,y,-height/2) for x,y in outline] + [(x*inset,y*inset,height/2) for x,y in outline]
    faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return geometry(p,verts,faces,slot,bevel,loc,rotation)

def shell(p, size, loc=(0,0,0), slot='armor', inset=.85, bevel=.012, rotation=(0,0,0)):
    w,l,h = size
    x,y,c=w/2,l/2,min(w,l)*.16
    outline=[(-x+c,-y),(x-c,-y),(x,-y+c),(x,y-c),(x-c,y),(-x+c,y),(-x,y-c),(-x,-y+c)]
    return plan(p,outline,h,loc,slot,inset,bevel,rotation)

def side(p, profile, width, loc=(0,0,0), slot='armor', bevel=.012, rotation=(0,0,0)):
    n=len(profile)
    verts=[(-width/2,y,z) for y,z in profile]+[(width/2,y,z) for y,z in profile]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return geometry(p,verts,faces,slot,bevel,loc,rotation)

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

def painted_line(p, a, b, width=.025, rotation=(0,0,0)):
    delta=Vector(b)-Vector(a)
    center=(Vector(a)+Vector(b))/2
    box(p,(width,delta.length,.002),tuple(center),'marking',0,(rotation[0],rotation[1],-math.atan2(delta.x,delta.y)))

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

def closed_belt_samples(circles, count):
    """Sample equally spaced (y, z, angle) along the outer clockwise tangent loop of (y, z, r) circles."""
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
    segs = []
    total = 0.0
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

# Assembly skeleton is a fan model support frame, not an invented original engine.
p=group('A01','하부 섀시','Lower chassis',(0,0,.55),[])
d=detail(p,'concealed model keel',family='I01'); shell(d,(2.6,3.8,.34),slot='dark')
for s in (-1,1):
    d=detail(p,'longitudinal model rail',(s*1.02,0,-.04),'I01'); box(d,(.16,3.6,.2),slot='steel')
for y in (-1.25,0,1.2):
    d=detail(p,'suspension bulkhead',(0,y,0),'A02'); shell(d,(2.36,.22,.25),slot='dark')

p=group('A02','차체 프레임','Chassis frame',(0,.02,1.31),['A01'])
outline=[(-.84,-1.95),(.84,-1.95),(1.35,-1.35),(1.38,.85),(.98,1.82),(-.98,1.82),(-1.38,.85),(-1.35,-1.35)]
d=detail(p,'layered upper hull tub',family='A03'); plan(d,outline,.42,slot='armor',inset=.86)
d=detail(p,'turret seating flange',(0,.2,.25),'A08'); cylinder(d,.93,.12,slot='dark',n=48); ring(d,.96,.83,.045,(0,0,.07),'steel','Z',48)
for s in (-1,1):
    d=detail(p,'hull shoulder ledge',(s*.99,.1,.18),'A04'); shell(d,(.5,2.9,.15),slot='steel',inset=.92)
    d=detail(p,'inset shoulder seam',(s*.99,.1,.26),'A04'); shell(d,(.34,2.62,.04),slot='dark',inset=.97)
    # SC2 signature lateral shoulder winglets overhanging the middle pods (G04/G05): U-red border + ribbed center + yellow keyline.
    wing_outline=[(.95,-.54),(1.65,-.26),(1.58,.46),(.95,.56)]
    d=detail(p,'hull lateral shoulder winglet',(0,0,.05),'A03')
    plan(d,[(s*x,y) for x,y in (wing_outline if s>0 else list(reversed(wing_outline)))],.16,slot='steel',inset=.88)
    wing_red=[(1.03,-.45),(1.58,-.22),(1.52,.38),(1.03,.46)]
    d=detail(p,'shoulder winglet red trim',(0,0,.145),'A03')
    plan(d,[(s*x,y) for x,y in (wing_red if s>0 else list(reversed(wing_red)))],.035,slot='accent',inset=.92)
    wing_center=[(1.02,-.30),(1.43,-.13),(1.38,.25),(1.02,.31)]
    d=detail(p,'shoulder winglet vent rib',(0,0,.162),'A04')
    plan(d,[(s*x,y) for x,y in (wing_center if s>0 else list(reversed(wing_center)))],.028,slot='armor',inset=.94)
    for ry in (-.12,.04,.20):
        box(d,(.24,.038,.024),(s*1.20,ry,.016),'steel',.003)
    box(d,(.055,.68,.024),(s*1.00,.01,.014),'warning',.003)

# Reference orthographic views show narrower inboard front/rear tracks with trapezoidal sloped noses
# and a separate outboard middle track/support module.
track_specs = [
    (-1,-1.78,.45,'front'), (1,-1.78,.45,'front'),
    (-1,1.78,.40,'rear'),   (1,1.78,.40,'rear'),
    (-1,0.0,.56,'middle'),  (1,0.0,.56,'middle'),
]
for i,(s,yc,half,kind) in enumerate(track_specs,1):
    partner=i+1 if i%2 else i-1
    label=['좌전방','우전방','좌후방','우후방','좌중앙','우중앙'][i-1]
    en=['Front left','Front right','Rear left','Rear right','Middle left','Middle right'][i-1]
    middle = (kind == 'middle')
    rear = (kind == 'rear')
    track_id=f'E0{i-4}' if middle else f'B0{i}'
    paired_id=f'E0{partner-4}' if middle else f'B0{partner}'
    p=group(track_id,label+(' 궤도·지지 모듈' if middle else ' 궤도'),en+' track',(s*(1.46 if middle else .99),yc,.56),['A01'],paired_id)
    p.scale.x=1 if middle else .82
    d=detail(p,'track inner load frame',family='C01'); shell(d,(.84,half*2+.69,.55),slot='dark',inset=.91)
    for j,yy in enumerate([-half,-half/3,half/3,half]):
        d=detail(p,'concealed road wheel',(0,yy,-.02),'C05'); cylinder(d,.37,.89,slot='dark',axis='X',n=32)
    if middle:
        circles=[(-.72,.13,.265),(.72,.13,.265),(.42,-.24,.255),(-.42,-.24,.255)]
        count=40
    elif rear:
        circles=[(-.58,.15,.265),(.74,.11,.265),(.34,-.24,.255),(-.34,-.24,.255)]
        count=38
    else:
        circles=[(-.74,.11,.265),(.58,.15,.265),(.34,-.24,.255),(-.34,-.24,.255)]
        count=38
    samples, pitch = closed_belt_samples(circles, count)
    for j,(yy,zz,angle) in enumerate(samples):
        d=detail(p,f'tread shoe {j+1:02d}',(0,yy,zz),'C02'); d.rotation_euler.x=angle
        box(d,(1.02,pitch*.86,.064),slot='steel',bevel=.007)
        box(d,(.72,pitch*.72,.024),(0,0,.043),'dark',.004)
        for edge in (-1,1): box(d,(.15,pitch*.90,.028),(edge*.41,0,.046),'armor',.004)
        d=detail(p,f'tread hinge pin {j+1:02d}',(0,yy,zz),'C03'); d.rotation_euler.x=angle
        cylinder(d,.022,1.06,(0,pitch*.45,0),'steel','X',8)
    d=detail(p,'track support yoke',(-s*.55,0,.08),'D01'); shell(d,(.5,.64,.4),slot='steel')
    if middle:
        # Broad middle armored side shield matching G04/G05 hexagonal hull side skirt.
        profile=[(-.86,-.30),(-1.02,.04),(-.78,.39),(.78,.39),(1.02,.04),(.86,-.30),(.52,-.40),(-.52,-.40)]
        d=detail(p,'middle track armored side plate',(s*.54,0,.01),'B02'); side(d,profile,.12,slot='steel')
        inset=[(y*.92,z*.82) for y,z in profile]
        d=detail(p,'middle side plate recessed gasket',(s*.615,0,.015),'B06'); side(d,inset,.03,slot='dark')
        d=detail(p,'middle side plate armor face',(s*.635,0,.018),'B06'); side(d,[(y*.95,z*.9) for y,z in inset],.025,slot='armor')
        for yy in (-.52,0,.52):
            d=detail(p,'middle service access panel',(s*.655,yy,.04),'B08'); side(d,[(-.18,-.18),(.18,-.18),(.18,.18),(-.18,.18)],.024,slot='armor')
            for zz in (-.13,.13):
                for dy in (-.13,.13): fastener(d,(s*.02,dy,zz),'X',.014)
        d=detail(p,'middle wrist locking rail',(s*.675,0,.04),'G08'); box(d,(.04,.065,.34),slot='steel')
        d=detail(p,'middle upper tread guard',(0,0,.44),'B01'); shell(d,(1.06,1.62,.09),slot='dark',inset=.94)
        continue

    p=group(f'C0{i}',label+' 궤도 장갑',en+' track armor',(s*.99,yc,0),[f'B0{i}'],f'C0{partner}')
    p.scale.x=.82
    fy = 1 if rear else -1  # -1 points forward for front tracks, +1 points rearward for rear tracks
    # Sculpted trapezoidal outer cheek matching angled SC2 track profile (G04).
    cheek_pts=[(-0.96,.42),(-0.98,.72),(-0.62,1.10),(0.58,1.10),(0.84,.78),(0.82,.38),(0.45,.30),(-0.56,.30)]
    if rear: cheek_pts = [(-y,z) for y,z in reversed(cheek_pts)]
    d=detail(p,'sculpted outer track cheek',family='B02'); side(d,cheek_pts,.12,(s*.52,0,0),'armor')
    # Inner side armored bay frame (visible when splayed in siege mode).
    d=detail(p,'inner track cheek frame',family='B07'); side(d,[(y*.92,z) for y,z in cheek_pts],.08,(-s*.50,0,0),'dark')

    # Sloped upper fender & crown wrapping over the upper belt, leaving front angled belt visible.
    crown_pts=[(-0.94,.76),(-0.62,1.14),(0.64,1.14),(0.86,.86),(0.74,.74),(-0.76,.68)]
    if rear: crown_pts = [(-y,z) for y,z in reversed(crown_pts)]
    d=detail(p,'raised curved crown',family='B01'); side(d,crown_pts,1.10,(0,0,0),'steel')

    # Sloped red armored fender inset on the upper front/rear slope (G04/G01).
    slope_angle = fy * math.radians(-20)
    slope_loc = (0, fy*.42, 1.07)
    d=detail(p,'crown dark panel gasket',slope_loc,'B03'); shell(d,(.88,.84,.035),slot='dark',inset=.96,rotation=(slope_angle,0,0))
    d=detail(p,'team color crown inset',(0,fy*.41,1.092),'B03'); shell(d,(.74,.76,.042),slot='accent',inset=.92,rotation=(slope_angle,0,0))
    # Painted Terran insignia on sloped fender panel.
    painted_line(d,(0,-.06,.025),(0,.22,.025),.030)
    for sign in (-1,1):
        painted_line(d,(0,.14,.025),(sign*.12,-.01,.025),.022)
        painted_line(d,(0,.13,.025),(sign*.14,.19,.025),.024)
        painted_line(d,(sign*.14,.19,.025),(sign*.155,.11,.025),.020)

    # Front/rear fender lip and upper louver notches.
    d=detail(p,'front downward armor lip',(0,fy*.82,.84),'B04'); shell(d,(1.08,.28,.16),slot='steel',inset=.86,rotation=(fy*math.radians(-38),0,0))
    d=detail(p,'armored front cap inset',(0,fy*.87,.87),'B04'); box(d,(.68,.035,.10),slot='armor',bevel=.008,rotation=(fy*math.radians(-38),0,0))
    d=detail(p,'rear cap',(0,-fy*.74,.96),'B05'); shell(d,(1.02,.26,.22),slot='armor',rotation=(fy*math.radians(16),0,0))

    # Hexagonal suspension joint guard near hull-side end of the pod (G04 side view).
    hinge_y = -fy * .42
    joint=[(-.21,-.24),(0,-.32),(.21,-.24),(.22,.25),(0,.32),(-.22,.25)]
    d=detail(p,'faceted suspension joint guard',(s*.60,hinge_y,.72),'D03'); side(d,joint,.07,slot='steel')
    side(d,[(y*.8,z*.82) for y,z in joint],.09,slot='dark')
    side(d,[(y*.67,z*.7) for y,z in joint],.10,slot='armor')

    # Recessed side cooling louvers forward of the joint guard.
    bay_y = fy * .36
    d=detail(p,'side cover recessed panel',(s*.595,bay_y,.74),'B06'); side(d,[(-.28,-.15),(.25,-.15),(.28,.11),(-.12,.21),(-.28,.14)],.018,slot='dark',bevel=.008)
    for j in range(4):
        d=detail(p,'recessed side cooling louver',(s*.61,bay_y,.65+j*.06),'B07'); box(d,(.026,.34,.022),slot='steel',bevel=.004)
    for yy in (-0.36, 0.36):
        for xx in (-.37,.37):
            d=detail(p,'crown captive bolt',(xx,fy*.42+yy*.5,1.115-yy*fy*.15),'H05'); fastener(d,(0,0,0))
    for yy,zz in [(fy*.68,.62),(fy*.45,.92),(-fy*.55,.92),(-fy*.62,.52)]:
        d=detail(p,'side cheek captive bolt',(s*.595,yy,zz),'H05'); fastener(d,(0,0,0),'X',.020)
    d=detail(p,'joint guard outer retainer',(s*.66,hinge_y,.72),'D04'); side(d,[(y*.6,z*.65) for y,z in joint],.028,slot='armor')
    for k in range(6):
        angle=k*math.tau/6
        d=detail(p,'joint guard screw',(s*.678,hinge_y+.15*math.cos(angle),.72+.21*math.sin(angle)),'H05'); fastener(d,(0,0,0),'X',.013)
    d=detail(p,'crown access rim',(0,fy*.74,.99),'B08'); shell(d,(.35,.22,.03),slot='steel',inset=.91,rotation=(slope_angle,0,0))
    d=detail(p,'crown access face',(0,fy*.74,1.012),'B08'); shell(d,(.27,.16,.016),slot='armor',inset=.93,rotation=(slope_angle,0,0))
    d=detail(p,'recessed crown vent',(0,-fy*.06,1.135),'B07'); box(d,(.48,.20,.025),slot='dark')
    for j in range(3): box(d,(.05,.16,.026),(-.14+j*.14,0,.018),'steel',.004)

# Front glacis with lower armored perforated grille between front tracks (G04 front view).
p=group('C05','전면 경사 장갑','Sloped glacis',(0,-1.88,1.24),['A02'])
d=detail(p,'pointed glacis lower lip',family='A05'); plan(d,[(-1.05,.42),(-.62,-.62),(.62,-.62),(1.05,.42),(.58,.52),(-.58,.52)],.24,slot='steel',inset=.84)
d=detail(p,'glacis dark inset',(0,0,.14),'A05'); plan(d,[(-.88,.34),(-.52,-.48),(.52,-.48),(.88,.34),(.50,.41),(-.50,.41)],.05,slot='dark',inset=.97)
d=detail(p,'glacis central spine vent',(0,-.10,.19),'A06'); shell(d,(.34,.72,.08),slot='steel',inset=.88)
for j in range(3):
    d=detail(p,'glacis spine port',(0,-.26+j*.17,.235),'A07'); cylinder(d,.038,.018,slot='dark',axis='Z',n=12)
d=detail(p,'lower front armored nose',(0,-.56,-.32),'A05'); box(d,(.76,.32,.56),slot='armor',bevel=.014)
d=detail(p,'front nose perforated grille',(0,-.725,-.30),'A07'); box(d,(.52,.04,.34),slot='dark',bevel=.005)
for r in range(3):
    for c_idx in range(5):
        box(d,(.05,.045,.04),(-.18+c_idx*.09,0,-.09+r*.09),'steel',.002)
for s in (-1,1):
    d=detail(p,'glacis split service plate',(s*.48,-.06,.19),'A06'); shell(d,(.52,.78,.065),slot='armor',inset=.9)
    d=detail(p,'narrow forward optic',(s*.52,-.54,.11),'H06'); box(d,(.10,.028,.034),slot='light',bevel=.002)

p=group('C06','후면 엔진 커버','Rear deck cover',(0,1.88,1.28),['A02'])
d=detail(p,'rear stepped deck',family='A07'); shell(d,(2.24,1.02,.21),slot='armor',inset=.87)
for s in (-1,1):
    d=detail(p,'rear armored ridge',(s*.76,0,.14),'A07'); shell(d,(.52,.90,.15),slot='steel',inset=.88)
    d=detail(p,'rear team panel',(s*.76,0,.235),'A07'); shell(d,(.35,.60,.04),slot='accent',inset=.94)
d=detail(p,'recessed rear radiator',(0,0,.12),'A07'); box(d,(.76,.79,.035),slot='dark')
for j in range(9):
    d=detail(p,'rear radiator blade',(0,-.33+j*.082,.16),'A07'); box(d,(.68,.035,.055),slot='steel',rotation=(.22,0,0))

# Lower, squat SC2 turret stack matching height/width ~ 0.588 (G04).
p=group('D01','포탑 회전 베이스','Turret bearing',(0,.18,1.73),['A02'])
d=detail(p,'low recessed azimuth bearing',family='E01'); cylinder(d,.90,.16,slot='dark',n=48)
d=detail(p,'exposed bearing rim',(0,0,.085),'E02'); ring(d,.91,.80,.05,slot='steel',axis='Z',n=48)
for i in range(12):
    a=i*math.tau/12
    d=detail(p,'bearing retaining bolt',(.85*math.cos(a),.85*math.sin(a),.115),'H05'); fastener(d,(0,0,0))

p=group('D02','포탑 본체','Turret housing',(0,.24,2.04),['D01'])
outline=[(-.78,-1.04),(.78,-1.04),(1.26,-.64),(1.34,.18),(.98,.92),(.62,1.04),(-.62,1.04),(-.98,.92),(-1.34,.18),(-1.26,-.64)]
d=detail(p,'low overlapping turret skirt',family='E03'); plan(d,outline,.30,slot='dark',inset=.89)
d=detail(p,'sculpted shoulder shell',(0,.03,.15),'E04'); plan(d,outline,.31,slot='steel',inset=.84)
for s in (-1,1):
    d=detail(p,'shoulder team panel',(s*.86,-.10,.33),'E05')
    shape=[(-.20,-.62),(.18,-.48),(.24,.36),(.06,.56),(-.22,.42),(-.28,-.32)]
    plan(d,[(s*x,y) for x,y in (shape if s>0 else list(reversed(shape)))],.05,slot='accent',inset=.92)
    d=detail(p,'shoulder side panel rim',(s*1.21,-.08,.11),'E05')
    side(d,[(-.58,-.095),(.46,-.095),(.60,.015),(.38,.135),(-.44,.135),(-.58,.05)],.04,slot='dark')
    d=detail(p,'shoulder side panel keyline',(s*1.236,-.08,.11),'E05')
    side(d,[(-.53,-.072),(.44,-.072),(.56,.017),(.36,.114),(-.42,.114),(-.53,.045)],.014,slot='warning',bevel=.006)
    d=detail(p,'shoulder side red armor',(s*1.248,-.08,.11),'E05')
    side(d,[(-.50,-.056),(.42,-.056),(.53,.017),(.35,.098),(-.40,.098),(-.50,.04)],.018,slot='accent',bevel=.008)
    d=detail(p,'shoulder seam rail',(s*.56,-.04,.35),'E06'); box(d,(.05,1.12,.035),slot='dark')
    d=detail(p,'forward cheek chamfer',(s*.98,-.66,.14),'E05'); shell(d,(.44,.64,.28),slot='steel',inset=.78)
    box(d,(.28,.09,.012),(s*.01,-.01,.155),'warning',rotation=(0,0,s*.2))
    for yy in (-.42,.30):
        d=detail(p,'shoulder panel fastener',(s*.95,yy,.37),'H05'); fastener(d,(0,0,0),radius=.018)
    d=detail(p,'rear bustle layered cap',(s*.68,.72,.21),'E08'); shell(d,(.82,.54,.28),slot='armor',inset=.83)
    for j in range(4):
        d=detail(p,'bustle cooling fin',(s*.68,.77+j*.075,.365),'E09'); box(d,(.58,.034,.026),slot='dark')
    c_out=[(.58,-.62),(1.14,-.36),(1.10,.28),(.78,.60),(.44,.60),(.44,.44),(.70,.44),(.90,.20),(.92,-.26),(.55,-.42)]
    d=detail(p,'raised C-shaped shoulder crown',(0,0,.355),'E04')
    plan(d,[(s*x,y) for x,y in (c_out if s>0 else list(reversed(c_out)))],.085,slot='steel',inset=.98)
    d=detail(p,'shoulder crown panel fasteners',(s*.86,.26,.408),'H05'); fastener(d,(0,0,0),radius=.016)

d=detail(p,'raised central roof saddle',(0,.18,.31),'E07'); plan(d,[(-.38,-.72),(.38,-.72),(.46,.50),(.26,.70),(-.26,.70),(-.46,.50)],.11,slot='armor',inset=.9)
d=detail(p,'central roof pointed nose',(0,-.58,.365),'E07')
plan(d,[(-.12,.17),(-.15,0),(0,-.26),(.15,0),(.12,.17)],.075,slot='steel',inset=.85)
d=detail(p,'central red inspection cover',(0,.02,.38),'E07'); shell(d,(.52,.68,.04),slot='accent',inset=.91)
for s in (-1,1):
    d=detail(p,'roof recessed cooling channel',(s*.35,.18,.38),'E09'); box(d,(.068,.76,.022),slot='dark')
    for j in range(6):
        d=detail(p,'roof inset cooling vane',(s*.35,-.12+j*.095,.395),'E09'); box(d,(.042,.025,.015),slot='steel',bevel=.002)
    d=detail(p,'rear service hinge',(s*.24,.82,.32),'E10'); cylinder(d,.032,.17,slot='dark',axis='X',n=12)
    for xx in (-.058,.058): ring(d,.035,.022,.022,(xx,0,0),'steel','X',12)
for x in (-.17,.17):
    for y in (-.20,.20):
        d=detail(p,'inspection cover screw',(x,y+.02,.405),'H05'); fastener(d,(0,0,0),radius=.018)

p=group('D03','포신 요동축','Gun cradle',(0,-.62,2.09),['D02'])
d=detail(p,'broad recessed gun cradle',family='F01'); shell(d,(1.48,.76,.44),slot='dark',inset=.84)
d=detail(p,'trunnion shaft',family='F02'); cylinder(d,.20,1.54,slot='steel',axis='X',n=40)
for s in (-1,1):
    d=detail(p,'trunnion outer cap',(s*.80,0,0),'F02'); cylinder(d,.22,.065,slot='armor',axis='X',n=32); ring(d,.20,.15,.075,slot='steel',axis='X')
d=detail(p,'central spine',(0,-.58,.12),'F03'); shell(d,(.26,1.42,.20),slot='armor',inset=.88)
# Broad sculpted mantlet forehead cap with red/yellow chevron matching G04/G05.
d=detail(p,'raised central shock cannon folded hood',(0,-.44,.25),'F06')
plan(d,[(-.58,-.46),(.58,-.46),(.66,.26),(.40,.52),(-.40,.52),(-.66,.26)],.13,slot='steel',inset=.86)
d=detail(p,'central hood recessed panel',(0,-.26,.325),'F07'); shell(d,(.76,.46,.032),slot='armor',inset=.86)
d=detail(p,'mantlet forehead chevron trim',(0,-.38,.335),'F07'); plan(d,[(-.38,-.14),(.38,-.14),(.46,.14),(-.46,.14)],.028,slot='warning',inset=.92)
d=detail(p,'mantlet forehead red plate',(0,-.38,.352),'F07'); plan(d,[(-.33,-.11),(.33,-.11),(.40,.11),(-.40,.11)],.025,slot='accent',inset=.90)
d=detail(p,'mantlet forward muzzle nose',(0,-.74,.295),'F07'); shell(d,(.34,.28,.085),slot='steel',inset=.85)
for s in (-1,1):
    d=detail(p,'folded shock cannon rail',(s*.42,-.54,.26),'F10'); box(d,(.06,.86,.06),slot='dark')

def gun_shell(p):
    verts=[]
    section=[(-.23,-.17),(.23,-.17),(.31,-.09),(.31,.09),(.21,.17),(-.21,.17),(-.31,.09),(-.31,-.09)]
    inside=[(-.17,-.065),(.17,-.065),(.20,-.038),(.20,.038),(.17,.065),(-.17,.065),(-.20,.038),(-.20,-.038)]
    for yy,profile in [(-1.32,section),(.12,section),(-1.32,inside),(.12,inside)]:
        verts.extend((x,yy,z) for x,z in profile)
    faces=[]
    for a,b in [(0,1),(3,2),(2,0),(1,3)]:
        for i in range(8):
            j=(i+1)%8
            faces.append((a*8+i,a*8+j,b*8+j,b*8+i))
    geometry(p,verts,faces,'steel',.009)

for i,s in enumerate((-1,1),4):
    p=group(f'D0{i}','좌측 포신' if s<0 else '우측 포신','Left cannon shell' if s<0 else 'Right cannon shell',(s*.42,-.67,2.09),['D03'],f'D0{5 if i==4 else 4}')
    d=detail(p,'hollow faceted cannon shroud',family='F04'); gun_shell(d)
    d=detail(p,'deep rectangular bore shadow',(0,-.52,0),'F05'); box(d,(.39,.045,.12),slot='dark',bevel=0)
    d=detail(p,'upper shroud panel gap',(0,-.60,.185),'F06'); shell(d,(.52,1.16,.04),slot='dark',inset=.96)
    d=detail(p,'sculpted top cannon cover',(0,-.60,.212),'F06'); plan(d,[(-.23,-.54),(.23,-.54),(.27,.34),(.16,.54),(-.16,.54),(-.27,.34)],.055,slot='armor',inset=.9)
    d=detail(p,'inset front face channel',(0,-1.02,.245),'F07'); shell(d,(.29,.40,.016),slot='dark',inset=.88)
    for j in range(3):
        d=detail(p,'front channel rib',(0,-1.13+j*.10,.258),'F07'); shell(d,(.24,.04,.02),slot='steel',inset=.86)
    d=detail(p,'narrow green muzzle slot',(s*.25,-1.33,.012),'H06'); box(d,(.06,.01,.025),slot='light',bevel=.001)
    # Chunky outer red armored saddle pod on 90mm side barrels (G04/G05).
    d=detail(p,'outer cannon side plate',(s*.34,-.48,.01),'F08'); shell(d,(.24,.84,.34),slot='armor',inset=.86)
    d=detail(p,'side red badge',(s*.38,-.47,.015),'F08')
    shell(d,(.20,.72,.28),slot='accent',inset=.86)
    shell(d,(.15,.66,.085),( -s*.09, 0, .145),'accent',inset=.88,rotation=(0,-s*.42,0))
    d=detail(p,'side red warning pip',(s*.485,-.52,.05),'F08'); box(d,(.022,.065,.048),slot='warning',bevel=.002)
    d=detail(p,'barrel front shroud seam',(0,-1.20,.192),'F06'); shell(d,(.48,.05,.018),slot='steel',inset=.97)
    for yy in (-.84,-.42):
        d=detail(p,'shroud lock bracket',(s*.245,yy,.204),'F06'); box(d,(.08,.07,.048),slot='armor'); fastener(d,(0,0,.032),radius=.015)
    d=detail(p,'inner barrel conduit',family='H02'); hose(d,[(-s*.27,-.02,-.09),(-s*.31,-.35,-.10),(-s*.30,-.68,-.11),(-s*.25,-1.10,-.10)],.019,'steel')
    for yy in (-.90,-.32):
        d=detail(p,'barrel captive screw',(s*.48,yy,.03),'H05'); fastener(d,(0,0,0),'X',.016)
    d=detail(p,'shroud lower seam',(0,-.58,-.176),'F09'); box(d,(.36,1.15,.022),slot='dark')
    d=detail(p,'inner guide rail',(-s*.28,-.56,-.03),'F10'); box(d,(.032,1.02,.052),slot='dark')

for i,s in enumerate((-1,1),1):
    p=bpy.data.objects[f'E0{i}']
    support_start=len(details)
    d=detail(p,'folded support shoulder',family='G01'); cylinder(d,.22,.18,slot='dark',axis='X',n=32)
    d=detail(p,'folded main support arm',(s*.10,-.14,.08),'G02'); shell(d,(.24,.78,.18),slot='steel',inset=.8)
    d=detail(p,'support arm inset',(s*.10,-.18,.18),'G03'); shell(d,(.16,.55,.024),slot='dark',inset=.85)
    for j,xx in enumerate((-.10,.10)):
        d=detail(p,'folded guide link',(s*.10+xx,-.18,.20),'G05'); box(d,(.03,.52,.035),slot='warning',rotation=(0,0,s*.1))
    d=detail(p,'folded actuator cylinder',(s*.22,-.02,.02),'G06'); cylinder(d,.055,.28,slot='armor',axis='Y')
    d=detail(p,'exposed actuator rod',(s*.22,-.26,.02),'G07'); cylinder(d,.025,.25,slot='steel',axis='Y')
    d=detail(p,'folded wrist joint',(s*.10,-.48,.08),'G08'); cylinder(d,.09,.32,slot='dark',axis='X')
    for toe,xx in enumerate((-.15,.15)):
        d=detail(p,'folded fork claw',(s*.10+xx,-.60,.12),'G10'); box(d,(.10,.26,.08),slot='steel')
    for j in range(2):
        d=detail(p,'support flexible hose',family='H01')
        hose(d,[(0,.2,.04),(s*.35,.10,-.06),(s*.34,-.12,.14),(s*.08,-.32,.16)],.04-j*.01)
        for yy,xx,zz in [(.2,0,.04),(-.32,s*.08,.16)]:
            d=detail(p,'support hose coupling',(xx,yy,zz),'H03'); ring(d,.05-j*.01,.038-j*.01,.07,slot='steel',axis='Y',n=14)
    offset=Vector((s*1.12,-.02,.60))-p.location
    for entry in details[support_start:]: bpy.data.objects[entry['node']].location+=offset

p=group('F01','후방 배기 모듈','Exhaust module',(0,2.37,1.15),['C06'])
for s in (-1,1):
    d=detail(p,'rear exhaust block',(s*.62,0,0),'A09'); shell(d,(.50,.32,.32),slot='dark',inset=.86)
    d=detail(p,'exhaust armoured rim',(s*.62,.10,.02),'A09'); box(d,(.44,.10,.24),slot='steel')
    d=detail(p,'exhaust dark recess',(s*.62,.16,.02),'A09'); box(d,(.35,.024,.17),slot='dark')
    for j in range(4):
        d=detail(p,'exhaust louver',(s*.62,.182,-.05+j*.045),'A09'); box(d,(.31,.038,.016),slot='armor')

p=group('F02','포탑 상부 서비스 커버','Turret service cover',(0,.64,2.38),['D02'])
d=detail(p,'low dorsal hatch gasket',family='E07'); shell(d,(.66,.50,.05),slot='dark',inset=.9)
d=detail(p,'low dorsal hatch cover',(0,0,.04),'E07'); shell(d,(.56,.40,.04),slot='steel',inset=.88)
d=detail(p,'recessed hatch handle',(0,0,.065),'H05'); box(d,(.20,.05,.022),slot='dark'); box(d,(.13,.016,.018),(0,0,.013),'steel')

p=group('F03','후면 견인 케이블','Rear towing cable',(0,1.94,1.52),['D02'])
for s in (-1,1):
    d=detail(p,'deck cable',family='H02'); hose(d,[(s*.24,-.24,0),(s*.95,-.24,.13),(s*1.06,.26,.09),(s*.28,.25,.01)],.025,'steel')
    for yy in (-.19,.22):
        d=detail(p,'cable clamp',(s*.44,yy,.032),'H04'); box(d,(.12,.065,.06),slot='armor')

bpy.data.objects['A01'].scale.y=1.32
bpy.data.objects['A02'].scale=(1.14,.80,1)
bpy.data.objects['D02'].scale=(.88,.86,.96)
for id in ['D04','D05']:
    bpy.data.objects[id].scale.x=.82
    bpy.data.objects[id].location.x*=.92
bpy.data.objects['C05'].scale=(.88,1.22,1)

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

import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from crucio_v5_components import enhance
poses,inspection,kinematics=enhance(globals())
for d in details:
    assert bpy.data.objects[d['node']].children, d['id']
assert len(parts)==22 and all(p['detailIds'] for p in parts)
scene=bpy.context.scene
scene.frame_start=scene.frame_end=1
scene.render.fps=24
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'crucio.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUT/'crucio-v5.glb'),export_format='GLB',export_animations=False,export_extras=True)
previous=json.loads((OUT/'kit.json').read_text(encoding='utf-8'))
legacy=previous.get('legacySlots',{})
for p in previous['parts']: legacy[p['id']]=sorted(set(legacy.get(p['id'],[])+p['slots']))
kit=dict(kitId='terran.crucio.fan.v1',assetVersion=5,compatibleAssetVersions=[1,2,3,4],
    asset='/workshop/crucio/crucio-v5.glb',parts=parts,details=details,clips=[],supportedPoses=['tank','siege'],
    legacySlots=legacy,modelingStage='rigid-kinematic-review',poses=poses,inspection=inspection,kinematics=kinematics)
(OUT/'kit.json').write_text(json.dumps(kit,ensure_ascii=False,indent=2),encoding='utf-8')
print('WORKSHOP V5:',len(parts),'normal groups;',len(details),'physical detail parts;',len(cache),'shared geometries; RIGID inspection rig')
