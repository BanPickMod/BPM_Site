"""Actual machined wheel wells and a frontal gun bay, preserving surrounding armor."""
import bpy
from mathutils import Vector

def lighten_static_frame():
    """Machine web openings inside the existing rail envelope; retain the trunnion mounts."""
    bpy.context.view_layer.update()
    frame=bpy.data.objects['rig_static_gun_cradle']
    for obj in [o for o in frame.children_recursive if o.type=='MESH']:
        points=[obj.matrix_world@Vector(v) for v in obj.bound_box]
        low=Vector(tuple(min(p[i] for p in points) for i in range(3))); high=Vector(tuple(max(p[i] for p in points) for i in range(3)))
        size=high-low
        if size.y<1.7 or size.z<.4 or size.x>.2: continue
        obj.data=obj.data.copy()
        for y in (.25,.70,1.15):
            bpy.ops.mesh.primitive_cube_add(size=1,location=((low.x+high.x)/2,-.62+y,2.09))
            tool=bpy.context.object; tool.dimensions=(.20,.32,.28)
            bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
            mod=obj.modifiers.new('frame_web_opening','BOOLEAN'); mod.operation='DIFFERENCE'; mod.solver='EXACT'; mod.object=tool
            bpy.context.view_layer.objects.active=obj; bpy.ops.object.modifier_apply(modifier=mod.name)
            bpy.data.objects.remove(tool,do_unlink=True)
    bpy.context.view_layer.update()

def cut_guard_frame_slots(ctx):
    """Real clearance windows let each armor cover slide past the fixed C frame."""
    bpy.context.view_layer.update()
    for gid in ('E01','E02'):
        bay=bpy.data.objects['pose_support_bay_'+gid]; guard=bpy.data.objects['pose_middle_guard_'+gid]
        targets=[o for o in guard.children_recursive if o.type=='MESH']
        for source in [o for o in bay.children_recursive if o.type=='MESH']:
            data=source.data.copy(); data.update()
            for v in data.vertices:
                v.co+=v.normal*.008
                v.co.x*=50  # Project the entire fixed profile through the straight cover stroke.
            tool=bpy.data.objects.new('tool_guard_slot',data); bpy.context.collection.objects.link(tool); tool.matrix_world=source.matrix_world
            points=[tool.matrix_world@v.co for v in data.vertices]
            low=Vector(tuple(min(p[i] for p in points) for i in range(3))); high=Vector(tuple(max(p[i] for p in points) for i in range(3)))
            for obj in list(targets):
                points=[obj.matrix_world@Vector(v) for v in obj.bound_box]
                a=Vector(tuple(min(p[i] for p in points) for i in range(3))); b=Vector(tuple(max(p[i] for p in points) for i in range(3)))
                if any(b[i]<=low[i] or a[i]>=high[i] for i in range(3)): continue
                obj.data=obj.data.copy(); mod=obj.modifiers.new('fixed_frame_slot','BOOLEAN'); mod.operation='DIFFERENCE'; mod.solver='EXACT'; mod.object=tool
                bpy.context.view_layer.objects.active=obj; bpy.ops.object.modifier_apply(modifier=mod.name)
                if not len(obj.data.polygons): targets.remove(obj); bpy.data.objects.remove(obj,do_unlink=True)
            bpy.data.objects.remove(tool,do_unlink=True)
            bpy.context.view_layer.update()
        for entry in list(ctx['details']):
            if entry['group']!=gid: continue
            obj=bpy.data.objects[entry['node']]
            if not obj.children:
                ctx['details'].remove(entry); next(p for p in ctx['parts'] if p['id']==gid)['detailIds'].remove(entry['id'])
                bpy.data.objects.remove(obj,do_unlink=True)

def cut_clearance_ports(only_rear=False):
    bpy.context.view_layer.update()
    def cut(groups,center,size,label):
        bpy.ops.mesh.primitive_cube_add(size=1,location=center)
        tool=bpy.context.object; tool.name='tool_'+label; tool.dimensions=size
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        low=Vector(center)-Vector(size)/2; high=Vector(center)+Vector(size)/2
        for gid in groups:
            for obj in list(bpy.data.objects[gid].children_recursive):
                if obj.type!='MESH': continue
                if label=='rear_cap_port':
                    parent=obj.parent
                    while parent and not parent.name.startswith('pose_rear_cap_'): parent=parent.parent
                    if parent: continue
                points=[obj.matrix_world@Vector(c) for c in obj.bound_box]
                a=Vector(tuple(min(p[i] for p in points) for i in range(3))); b=Vector(tuple(max(p[i] for p in points) for i in range(3)))
                if any(b[i]<=low[i] or a[i]>=high[i] for i in range(3)): continue
                # Re-seat fully contained decoration above the well; never silently delete it.
                if all(low[i]<a[i] and b[i]<high[i] for i in range(3)):
                    if label=='side_gun_port':
                        delta=(high.x-a.x+.012) if center[0]>0 else (low.x-b.x-.012)
                        obj.parent.location.x+=delta/obj.parent.matrix_world.to_scale().x
                    elif label=='rear_cap_port': obj.parent.location.y+=(low.y-b.y-.012)/obj.parent.matrix_world.to_scale().y
                    else: obj.parent.location.z+=(high.z-a.z+.012)/obj.parent.matrix_world.to_scale().z
                    bpy.context.view_layer.update()
                    continue
                obj.data=obj.data.copy()
                mod=obj.modifiers.new(label,'BOOLEAN'); mod.operation='DIFFERENCE'; mod.solver='EXACT'; mod.object=tool
                bpy.context.view_layer.objects.active=obj
                bpy.ops.object.modifier_apply(modifier=mod.name)
                if not len(obj.data.polygons): raise RuntimeError('Empty clearance part: '+obj.name)
        bpy.data.objects.remove(tool,do_unlink=True)
        bpy.context.view_layer.update()
    if not only_rear:
        for x in (-1.45,1.45):
            for y in (-2.0,2.0): cut(['A02','C05','C06'],(x,y,.90),(1.96,2.38,1.22),'corner_wheelwell')
        for x in (-1.60,1.60): cut(['A02'],(x,0,.92),(1.36,1.62,.72),'middle_cassette_bay')
        cut(['D02'],(0,-.67,2.005),(1.44,1.78,.586),'central_gun_port')
        for x in (-1.0,1.0): cut(['D02'],(x,-.215,2.069),(.72,1.57,.458),'side_gun_port')
        cut(['D02'],(0,.47,2.37),(.62,.68,.30),'commander_hatchway')
    for x in (-.75,.75): cut(['D02'],(x,.8592,2.4),(.74,.4844,.8),'rear_cap_port')
