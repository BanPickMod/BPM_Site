import {AdditiveBlending,Box3,CanvasTexture,CylinderGeometry,Group,Mesh,MeshBasicMaterial,Object3D,PointLight,RingGeometry,Sprite,SpriteMaterial,Vector3} from 'three';
import type {Kit} from './project.ts';

function puffTexture() {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const c=canvas.getContext('2d')!,g=c.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.45,'rgba(255,255,255,.65)');g.addColorStop(1,'rgba(255,255,255,0)');
  c.fillStyle=g;c.fillRect(0,0,64,64);return new CanvasTexture(canvas);
}
type Puff={sprite:Sprite;velocity:Vector3;age:number;life:number;from:number;to:number;alpha:number};
type Shell={mesh:Mesh;velocity:Vector3;gravity:number;age:number;big:boolean};

/** Toy-model show effects: exhaust, dust, muzzle flash, shells and recoil. Nothing here is saved. */
export function createEffects(scene:Object3D,model:Object3D,kit:Kit,onImpact?:(big:boolean)=>void) {
  const texture=puffTexture(),root=new Group();scene.add(root);
  const puffs:Puff[]=[],idle:Sprite[]=[],shells:Shell[]=[];
  const flashLight=new PointLight(0xffb35a,0,9,1.6);root.add(flashLight);
  const shellGeometry=new CylinderGeometry(.06,.06,.9,8),shellMaterial=new MeshBasicMaterial({color:0xffe2a0});
  const ringGeometry=new RingGeometry(.8,1,40),ringMaterial=new MeshBasicMaterial({color:0xd9c7a0,transparent:true,depthWrite:false,side:2});
  const ring=new Mesh(ringGeometry,ringMaterial);ring.rotation.x=-Math.PI/2;ring.visible=false;root.add(ring);
  let ringAge=0,recoil=0,side=0,cooldown=0,exhaustClock=0,dustClock=0,flash=0,flashPeak=32,activeBarrels:string[]=[];
  const pushed=new Map<Object3D,Vector3>();

  // Name lookups walk the whole model, so each set of parts is resolved once.
  const found=new Map<string,Object3D[]>();
  const find=(label:RegExp,group='')=>{
    const key=`${group}:${label.source}`;let nodes=found.get(key);
    if(!nodes){nodes=(kit.details??[]).filter(d=>label.test(d.label)&&(!group||d.group===group)).map(d=>model.getObjectByName(d.node)!).filter(Boolean);found.set(key,nodes);}
    return nodes;
  };
  let facing=0,footprint:Box3|undefined;
  const centre=(node:Object3D)=>new Box3().setFromObject(node).getCenter(new Vector3());
  const barrels=['D04','D05'].filter(id=>find(/rectangular dark bore/,id).length);
  function muzzle(id:string) {
    const bore=centre(find(/rectangular dark bore/,id)[0]),jacket=centre(find(/outer barrel jacket/,id)[0]);
    return {at:bore,direction:bore.clone().sub(jacket).normalize()};
  }
  /** The main cannon sits between the two nose halves the barrels carry. */
  function cannon() {
    const middle=(label:RegExp)=>barrels.reduce((sum,id)=>sum.add(centre(find(label,id)[0])),new Vector3()).divideScalar(barrels.length);
    const at=middle(/central nose half face/),direction=at.clone().sub(middle(/main shroud half/)).normalize();
    return {at,direction};
  }
  /** Sign of z the tank faces: away from the exhaust block. */
  function forward() {
    if(!facing){model.updateMatrixWorld(true);const exhaust=find(/rear engine exhaust block/)[0];facing=exhaust&&centre(exhaust).z>0?-1:1;}
    return facing;
  }

  function emit(at:Vector3,velocity:Vector3,options:{color:number;life:number;from:number;to:number;alpha:number;glow?:boolean}) {
    const sprite=idle.pop()??new Sprite(new SpriteMaterial({map:texture,transparent:true,depthWrite:false}));
    const material=sprite.material;material.color.set(options.color);material.rotation=Math.random()*6.28;
    material.blending=options.glow?AdditiveBlending:1;material.needsUpdate=true;
    sprite.position.copy(at);sprite.scale.setScalar(options.from);root.add(sprite);
    puffs.push({sprite,velocity,age:0,...options});
  }
  const jitter=(n:number)=>(Math.random()-.5)*n;

  function burst(at:Vector3,big:boolean) {
    onImpact?.(big);
    for(let i=0;i<(big?26:14);i++)emit(at.clone(),new Vector3(jitter(1.6),Math.random()*1.4,jitter(1.6)),{color:i<4?0xffa845:0x6d655a,life:i<4?.25:1.4,from:.2,to:big?1.4:.9,alpha:i<4?1:.7,glow:i<4});
    if(big){ring.position.set(at.x,.02,at.z);ringAge=.001;ring.visible=true;}
  }

  return {
    forward,
    /** Starts a shot; returns false while the gun is still cycling. */
    fire(siege:boolean) {
      if(cooldown>0||!barrels.length)return false;
      model.updateMatrixWorld(true);
      // Tank mode alternates the two side barrels; siege mode fires the split main cannon between them.
      activeBarrels=siege?barrels:[barrels[side++%barrels.length]];
      cooldown=siege?1.8:.7;recoil=1;flash=1;flashPeak=siege?55:32;
      const {at,direction}=siege?cannon():muzzle(activeBarrels[0]);
      flashLight.position.copy(at).addScaledVector(direction,siege?.7:.2);
      const along=(distance:number)=>at.clone().addScaledVector(direction,distance);
      const spread=(amount:number)=>new Vector3(jitter(amount),jitter(amount),jitter(amount));
      if(siege) {
        // White-hot core, a long tongue of flame and a ring of side blasts.
        for(let i=0;i<3;i++)emit(along(.2+i*.25),direction.clone().multiplyScalar(.6),{color:0xffe9a8,life:.2+i*.03,from:.9,to:1.6,alpha:.9,glow:true});
        for(let i=0;i<36;i++)emit(along(.1+(i%12)*.17).add(spread(.2)),direction.clone().multiplyScalar(1+Math.random()*3.5).add(spread(.9)),{color:i%3?0xff6a12:0xffb347,life:.32+Math.random()*.3,from:.45+Math.random()*.4,to:1.3+Math.random()*.6,alpha:.7,glow:true});
        const right=new Vector3(0,1,0).cross(direction).normalize(),up=direction.clone().cross(right).normalize();
        for(let i=0;i<16;i++) {
          const angle=i/16*Math.PI*2,out=right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));
          emit(along(.2),out.multiplyScalar(3+Math.random()*2).addScaledVector(direction,.8),{color:0xff7b1c,life:.25+Math.random()*.15,from:.35,to:.9,alpha:.75,glow:true});
        }
        for(let i=0;i<36;i++)emit(along(.3+Math.random()*.9),direction.clone().multiplyScalar(Math.random()*2).add(new Vector3(jitter(1.5),Math.random()*.6,jitter(1.5))),{color:i%3?0x9a9da1:0x5f5a55,life:1.8+Math.random()*1.4,from:.6,to:2.8,alpha:.55});
      } else {
        for(let i=0;i<14;i++)emit(along(.1+(i%7)*.09),direction.clone().multiplyScalar(1+Math.random()*2.5).add(spread(.7)),{color:i%2?0xffd27a:0xff8a2a,life:.2+Math.random()*.16,from:.6,to:1.1,alpha:1,glow:true});
        for(let i=0;i<14;i++)emit(along(.15),direction.clone().multiplyScalar(Math.random()*1.1).add(new Vector3(jitter(.5),Math.random()*.35,jitter(.5))),{color:0xb9bbbd,life:1.4+Math.random(),from:.3,to:1.2,alpha:.65});
      }
      const mesh=new Mesh(shellGeometry,shellMaterial);mesh.position.copy(at);root.add(mesh);
      if(siege)mesh.scale.set(2.2,1.6,2.2);
      const velocity=direction.clone().multiplyScalar(siege?9:12);
      if(siege)velocity.y+=3.2;
      mesh.quaternion.setFromUnitVectors(new Vector3(0,1,0),velocity.clone().normalize());
      shells.push({mesh,velocity,gravity:siege?7:1.2,age:0,big:siege});
      return true;
    },
    /** Engine smoke from the rear louvers and, while driving, dust from the rear of the tracks. */
    engine(dt:number,speed:number) {
      const away=-forward();
      exhaustClock+=dt*(speed>0?36:10);
      const vents=find(/rear exhaust louver/);
      while(exhaustClock>=1&&vents.length) {
        exhaustClock--;
        // Start just outside the louvres so the puff is not buried in the engine block.
        const at=centre(vents[Math.floor(Math.random()*vents.length)]).add(new Vector3(jitter(.2),.06,away*.24));
        emit(at,new Vector3(jitter(.55),.5+Math.random()*.55,away*(.35+speed*1.1*(.6+Math.random()*.8))),{color:speed>0?0x555a60:0x7a7f85,life:1.2+Math.random()*1.1,from:.16,to:speed>0?1.3:.75,alpha:speed>0?.42:.32});
      }
      dustClock+=dt*speed*22;
      while(dustClock>=1) {
        dustClock--;
        // The tracks, not the whole model: a turned turret must not move the dust.
        const bounds=footprint??=kit.parts.filter(p=>/^B/.test(p.id)).reduce((box,p)=>box.union(new Box3().setFromObject(model.getObjectByName(p.node)!)),new Box3());
        const x=Math.random()<.5?bounds.min.x+.3:bounds.max.x-.3,z=away>0?bounds.max.z-.2:bounds.min.z+.2;
        emit(new Vector3(x+jitter(.35),.08,z),new Vector3(jitter(.3),.18+Math.random()*.25,away*(.5+Math.random()*.7)),{color:0xa8977a,life:.9+Math.random()*.6,from:.18,to:.95,alpha:.4});
      }
    },
    /** Slides the firing barrels back along their own axis; undo with settle() before re-posing. */
    kick() {
      if(recoil<=0)return;
      model.updateMatrixWorld(true);
      for(const id of activeBarrels) {
        const part=kit.parts.find(p=>p.id===id),node=part&&model.getObjectByName(part.node);if(!node?.parent)continue;
        const {direction}=muzzle(id);
        const local=direction.transformDirection(node.parent.matrixWorld.clone().invert()).multiplyScalar(-.16*recoil*recoil);
        node.position.add(local);pushed.set(node,local);
      }
    },
    settle(){for(const [node,offset] of pushed)node.position.sub(offset);pushed.clear();},
    get recoiling(){return recoil>0||pushed.size>0;},
    update(dt:number) {
      cooldown=Math.max(0,cooldown-dt);recoil=Math.max(0,recoil-dt*2.6);
      flash=Math.max(0,flash-dt*(flashPeak>32?3:5));flashLight.intensity=flash*flashPeak;
      for(let i=puffs.length-1;i>=0;i--) {
        const p=puffs[i];p.age+=dt;
        const t=p.age/p.life;
        if(t>=1){root.remove(p.sprite);idle.push(p.sprite);puffs.splice(i,1);continue;}
        p.velocity.multiplyScalar(Math.max(0,1-dt*1.6));p.sprite.position.addScaledVector(p.velocity,dt);
        p.sprite.scale.setScalar(p.from+(p.to-p.from)*t);p.sprite.material.opacity=p.alpha*(1-t);
      }
      for(let i=shells.length-1;i>=0;i--) {
        const s=shells[i];s.age+=dt;s.velocity.y-=s.gravity*dt;s.mesh.position.addScaledVector(s.velocity,dt);
        s.mesh.quaternion.setFromUnitVectors(new Vector3(0,1,0),s.velocity.clone().normalize());
        const landed=s.mesh.position.y<=.05;
        if(landed||s.age>1.6||s.mesh.position.length()>30) {
          const at=s.mesh.position.clone();at.y=Math.max(.1,at.y);burst(at,s.big&&landed);
          root.remove(s.mesh);shells.splice(i,1);
        }
      }
      if(ringAge>0) {
        ringAge+=dt;ring.scale.setScalar(.2+ringAge*4);ringMaterial.opacity=Math.max(0,.7-ringAge);
        if(ringAge>.7){ringAge=0;ring.visible=false;}
      }
    },
    clear() {
      for(const p of puffs){root.remove(p.sprite);idle.push(p.sprite);}puffs.length=0;
      for(const s of shells)root.remove(s.mesh);shells.length=0;
      ring.visible=false;ringAge=0;flash=0;flashLight.intensity=0;recoil=0;
    },
    dispose() {
      for(const sprite of [...idle,...puffs.map(p=>p.sprite)])sprite.material.dispose();
      root.removeFromParent();texture.dispose();
      for(const item of [shellGeometry,shellMaterial,ringGeometry,ringMaterial])item.dispose();
    },
  };
}
