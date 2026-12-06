import { stopeStatus } from './stopeStatus';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { developmentPhase, jobBlocked, lastTruckReturning, mine, productionProgress, raisePhase,tick, truckDischargeLabel } from './engine';
import {backfillHandoff} from './backfillHandoff';
import type { State, Stope } from './engine';
import { TO_GRATE, parcelRelease, sillFraction, truckBedAngle } from './truckDumpMotion';
import { truckRoutePose } from './s01TruckRoute';
import { S01_LAYOUT, TIP } from './s01Layout';
import { LOADER_ROUTE } from './s01Route';
import {dipOffset, stopeGeology} from './geology';
import {createVeinEnvelope} from './veinEnvelope';
import {outlineAt,rubbleGeometry,stopeGeometry} from './mineStopeGeometry';
import {panelWindow,starterOpeningEnd} from './panelLayout';
import {splitRaiseCore} from './raiseEquipment';

type Props={state:State;selected:string;onSelect:(id:string)=>void;view:'overview'|'focus';air:boolean;rock:boolean;reset:number;running?:boolean;speed?:number};
const palette={ore:0xdba65c,excavated:0x234e60,fill:0x68b7ac,selected:0x9cf8d9};


function markedStope(props: Props) {
  const active = props.state.stopes.find(s => s.job || s.stage==='curing' || s.stage==='ventilating');
  return (props.view==='overview' && active) || props.state.stopes.find(s => s.id===props.selected)!;
}

function stageCue(st: Stope, state: State, running: boolean) {
  const pct=(n:number)=>`${Math.floor(n)}%`;
  if(st.job){
    const hold=jobBlocked(state,st);
    const phase=developmentPhase(st);
    const development=phase==='drilling'?'工作面凿岩，岩面保持原位':phase==='withdrawn'?'设备撤离，作业区封闭':phase==='blast'?'爆破落岩，开挖轮廓已更新':'爆后通风与清渣';
    const details={prepare:development,startRaise:raisePhase(st)==='pilot'?'细导孔向下延伸':'自下分段向上扩孔',cut:development,drill:`第 ${productionProgress(st).panel} 回采单元 · 上部工作面`,muck:`${truckDischargeLabel(st)} · 本车 ${Number(st.truck.cargo.toFixed(1))} t`,fill:'采空区充填 · '+Math.round(productionProgress(st).fill*100)+'%'};
    return [`${stopeStatus(state,st)} ${pct(st.job.progress)}`,hold || (!running?'模拟暂停':details[st.job.kind])];
  }
  switch(st.stage){
    case 'raisePending':return ['反井钻机就位','两分段之间尚保持原岩'];
    case 'raiseReview':return ['窄起始井已贯通','等待上分段交接，切割区保留'];
    case 'ventilating':return [state.systems.fan?'通风待检':'停风封闭',`污染指数 ${st.contaminant.toFixed(1)} · ${state.systems.fan?(st.contaminant<=mine.simulation.inspectionThreshold?'等待检查放行':'局部残留'):'通风机已停'}`];
    case 'curing':return [`充填养护 ${pct(st.cure)}`,running?'充填体占据原采空区':'模拟暂停'];
    case 'complete':return ['充填已验收','采场生产循环完成'];
    case 'review':return ['养护完成','等待人工验收充填体'];
    case 'empty':return ['出矿完成','采空区等待充填'];
    case 'prepared':return ['采准完成','上下作业通道已连通，等待切割'];
    case 'cut':return ['切割空间已形成',`第 ${productionProgress(st).panel} 回采单元待作业`];
    case 'drilled':return ['凿岩完成',st.cleared?'模拟警戒已确认':'等待模拟撤人警戒'];
    case 'ready':return ['检查已放行',`出矿点待运 ${Math.round(st.broken)} t`];
    default:return [stopeStatus(state,st),'虚线表示拟建作业通道'];
  }
}

