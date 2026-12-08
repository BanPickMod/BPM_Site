import {Box3,Box3Helper,Group,Matrix4,Mesh,MeshStandardMaterial,Object3D,Euler,Vector3} from 'three';
import type {Kit,Snapshot} from './project.ts';
import {rigNodes} from './kinematics.ts';
import {assemblyPlan,stepDone,EMPTY_PLACEMENT,type Placement} from './assembly.ts';

export function applyAssemblyVisibility(model:Object3D,kit:Kit,p:Snapshot,selected:string,exploded=false,cutaway=false) {
  const installed=new Set(p.assembly.installed),done=new Set(p.assembled);
  // This runs on every frame of a transformation: searching the tree by name per detail is far too slow.
  const nodes=rigNodes(model),covers=new Set(cutaway?kit.inspection?.coverDetails:[]);
  const groups=new Map<string,NonNullable<Kit['details']>>();
  for(const d of kit.details??[]){const list=groups.get(d.group);if(list)list.push(d);else groups.set(d.group,[d]);}
  for(const part of kit.parts) {
    const ghost=p.mode==='normal'&&part.id===selected&&!done.has(part.id)&&!exploded;
    const any=part.detailIds?.some(id=>installed.has(id));
    const node=nodes.get(part.node)!;
    node.visible=(done.has(part.id)||!!any||ghost||exploded)&&!(cutaway&&kit.inspection?.coverGroups.includes(node.name));
    for(const d of groups.get(part.id)??[]) {
      nodes.get(d.node)!.visible=(installed.has(d.id)||ghost||exploded)&&!covers.has(d.node);
    }
  }
}

/** Preview shares authored geometry; only its staging transform is adjustable. */
export function createAssemblyPreview(scene:Object3D,model:Object3D,kit:Kit) {
  const preview=new Group(),guide=new Group(),bounds=new Box3(),center=new Vector3();
  const area=new Box3Helper(bounds,0xe8b76a);
  const amber=new MeshStandardMaterial({color:0xe9b675,roughness:.6,metalness:.1,transparent:true,opacity:.92});
  const cyan=new MeshStandardMaterial({color:0x8be6ef,transparent:true,opacity:.25,depthWrite:false});
  preview.name='assembly_preview';guide.name='assembly_exact_guide';
  scene.add(preview,guide,area);let key='';
  return {
    preview,guide,area,
    update(p:Snapshot,id:string,placement:Placement=EMPTY_PLACEMENT,hint=0,exploded=false) {
      const step=assemblyPlan(kit,p.mode).find(s=>s.id===id);
      const active=!!step&&!stepDone(p,step)&&p.pose==='tank'&&!exploded;
      preview.visible=active;guide.visible=active&&hint>=3;area.visible=active&&hint>=2;
      if(!active){key='';return;}
      // Parts already mounted from another difficulty stay on the model.
      const loose=step.details.filter(d=>!p.assembly.installed.includes(d));
      const next=`${p.mode}:${id}:${loose.length}`;
      if(key!==next) {
        key=next;preview.clear();guide.clear();bounds.makeEmpty();model.updateMatrixWorld(true);
        const sources:Mesh[]=[];
        for(const detail of loose)model.getObjectByName(detail)?.traverse(o=>{if(o instanceof Mesh&&!o.userData.workshopDecal&&!o.userData.workshopPaint){sources.push(o);bounds.union(new Box3().setFromObject(o));}});
        bounds.getCenter(center);
        for(const source of sources)for(const [parent,material] of [[preview,amber],[guide,cyan]] as const) {
          const mesh=new Mesh(source.geometry,material);mesh.matrixAutoUpdate=false;
          mesh.matrix.multiplyMatrices(new Matrix4().makeTranslation(-center.x,-center.y,-center.z),source.matrixWorld);parent.add(mesh);
        }
        guide.position.copy(center);guide.updateMatrixWorld(true);
      }
      preview.position.copy(center).add(new Vector3().fromArray(placement.offset));
      preview.rotation.copy(new Euler(...placement.rotation.map(v=>v*Math.PI/180) as [number,number,number]));
      preview.updateMatrixWorld(true);
    },
    dispose(){preview.clear();guide.clear();preview.removeFromParent();guide.removeFromParent();area.removeFromParent();area.geometry.dispose();(area.material as MeshStandardMaterial).dispose();amber.dispose();cyan.dispose();},
  };
}
