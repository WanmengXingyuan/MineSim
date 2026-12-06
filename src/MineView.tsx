import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mine, stageLabels } from './engine';
import type { State } from './engine';

type Props={state:State;selected:string;onSelect:(id:string)=>void;view:'overview'|'focus';air:boolean;rock:boolean;reset:number};
const palette={ore:0xdba65c,excavated:0x234e60,fill:0x68b7ac,selected:0x9cf8d9};
type StopeLayout = typeof mine.stopes[number];
const dipOffset = 26 / 120;

// x follows strike; z increases into the footwall. The project's world grid is schematic.
function outlineAt(stope: StopeLayout, fraction: number) {
  const floor = stope.level + 5;
  const y = THREE.MathUtils.lerp(floor, stope.y + 42, fraction);
  const taper = Math.min(1, fraction / 0.23);
  const width = 3 + taper * 20;
  const depth = 3 + taper * 11;
  const wallZ = stope.z + (y - stope.y) * dipOffset;
  const z = THREE.MathUtils.lerp(stope.z, wallZ, taper);
  return [
    new THREE.Vector3(stope.x - width, y, z + depth),
    new THREE.Vector3(stope.x + width, y, z + depth),
    new THREE.Vector3(stope.x + width, y, z - depth),
    new THREE.Vector3(stope.x - width, y, z - depth),
  ];
}