export default function MineView(props:Props){
  const host=useRef<HTMLDivElement>(null),live=useRef(props);live.current=props;
  const badge=useRef<HTMLDivElement>(null);
  const tether=useRef<SVGLineElement>(null);
  const pin=useRef<SVGCircleElement>(null);
  const marked=markedStope(props);
  const [title,detail]=stageCue(marked,props.state,props.running??true);
  const [failed,setFailed]=useState(false);
  const api=useRef<{focus:()=>void;wake:()=>void}|null>(null);
  useEffect(()=>{
    if (failed) return;
    const el=host.current;if(!el)return;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}catch{setFailed(true);return;}
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.localClippingEnabled=true;
    el.appendChild(renderer.domElement);
    const loseContext = () => setFailed(true);
    renderer.domElement.addEventListener('webglcontextlost',loseContext);
    renderer.domElement.setAttribute('aria-label','矿山三维剖视图，可拖动旋转，滚轮缩放，点击采场选择');
    const scene=new THREE.Scene();scene.fog=new THREE.FogExp2(0x0d1a24,0.00065);
    const camera=new THREE.PerspectiveCamera(40,1,1,2500);
    const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=100;controls.maxDistance=1100;controls.maxPolarAngle=Math.PI*.91;
    scene.add(new THREE.AmbientLight(0xbedfff,1.6));
    const sun=new THREE.DirectionalLight(0xffe2b0,3);sun.position.set(-180,250,260);scene.add(sun);
    const rim=new THREE.DirectionalLight(0x51cdbb,2);rim.position.set(200,-70,-180);scene.add(rim);
    const geology=new THREE.Group();scene.add(geology);
    function box(w:number,h:number,d:number,x:number,y:number,z:number,color:number,opacity=1,parent:THREE.Object3D=scene){
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:.78,metalness:.14,transparent:opacity<1,opacity,depthWrite:opacity===1}));mesh.position.set(x,y,z);parent.add(mesh);return mesh;
    }
    function tube(points:THREE.Vector3[],radius:number,color:number,parent:THREE.Object3D=scene){
      const path=new THREE.CatmullRomCurve3(points);const m=new THREE.Mesh(new THREE.TubeGeometry(path,Math.max(16,points.length*6),radius,6,false),new THREE.MeshStandardMaterial({color,roughness:.6}));parent.add(m);return m;
    }
    function label(text:string,x:number,y:number,z:number,color='#9eb5c4',scale=1){
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=80;const ctx=canvas.getContext('2d')!;
      ctx.fillStyle=color;ctx.font='500 29px "Microsoft YaHei", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,40);
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthTest:false}));sprite.position.set(x,y,z);sprite.scale.set(118*scale,18*scale,1);scene.add(sprite);return sprite;
    }
    // The rock shell is translucent, exposing the conceptual workings.
    for(let i=0;i<5;i++){
      const g=box(410,73,172,0,-38-i*74,-12,[0x263b44,0x293c49,0x31424b,0x2b3d47,0x253c47][i],.07,geology);
      const edges=new THREE.LineSegments(new THREE.EdgesGeometry(g.geometry),new THREE.LineBasicMaterial({color:0x78939b,transparent:true,opacity:.12}));edges.position.copy(g.position);geology.add(edges);
    }
    const surface=box(430,6,190,0,3,-12,0x294b48);surface.material.roughness=1;
    const grid=new THREE.GridHelper(520,26,0x31515c,0x203641);grid.position.y=-378;scene.add(grid);
    // Main shaft, return airway, haulage levels and access crosscuts.
    box(9,375,10,-164,-184,34,0x80a8ba);box(6,375,7,170,-184,-22,0x568f97);
    const passX=-133, scale=2;
    const passZ=(z:number)=>34+(z-S01_LAYOUT.transferZ)*scale;
    const lipZ=passZ(TIP.edgeZ),backZ=passZ(TIP.farZ),wellZ=(lipZ+backZ)/2;
    const passDecks=new Map<number,THREE.Group>();
    function roadAtPass(from:number,to:number,level:number,parent:THREE.Object3D,width:number){
      box(to-from,4.7,width,(from+to)/2,level,34,0x7995a4,1,parent);
    }
    for(const level of mine.levels){
      if(mine.stopes.some(st=>st.level===level)){
        roadAtPass(-170,170,level,scene,8);
        const deck=new THREE.Group();deck.position.set(passX,level,0);
        box(20,4.7,18,0,-.01,42,0x7995a4,1,deck);
        box(15,4.7,lipZ-50,0,0,(lipZ+50)/2,0x7995a4,1,deck);
        for(const side of [-1,1]){
          box(1.7,.95,.65,side*2.8,2.82,lipZ-.37,0xd9aa52,1,deck);
          box(.5,2.8,backZ-lipZ,side*4.5,2.5,wellZ,0x919b96,1,deck);
        }
        for(let x=-4;x<=4;x+=1)box(.2,.36,backZ-lipZ,x,1.15,wellZ,0xa6a18d,1,deck);
        scene.add(deck);passDecks.set(level,deck);
      }else box(340,4.7,8,0,level,34,0x7995a4);
      box(340,4,5,0,level+5,-48,0x477782);
      box(5,5,86,-164,level,-6,0x6a9ca8);box(5,5,86,170,level,-6,0x6a9ca8);
      label(`${level} m 中段`,-215,level,52,'#87a5b5',.9);
    }
    const rampPoints=[];for(let i=0;i<=48;i++){const t=i/48;rampPoints.push(new THREE.Vector3(200+Math.sin(t*Math.PI*6)*23,-t*360,-30+Math.cos(t*Math.PI*6)*64));}
    tube(rampPoints,2.6,0x728087);
    label('辅助斜坡道',241,-188,-12,'#819da9',.8);
    // Surface headframe and facilities.
    for(const dx of [-12,12])for(const dz of [-10,10])tube([new THREE.Vector3(-164+dx,8,34+dz),new THREE.Vector3(-164+dx*.6,57,34+dz*.6)],1.8,0x9bb9bf);
    box(30,6,27,-164,57,34,0xc6bb95);box(27,9,20,-164,65,34,0x55717b);
    box(49,15,31,-100,12,6,0x799a9c);box(52,4,35,-100,21,6,0xaac2bc);
    box(40,13,24,70,12,-24,0x617f84);box(19,17,20,170,13,-22,0x7aafb0);
    label('主井 · 提升',-170,88,34,'#c6dedf');label('地表工业场地',20,38,0,'#a3babd');label('回风井',167,46,-22,'#6fd6c7',.8);
    const ore=createVeinEnvelope();scene.add(ore);
    label('Ⅰ号铜锌矿体',65,-170,23,'#deb88a',.92);
    const oreAccess = new THREE.Group(); scene.add(oreAccess);
    const accessZ = 57;
    for (const y of new Set(mine.stopes.map(s=>stopeGeology(s.id).upperLevel))) {
      const t = -y / 360;
      const rampX = 200 + Math.sin(t * Math.PI * 6) * 23;
      const rampZ = -30 + Math.cos(t * Math.PI * 6) * 64;
      tube([new THREE.Vector3(-73,y,accessZ),new THREE.Vector3(rampX,y,accessZ)],2.4,0x7598a4,oreAccess);
      tube([new THREE.Vector3(rampX,y,accessZ),new THREE.Vector3(rampX,y,rampZ)],2.4,0x7598a4,oreAccess);
    }
    const globalObjects=scene.children.filter(o=>!(o instanceof THREE.Light) && o!==geology);
    const dustCanvas=document.createElement('canvas');
    dustCanvas.width=dustCanvas.height=64;
    const dustBrush=dustCanvas.getContext('2d')!;
    const gradient=dustBrush.createRadialGradient(32,32,1,32,32,31);
    gradient.addColorStop(0,'rgba(255,255,255,0.95)');
    gradient.addColorStop(.52,'rgba(255,255,255,0.40)');
    gradient.addColorStop(1,'rgba(255,255,255,0)');
    dustBrush.fillStyle=gradient;dustBrush.fillRect(0,0,64,64);
    const dustMap=new THREE.CanvasTexture(dustCanvas);

    function tag(text: string, anchor: THREE.Vector3, offset: THREE.Vector3, parent: THREE.Group) {
      const end = anchor.clone().add(offset);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([anchor,end]),
        new THREE.LineBasicMaterial({color:0xc6e6da,transparent:true,opacity:.8,depthTest:false}));
      line.renderOrder=5; parent.add(line);
      const element = document.createElement('canvas');
      element.width=384; element.height=80;
      const ctx=element.getContext('2d')!;
      ctx.fillStyle='#10232e'; ctx.fillRect(2,2,380,76);
      ctx.strokeStyle='#83b4ad'; ctx.lineWidth=3; ctx.strokeRect(2,2,380,76);
      ctx.font='500 44px "Microsoft YaHei",sans-serif'; ctx.fillStyle='#e4f4ed';
      ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(text,192,41);
      const material=new THREE.SpriteMaterial({map:new THREE.CanvasTexture(element),transparent:true,depthTest:false});
      const sprite=new THREE.Sprite(material); sprite.renderOrder=6;
      sprite.scale.set(29,6,1); sprite.position.copy(end); parent.add(sprite);
    }

    const pickTargets: THREE.Mesh[] = [];
    const workings = mine.stopes.map(s => {
      const group = new THREE.Group(); scene.add(group);
      const volume = stopeGeometry(s);
      const envelope = new THREE.Mesh(volume,new THREE.MeshBasicMaterial({color:0x395b66,transparent:true,opacity:.075,depthWrite:false}));
      envelope.userData.id=s.id; group.add(envelope); pickTargets.push(envelope);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(volume,3),
        new THREE.LineBasicMaterial({color:palette.ore,transparent:true,opacity:.55}));
      group.add(edge);
      const material = new THREE.MeshStandardMaterial({color:palette.ore,roughness:.92,flatShading:true,transparent:true,opacity:.82});
      const profile=stopeGeology(s.id);
      const contents = new THREE.Mesh(stopeGeometry(s),material); group.add(contents);
      const oreMaterial = new THREE.MeshStandardMaterial({color:profile.oreColor,roughness:.91,flatShading:true});
      const panels=Array.from({length:3},(_,i)=>{
        const {start,end}=panelWindow(i+1);
        const panel=new THREE.Mesh(stopeGeometry(s,1,start,end),oreMaterial);
        group.add(panel); return panel;
      });
      const drillY = profile.upperLevel;
      const drillCentreZ = s.z+(drillY-s.level)*dipOffset;
      const starter=splitRaiseCore(s.level+2,drillY+2,(a,b,planes)=>{
        const m=oreMaterial.clone();m.clippingPlanes=planes;
        return new THREE.Mesh(stopeGeometry(s,1,a*starterOpeningEnd,b*starterOpeningEnd),m);
      });
      const slit=new THREE.Mesh(stopeGeometry(s,1,starterOpeningEnd,panelWindow(1).start),oreMaterial);
      group.add(starter.core,slit);
      const raiseHead=new THREE.Mesh(new THREE.ConeGeometry(1,1.32,10),new THREE.MeshBasicMaterial({color:0xe6b567,depthTest:false}));
      raiseHead.renderOrder=5;group.add(raiseHead);
      const point = (x:number,y:number,z:number)=>new THREE.Vector3(s.x+x,y,z);
      const highlight = (color:number)=>new THREE.MeshBasicMaterial({color,depthTest:false,transparent:true,opacity:.96});
      function heading(y:number,entry:number,face:number,color:number) {
        const fullLength=entry-face;
        const heading=box(5.2,4.7,1,s.x,y,entry,color,1,group);
        const outline=new THREE.Line(new THREE.BufferGeometry().setFromPoints([point(0,y,entry),point(0,y,face)]),
          new THREE.LineDashedMaterial({color:0x98aab7,dashSize:2.5,gapSize:2,transparent:true,opacity:.8,depthTest:false}));
        outline.computeLineDistances(); group.add(outline);
        return (fraction:number)=>{
          const length=fullLength*fraction;
          heading.visible=length>0;
          heading.position.z=entry-length/2;
          heading.scale.z=length;
          outline.visible=fraction<1;
        };
      }
      // A footwall access drift feeds the upper transverse drilling drive. At the
      // bottom the drawpoint discharges directly into the modeled vehicle route.
      const upperHeading=heading(drillY,accessZ,drillCentreZ-12,0xb3cbd2);
      const lowerHeading=heading(s.level,34,s.z,0xa1b8c0);
      const localRoads=new THREE.Group(); group.add(localRoads);
      const roadEnd=s.x+36;
      roadAtPass(passX-21,roadEnd,s.level,localRoads,8);
      box(82,4.7,6,s.x,drillY,accessZ,0x7598a4,1,localRoads);
      // Rock toggle in focus mode exposes short contacts, avoiding the global rock shell.
      const contacts=new THREE.Group();group.add(contacts);
      for(const x of [-26,26]){
        const a=outlineAt(s,.18)[0], b=outlineAt(s,1)[0];
        tube([point(x,a.y,a.z),point(x,b.y,b.z)],.65,0x89968d,contacts);
      }
      const faceCursor=new THREE.Mesh(new THREE.TorusGeometry(4.9,.8,6,24),highlight(0xffcc66));
      group.add(faceCursor);faceCursor.renderOrder=7;
      const rig=new THREE.Group();group.add(rig);
      // Short equipment silhouette and work light indicate the upper working face.
      box(5,3.1,6.5,0,0,0,0xedb858,1,rig);
      box(4,2.4,2.5,0,2.2,1.3,0xb1dfe5,1,rig);
      box(5.3,1.2,6.6,0,-1.8,0,0x354752,1,rig);
      const lamp=new THREE.Mesh(new THREE.SphereGeometry(1.4,9,8),highlight(0xffec95));lamp.position.set(0,1.2,-3.5);rig.add(lamp);
      const dust=new THREE.Group();group.add(dust);
      const dustMat=new THREE.SpriteMaterial({map:dustMap,color:0xf2b178,transparent:true,depthWrite:false,depthTest:false});
      for(let i=0;i<9;i++){
        const cloud=new THREE.Sprite(dustMat);
        cloud.position.set(s.x+Math.sin(i*2.4)*14,s.level+7+(i%3)*5,s.z+Math.cos(i*2.4)*7);
        cloud.scale.set(16+(i%3)*3,15+(i%3)*3,1);cloud.renderOrder=4; dust.add(cloud);
      }
      const delivery=box(2.4,1,2.4,s.x,0,drillCentreZ,0x85e8dc,1,group);
      const mouth = box(9,4,9,s.x,s.level+2,s.z,0xf0bc72,1,group);
      const id = label(s.id,s.x,drillY+12,s.z+14,'#e2dbc6',.8); group.add(id);
      const tags = new THREE.Group(); group.add(tags);
      tag('上部凿岩巷',point(0,drillY,drillCentreZ+2),new THREE.Vector3(16,14,19),tags);
      tag('出矿点',mouth.position,new THREE.Vector3(22,12,10),tags);
      tag('运输巷',point(-25,s.level,34),new THREE.Vector3(-8,9,24),tags);
      return {group,edge,contents,panels,starter,raiseHead,slit,id,tags,mouth,upperHeading,lowerHeading,localRoads,contacts,
        drillY,drillCentreZ,faceCursor,rig,dust,dustMat,delivery,drawbellOpen:false,lastFraction:1,lastRubble:false,lastReleased:-1,lastLegacy:false};
    });
    const airGroup=new THREE.Group();scene.add(airGroup);
    const airPaths=new Map(mine.levels.map(level=>[level,new THREE.CatmullRomCurve3([
      new THREE.Vector3(-164,0,34),new THREE.Vector3(-164,level,34),new THREE.Vector3(60,level,34),
      new THREE.Vector3(170,level,34),new THREE.Vector3(170,level,-22),new THREE.Vector3(170,15,-22)
    ],false,'catmullrom',.04)]));
    const particles=new THREE.InstancedMesh(new THREE.SphereGeometry(2.2,6,6),new THREE.MeshBasicMaterial({color:0x6ce9d0}),22);
    particles.frustumCulled=false;particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);airGroup.add(particles);
    const dotMatrix=new THREE.Matrix4(),airPoint=new THREE.Vector3();
    const truck=new THREE.Group();scene.add(truck);
    box(12,1.4,4.8,0,-1.1,0,0x53565a,1,truck);
    box(3.4,2.5,6,-4.6,.55,0,0xe9b85f,1,truck);
    box(2.7,2.1,4.6,-4.6,2.6,0,0x9fbdbc,1,truck);
    const bed=new THREE.Group();bed.position.set(4.4,.05,0);truck.add(bed);
    box(7,.4,6,-3.5,0,0,0xc79646,1,bed);
    for(const z of [-2.9,2.9])box(7,1.75,.25,-3.5,1,z,0xe7b255,1,bed);
    box(.32,2.3,6,-6.8,1.25,0,0xe7b255,1,bed);
    const rockMaterial=new THREE.MeshStandardMaterial({color:0xd49d68,roughness:1,flatShading:true});
    const truckRock=new THREE.Mesh(new THREE.SphereGeometry(1,8,4,0,Math.PI*2,0,Math.PI/2),rockMaterial);bed.add(truckRock);
    const dropTimes=Array.from({length:40},(_,i)=>parcelRelease((i+.5)/40));
    const shower=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.29,0),rockMaterial,dropTimes.length);
    shower.frustumCulled=false;shower.count=0;truck.add(shower);
    const tyreGeo=new THREE.CylinderGeometry(2.1,2.1,1.4,10),rubber=new THREE.MeshStandardMaterial({color:0x253239});
    for (const x of [-3.75,3.45]) for (const z of [-2.8,2.8]) {
      const wheel = new THREE.Mesh(tyreGeo,rubber);
      wheel.rotation.x = Math.PI / 2; wheel.position.set(x,-2.55,z); truck.add(wheel);
    }
    const skip = box(11,14,11,-164,-369,34,0xf0c16c);
    globalObjects.push(skip,box(6,128,6,passX,-304,wellZ,0x887a66,.56),
      tube([new THREE.Vector3(passX,-365,wellZ),new THREE.Vector3(-142,-366,34)],2.5,0x887a66),
      box(23,17,17,-142,-366,34,0x567b88),
      tube([new THREE.Vector3(-142,-371,34),new THREE.Vector3(-164,-369,34)],3,0x809da7),
      label('井底矿仓',-136,-390,42,'#aad4df',1));
    const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();let downX=0,downY=0;
    function down(e:PointerEvent){downX=e.clientX;downY=e.clientY;}
    function pick(e:PointerEvent){
      if(Math.hypot(e.clientX-downX,e.clientY-downY)>5)return;
      const r=renderer.domElement.getBoundingClientRect();
      pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
      ray.setFromCamera(pointer,camera);
      const hit=ray.intersectObjects(pickTargets.filter(target=>target.parent?.visible))[0];
      if(hit)live.current.onSelect(hit.object.userData.id);
    }
    renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointerup',pick);
    function focus(){
      const p=live.current;
      if(p.view==='focus'){
        const st=mine.stopes.find(x=>x.id===p.selected)!;
        controls.target.set(st.x,st.level+15,st.z+8);
        camera.position.set(st.x+82,st.level+56,st.z+101);
        controls.minDistance=42;
      }else{
        controls.target.set(0,-161,0);
        camera.position.set(440,130,710);
        controls.minDistance=100;
      }
      controls.update();wake();
    }
    let frame=0;
    function wake(){if(!frame&&!document.hidden)frame=requestAnimationFrame(draw);}
    api.current={focus,wake};controls.addEventListener('change',wake);
    document.addEventListener('visibilitychange',wake);
    focus();
    const resize=new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();wake();});resize.observe(el);
    const anchor=new THREE.Vector3(),screenAnchor=new THREE.Vector3(),curedTint=new THREE.Color(0x99d7bd);
    let airTime=0,lastSimTime=live.current.state.time;
    let motion:State[]=[],snapshotAt=0,sampleSpeed=0;
    function draw(now:number){frame=0;const p=live.current;
      const local = p.view==='focus';
      const target=markedStope(p);
      const speed=p.running?(p.speed??1):0;
      // The application publishes one quarter-simulation-second per clock update
      // at every speed. Preview only that one interval, including skip reversals.
      if(motion[0]!==p.state||speed!==sampleSpeed){
        motion=[p.state];snapshotAt=now;sampleSpeed=speed;
        const moving=p.state.stopes.some(st=>(st.job?.kind==='muck'||lastTruckReturning(st))&&!jobBlocked(p.state,st))||
          (p.state.systems.hoist&&(p.state.skip.position>0||p.state.skip.cargo>0||p.state.bin>0));
        if(speed&&moving)motion.push(tick(p.state,.25));
      }
      const step=Math.min(motion.length-1,Math.max(0,(now-snapshotAt)*.004*speed));
      const index=Math.floor(step),a=motion[index],b=motion[Math.min(index+1,motion.length-1)],alpha=step-index;
      const mix=THREE.MathUtils.lerp;
      globalObjects.forEach(o=>{o.visible=!local;});
      const selectedLevel=mine.stopes.find(st=>st.id===p.selected)!.level;
      passDecks.forEach((deck,level)=>{deck.visible=!local||level===selectedLevel;});
      geology.visible=p.rock&&!local;
      airGroup.visible=p.air&&!local&&p.state.systems.fan;
      if(p.state.systems.fan)airTime+=THREE.MathUtils.clamp(p.state.time-lastSimTime,0,3);lastSimTime=p.state.time;
      const airPose=airTime+(p.state.systems.fan?Math.min(.25,(now-snapshotAt)*speed/1000):0);
      if(airGroup.visible){
        const workingLevel=mine.stopes.find(st=>st.id===target.id)!.level;
        const airPath=airPaths.get(workingLevel)!;
        for(let i=0;i<particles.count;i++){
          airPath.getPointAt((airPose*.075+i/particles.count)%1,airPoint);
          particles.setMatrixAt(i,dotMatrix.makeTranslation(airPoint.x,airPoint.y,airPoint.z));
        }
        particles.instanceMatrix.needsUpdate=true;
      }
      workings.forEach((part,i)=>{
        const st=p.state.stopes[i], meta=mine.stopes[i];
        const chosen=st.id===p.selected;
        part.group.visible=!local || chosen;
        part.tags.visible=local && chosen && !st.job && st.stage==='planned';
        part.id.visible=!local && st.id!==target.id;
        if (!part.group.visible) return;
        part.contacts.visible=local&&p.rock;
        part.localRoads.visible=local;
        const kind=st.job?.kind;
        const progress=(st.job?.progress??0)/100;
        const sequence=productionProgress(st);
        const phase=developmentPhase(st);
        const headingFraction=sequence.headingOpening;
        const prepared=headingFraction>=1;
        part.upperHeading(headingFraction);
        part.lowerHeading(headingFraction);
        part.mouth.visible=prepared||headingFraction>.92;
        const drilling=phase==='drilling'||kind==='drill';
        part.faceCursor.visible=drilling;
        const span=panelWindow(sequence.panel);
        const workingX=kind==='cut'?meta.x-21:kind==='drill'?meta.x+(span.start+span.end-1)*23:meta.x;
        const faceZ=kind==='prepare'?accessZ:part.drillCentreZ;
        part.faceCursor.position.set(workingX,part.drillY,faceZ);
        part.faceCursor.quaternion.copy(camera.quaternion);
        part.faceCursor.material.color.setHex(kind==='drill'?0xffd55c:0x8ceacc);
        part.rig.visible=drilling;
        part.rig.position.set(workingX,part.drillY+3.2,faceZ+4);
        part.faceCursor.scale.setScalar(kind==='drill'?1+.26*Math.sin(progress*12*Math.PI):1);

        const haze=phase==='blast'?.9:phase==='clearance'?.28:st.contaminant/100;
        part.dust.visible=(st.stage==='ventilating'||phase==='blast'||phase==='clearance')&&haze>.005;
        part.dustMat.opacity=.5*Math.sqrt(haze);
        part.dust.position.y=2*Math.sin(airPose*.55);
        part.dustMat.color.setHex(p.state.systems.fan?0xe9af79:0xc89388);
        const filling=st.job?.kind==='fill';
        const filled=filling || st.stage==='curing'||st.stage==='review'||st.stage==='complete';
        const rubble=!filled && st.broken>0;
        if(part.drawbellOpen!==prepared){
          part.drawbellOpen=prepared;
          part.panels.forEach((panel,index)=>{
            const {start,end}=panelWindow(index+1);
            panel.geometry.dispose();panel.geometry=stopeGeometry(meta,1,start,end,prepared);
          });
          part.slit.geometry.dispose();part.slit.geometry=stopeGeometry(meta,1,starterOpeningEnd,panelWindow(1).start,prepared);
        }
        part.panels.forEach((panel,index)=>{
          panel.visible=!filled && index>=sequence.released && st.solid>0;
        });
        part.starter.update(sequence);
        part.raiseHead.visible=kind==='startRaise';
        if(part.raiseHead.visible){
          const pilot=raisePhase(st)==='pilot',height=pilot?1-sequence.pilot:sequence.starter;
          const [left,right]=outlineAt(meta,height);part.raiseHead.position.lerpVectors(left,right,starterOpeningEnd/2);
          part.raiseHead.rotation.z=pilot?Math.PI:0;part.raiseHead.scale.setScalar(pilot?.65:1.22);
        }
        part.slit.visible=sequence.slotOpening===0 && !filled;
        const fraction=filled ? sequence.fill
          : rubble ? .58*st.broken/meta.reserve : 0;
        const mesh=part.contents;
        mesh.visible=fraction>0;
        if(mesh.visible && (fraction!==part.lastFraction||rubble!==part.lastRubble||sequence.released!==part.lastReleased||sequence.legacyRelease!==part.lastLegacy)){
          mesh.geometry.dispose();
          mesh.geometry=rubble?rubbleGeometry(meta,sequence.released,st.broken,sequence.legacyRelease):stopeGeometry(meta,fraction);
          part.lastFraction=fraction; part.lastRubble=rubble;
          part.lastReleased=sequence.released;part.lastLegacy=sequence.legacyRelease;
        }
        const topY=THREE.MathUtils.lerp(meta.level+2,part.drillY+2,fraction);
        part.delivery.visible=filling&&backfillHandoff(st).phase==='placing'&&!jobBlocked(p.state,st);
        const drop=Math.max(0,part.drillY+4-topY);
        part.delivery.position.set(meta.x,topY+drop/2,part.drillCentreZ);
        part.delivery.scale.y=drop;
        mesh.material.color.setHex(filled?0x498a95:rubble?0xa27a51:palette.ore);
        if(filled) {
          const cured=st.cure/100;
          mesh.material.color.lerp(curedTint,cured);
        }
        mesh.material.opacity=local&&!filled&&!rubble?.58:.88;
        const markedHere=st.id===target.id;
        part.edge.material.color.setHex(markedHere?0xccffe7:chosen?palette.selected:filled?palette.fill:palette.ore);
        part.edge.material.opacity=markedHere?1:chosen?.95:.42;
        if(markedHere){
          anchor.set(meta.x,meta.level+15,meta.z+14);
          if(kind==='prepare'||kind==='drill'||st.stage==='drilled')anchor.copy(part.faceCursor.position);
          if(kind==='cut'||st.stage==='prepared')anchor.copy(outlineAt(meta,.5)[0]);
          if(kind==='muck'||st.stage==='ready'||st.stage==='empty')anchor.copy(part.mouth.position);
          if(filled)anchor.set(meta.x,topY,meta.z+(topY-meta.level)*dipOffset);
        }
      });
      const vehicleIndex=a.stopes.findIndex(st=>(!local||st.id===p.selected) && (st.job?.kind==='muck'||st.truck.cargo>0||st.unload||lastTruckReturning(st)));
      truck.visible=vehicleIndex>=0&&(!local||a.stopes[vehicleIndex].id===p.selected);
      if(truck.visible){
        const st=a.stopes[vehicleIndex],next=b.stopes[vehicleIndex],meta=mine.stopes[vehicleIndex];
        const route=truckRoutePose(mix(st.truck.position,next.truck.position,alpha),st.truck.cargo===0&&!st.unload);
        // Only the straight haul between the two stations is stretched in the mine-wide schematic.
        const span=THREE.MathUtils.clamp((route.x+22)/12,0,1);
        const dx=meta.x-(passX+(LOADER_ROUTE.truckLoadX-TIP.x)*scale);
        truck.position.set(passX+(route.x-TIP.x)*scale+span*dx,meta.level+7,passZ(route.z));
        truck.rotation.y=route.heading-Math.PI;
        // Cab faces local −X. Lifting about the open rear sill raises the front.
        const u=st.unload;
        const phase=u?.phase;
        const progress=u?mix(u.progress,next.unload?.phase===phase?next.unload!.progress:1,alpha):0;
        const angle=phase?truckBedAngle(phase,progress):0;
        bed.rotation.z=-angle;
        const drained=phase==='pour'?sillFraction(progress):phase==='lower'?1:0;
        const tonnes=u?u.load*(1-drained):mix(st.truck.cargo,next.truck.cargo,alpha);
        const fraction=THREE.MathUtils.clamp(tonnes/mine.simulation.truckCapacity,0,1);
        const footprint=fraction**.27;
        truckRock.visible=fraction>0;truckRock.position.set(-3.5+1.8*drained,.23,0);
        truckRock.scale.set(3.17*footprint,2.72*fraction**.46,2.64*footprint);
        shower.count=0;
        if(phase==='pour'){
          for(let j=0;j<dropTimes.length;j++){
            const fly=(progress-dropTimes[j])/TO_GRATE;
            if(fly<0||fly>1)continue;
            const targetX=6.9+.9*Math.sin(j*1.77);
            const px=mix(4.43,targetX,fly);
            const py=mix(.38,-4.9,.23*fly+.77*fly*fly);
            shower.setMatrixAt(shower.count++,dotMatrix.makeTranslation(px,py,1.22*Math.sin(j*2.9)));
          }
          shower.instanceMatrix.needsUpdate=true;
        }
        if(st.id===target.id&&(st.truck.position>0||u))anchor.copy(truck.position).y+=3;
      }
      skip.position.y=-369+393*mix(a.skip.position,b.skip.position,alpha);
      skip.material.color.setHex(a.skip.cargo>0?0xf0c16c:0x82939c);
      controls.update();renderer.render(scene,camera);
      if (badge.current&&pin.current&&tether.current) {
        screenAnchor.copy(anchor).project(camera);
        const w=renderer.domElement.clientWidth,h=renderer.domElement.clientHeight;
        const x=(screenAnchor.x+1)*w/2, y=(1-screenAnchor.y)*h/2;
        const onScreen=screenAnchor.z>=-1&&screenAnchor.z<=1&&x>=0&&x<=w&&y>=0&&y<=h;
        const boxW=badge.current.offsetWidth, boxH=badge.current.offsetHeight;
        const bx=THREE.MathUtils.clamp(x>w*.53?x-boxW-32:x+32,6,Math.max(6,w-boxW-6));
        const by=THREE.MathUtils.clamp(y-45-boxH/2,58,Math.max(58,h-boxH-38));
        badge.current.style.transform=`translate(${Math.round(bx)}px,${Math.round(by)}px)`;
        badge.current.style.visibility=onScreen?'visible':'hidden';
        tether.current.style.visibility=pin.current.style.visibility=onScreen?'visible':'hidden';
        tether.current.setAttribute('x1',String(x));tether.current.setAttribute('y1',String(y));
        tether.current.setAttribute('x2',String(x>bx+boxW/2?bx+boxW:bx));tether.current.setAttribute('y2',String(by+boxH/2));
        pin.current.setAttribute('cx',String(x));pin.current.setAttribute('cy',String(y));
      }
      if(speed&&(airGroup.visible||workings.some(part=>part.group.visible&&part.dust.visible&&p.state.systems.fan)||
        (step<motion.length-1&&(truck.visible||skip.visible))))wake();
    }
    wake();
    return()=>{
      cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener('visibilitychange',wake);
      controls.removeEventListener('change',wake);
      controls.dispose();
      const canvas=renderer.domElement;
      canvas.removeEventListener('webglcontextlost',loseContext);
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointerup',pick);
      const textures=new Set<THREE.Texture>();
      const geometries=new Set<THREE.BufferGeometry>();
      const materials=new Set<THREE.Material>();
      scene.traverse(o=>{
        if(o instanceof THREE.Mesh||o instanceof THREE.Line||o instanceof THREE.Sprite){
          // Sprite's unit geometry belongs to Three.js and is shared across scenes.
          if(!(o instanceof THREE.Sprite))geometries.add(o.geometry);
          for(const material of Array.isArray(o.material)?o.material:[o.material]){
            materials.add(material);
            if ('map' in material && material.map instanceof THREE.Texture)textures.add(material.map);
          }
        }
      });
      textures.forEach(texture=>texture.dispose());
      geometries.forEach(geometry=>geometry.dispose());
      materials.forEach(material=>material.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      api.current=null;
    };
  },[failed]);
  useEffect(()=>{api.current?.focus();},[props.view,props.selected,props.reset]);
  useEffect(()=>{api.current?.wake();},[props.state,props.running,props.speed,props.rock,props.air]);
  if(failed)return <div className="fallback"><p>三维绘图不可用或连接中断，当前使用二维采场图。</p><p role="note">{marked.id} · {title} · {detail}</p><svg viewBox="0 0 650 430" aria-label="二维矿山剖面"><path d="M60 20V390M60 150H600M60 280H600M60 390H600" stroke="#7a9cab" strokeWidth="9" fill="none"/>{props.state.stopes.map((s,i)=><g key={s.id} onClick={()=>props.onSelect(s.id)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter')props.onSelect(s.id);}} aria-label={`选择 ${s.id}，${stopeStatus(props.state,s)}`}><rect x={110+i%3*160} y={i<3?170:300} width="115" height="70" rx="5" fill={s.stage==='complete'?'#5aaf9e':'#9a7447'} stroke={props.selected===s.id?'#9ff4d8':'#65828b'} strokeWidth="3"/><text x={125+i%3*160} y={i<3?200:330} fill="white">{s.id}</text><text x={125+i%3*160} y={i<3?225:355} fill="white">{stopeStatus(props.state,s)}</text></g>)}</svg></div>;
  return <div className="three-host" ref={host}>
    <svg aria-hidden="true" width="100%" height="100%" style={{position:'absolute',inset:0,zIndex:1,pointerEvents:'none'}}>
      <line ref={tether} stroke="#c3ffe0" strokeWidth="1.5" opacity=".94"/>
      <circle ref={pin} r="3.5" fill="#bdf6d9" stroke="#132e2d" strokeWidth="1.5"/>
    </svg>
    <div ref={badge} role="note" aria-label={`${marked.id} · ${title} · ${detail}`}
      style={{position:'absolute',left:0,top:0,zIndex:1,pointerEvents:'none',visibility:'hidden',border:'1px solid #639989',borderLeft:'3px solid #99e8c5',background:'rgba(10,29,34,.97)',borderRadius:4,padding:'5px 8px',lineHeight:1.45,boxShadow:'0 2px 7px #08191ba6',maxWidth:'58%'}}>
      <strong style={{display:'block',color:'#defff0',fontSize:13,fontWeight:600}}>{marked.id} · {title}</strong>
      <span style={{display:'block',color:'#b0cacd',fontSize:12}}>{detail}</span>
    </div>
  </div>;
}
