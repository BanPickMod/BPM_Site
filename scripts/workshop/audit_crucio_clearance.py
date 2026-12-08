"""Offline surface-interference audit. BVH broad phase + proper edge/triangle crossings.
Run in Blender; reports are ignored inspection artifacts, never game-source assets.
"""
import bpy, json, math, sys
from pathlib import Path
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
from mathutils.geometry import intersect_ray_tri
sys.path.insert(0,str(Path(__file__).resolve().parent))
from crucio_kinematic_rig import apply_review

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/'ai/tools/runs/workshop-quality/clearance'; OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'BPM_Site/content/workshop/crucio.blend'))
kit=json.loads((ROOT/'BPM_Site/public/workshop/crucio/kit.json').read_text(encoding='utf-8'))
C=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
def assign(name,t):
    q=t['quaternion']; bpy.data.objects[name].matrix_basis=C.inverted()@Matrix.LocRotScale(Vector(t['position']),Quaternion((q[3],*q[:3])),Vector(t['scale']))@C
def pose(u):
    apply_review(kit,u)

def objects(root): return [o for o in bpy.data.objects[root].children_recursive if o.type=='MESH']
def geometry(meshes):
    vertices=[]; triangles=[]; labels=[]
    for o in meshes:
        offset=len(vertices); vertices.extend(o.matrix_world@v.co for v in o.data.vertices)
        o.data.calc_loop_triangles()
        for tri in o.data.loop_triangles:
            triangles.append(tuple(offset+i for i in tri.vertices)); labels.append(o.parent.name)
    if not triangles: return None
    return vertices,triangles,labels,BVHTree.FromPolygons(vertices,triangles,all_triangles=True)
def crossing(a,b):
    # Ignore coplanar mating contact and edge-only touch. Proper transverse crossings remain.
    for tri,other in ((a,b),(b,a)):
        normal=(other[1]-other[0]).cross(other[2]-other[0])
        if normal.length<1e-10: continue
        normal.normalize()
        distances=[normal.dot(v-other[0]) for v in tri]
        if min(distances)>-.001 or max(distances)<.001: continue
        for i in range(3):
            start,end=tri[i],tri[(i+1)%3]; edge=end-start
            if edge.length<1e-8: continue
            hit=intersect_ray_tri(*other,edge.normalized(),start,True)
            if hit is not None and .001<(hit-start).dot(edge.normalized())<edge.length-.001: return True
    return False

sets={}
assert crossing([Vector(v) for v in [(-1,-1,0),(1,-1,0),(0,1,0)]],[Vector(v) for v in [(0,-.5,-1),(0,-.5,1),(0,.8,0)]])
assert not crossing([Vector(v) for v in [(-1,-1,0),(1,-1,0),(0,1,0)]],[Vector(v) for v in [(-1,-1,2),(1,-1,2),(0,1,2)]])
def add(key,root): sets[key]=objects(root)
for gid in ('D04','D05'):
    add(gid,gid)
add('central','pose_tank_central_spine')
for name in ('stage1','stage2'): add(name,'pose_shock_stage_'+('1' if name=='stage1' else '2'))
sets['stage1']=[m for m in sets['stage1'] if m not in sets['stage2']]
add('cradle','D03')
sets['cradle']=[m for m in sets['cradle'] if m not in sets['stage1']+sets['stage2']+sets['central']]
add('frame','rig_static_gun_cradle')
add('turret','D02')
sets['turret']=[m for m in sets['turret'] if m not in sets['frame']]
for name in ('left','right'): add('rear_'+name,'pose_rear_cap_'+name)
sets['fixed_roof']=[m for m in sets['turret'] if m not in sets['rear_left']+sets['rear_right']]
for gid in ('A01','A02','C05','C06'): add(gid,gid)
for i in range(1,5):
    add(f'track{i}',f'B0{i}'); add(f'armor{i}',f'C0{i}')
