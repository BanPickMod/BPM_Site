"""Offline model review only; never captures browser/desktop/private windows.
Run from project root with Blender --background --python this_file.
Output stays in ignored ai/tools/runs/workshop-quality.
"""
import bpy
import math
import json
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/'ai/tools/runs/workshop-quality/model-v4/renders'
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'BPM_Site/content/workshop/crucio.blend'))
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=32
scene.cycles.use_denoising=True
scene.render.resolution_x=1200
scene.render.resolution_y=1000
scene.render.resolution_percentage=100
scene.world.color=(.22,.22,.22)
scene.view_settings.view_transform='Filmic'
scene.view_settings.look='Medium High Contrast'
scene.view_settings.exposure=0

bpy.ops.mesh.primitive_plane_add(size=200)
floor=bpy.context.object; floor.location.z=-.012
m=bpy.data.materials.new('review_floor'); m.diffuse_color=(.065,.095,.09,1); floor.data.materials.append(m)
for pos,energy,size in [((2,-4,8),1400,6),((-5,-1,5),1000,5),((1,5,6),1800,4)]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    light=bpy.context.object; light.data.energy=energy; light.data.shape='DISK'; light.data.size=size
    light.rotation_euler=(Vector((0,0,1))-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(7,-9,6))
camera=bpy.context.object; camera.data.type='ORTHO'; camera.data.ortho_scale=7.5; scene.camera=camera
for name,frame,pos in [('tank',1,(7,-9,8)),('front',1,(0,-12,1.35)),('side',1,(12,0,1.35)),('rear',1,(-7,10,7)),('top',1,(0,-.01,14)),('detail',1,(7,-9,5))]:
    scene.frame_set(frame)
    camera.location=pos
    camera.rotation_euler=(Vector((0,0,1.35))-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(OUT/(name+'.png'))
    bpy.ops.render.render(write_still=True)
print('WORKSHOP REVIEW:',OUT)

kit=json.loads((ROOT/'BPM_Site/public/workshop/crucio/kit.json').read_text(encoding='utf-8'))
cards=''.join(f'<article><h2>{label}</h2><a href="../../ai/tools/runs/workshop-quality/model-v4/renders/{name}.png"><img src="../../ai/tools/runs/workshop-quality/model-v4/renders/{name}.png" alt="{label}"></a></article>' for name,label in [('tank','전방 사선'),('front','정면'),('side','측면'),('rear','후방 사선'),('top','상부'),('detail','낮은 전방 사선')])
page=f'''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Crucio v3 모델 검토</title><style>body{{font:15px/1.7 system-ui;background:#152323;color:#e1e8e2;padding:24px}}a{{color:#a4ded2}}.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:18px}}img{{width:100%;object-fit:contain}}article{{background:#223635;padding:12px}}@media(max-width:500px){{.grid{{grid-template-columns:1fr}}}}</style><h1>Crucio v3 · 정적 전차 모드</h1><p>2026-12-08 · 세부 부품 {len(kit['details'])}개 · 노말 조립 {len(kit['parts'])}그룹 · 애니메이션 후속 작업</p><p><a href="SC2_Crucio_Modeling_v3.md">제작·검증 기록</a> · <a href="SC2_Crucio_Reference_Board.html">전체 레퍼런스</a></p><p>Blender 독립 모델 렌더입니다. 브라우저 화면 캡처가 아닙니다. 실제 치수를 복원한 정투상도가 아니며 후면·수납 지지 모듈 등 가려진 부분에는 팬 해석이 있습니다.</p><article><h2>비교 기준 · G01 기본 스킨 전차 모드</h2><img src="../../ai/tools/runs/workshop-quality/references/sc2-tank-mode.jpg" alt="G01 기본 스킨 참고"><p>카메라·조명·원근 조건이 다릅니다. 공식 게임 메시나 텍스처를 모델에 포함하지 않았습니다.</p></article><div class="grid">{cards}</div></html>'''
(ROOT/'docs/sc2 workshop/SC2_Crucio_Model_Review.html').write_text(page,encoding='utf-8')
comparisons=''
for label,original,authored in [('정면','front','front'),('측면','right','side'),('상부','top','top'),('전방 사선','front-quarter','tank')]:
    comparisons+=f'<section><h2>{label}</h2><div class="pair"><article><h3>RTS Museum 원본 · 로컬 참조 렌더</h3><img src="../../ai/tools/runs/workshop-quality/reference-model/tank-{original}-color.png"></article><article><h3>독립 제작 v4</h3><img src="../../ai/tools/runs/workshop-quality/model-v4/renders/{authored}.png"></article></div></section>'
other_views=''.join(f'<article><h3>원본 공성 모드 · {view}</h3><img src="../../ai/tools/runs/workshop-quality/reference-model/siege-{view}-color.png"></article>' for view in ['front','rear','left','right','top','front-quarter','rear-quarter'])
other_views=''.join(f'<article><h3>원본 전차 모드 · {view}</h3><img src="../../ai/tools/runs/workshop-quality/reference-model/tank-{view}-color.png"></article>' for view in ['front','rear','left','right','top','front-quarter','rear-quarter'])+other_views
page=f'''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Crucio v4 다각도 비교</title><style>body{{font:15px/1.7 system-ui;background:#152323;color:#e1e8e2;padding:24px}}a{{color:#a4ded2}}.pair,.grid{{display:grid;grid-template-columns:1fr 1fr;gap:18px}}img{{width:100%;object-fit:contain}}article{{background:#223635;padding:12px}}@media(max-width:750px){{.pair,.grid{{grid-template-columns:1fr}}}}</style><h1>Crucio v4 · 다각도 원본 비교</h1><p>2026-12-08 · 독립 제작 상세 부품 {len(kit['details'])}개 / 노말 조립 {len(kit['parts'])}그룹 · 정적 전차 모드</p><p><a href="SC2_Crucio_Modeling_v4.md">수정 근거·측정·검증</a> · <a href="https://www.rtsmuseum.com/sc2/en/units/SiegeTank">원본 전차 출처</a> · <a href="https://www.rtsmuseum.com/sc2/en/units/SiegeTankSieged">원본 공성 출처</a></p><p>원본은 공개 M3와 diffuse를 로컬에서만 렌더한 참조입니다. 공식 엔진의 노멀·조명·셰이더와는 다르며, 이미지 크기는 정규화되어 실측 도면이 아닙니다. 정면·측면·상부는 정투상, 사선은 유사한 방향이며 완전히 같은 촬영 조건은 아닙니다. 원본 메시·텍스처는 BPM_Site에 포함하지 않습니다.</p>{comparisons}<h2>추가 독립 제작 시점</h2><div class="grid">{cards}</div><h2>원본 공성 모드 · 구조 확인</h2><div class="grid">{other_views}</div></html>'''
(ROOT/'docs/sc2 workshop/SC2_Crucio_Model_Review.html').write_text(page,encoding='utf-8')