function stopeGeometry(stope: StopeLayout, fraction = 1, rubble = false) {
  const levels = [0, 0.23, 1].filter(h => h < fraction);
  const rings = [...levels, fraction].map(h => outlineAt(stope, h));
  const last = rings[rings.length - 1];
  const triangles: number[] = [];
  const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    triangles.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
  };
  const bottom = rings[0];
  face(bottom[0],bottom[2],bottom[1]);
  face(bottom[0],bottom[3],bottom[2]);
  for (let row=1; row<rings.length; row++) {
    const lo = rings[row-1], hi = rings[row];
    for (let i=0; i<4; i++) {
      const j = (i+1)%4;
      face(lo[i],lo[j],hi[j]);
      face(lo[i],hi[j],hi[i]);
    }
  }
  // A faceted pile slopes away from its crest. Fill has a level upper surface.
  const crest = last.reduce((v,p) => v.add(p), new THREE.Vector3()).multiplyScalar(0.25);
  if (rubble) { crest.y += Math.min(9, fraction * 50); crest.x -= fraction * 5; }
  for (let i=0; i<4; i++) face(last[i],last[(i+1)%4],crest);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(triangles,3));
  geo.computeVertexNormals();
  return geo;
}
export default function MineView(props:Props){
  const host=useRef<HTMLDivElement>(null),live=useRef(props);live.current=props;
  const [failed,setFailed]=useState(false);
  const api=useRef<{focus:()=>void}|null>(null);
  useEffect(()=>{
    if (failed) return;
    const el=host.current;if(!el)return;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}catch{setFailed(true);return;}
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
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
    for(const level of mine.levels){
      box(340,6,8,0,level,34,0x7995a4);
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
    const ore=new THREE.Group();scene.add(ore);
    const oreShape=box(203,263,37,20,-227,(-227+178)*dipOffset,0xb57947,.055,ore);
    oreShape.rotation.x=Math.atan(dipOffset);
    const oreAccess = new THREE.Group(); scene.add(oreAccess);
    const accessZ = 57;
    for (const row of [mine.stopes[0], mine.stopes[3]]) {
      const y = row.y + 34;
      const t = -y / 360;
      const rampX = 200 + Math.sin(t * Math.PI * 6) * 23;
      const rampZ = -30 + Math.cos(t * Math.PI * 6) * 64;
      tube([new THREE.Vector3(-73,y,accessZ),new THREE.Vector3(rampX,y,accessZ)],2.4,0x7598a4,oreAccess);
      tube([new THREE.Vector3(rampX,y,accessZ),new THREE.Vector3(rampX,y,rampZ)],2.4,0x7598a4,oreAccess);
    }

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
      const contents = new THREE.Mesh(stopeGeometry(s),material); group.add(contents);
      const drillY = s.y+34;
      const drillCentreZ = s.z+(drillY-s.y)*dipOffset;
      const point = (x:number,y:number,z:number)=>new THREE.Vector3(s.x+x,y,z);
      const drift = (from: THREE.Vector3,to: THREE.Vector3,color: number) =>
        tube([from,to],2.5,color,group);
      // A footwall access drift feeds the upper transverse drilling drive. At the
      // bottom the drawpoint discharges directly into the modeled vehicle route.
      drift(point(0,drillY,accessZ),point(0,drillY,drillCentreZ+14),0x7999a7);
      drift(point(0,drillY,drillCentreZ+14),point(0,drillY,drillCentreZ-12),0xc5d9df);
      box(5,5,34-s.z+5,s.x,s.level,(34+s.z)/2,0xa1b8c0,1,group);
      const mouth = box(9,4,9,s.x,s.level+2,s.z,0xf0bc72,1,group);
      const id = label(s.id,s.x,s.y+53,s.z+14,'#e2dbc6',.8); group.add(id);
      const tags = new THREE.Group(); group.add(tags);
      tag('上部凿岩巷',point(0,drillY,drillCentreZ+2),new THREE.Vector3(16,14,19),tags);
      tag('出矿点',mouth.position,new THREE.Vector3(22,12,10),tags);
      tag('运输巷',point(-25,s.level,34),new THREE.Vector3(-8,9,24),tags);
      return {group,edge,contents,id,tags,lastFraction:1,lastRubble:false};
    });
    const airGroup=new THREE.Group();scene.add(airGroup);
    const airPath=new THREE.CatmullRomCurve3([new THREE.Vector3(-164,0,44),new THREE.Vector3(-164,-120,44),new THREE.Vector3(-164,-240,44),new THREE.Vector3(-40,-240,44),new THREE.Vector3(90,-240,44),new THREE.Vector3(170,-240,-22),new THREE.Vector3(170,-120,-22),new THREE.Vector3(170,15,-22)],false,'catmullrom',.04);
    const particles=Array.from({length:22},()=>{const m=new THREE.Mesh(new THREE.SphereGeometry(2.2,6,6),new THREE.MeshBasicMaterial({color:0x6ce9d0}));airGroup.add(m);return m;});
    const truck=new THREE.Group();box(13,6,8,0,0,0,0xe9b85f,1,truck);box(5,5,7,-5,5,0,0xb2cec9,1,truck);scene.add(truck);
    const truckRock = box(8,3,6,2,4,0,0xc18e51,1,truck);
    for (const x of [-4, 4]) for (const z of [-4, 4]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(2.1,2.1,1.6,10), new THREE.MeshStandardMaterial({color:0x253239}));
      wheel.rotation.x = Math.PI / 2; wheel.position.set(x,-3,z); truck.add(wheel);
    }
    const skip = box(11,14,11,-164,-369,34,0xf0c16c);
    const passX = -133;
    box(6,128,6,passX,-304,34,0x887a66);
    box(23,17,17,-142,-366,34,0x567b88);
    tube([new THREE.Vector3(-142,-371,34),new THREE.Vector3(-164,-369,34)],3,0x809da7);
    label('井底矿仓',-136,-390,42,'#aad4df',1);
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
        controls.target.set(st.x,st.y-5,st.z+7);
        camera.position.set(st.x+104,st.y+27,st.z+157);
        controls.minDistance=42;
      }else{
        controls.target.set(0,-161,0);
        camera.position.set(440,130,710);
        controls.minDistance=100;
      }
      controls.update();
    }
    api.current={focus};focus();
    const resize=new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();});resize.observe(el);
    let frame=0,airTime=0,lastSimTime=0;
    function draw(){const p=live.current;geology.visible=p.rock;airGroup.visible=p.air;
      if(p.state.systems.fan)airTime+=Math.max(0,p.state.time-lastSimTime);lastSimTime=p.state.time;
      particles.forEach((m,i)=>m.position.copy(airPath.getPointAt((airTime*.075+i/particles.length)%1)));
      const local = p.view==='focus';
      ore.visible = !local;
      workings.forEach((part,i)=>{
        const st=p.state.stopes[i], meta=mine.stopes[i];
        const chosen=st.id===p.selected;
        part.group.visible=!local || chosen;
        part.tags.visible=local && chosen;
        part.id.visible=!local;
        if (!part.group.visible) return;
        const filling=st.job?.kind==='fill';
        const filled=filling || st.stage==='curing'||st.stage==='review'||st.stage==='complete';
        const rubble=!filled && st.broken>0;
        const fraction=filled ? (filling ? (st.job?.progress??0)/100 : 1)
          : rubble ? .58*st.broken/meta.reserve : st.solid/meta.reserve;
        const mesh=part.contents;
        mesh.visible=fraction>0;
        if(mesh.visible && (fraction!==part.lastFraction||rubble!==part.lastRubble)){
          mesh.geometry.dispose();
          mesh.geometry=stopeGeometry(meta,fraction,rubble);
          part.lastFraction=fraction; part.lastRubble=rubble;
        }
        mesh.material.color.setHex(filled?palette.fill:rubble?0x997047:palette.ore);
        mesh.material.opacity=local&&!filled&&!rubble?.58:.88;
        part.edge.material.color.setHex(chosen?palette.selected:filled?palette.fill:palette.ore);
        part.edge.material.opacity=chosen?.95:.42;
      });
      const active = p.state.stopes.find(st => st.job?.kind === 'muck' || st.truck.cargo > 0);
      truck.visible = Boolean(active);
      if (active) {
        const meta = mine.stopes.find(item => item.id === active.id)!;
        const crosscut = 34 - meta.z;
        const travel = active.truck.position * (crosscut + meta.x - passX);
        const inCrosscut = travel < crosscut;
        truck.position.set(meta.x - Math.max(0,travel-crosscut),meta.level+7,meta.z+Math.min(crosscut,travel));
        truck.rotation.y = inCrosscut ? Math.PI/2 : 0;
        if (active.truck.cargo === 0) truck.rotation.y += Math.PI;
        truckRock.visible = active.truck.cargo > 0;
      }
      skip.position.y = -369 + 393 * p.state.skip.position;
      skip.material.color.setHex(p.state.skip.cargo > 0 ? 0xf0c16c : 0x82939c);
      controls.update();renderer.render(scene,camera);frame=requestAnimationFrame(draw);
    }frame=requestAnimationFrame(draw);
    return()=>{cancelAnimationFrame(frame);resize.disconnect();controls.dispose();renderer.domElement.removeEventListener('webglcontextlost',loseContext);renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointerup',pick);scene.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Line||o instanceof THREE.Sprite){if('geometry' in o)o.geometry.dispose();const materials=Array.isArray(o.material)?o.material:[o.material];materials.forEach(m=>{const mat=m as THREE.MeshStandardMaterial;if(mat.map)mat.map.dispose();m.dispose();});}});renderer.dispose();renderer.domElement.remove();api.current=null;};
  },[failed]);
  useEffect(()=>{api.current?.focus();},[props.view,props.selected,props.reset]);
  if(failed)return <div className="fallback"><p>当前设备未启用 WebGL，已切换二维采场视图。</p><svg viewBox="0 0 650 430" aria-label="二维矿山剖面"><path d="M60 20V390M60 150H600M60 280H600M60 390H600" stroke="#7a9cab" strokeWidth="9" fill="none"/>{props.state.stopes.map((s,i)=><g key={s.id} onClick={()=>props.onSelect(s.id)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter')props.onSelect(s.id);}} aria-label={`选择 ${s.id}`}><rect x={110+i%3*160} y={i<3?170:300} width="115" height="70" rx="5" fill={s.stage==='complete'?'#5aaf9e':'#9a7447'} stroke={props.selected===s.id?'#9ff4d8':'#65828b'} strokeWidth="3"/><text x={125+i%3*160} y={i<3?200:330} fill="white">{s.id}</text><text x={125+i%3*160} y={i<3?225:355} fill="white">{stageLabels[s.stage]}</text></g>)}</svg></div>;
  return <div className="three-host" ref={host}/>;
}