for gid in ('E01','E02'):
    add('leg'+gid,'pose_support_arm_'+gid); add('pack'+gid,'pose_middle_pack_'+gid); add('guard'+gid,'pose_middle_guard_'+gid)
    add('bay'+gid,'pose_support_bay_'+gid)
pairs=[('D04','D05'),('D04','central'),('D05','central'),('stage1','stage2')]
pairs.extend([('rear_left','fixed_roof'),('rear_right','fixed_roof'),('rear_left','rear_right')])
for name in ('D04','D05','central','stage1','stage2'): pairs.append((name,'cradle'))
for name in ('D04','D05','central','stage1','stage2'): pairs.append((name,'frame'))
for stage in ('stage1','stage2'): pairs.extend((stage,side) for side in ('D04','D05'))
for gun in ('D04','D05','central','stage1','stage2'):
    pairs.extend((gun,other) for other in ('turret','A02'))
for i in range(1,5):
    pairs.extend((f'{part}{i}',hull) for part in ('track','armor') for hull in ('A02','C05' if i<3 else 'C06'))
for gid in ('E01','E02'):
    pairs.extend((part+gid,other) for part in ('leg','pack','guard','bay') for other in ('A02','C05','C06'))
    pairs.append(('leg'+gid,'pack'+gid))
    pairs.append(('leg'+gid,'guard'+gid))
    pairs.extend((part+gid,'bay'+gid) for part in ('leg','pack','guard'))
    for i in ((1,3) if gid=='E01' else (2,4)):
        pairs.extend(('guard'+gid,f'{part}{i}') for part in ('track','armor'))
        pairs.extend(('bay'+gid,f'{part}{i}') for part in ('track','armor'))
collisions={}
steps=int(sys.argv[sys.argv.index('--steps')+1]) if '--steps' in sys.argv else 20
for step in range(steps+1):
    pose(step/steps); cache={}
    for a,b in pairs:
        if a not in cache: cache[a]=geometry(sets[a])
        if b not in cache: cache[b]=geometry(sets[b])
        ga,gb=cache[a],cache[b]
        if not ga or not gb: continue
        found=[]
        for ia,ib in ga[3].overlap(gb[3]):
            va=[ga[0][i] for i in ga[1][ia]]; vb=[gb[0][i] for i in gb[1][ib]]
            if crossing(va,vb):
                label=(ga[2][ia],gb[2][ib])
                if label not in found: found.append(label)
            if len(found)>=8: break
        if found: collisions.setdefault(a+'/'+b,[]).append(dict(u=step/steps,details=found))
    print('CLEARANCE SAMPLE',step,steps,flush=True)
hatch_collisions=[]
for mode in (0,1):
    pose(mode)
    for i in range(17):
        for hatch in kit['inspection']['hatches']:
            a,b=hatch['closed'],hatch['open']; qa=a['quaternion']; qb=b['quaternion']
            q=Quaternion((qa[3],*qa[:3])).slerp(Quaternion((qb[3],*qb[:3])),i/16)
            assign(hatch['node'],dict(position=a['position'],quaternion=[q.x,q.y,q.z,q.w],scale=[1,1,1]))
            bpy.context.view_layer.update()
            ga,gb=geometry(objects(hatch['node'])),geometry(sets['turret'])
            for ia,ib in ga[3].overlap(gb[3]):
                if crossing([ga[0][v] for v in ga[1][ia]],[gb[0][v] for v in gb[1][ib]]):
                    hatch_collisions.append(dict(mode=mode,open=i/16,details=[ga[2][ia],gb[2][ib]])); break
report=dict(samples=steps+1,pairs=len(pairs),surfaceTolerance=.001,collisions=collisions,hatchSamples=34,hatchCollisions=hatch_collisions)
(OUT/'surface-audit.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print('CLEARANCE AUDIT COMPLETE',json.dumps({k:len(v) for k,v in collisions.items()}),'hatch',len(hatch_collisions),flush=True)
if (collisions or hatch_collisions) and '--diagnose' not in sys.argv: raise SystemExit(2)
