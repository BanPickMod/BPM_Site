"""Offline master review: static endpoints, orthographic comparisons, cabin and running-gear inspection."""
import bpy
import json
import math
import sys
import os
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion
sys.path.insert(0,str(Path(__file__).resolve().parent))
from crucio_kinematic_rig import solve_rig,apply_review

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/'ai/tools/runs/workshop-quality/model-v5/renders'
OUT.mkdir(parents=True,exist_ok=True)
kinematic_review=os.environ.get('WORKSHOP_REVIEW_KIND')=='kinematics'
if kinematic_review:
    OUT=ROOT/'ai/tools/runs/workshop-quality/kinematics-1a/renders'; OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'BPM_Site/content/workshop/crucio.blend'))
kit=json.loads((ROOT/'BPM_Site/public/workshop/crucio/kit.json').read_text(encoding='utf-8'))
scene=bpy.context.scene
scene.render.engine='CYCLES'; scene.cycles.samples=24; scene.cycles.use_denoising=True
scene.render.resolution_x=1200; scene.render.resolution_y=1000; scene.render.resolution_percentage=100
if kinematic_review:
    scene.cycles.samples=12; scene.render.resolution_x=900; scene.render.resolution_y=750
scene.world.color=(.22,.22,.22); scene.view_settings.view_transform='Filmic'; scene.view_settings.look='Medium High Contrast'
bpy.ops.mesh.primitive_plane_add(size=200)
floor=bpy.context.object; floor.location.z=-.012
m=bpy.data.materials.new('review floor'); m.diffuse_color=(.065,.095,.09,1); floor.data.materials.append(m)
for pos,power in [((2,-4,8),1400),((-5,-1,5),1000),((1,5,6),1800)]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    l=bpy.context.object; l.data.energy=power; l.data.size=5
    l.rotation_euler=(Vector((0,0,1))-l.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(); cam=bpy.context.object; cam.data.type='ORTHO'; scene.camera=cam
C=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
def assign(name,t):
    q=t['quaternion']
    gltf=Matrix.LocRotScale(Vector(t['position']),Quaternion((q[3],q[0],q[1],q[2])),Vector(t['scale']))
    bpy.data.objects[name].matrix_basis=C.inverted()@gltf@C
def hide(name,value):
    o=bpy.data.objects[name]
    for mesh in [o]+list(o.children_recursive): mesh.hide_render=value
def pose(name,opened,cutaway,isolate=None):
    for o in scene.objects:
        if o.type=='MESH': o.hide_render=False
    if isinstance(name,float): apply_review(kit,name)
    else:
        for obj,t in kit['poses'][name].items(): assign(obj,t)
        if 'kinematics' in kit: solve_rig(kit['kinematics'])
    for hatch in kit['inspection']['hatches']: assign(hatch['node'],hatch['open' if opened else 'closed'])
    if cutaway:
        for obj in kit['inspection']['coverGroups']+kit['inspection']['coverDetails']: hide(obj,True)
    if isolate:
        for p in kit['parts']:
            if p['id']!=isolate: hide(p['node'],True)
    bpy.context.view_layer.update()
views=[
    ('tank','tank',False,False,None,(-7,-9,8),(0,0,1.25),7.6),
    ('tank_front','tank',False,False,None,(0,-12,1.28),(0,0,1.28),6.4),
    ('tank_side','tank',False,False,None,(12,0,1.28),(0,0,1.28),7.4),
    ('tank_top','tank',False,False,None,(0,-.01,12),(0,0,1.28),7.4),
    ('siege','siege',False,False,None,(-8,-10,8),(0,0,1.50),9.4),
    ('siege_rear','siege',False,False,None,(-8,10,8),(0,0,1.50),9.4),
    ('siege_front','siege',False,False,None,(0,-12,1.55),(0,0,1.55),8.6),
    ('siege_side','siege',False,False,None,(12,0,1.55),(0,0,1.55),9.0),
    ('siege_top','siege',False,False,None,(0,-.01,12),(0,0,1.55),9.4),
    ('interior','tank',True,True,None,(4,-6,6),(0,-.25,1.15),5.8),
    ('cabin','tank',True,True,None,(2,-4,4),(0,-.4,1.15),3.5),
    ('hatch','tank',True,False,None,(2,3,5),(0,.65,2.05),2.8),
    ('running_gear','tank',False,True,'B01',(-5,-2.9,2.4),(-.99,-1.78,.58),2.8),
    ('brake','tank',False,True,'B01',(-4,-2.3,1.4),(-1.32,-1.20,.71),1.55),
]
if kinematic_review:
    views=[
        ('tank','tank',False,False,None,(-7,-9,6),(0,0,1.2),7.6),
        ('tank_bay','tank',False,True,'E01',(-6,-2,3),(-1.5,0,.85),3.1),
        ('deploy_35',.35,False,False,None,(-8,-10,7),(0,0,1.4),9.2),
        ('deploy_65',.65,False,False,None,(-8,-10,7),(0,0,1.4),9.2),
        ('siege','siege',False,False,None,(-8,-10,7),(0,0,1.5),9.4),
        ('siege_inboard','siege',False,True,'B01',(-.2,-.2,2),(-1.58,-1.74,.7),3.7),
        ('hatch_open','tank',True,False,None,(2,3,5),(0,.47,2.1),2.8),
        ('gun_bay','tank',False,False,'D03',(-3,-4,4),(0,-.4,1.8),4.3),
        ('gun_deployed','siege',False,False,'D03',(-3,-4,4),(0,-1,2),5.6),
    ]
for label,p,opened,cutaway,isolate,location,target,scale in views:
    selected_views=os.environ.get('WORKSHOP_REVIEW_VIEWS','').split(',')
    if selected_views!=[''] and label not in selected_views: continue
    pose(p,opened,cutaway,isolate)
    cam.location=location; cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler(); cam.data.ortho_scale=scale
    scene.render.filepath=str(OUT/(label+'.png')); bpy.ops.render.render(write_still=True)
    print('REVIEW',label,flush=True)
if kinematic_review:
    cards=''.join(f'<figure><figcaption>{name}</figcaption><img style="width:100%" src="../../ai/tools/runs/workshop-quality/kinematics-1a/renders/{name}.png"></figure>' for name,*_ in views)
    (ROOT/'docs/sc2 workshop/SC2_Crucio_Kinematics_Review.html').write_text('<!doctype html><meta charset="utf-8"><title>포신·기구 공차 검토</title><body style="background:#172525;color:#eee;font:16px system-ui"><h1>포신·기구 공차 검토</h1><p>수동 순차 전개 · 주요 조립체 표면 및 해치 공차 점검. 자동 재생·지형 물리는 후속 작업입니다.</p><a href="SC2_Crucio_Clearance.md">수정과 공차 검증</a> · <a href="SC2_Crucio_Kinematics_1A.md">1-A 기록</a><main style="display:grid;grid-template-columns:1fr 1fr">'+cards+'</main>',encoding='utf-8')
    print('KINEMATICS REVIEW COMPLETE',OUT,flush=True)
    raise SystemExit(0)
cards=''.join(f'<article><h2>{name}</h2><a href="../../ai/tools/runs/workshop-quality/model-v5/renders/{name}.png"><img src="../../ai/tools/runs/workshop-quality/model-v5/renders/{name}.png" alt="{name}"></a></article>' for name,*_ in views)
page=f'''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Crucio v5 내부·공성 검토</title><style>body{{font:15px/1.7 system-ui;background:#152323;color:#eee;padding:24px}}a{{color:#a4ded2}}.grid{{display:grid;grid-template-columns:1fr 1fr;gap:16px}}img{{width:100%}}article{{background:#223635;padding:12px}}@media(max-width:750px){{.grid{{grid-template-columns:1fr}}}}</style><h1>Crucio v5 · 내부 부품과 정적 공성 자세</h1><p>세부 부품 {len(kit['details'])}개 · 노말 {len(kit['parts'])}그룹 · <a href="SC2_Crucio_Modeling_v5.md">제작·검증·한계</a> · <a href="SC2_Crucio_Model_Review.html">원본 다각도 자료</a></p><p>내부는 팬 모형 설계입니다. 사용자 승무원 초상 사진의 배관·리브·청색 표시등·갈색 좌석을 참고했습니다. 자세 전환은 정적 끝점 검토이며 연속 변형 애니메이션이 아닙니다.</p><div class="grid">{cards}</div></html>'''
(ROOT/'docs/sc2 workshop/SC2_Crucio_Interior_Review.html').write_text(page,encoding='utf-8')
print('V5 REVIEW COMPLETE',OUT,flush=True)
