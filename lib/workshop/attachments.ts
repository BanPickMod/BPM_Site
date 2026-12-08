import {BoxGeometry,CylinderGeometry,Group,Mesh,MeshStandardMaterial,Object3D,Quaternion,Vector3} from 'three';
import {modeColors} from './customization.ts';
import type {Snapshot} from './project.ts';
import {ATTACHMENTS,type AttachmentId,type AttachmentPlacement} from './attachment-catalog.ts';

/** Optional accessories are separate from the reference-aligned base model. */
export function createAttachmentLayer(model:Object3D) {
  const entries=new Map<AttachmentId,{root:Group;host:Object3D;payload:Group;offset:Vector3;armor:MeshStandardMaterial;steel:MeshStandardMaterial}>();
  const centers:Record<AttachmentId,[number,number,number]>={searchlight:[-.92,-.24,.28],antenna:[.43,.14,.14],smoke:[0,.26,.1],spares:[0,2.18,.43],special_armor:[0,-.22,.31],special_collar:[0,-.66,.02],mira_spikes:[0,-.12,.91],mira_cage:[0,.04,.45]};
  const dark=new MeshStandardMaterial({color:'#242b30',metalness:.28,roughness:.82});
  const lens=new MeshStandardMaterial({color:'#e9d3a3',emissive:'#b78538',emissiveIntensity:.45,metalness:.1,roughness:.28});
  const own:Mesh[]=[];
  function part(parent:Group,geometry:BoxGeometry|CylinderGeometry,material:MeshStandardMaterial,x:number,y:number,z:number,rx=0) {
    const mesh=new Mesh(geometry,material);mesh.position.set(x,y,z);mesh.rotation.x=rx;
    mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.workshopAttachment=true;
    parent.add(mesh);own.push(mesh);return mesh;
  }
  for(const spec of ATTACHMENTS) {
    const anchor=model.getObjectByName(spec.group);if(!anchor)continue;
    const root=new Group();root.name=`attachment_${spec.id}`;root.userData.workshopAttachment=true;anchor.add(root);
    const armor=new MeshStandardMaterial({color:'#777e83',metalness:.35,roughness:.78});
    const steel=new MeshStandardMaterial({color:'#929ba1',metalness:.7,roughness:.56});
    if(spec.id==='searchlight') {
      part(root,new BoxGeometry(.29,.25,.24),armor,-.92,-.24,.28);
      part(root,new CylinderGeometry(.095,.095,.075,20),dark,-.92,-.405,.28,Math.PI/2);
      part(root,new CylinderGeometry(.075,.075,.078,20),lens,-.92,-.447,.28,Math.PI/2);
      part(root,new BoxGeometry(.08,.18,.12),steel,-.92,-.08,.14);
    }
    if(spec.id==='antenna') {
      part(root,new CylinderGeometry(.07,.09,.075,12),armor,.43,.14,.14,Math.PI/2);
      part(root,new CylinderGeometry(.009,.021,.85,10),dark,.43,.14,.59,Math.PI/2);
      part(root,new CylinderGeometry(.035,.035,.055,12),steel,.43,.14,.98,Math.PI/2);
    }
    if(spec.id==='smoke') for(const side of [-1,1]) {
      part(root,new BoxGeometry(.22,.25,.14),armor,side*.96,.26,.08);
      for(let i=0;i<3;i++)part(root,new CylinderGeometry(.034,.038,.23,10),dark,side*(.89+i*.07),.12,.14,-.26);
    }
    if(spec.id==='spares') {
      part(root,new BoxGeometry(1.06,.075,.05),steel,0,2.18,.39);
      for(let i=-2;i<=2;i++)part(root,new BoxGeometry(.17,.10,.10),dark,i*.2,2.17,.47);
      for(const side of [-1,1])part(root,new BoxGeometry(.055,.19,.18),armor,side*.52,2.17,.44);
    }
    if(spec.id==='special_armor') {
      // Paired, layered cheek plates; the central opening remains clear for the split cannon.
      for(const side of [-1,1]) {
        const x=side*.76;
        const cheek=part(root,new BoxGeometry(.31,.74,.19),armor,x,-.22,.31);
        cheek.rotation.y=side*.22;
        part(root,new BoxGeometry(.25,.49,.045),steel,x+side*.035,-.25,.43);
        part(root,new BoxGeometry(.27,.045,.14),dark,x,-.60,.35);
        for(const y of [-.47,-.02])part(root,new CylinderGeometry(.019,.019,.025,8),steel,x,y,.46,Math.PI/2);
      }
    }
    if(spec.id==='special_collar') {
      // A thicker removable sleeve around one mobile gun half, with a clear split seam.
      for(const y of [-.82,-.38]) {
        part(root,new BoxGeometry(.49,.10,.06),armor,0,y,.20);
        for(const side of [-1,1])part(root,new BoxGeometry(.055,.10,.32),steel,side*.24,y,.02);
        part(root,new BoxGeometry(.40,.07,.025),dark,0,y,-.15);
      }
      for(const side of [-1,1])part(root,new BoxGeometry(.045,.44,.055),steel,side*.25,-.60,.16);
    }
    if(spec.id==='mira_spikes') {
      // Welded scrap skirts and narrow tapered spikes, kept above the track's swept volume.
      part(root,new BoxGeometry(.72,.64,.075),armor,0,-.12,.91);
      for(const y of [-.38,-.13,.12]) {
        const spike=part(root,new CylinderGeometry(.014,.085,.28,5),steel,0,y,1.075,Math.PI/2);
        spike.rotation.z=y*.45;
        part(root,new BoxGeometry(.11,.10,.035),dark,0,y,.97);
      }
      for(const side of [-1,1])part(root,new BoxGeometry(.07,.67,.11),steel,side*.36,-.12,.94);
    }
    if(spec.id==='mira_cage') {
      // External engine protection leaves the service ports visible between the bars.
      for(const side of [-1,1])part(root,new BoxGeometry(.075,.84,.11),steel,side*.39,.04,.45);
      for(const y of [-.34,.06,.43])part(root,new BoxGeometry(.82,.075,.10),armor,0,y,.45);
      for(const side of [-1,1])for(const y of [-.28,.36])part(root,new CylinderGeometry(.025,.025,.035,8),dark,side*.36,y,.51,Math.PI/2);
    }
    const payload=new Group();
    while(root.children.length)payload.add(root.children[0]);
    root.add(payload);
    entries.set(spec.id,{root,host:anchor,payload,offset:new Vector3(...centers[spec.id]),armor,steel});
  }
  function place(entry:NonNullable<ReturnType<typeof entries.get>>,placement?:AttachmentPlacement) {
    const {root,host,payload,offset}=entry;
    if(!placement) {
      if(root.parent!==host)host.add(root);
      root.position.set(0,0,0);root.quaternion.identity();root.scale.setScalar(1);payload.position.set(0,0,0);
      return;
    }
    const detail=model.getObjectByName(placement.anchor.detail),mesh=model.getObjectByName(placement.anchor.mesh);
    if(!detail||!(mesh instanceof Mesh)) {root.visible=false;return;}
    mesh.updateWorldMatrix(true,false);detail.updateWorldMatrix(true,false);
    const point=detail.worldToLocal(mesh.localToWorld(new Vector3().fromArray(placement.anchor.point)));
    const normal=new Vector3().fromArray(placement.anchor.normal).transformDirection(mesh.matrixWorld).transformDirection(detail.matrixWorld.clone().invert());
    if(root.parent!==detail)detail.add(root);
    root.position.copy(point).addScaledVector(normal,.045*placement.size);
    root.quaternion.setFromUnitVectors(new Vector3(0,0,1),normal).multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),placement.rotation*Math.PI/180));
    root.scale.setScalar(placement.size);payload.position.copy(offset).multiplyScalar(-1);
  }
  return {
    sync(project:Snapshot,draft?:{id:AttachmentId;placement:AttachmentPlacement}) {
      const colors=modeColors(project);
      const bare=project.mode==='expert',primer=project.mode==='hard';
      dark.color.set(bare?'#b6b5af':primer?'#70777b':'#242b30');
      dark.metalness=bare?0:.28;dark.roughness=bare?.42:.82;
      lens.color.set(bare?'#b6b5af':primer?'#9b9fa2':'#e9d3a3');
      lens.emissiveIntensity=bare||primer?0:.45;
      lens.metalness=bare?0:.1;
      for(const spec of ATTACHMENTS) {
        const entry=entries.get(spec.id);if(!entry)continue;
        const placement=draft?.id===spec.id?draft.placement:project.customization.attachmentPositions[spec.id];
        place(entry,placement);
        const enabled=project.customization.attachments.includes(spec.id)||draft?.id===spec.id;
        entry.root.visible=!!enabled&&(placement?project.assembly.installed.includes(placement.anchor.detail):project.assembled.includes(spec.group));
        entry.armor.color.set(bare?'#b6b5af':primer?'#9b9fa2':colors[`${spec.group}:armor`]??'#777e83');
        entry.steel.color.set(bare?'#b6b5af':primer?'#a4a8aa':colors[`${spec.group}:steel`]??'#929ba1');
        entry.armor.metalness=bare?0:.35;entry.steel.metalness=bare?0:.7;
      }
    },
    dispose() {
      for(const entry of entries.values()){entry.root.removeFromParent();entry.armor.dispose();entry.steel.dispose();}
      for(const mesh of own)mesh.geometry.dispose();dark.dispose();lens.dispose();
    },
  };
}
