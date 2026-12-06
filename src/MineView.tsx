import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mine, stageLabels } from './engine';
import type { State } from './engine';

type Props={state:State;selected:string;onSelect:(id:string)=>void;view:'overview'|'focus';air:boolean;rock:boolean;reset:number};
const palette={ore:0xdba65c,excavated:0x234e60,fill:0x68b7ac,selected:0x9cf8d9};
export default function MineView(props:Props){
  const host=useRef<HTMLDivElement>(null),live=useRef(props);live.current=props;
  const [failed,setFailed]=useState(false);
  const api=useRef<{focus:()=>void}|null>(null);
  useEffect(()=>{
    const el=host.current;if(!el)return;
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}catch{setFailed(true);return;}
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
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
    const oreShape=box(203,263,38,20,-227,-15,0xb57947,.045,ore);oreShape.rotation.x=-.21;
    const stopeMeshes:THREE.Mesh<THREE.BoxGeometry,THREE.MeshStandardMaterial>[]=[];
    const outlines:THREE.LineSegments[]=[];
    mine.stopes.forEach((s)=>{
      const m=box(48,82,32,s.x,s.y,s.z,palette.ore,.83);m.userData.id=s.id;stopeMeshes.push(m);
      const edge=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry),new THREE.LineBasicMaterial({color:0xd4ac6b,transparent:true,opacity:.5}));edge.position.copy(m.position);scene.add(edge);outlines.push(edge);
      box(5,5,Math.abs(34-s.z)+5,s.x,s.level,(34+s.z)/2,0x8eabb6);
      tube([new THREE.Vector3(s.x,s.level,s.z),new THREE.Vector3(s.x,s.y-42,s.z)],3,0x94a4a6);
      for(let k=0;k<3;k++)box(52,2,4,s.x,s.y-28+k*27,s.z+20,0x8c9ba0);
      label(s.id,s.x,s.y+50,s.z+22,'#d7dbcb',.65);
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
    function pick(e:PointerEvent){if(Math.hypot(e.clientX-downX,e.clientY-downY)>5)return;const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);const hit=ray.intersectObjects(stopeMeshes)[0];if(hit)live.current.onSelect(hit.object.userData.id);}
    renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointerup',pick);
    function focus(){const p=live.current;if(p.view==='focus'){const st=mine.stopes.find(x=>x.id===p.selected)!;controls.target.set(st.x,st.y,st.z);camera.position.set(st.x+125,st.y+55,st.z+185);}else{controls.target.set(0,-161,0);camera.position.set(440,130,710);}controls.update();}
    api.current={focus};focus();
    const resize=new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();});resize.observe(el);
    let frame=0,airTime=0,lastSimTime=0;
    function draw(){const p=live.current;geology.visible=p.rock;airGroup.visible=p.air;
      if(p.state.systems.fan)airTime+=Math.max(0,p.state.time-lastSimTime);lastSimTime=p.state.time;
      particles.forEach((m,i)=>m.position.copy(airPath.getPointAt((airTime*.075+i/particles.length)%1)));
      stopeMeshes.forEach((m,i)=>{const st=p.state.stopes[i],chosen=st.id===p.selected;const filled=st.job?.kind==='fill'||['curing','review','complete'].includes(st.stage);m.material.color.setHex(filled?palette.fill:st.solid>0?palette.ore:palette.excavated);m.material.opacity=filled?.85:st.stage==='empty'?.14:st.solid>0?.7:.3+st.broken/600*.4;m.material.emissive.setHex(chosen?0x183f38:0);m.material.emissiveIntensity=chosen?.6:0;const edge=outlines[i].material as THREE.LineBasicMaterial;edge.color.setHex(chosen?palette.selected:filled?palette.fill:palette.ore);edge.opacity=chosen?1:.32;m.scale.y=filled?(st.job?.kind==='fill'?Math.max(.02,st.job.progress/100):1):st.solid>0?1:Math.max(.04,st.broken/600*.5);m.position.y=mine.stopes[i].y-41+41*m.scale.y;});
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
    return()=>{cancelAnimationFrame(frame);resize.disconnect();controls.dispose();renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointerup',pick);scene.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Line||o instanceof THREE.Sprite){if('geometry' in o)o.geometry.dispose();const materials=Array.isArray(o.material)?o.material:[o.material];materials.forEach(m=>{const mat=m as THREE.MeshStandardMaterial;if(mat.map)mat.map.dispose();m.dispose();});}});renderer.dispose();renderer.domElement.remove();api.current=null;};
  },[]);
  useEffect(()=>{api.current?.focus();},[props.view,props.selected,props.reset]);
  if(failed)return <div className="fallback"><p>当前设备未启用 WebGL，已切换二维采场视图。</p><svg viewBox="0 0 650 430" aria-label="二维矿山剖面"><path d="M60 20V390M60 150H600M60 280H600M60 390H600" stroke="#7a9cab" strokeWidth="9" fill="none"/>{props.state.stopes.map((s,i)=><g key={s.id} onClick={()=>props.onSelect(s.id)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter')props.onSelect(s.id);}} aria-label={`选择 ${s.id}`}><rect x={110+i%3*160} y={i<3?170:300} width="115" height="70" rx="5" fill={s.stage==='complete'?'#5aaf9e':'#9a7447'} stroke={props.selected===s.id?'#9ff4d8':'#65828b'} strokeWidth="3"/><text x={125+i%3*160} y={i<3?200:330} fill="white">{s.id}</text><text x={125+i%3*160} y={i<3?225:355} fill="white">{stageLabels[s.stage]}</text></g>)}</svg></div>;
  return <div className="three-host" ref={host}/>;
}
