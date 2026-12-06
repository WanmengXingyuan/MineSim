import * as T from 'three';
import {S01_LAYOUT as L} from './s01Layout';
import {sequence} from './s01Rock';
import type {State,Stope} from './engine';

// The fixed access openings are shared with the exhibits' engineering drawings.
// Only the work equipment and residue indicators change with the simulation stage.
export function createProcessEquipment(){
  const group=new T.Group(),rig=new T.Group();group.add(rig);
  const steel=new T.MeshStandardMaterial({color:0x53636c,metalness:.45,roughness:.58});
  const ochre=new T.MeshStandardMaterial({color:0xcb9846,roughness:.66,metalness:.2});
  const black=new T.MeshStandardMaterial({color:0x292e30,roughness:1});
  const glass=new T.MeshStandardMaterial({color:0x829fa4,metalness:.38,roughness:.34});
  const lamp=new T.MeshStandardMaterial({color:0xffdb92,emissive:0xffc47f,emissiveIntensity:2});
  const box=(w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material,p=rig)=>{
    const b=new T.Mesh(new T.BoxGeometry(w,h,d),m);b.position.set(x,y,z);b.castShadow=b.receiveShadow=true;p.add(b);return b;
  };
  box(1.55,.48,3.3,0,.72,0,ochre);
  box(1.2,.75,.91,.15,1.35,.67,glass);
  box(1.47,.12,1.2,.15,1.78,.67,ochre);
  box(.89,.77,1.31,-.24,1.14,-.74,ochre);
  for(const x of [-.8,.8])for(const z of [-.94,1]){
    const wheel=new T.Mesh(new T.CylinderGeometry(.41,.41,.31,10),black);wheel.rotation.z=Math.PI/2;wheel.position.set(x,.41,z);rig.add(wheel);
  }
  const boom=new T.Group();boom.position.set(.42,1.14,-.47);rig.add(boom);
  box(.21,.24,2,.0,0,-.82,steel,boom);box(.16,.16,1.45,0,.18,-2.05,ochre,boom);
  box(.3,.18,.16,.56,1.13,-1.64,lamp);
  const monitorHousing=box(.23,.61,.37,-2.81,1.52,5.56,steel,group);
  const signal=new T.MeshStandardMaterial({color:0x55c3b3,emissive:0x55c3b3,emissiveIntensity:1.15});
  box(.1,.17,.23,monitorHousing.position.x+.145,1.62,5.56,signal,group);
  const fogTex=document.createElement('canvas');fogTex.width=fogTex.height=64;
  const ctx=fogTex.getContext('2d')!,grad=ctx.createRadialGradient(32,32,1,32,32,31);
  grad.addColorStop(0,'rgba(255,255,255,0.90)');grad.addColorStop(.45,'rgba(255,255,255,0.52)');grad.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);
  const fogMaterial=new T.SpriteMaterial({map:new T.CanvasTexture(fogTex),color:0xb39d83,transparent:true,depthWrite:false,opacity:0});
  const residue=new T.Group();group.add(residue);
  const rand=sequence(831);
  for(let i=0;i<17;i++){
    const puff=new T.Sprite(fogMaterial),width=1.85+rand()*2;
    puff.position.set((rand()-.5)*4.3,1+rand()*3,rand()*10.2);puff.scale.set(width,width*.78,1);residue.add(puff);
  }
  function update(st:Stope,state:State){
    const p=(st.job?.progress??0)/100;
    const drilling=st.job?.kind==='drill',preparing=st.job?.kind==='prepare';
    rig.visible=preparing||drilling||st.stage==='prepared';
    rig.position.set(-.55,L.upperY+.07,L.upperOreZ+(preparing?14-10*p:3.7));
    // Only actual job progress moves the plant. The boom rests between operations.
    boom.rotation.x=drilling?.12+.20*p:.03;
    const haze=st.contaminant/100;
    residue.visible=st.stage==='ventilating'&&haze>.004;
    fogMaterial.opacity=.40*Math.sqrt(haze);
    const color=st.stage==='ventilating'?(state.systems.fan?0xffbb48:0xd76253):st.inspected?0x75cfa5:0x687779;
    signal.color.setHex(color);signal.emissive.setHex(color);
  }
  return {group,update};
}
