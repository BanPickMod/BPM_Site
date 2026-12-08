"""Authored, deterministic PBR finish. No reference/game pixels are reused."""
import math
import bpy
import numpy as np

SIZE = 512

def image(name, rgb, folder, color_space):
    img = bpy.data.images.new(name, width=SIZE, height=SIZE, alpha=False)
    img.colorspace_settings.name = color_space
    rgba = np.ones((SIZE,SIZE,4), dtype=np.float32)
    rgba[:,:,:3] = np.clip(rgb,0,1)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(folder / (name+'.png'))
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img

def configure_materials(materials, output):
    folder = output / 'textures'
    folder.mkdir(parents=True,exist_ok=True)
    rng = np.random.default_rng(5406)
    v,u = np.mgrid[0:SIZE,0:SIZE].astype(np.float32)/(SIZE-1)
    grain = rng.random((SIZE,SIZE)).astype(np.float32)
    frequencies = np.fft.fftfreq(SIZE)
    fx,fy = np.meshgrid(frequencies,frequencies)
    lowpass = np.exp(-(fx*fx+fy*fy)/(2*(3/SIZE)**2))
    broad = np.fft.ifft2(np.fft.fft2(rng.standard_normal((SIZE,SIZE)))*lowpass).real
    cloud = np.clip(.5+.18*broad/max(broad.std(),1e-6),0,1).astype(np.float32)
    edge = np.minimum.reduce([u,v,1-u,1-v])
    recess = np.exp(-edge*110)*.35
    ridge = np.exp(-((edge-.022)/.007)**2)*.18
    scuff = np.zeros_like(u)
    # Short sparse abrasions, never a regular hatch or a camouflage overlay.
    for _ in range(110):
        x,y = rng.uniform(.02,.98,2)
        length = rng.uniform(.006,.065)
        line = np.exp(-((v-y+(u-x)*.12)/.0014)**2)
        window = np.clip(1-np.abs(u-x)/length,0,1)
        scuff += line*window*rng.uniform(.04,.16)
    value = np.clip(.84+.075*cloud+.045*(grain-.5)-recess+ridge+scuff,.48,1)
    base = image('crucio_surface_albedo',np.repeat(value[:,:,None],3,axis=2),folder,'sRGB')
    rough = np.clip(.82+.11*cloud+.06*(grain-.5)-scuff*.5,.56,.99)
    roughness = image('crucio_surface_roughness',np.repeat(rough[:,:,None],3,axis=2),folder,'Non-Color')
    height = .14*grain+.05*cloud-scuff*.25
    dx = (np.roll(height,-1,axis=1)-np.roll(height,1,axis=1))*.75
    dy = (np.roll(height,-1,axis=0)-np.roll(height,1,axis=0))*.75
    normal = np.stack((-dx,-dy,np.ones_like(dx)),axis=2)
    normal /= np.linalg.norm(normal,axis=2)[:,:,None]
    normals = image('crucio_surface_normal',normal*.5+.5,folder,'Non-Color')
    for slot,mat in materials.items():
        if slot in ('light','indicator'): continue
        tree = mat.node_tree
        bs = tree.nodes.get('Principled BSDF')
        color = tuple(bs.inputs['Base Color'].default_value)
        rough_factor = bs.inputs['Roughness'].default_value
        tex = tree.nodes.new('ShaderNodeTexImage'); tex.image = base
        vertex = tree.nodes.new('ShaderNodeVertexColor'); vertex.layer_name = 'SurfaceWear'
        wear = tree.nodes.new('ShaderNodeMix'); wear.data_type='RGBA'; wear.blend_type='MULTIPLY'; wear.inputs[0].default_value=1
        tree.links.new(tex.outputs['Color'],wear.inputs[6]); tree.links.new(vertex.outputs['Color'],wear.inputs[7])
        tint = tree.nodes.new('ShaderNodeMix'); tint.data_type='RGBA'; tint.blend_type='MULTIPLY'; tint.inputs[0].default_value=1
        tint.inputs[6].default_value=color
        tree.links.new(wear.outputs[2],tint.inputs[7]); tree.links.new(tint.outputs[2],bs.inputs['Base Color'])
        rough_tex=tree.nodes.new('ShaderNodeTexImage'); rough_tex.image=roughness
        rough_mul=tree.nodes.new('ShaderNodeMath'); rough_mul.operation='MULTIPLY'; rough_mul.inputs[1].default_value=rough_factor
        tree.links.new(rough_tex.outputs['Color'],rough_mul.inputs[0]); tree.links.new(rough_mul.outputs[0],bs.inputs['Roughness'])
        normal_tex=tree.nodes.new('ShaderNodeTexImage'); normal_tex.image=normals
        normal_node=tree.nodes.new('ShaderNodeNormalMap'); normal_node.inputs['Strength'].default_value=.3 if slot!='upholstery' else .12
        tree.links.new(normal_tex.outputs['Color'],normal_node.inputs['Color']); tree.links.new(normal_node.outputs['Normal'],bs.inputs['Normal'])

def finish_mesh(mesh, base_normals, slot):
    """Face-aligned UVs and curvature wear, preserving vertices and sharing."""
    uv = mesh.uv_layers.new(name='SurfaceUV')
    colors = mesh.color_attributes.new(name='SurfaceWear', type='FLOAT_COLOR', domain='CORNER')
    # Adding a CustomData layer can relocate the UV storage in Blender 3.6.
    uv = mesh.uv_layers['SurfaceUV']
    emissive = slot in ('light','indicator')
    for face in mesh.polygons:
        # Projection follows each panel, rather than stretching a single
        # texture across the whole tank or crossing a panel's hard corner.
        axis = max(range(3),key=lambda i:abs(face.normal[i]))
        axes = [i for i in range(3) if i!=axis]
        coords = [mesh.vertices[mesh.loops[li].vertex_index].co for li in face.loop_indices]
        low = [min(c[a] for c in coords) for a in axes]
        span = [max(c[a] for c in coords)-low[j] for j,a in enumerate(axes)]
        alignment = max((face.normal.dot(n) for n in base_normals),default=1)
        is_bevel = alignment < .999
        wear = .98 if is_bevel else .58
        if emissive: wear=1
        for li,c in zip(face.loop_indices,coords):
            uv.data[li].uv = tuple((c[a]-low[j])/max(span[j],1e-7) for j,a in enumerate(axes))
            # A little deterministic variation, not dirt baked into paint hues.
            variation = .025*math.sin(c.x*31+c.y*17+c.z*23)
            shade = min(1,max(0,wear+variation)) if not emissive else 1
            colors.data[li].color=(shade,shade,shade,1)
    mesh.color_attributes.active_color = colors
