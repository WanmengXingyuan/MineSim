import * as T from 'three';
import {productionProgress,raisePhase,type Stope} from './engine';
import {S01_LAYOUT as L} from './s01Layout';
import {sectionAt} from './s01Rock';
import {cuttingHeight,raiseTools} from './raiseEquipment';
import type {Exposure} from './productionBody';

const lowerRoof=2.67, slope=L.upperOreZ/L.upperY, rear=-1.32;
const radius=.46,small=.091;
export function collarX(widthFactor:number){return -.91*sectionAt(L.upperY).rx*Math.min(.987,Math.max(.83,.93*widthFactor));}

// These uniforms also cut the pre-existing ore, rock shell and upper-gallery
// floor. A straight hole can cross the irregular geological contact near its toe.
export function raiseCutaway(widthFactor:number,longitudinal:boolean){
  const uniforms={raiseCollar:{value:collarX(widthFactor)},raiseAccess:{value:0},raiseBounds:{value:new T.Vector2(L.upperY,lowerRoof)}};
  const materialSet=new Set<T.Material>();
  function bind(material:T.Material){
    if(materialSet.has(material))return;materialSet.add(material);
    const before=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
    material.onBeforeCompile=function(shader,renderer){
      before.call(this,shader,renderer);Object.assign(shader.uniforms,uniforms);
      shader.vertexShader='varying vec3 raisePoint;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','raisePoint=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
      shader.fragmentShader='varying vec3 raisePoint;uniform float raiseCollar;uniform float raiseAccess;uniform vec2 raiseBounds;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
        float drillY=raisePoint.y;
        float dz=raisePoint.z-(${slope}*drillY+.11);
        float boreZ=${longitudinal?'min(0.,dz)':'dz'};
        vec2 axis=vec2(raisePoint.x-raiseCollar,boreZ);
        float r=length(axis);
        if(drillY>=${lowerRoof-.025} && drillY<=${L.upperY+.12} &&
           ((raiseBounds.x<${L.upperY.toFixed(1)} && drillY>=raiseBounds.x && r<${small}) ||
            (raiseBounds.y>${lowerRoof} && drillY<=raiseBounds.y && r<${radius}))) discard;
        float accessZ=raisePoint.z-.11;
        vec2 receiving=vec2(${longitudinal?'min(0.,accessZ)':'accessZ'}/1.32,max(0.,(drillY-1.35)/1.32));
        if(raiseAccess>.5 && drillY>=0. && drillY<${lowerRoof} && raisePoint.x>=raiseCollar-1.10 &&
           raisePoint.x<.02 && dot(receiving,receiving)<1.) discard;`);
    };
    material.customProgramCacheKey=()=>cacheKey+'-raise-'+longitudinal;material.needsUpdate=true;
  }
  function update(progress:ReturnType<typeof productionProgress>){
    uniforms.raiseAccess.value=progress.headingOpening;
    uniforms.raiseBounds.value.set(T.MathUtils.lerp(L.upperY,lowerRoof,progress.pilot),T.MathUtils.lerp(lowerRoof,L.upperY+.12,progress.starter));
  }
  return {bind,update};
}

export function createLocalRaise(map:T.Texture,widthFactor:number,exposure:Exposure){
  const group=new T.Group(),core=new T.Group(),walls=new T.Group();group.add(core,walls);
  core.name='起始空区内原岩';
  const longitudinal=exposure==='longitudinal',mask=raiseCutaway(widthFactor,longitudinal);
  const x=collarX(widthFactor),sided=longitudinal?Math.PI:2*Math.PI,axis=new T.Vector3(0,1,slope).normalize();
  const point=(y:number)=>new T.Vector3(x,y,slope*y+.11);
  const dull=new T.MeshStandardMaterial({color:0x525a56,map,roughness:.96,side:T.DoubleSide});
  const rock=new T.MeshStandardMaterial({color:0xab926f,map,roughness:.96,side:T.DoubleSide});
  const cyl=(r:number)=>{
    const tube=new T.CylinderGeometry(r,r,1,24,1,true,Math.PI/2,sided);tube.translate(0,.5,0);
    // Shear each cross section to keep horizontal collars and a straight shaft.
    const mesh=new T.Mesh(tube,dull);mesh.matrixAutoUpdate=false;walls.add(mesh);return mesh;
  };
  const pilotWall=cyl(small),wideWall=cyl(radius);
  pilotWall.name='导孔内壁';wideWall.name='回扩井壁';
  const cap=new T.Mesh(new T.CircleGeometry(small,24,0,sided),rock),shoulder=new T.Mesh(new T.RingGeometry(small,radius,24,1,0,sided),rock);
  for(const m of [cap,shoulder]){m.rotation.x=-Math.PI/2;core.add(m);}
  const tools=raiseTools(),machineScale=radius/.7;
  group.add(tools.machine,tools.rod,tools.pilot,tools.reamer);
  for(const tool of [tools.machine,tools.pilot,tools.reamer])tool.scale.setScalar(machineScale);
  tools.machine.position.copy(point(L.upperY));
  const up=new T.Vector3(0,1,0),tilt=new T.Quaternion().setFromUnitVectors(up,axis);
  tools.rod.quaternion.copy(tilt);tools.rod.scale.x=tools.rod.scale.z=machineScale;
  const access=new T.Group();group.add(access);
  if(longitudinal){
    const pos:number[]=[],uv:number[]=[];
    const rib:number[][]=[[0,.11],[0,rear+.11],[1.35,rear+.11]];
    for(let i=1;i<=12;i++){const t=i*Math.PI/24;rib.push([1.35+1.32*Math.sin(t),.11+rear*Math.cos(t)]);}
    for(let i=0;i<rib.length-1;i++)for(const [xx,row] of [[x-1.1,i],[0,i],[0,i+1],[0,i+1],[x-1.1,i+1],[x-1.1,i]]){
      pos.push(xx,rib[row][0],rib[row][1]);uv.push(xx*.45,(rib[row][0]+rib[row][1])*.45);
    }
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.computeVertexNormals();
    access.add(new T.Mesh(geometry,dull));
  }
  function setWall(mesh:T.Mesh,base:number,top:number){
    const h=top-base;mesh.visible=h>.0001;if(!mesh.visible)return;
    const origin=point(base);mesh.matrix.set(1,0,0,origin.x,0,h,0,base,0,slope*h,1,origin.z,0,0,0,1);mesh.matrixWorldNeedsUpdate=true;
  }
  function update(st:Stope){
    const p=productionProgress(st),phase=raisePhase(st);mask.update(p);
    const lower=T.MathUtils.lerp(L.upperY,lowerRoof,p.pilot),wide=T.MathUtils.lerp(lowerRoof,L.upperY,p.starter);
    core.visible=p.starter<1;cap.visible=p.pilot>0&&p.pilot<1;cap.position.copy(point(lower));
    shoulder.visible=p.starter>0&&p.starter<1;shoulder.position.copy(point(wide));
    walls.visible=p.slotOpening===0;setWall(pilotWall,Math.max(lower,wide),L.upperY);setWall(wideWall,lowerRoof,wide);
    access.visible=p.headingOpening>0;
    const working=phase==='pilot'||phase==='ream';
    tools.machine.visible=st.stage==='raisePending';tools.rod.visible=working;
    tools.pilot.visible=phase==='pilot';tools.reamer.visible=phase==='ream';
    if(working){
      const y=T.MathUtils.lerp(lowerRoof,L.upperY,cuttingHeight({...p,phase})),end=point(y);
      const start=point(L.upperY+1.3*machineScale);
      tools.rod.position.copy(start).lerp(end,.5);tools.rod.scale.y=start.distanceTo(end);
      const head=phase==='pilot'?tools.pilot:tools.reamer;
      head.position.copy(end);head.quaternion.copy(tilt);head.rotateY(p.raise*26);
    }
  }
  return {group,update,bind:mask.bind};
}
