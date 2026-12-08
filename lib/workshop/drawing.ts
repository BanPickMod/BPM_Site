import {Box3,BufferGeometry,Color,DirectionalLight,EdgesGeometry,Group,HemisphereLight,Line,LineBasicMaterial,LineDashedMaterial,LineSegments,Matrix4,Mesh,MeshLambertMaterial,Object3D,OrthographicCamera,Scene,Vector3,type WebGLRenderer} from 'three';
import type {Kit} from './project.ts';

/** Instruction-sheet pictures rendered from the authored (assembled) transforms of the kit. */
export function createDrafting(renderer:WebGLRenderer,model:Object3D,kit:Kit) {
  model.updateMatrixWorld(true);
  const authored=new Map<string,Mesh[]>(),home=new Map<Mesh,Matrix4>();
  for(const d of kit.details??[]) {
    const meshes:Mesh[]=[];
    model.getObjectByName(d.node)?.traverse(o=>{if(o instanceof Mesh){meshes.push(o);home.set(o,o.matrixWorld.clone());}});
    authored.set(d.id,meshes);
  }
  const edges=new Map<BufferGeometry,EdgesGeometry>();
  // Factory colours are copied now, before the workbench starts repainting materials.
  const factory=new Map<Mesh,MeshLambertMaterial>(),swatches=new Map<number,MeshLambertMaterial>();
  for(const mesh of home.keys()) {
    const source=[mesh.material].flat()[0] as MeshLambertMaterial,hex=source.color?.getHex()??0xd7d9dc;
    let material=swatches.get(hex);if(!material){material=new MeshLambertMaterial({color:hex});swatches.set(hex,material);}
    factory.set(mesh,material);
  }
  const plain=new MeshLambertMaterial({color:0xd7d9dc}),focus=new MeshLambertMaterial({color:0xf0a43a});
  const ink=new LineBasicMaterial({color:0x3c4148}),soft=new LineBasicMaterial({color:0x9aa0a8}),dash=new LineDashedMaterial({color:0xc8561f,dashSize:.06,gapSize:.04});
  const outline=(g:BufferGeometry)=>{let e=edges.get(g);if(!e){e=new EdgesGeometry(g,30);edges.set(g,e);}return e;};
  function add(target:Group,source:Mesh,material:MeshLambertMaterial,line?:LineBasicMaterial) {
    const mesh=new Mesh(source.geometry,material);mesh.matrixAutoUpdate=false;mesh.matrix.copy(home.get(source)!);target.add(mesh);
    if(line){const l=new LineSegments(outline(source.geometry),line);l.matrixAutoUpdate=false;l.matrix.copy(mesh.matrix);target.add(l);}
  }
  const boundsOf=(ids:string[])=>{const box=new Box3();for(const id of ids)for(const m of authored.get(id)??[]){if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();box.union(m.geometry.boundingBox!.clone().applyMatrix4(home.get(m)!));}return box;};
  function shoot(content:Group,from:Vector3,labels:{at:Vector3;text:string;strong:boolean}[]=[]) {
    const scene=new Scene();scene.add(content,new HemisphereLight(0xffffff,0x8d939c,2.4));
    const sun=new DirectionalLight(0xffffff,1.1);sun.position.set(2,5,3);scene.add(sun);
    content.updateMatrixWorld(true);
    const box=new Box3().setFromObject(content),center=box.getCenter(new Vector3());
    const size=renderer.domElement,aspect=size.width/size.height||1.4;
    const camera=new OrthographicCamera(-1,1,1,-1,.01,100);
    camera.position.copy(center).addScaledVector(from.clone().normalize(),20);
    if(Math.abs(from.x)+Math.abs(from.z)<.01)camera.up.set(0,0,-1);
    camera.lookAt(center);camera.updateMatrixWorld(true);
    // Fit the projected corners so wide and tall parts both fill the sheet.
    let w=.05,h=.05;
    for(let i=0;i<8;i++) {
      const v=new Vector3(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z).applyMatrix4(camera.matrixWorldInverse);
      w=Math.max(w,Math.abs(v.x));h=Math.max(h,Math.abs(v.y));
    }
    const half=Math.max(h,w/aspect)*1.12;
    Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});camera.updateProjectionMatrix();
    const clear=renderer.getClearColor(new Color()),shadows=renderer.shadowMap.enabled;
    renderer.setClearColor(0xffffff);renderer.shadowMap.enabled=false;renderer.render(scene,camera);
    // Copy in the same task, before the main loop draws over the canvas.
    const sheet=document.createElement('canvas');sheet.width=size.width;sheet.height=size.height;
    const g=sheet.getContext('2d')!;g.drawImage(size,0,0);
    renderer.setClearColor(clear);renderer.shadowMap.enabled=shadows;
    const unit=Math.max(14,Math.round(sheet.width/36));g.textAlign='center';g.textBaseline='middle';
    for(const label of labels) {
      const v=label.at.clone().project(camera),x=(v.x+1)/2*sheet.width,y=(1-v.y)/2*sheet.height;
      g.font=`${label.strong?800:600} ${unit}px sans-serif`;
      const wide=g.measureText(label.text).width+unit*.7;
      g.fillStyle=label.strong?'#c8561f':'#ffffff';g.fillRect(x-wide/2,y-unit*.75,wide,unit*1.5);
      g.strokeStyle='#3c4148';g.strokeRect(x-wide/2,y-unit*.75,wide,unit*1.5);
      g.fillStyle=label.strong?'#ffffff':'#1d2126';g.fillText(label.text,x,y);
    }
    return sheet.toDataURL('image/png');
  }
  return {
    /** Where the current parts go: pulled out of the assembly with a dashed path home. */
    step(parts:string[],context:string[]) {
      const group=new Group(),rest=context.filter(id=>!parts.includes(id));
      const dense=rest.reduce((n,id)=>n+(authored.get(id)?.length??0),0)>500;
      for(const id of rest)for(const m of authored.get(id)??[])add(group,m,plain,dense?undefined:soft);
      const target=boundsOf(parts);if(target.isEmpty())return '';
      const whole=boundsOf([...parts,...rest]),reach=Math.max(...whole.getSize(new Vector3()).toArray());
      const middle=target.getCenter(new Vector3());
      const away=middle.clone().sub(whole.getCenter(new Vector3()));away.y=Math.abs(away.y)+reach*.35;
      away.setLength(rest.length?reach*.45:0);
      const loose=new Group();loose.position.copy(away);group.add(loose);
      for(const id of parts)for(const m of authored.get(id)??[])add(loose,m,focus,ink);
      if(rest.length){const path=new Line(new BufferGeometry().setFromPoints([middle.clone().add(away),middle]),dash);path.computeLineDistances();group.add(path);}
      const result=shoot(group,new Vector3(1,.85,1.1));
      group.traverse(o=>{if(o instanceof Line&&o.material===dash)o.geometry.dispose();});
      return result;
    },
    /** The assembled module in its factory colours. */
    example(parts:string[]) {
      const group=new Group();
      for(const id of parts)for(const m of authored.get(id)??[])add(group,m,factory.get(m)!,soft);
      return group.children.length?shoot(group,new Vector3(1,.85,1.1)):'';
    },
    /** A runner seen from above: every part in its own numbered cell on a sprue frame. */
    runner(items:{id:string;label:string;current:boolean}[]) {
      const group=new Group(),columns=Math.ceil(Math.sqrt(items.length*1.4))||1,rows=Math.ceil(items.length/columns)||1;
      const labels:{at:Vector3;text:string;strong:boolean}[]=[],frame:Vector3[]=[];
      items.forEach((item,i)=>{
        const box=boundsOf([item.id]);if(box.isEmpty())return;
        const size=box.getSize(new Vector3()),center=box.getCenter(new Vector3());
        const cell=new Group(),inner=new Group(),scale=.7/Math.max(size.x,size.z,size.y*.6,.001);
        cell.position.set(i%columns,0,Math.floor(i/columns));cell.scale.setScalar(scale);
        inner.position.copy(center).negate();cell.add(inner);
        for(const m of authored.get(item.id)??[])add(inner,m,item.current?focus:plain,ink);
        group.add(cell);
        labels.push({at:new Vector3(cell.position.x,1,cell.position.z+.4),text:item.label,strong:item.current});
      });
      for(let r=0;r<=rows;r++)frame.push(new Vector3(-.5,0,r-.5),new Vector3(columns-.5,0,r-.5));
      for(let c=0;c<=columns;c++)frame.push(new Vector3(c-.5,0,-.5),new Vector3(c-.5,0,rows-.5));
      const sprue=new LineSegments(new BufferGeometry().setFromPoints(frame),soft);group.add(sprue);
      const result=shoot(group,new Vector3(0,1,0),labels);sprue.geometry.dispose();return result;
    },
    dispose(){for(const e of edges.values())e.dispose();for(const m of [plain,focus,ink,soft,dash,...swatches.values()])m.dispose();},
  };
}
