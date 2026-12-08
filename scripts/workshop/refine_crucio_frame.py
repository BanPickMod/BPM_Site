"""Apply the same rail web cut used by the full builder to the current master."""
import bpy,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from crucio_clearance_ports import lighten_static_frame,cut_clearance_ports
root=Path(__file__).resolve().parents[3]
master=root/'BPM_Site/content/workshop/crucio.blend'
bpy.ops.wm.open_mainfile(filepath=str(master))
cut_clearance_ports(only_rear=True)
lighten_static_frame()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(master))
bpy.ops.export_scene.gltf(filepath=str(root/'BPM_Site/public/workshop/crucio/crucio-v5.glb'),export_format='GLB',export_animations=False,export_extras=True)
print('FRAME WEB REFINEMENT COMPLETE',flush=True)
