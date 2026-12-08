"""Repeatable v6 modeling review; no animation or game assets are authored here."""
import argparse
import json
import sys
from pathlib import Path
import bpy
from mathutils import Vector

parser = argparse.ArgumentParser()
parser.add_argument('--source', required=True)
parser.add_argument('--kit', help='Assembly metadata for --progress; defaults to kit.json beside --source.')
parser.add_argument('--out', required=True)
parser.add_argument('--views', default='quarter,front,top,left,gun,split')
parser.add_argument('--finish', choices=['normal','expert'], default='normal')
parser.add_argument('--progress', type=float, default=0)
parser.add_argument('--match-reference', action='store_true', help='Use the same directions and object-relative orthographic framing as the RTS Museum reference renders.')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
out = Path(args.out).resolve()
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(Path(args.source).resolve()))
if args.progress:
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from crucio_v6_motion import apply_motion
    kit_path=Path(args.kit).resolve() if args.kit else Path(args.source).resolve().with_name('kit.json')
    kit=json.loads(kit_path.read_text(encoding='utf-8'))
    apply_motion(kit,args.progress)
if args.finish=='expert':
    for material in bpy.data.materials:
        if not material.use_nodes: continue
        bs=material.node_tree.nodes.get('Principled BSDF')
        if not bs: continue
        for name in ['Base Color','Roughness','Metallic','Normal','Emission']:
            for link in list(bs.inputs[name].links):material.node_tree.links.remove(link)
        bs.inputs['Base Color'].default_value=(.46,.455,.43,1)
        bs.inputs['Roughness'].default_value=.42
        bs.inputs['Metallic'].default_value=0
        bs.inputs['Emission Strength'].default_value=0
    for obj in bpy.context.scene.objects:
        if obj.type=='MESH' and obj.data.materials[0].name in ('marking','warning'):obj.hide_render=True
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.eevee.use_gtao = True
scene.eevee.gtao_distance = 3
scene.eevee.use_soft_shadows = True
scene.eevee.taa_render_samples = 64
scene.render.resolution_x = 1000
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.world.color = (.24, .24, .24)
scene.view_settings.view_transform = 'Filmic'
scene.view_settings.look = 'Medium High Contrast'
for position, energy in [((2,-5,8),1300),((-5,-1,6),1000),((1,5,7),1800)]:
    bpy.ops.object.light_add(type='AREA', location=position)
    light = bpy.context.object
    light.data.energy = energy
    light.data.size = 5
    light.rotation_euler = (Vector((0,0,1))-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.type = 'ORTHO'
scene.camera = camera
views = {
    'quarter': ((-7,-9,7),(0,0,1.2),7.2),
    'front': ((0,-12,1.4),(0,0,1.4),5.4),
    'top': ((0,-.001,12),(0,0,1.2),7.0),
    'left': ((-12,0,1.4),(0,0,1.4),7.0),
    'gun': ((-4,-7,5),(0,-1.4,2.1),3.2),
    'split': ((-4,-7,5),(0,-1.6,2.1),3.8),
    'rear': ((0,12,1.4),(0,0,1.4),5.4),
    'right': ((12,0,1.4),(0,0,1.4),7.0),
    'front-quarter': ((7,-9,7),(0,0,1.2),7.2),
    'rear-quarter': ((-7,9,5),(0,0,1.2),7.2),
}
if args.match_reference:
    # The source M3 and fan GLB have different absolute units. Match view
    # direction and framing by each posed model's own world-space bounds.
    meshes=[o for o in scene.objects if o.type=='MESH' and not o.hide_render]
    points=[o.matrix_world @ Vector(corner) for o in meshes for corner in o.bound_box]
    lo=Vector(tuple(min(p[i] for p in points) for i in range(3)))
    hi=Vector(tuple(max(p[i] for p in points) for i in range(3)))
    center=(lo+hi)/2
    size=hi-lo
    (out/'measurements.json').write_text(json.dumps({'progress':args.progress,'min':list(lo),'max':list(hi),'size':list(size),'views':args.views.split(',')},indent=2),encoding='utf-8')
    directions={'front':(0,-10,0),'rear':(0,10,0),'left':(-10,0,0),'right':(10,0,0),'top':(0,-.001,10),'front-quarter':(7,-9,7),'rear-quarter':(-7,9,5)}
    unknown=set(args.views.split(','))-directions.keys()
    if unknown:
        parser.error('--match-reference supports: '+', '.join(directions)+'; unsupported: '+', '.join(sorted(unknown)))
for name in args.views.split(','):
    location, target, scale = views[name]
    if args.match_reference:
        camera.location=center+Vector(directions[name])
        target=center
        scale=max(size)*1.38
    else:
        camera.location=location
    if args.progress and name in ('front','top','left'):
        # Keep the extended muzzle and outboard feet inside the orthographic frame.
        if not args.match_reference:
            target=(0,-.35,1.9)
            scale=8.4
    if name == 'split':
        # Section study only: arbitrary separation exposes the authored channel.
        # This is not a siege endpoint or a validated continuous motion path.
        for gid, direction in [('D04',-1),('D05',1)]:
            part = bpy.data.objects[gid]
            part.location.x += direction * .34
            for node in part.children:
                if node.get('mechanismRole') == 'nested-extension':
                    node.location.y -= .55
        for obj in scene.objects:
            if obj.type == 'MESH' and not any(p.name in ('D03','D04','D05') for p in [obj.parent, obj.parent.parent if obj.parent else None] if p):
                obj.hide_render = True
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = scale
    scene.render.filepath = str(out / f'{name}.png')
    bpy.ops.render.render(write_still=True)
    print('V6 REVIEW', name, flush=True)
