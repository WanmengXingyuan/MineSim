import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {State,Stope} from './engine';
import {jobBlocked,mine,stageLabels} from './engine';
import {S01_LAYOUT as L} from './s01Layout';
import {createS01Vehicles} from './s01Vehicles';
import {createContents} from './s01Contents';
import {rockShell,stoneTexture} from './s01Rock';
import {addServices} from './s01Services';
import {createProcessEquipment} from './s01Process';
import S01Atlas from './S01Atlas';
import './s01Showcase.css';

type CameraMode='cutaway'|'inside';
type Station='drawpoint'|'bay'|'loading';
type Props={state:State;cameraMode:CameraMode;reset:number;running:boolean;speed:number;rehearsal:boolean};
type Walk='forward'|'back'|'left'|'right'|'turnLeft'|'turnRight';
const directions:Record<string,Walk>={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'turnLeft',KeyD:'right',ArrowRight:'turnRight',KeyQ:'turnLeft',KeyE:'turnRight'};
const clamp=T.MathUtils.clamp;

function displayPose(st:Stope,state:State,dt:number):Stope{
  if(dt<=0||st.job?.kind!=='muck'||jobBlocked(state,st))return st;
  const cfg=mine.simulation;
  const departing=st.truck.cargo>0&&(st.truck.cargo>=cfg.truckCapacity||st.broken===0&&st.loader.cargo===0);
  const movingBucket=st.loader.phase==='return'||(st.truck.position===0&&!departing);
  const loader=movingBucket ? {
    ...st.loader,progress:Math.min(1,st.loader.progress+dt/cfg.loaderSeconds[st.loader.phase]),
  }:st.loader;
  const movingTruck=st.truck.position>0&&st.truck.position<1;
  const truck=movingTruck ? {
    ...st.truck,position:clamp(st.truck.position+(st.truck.cargo>0?dt:-dt)/cfg.truckLeg,0,1),
  }:st.truck;
  return {...st,loader,truck};
}

function groundIsClear(x:number,z:number){
  const cross=Math.abs(x)<L.crosscutWidth/2-.45&&z>2.65&&z<L.transferZ+.5;
  const haul=Math.abs(z-L.transferZ)<L.haulWidth/2-.45&&x>L.passX-3.4&&x<13.8;
  const bay=x>-1.3&&x<9.9&&z>17.1&&z<26.1;
  return cross||haul||bay;
}
function destroyScene(scene:T.Scene,renderer:T.WebGLRenderer){
  const geos=new Set<T.BufferGeometry>(),mats=new Set<T.Material>(),textures=new Set<T.Texture>();
  scene.traverse(obj=>{
    if(obj instanceof T.DirectionalLight||obj instanceof T.PointLight||obj instanceof T.SpotLight)obj.shadow.dispose();
    if(!(obj instanceof T.Mesh||obj instanceof T.Line||obj instanceof T.Sprite))return;
    if(obj instanceof T.InstancedMesh)obj.dispose();
    if(!(obj instanceof T.Sprite))geos.add(obj.geometry);
    const materials=Array.isArray(obj.material)?obj.material:[obj.material];
    for(const item of materials){mats.add(item);for(const value of Object.values(item))if(value instanceof T.Texture)textures.add(value);}
  });
  geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
  renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();
}
export default function S01Showcase(props:Props){
  const [failed,setFailed]=useState(false);
  const [station,setStationLabel]=useState<Station>(props.rehearsal?'loading':'drawpoint');
  const stationRef=useRef(station);
  const mount=useRef<HTMLDivElement>(null),live=useRef(props);live.current=props;
  const drawLabel=useRef<HTMLSpanElement>(null),haulLabel=useRef<HTMLSpanElement>(null);
  const held=useRef(new Set<Walk>());
  const tools=useRef<{reset:()=>void;station:(location:Station)=>void}|null>(null);
  const stope=props.state.stopes.find(st=>st.id==='S-01')!;
  useEffect(()=>{
    const host=mount.current;
    if(!host||failed)return;
    let renderer:T.WebGLRenderer;
    try{renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});}
    catch{setFailed(true);return;}
    const canvas=renderer.domElement;
    canvas.tabIndex=0;canvas.setAttribute('aria-label','S-01 地下作业空间，剖视可旋转缩放，井下可使用方向键行走并拖动观察');
    host.appendChild(canvas);renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
    renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.21;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
    const scene=new T.Scene();
    const camera=new T.PerspectiveCamera(35,1,.08,420);
    const orbit=new OrbitControls(camera,canvas);
    orbit.enableDamping=true;orbit.dampingFactor=.15;orbit.enablePan=false;orbit.minDistance=32;orbit.maxDistance=146;
    orbit.minPolarAngle=.25;orbit.maxPolarAngle=Math.PI*.53;
    const ambient=new T.HemisphereLight(0xe1edfa,0x555d61,1.8);scene.add(ambient);
    const sun=new T.DirectionalLight(0xf1efe4,2.86);sun.position.set(26,54,39);sun.target.position.set(-8,6,11);
    scene.add(sun,sun.target);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
    const sh=sun.shadow.camera;sh.left=-42;sh.right=42;sh.top=36;sh.bottom=-36;sh.near=.5;sh.far=135;
    sun.shadow.bias=-.0008;sun.shadow.normalBias=.13;
    const rim=new T.DirectionalLight(0x95c7de,2.15);rim.position.set(-20,18,-22);scene.add(rim);
    // A roof fixture at the loading bay rakes across the bucket lip and the outer bed rail.
    const bayLamp=new T.Group();
    bayLamp.position.set(1.3,5.66,20.0);
    scene.add(bayLamp);
    const housing=new T.Mesh(new T.BoxGeometry(.94,.14,.24),new T.MeshStandardMaterial({color:0x343d3e,roughness:.76}));
    const lens=new T.Mesh(new T.BoxGeometry(.78,.055,.20),new T.MeshStandardMaterial({color:0xe7d9bb,emissive:0xffdfae,emissiveIntensity:1.2}));
    lens.position.y=-.10;
    const hanger=new T.Mesh(new T.CylinderGeometry(.036,.036,.78,8),housing.material);
    hanger.position.y=.41;
    bayLamp.add(housing,lens,hanger);
    const taskLight=new T.SpotLight(0xffdfb4,68,18,Math.PI*.31,.68,2);
    taskLight.position.y=-.18;
    taskLight.target.position.set(-3.1,-3.3,4.4);
    taskLight.castShadow=true;
    taskLight.shadow.mapSize.set(768,768);
    taskLight.shadow.camera.near=.4;
    taskLight.shadow.normalBias=.018;
    taskLight.shadow.bias=-.0003;
    bayLamp.add(taskLight,taskLight.target);
    const map=stoneTexture(),common=new T.Group();scene.add(common);addServices(common,map);
    const fleet=createS01Vehicles();common.add(fleet.group);
    const process=createProcessEquipment();common.add(process.group);
    const assemblies=new Map<CameraMode,{group:T.Group;contents:ReturnType<typeof createContents>}>();
    function assembly(mode:CameraMode){
      let part=assemblies.get(mode);
      if(!part){
        const group=new T.Group(),cut=mode==='cutaway';
        group.add(rockShell(cut,map));
        const contents=createContents(map,cut);group.add(contents.group);scene.add(group);
        part={group,contents};assemblies.set(mode,part);
      }
      return part;
    }
    const backplate=new T.Mesh(new T.PlaneGeometry(350,350),new T.MeshStandardMaterial({color:0x28343a,roughness:.98}));
    backplate.position.y=-3.55;backplate.rotation.x=-Math.PI/2;backplate.receiveShadow=true;scene.add(backplate);
    let mode:CameraMode|null=null,yaw=0,pitch=0,drag:number|null=null,mx=0,my=0;
    const eye=new T.Vector3();
    function setStation(location:Station){
      stationRef.current=location;
      setStationLabel(location);
      camera.fov=location==='loading'?(camera.aspect<1.55?66:47):71;
      camera.updateProjectionMatrix();
      if (location==='loading'){
        // Elevated side view in the flared bay, looking across the rear sill.
        eye.set(4.35,3.26,17.30);
        yaw=Math.atan2(-.95-eye.x,eye.z-L.transferZ);
        pitch=Math.atan2(2.24-eye.y,Math.hypot(eye.x+.95,L.transferZ-eye.z));
      } else if(location==='bay'){
        eye.set(8.45,1.77,17.75);yaw=Math.atan2(-8.45,17.75-23.35);pitch=.07;
      } else {
        eye.set(1.65,1.76,16.1);yaw=Math.atan2(-1.65,15);pitch=.075;
      }
      held.current.clear();
    }
    function resetCamera(){
      if(live.current.cameraMode==='inside'){setStation(stationRef.current);return;}
      orbit.target.set(-8.5,12,10);
      const ar=camera.aspect;
      const distance=ar<1.32?Math.max(1,1.32/ar):1;
      camera.position.copy(orbit.target).add(new T.Vector3(86,22,22).multiplyScalar(distance));
      orbit.update();
    }
    tools.current={reset:resetCamera,station:setStation};
    function setMode(next:CameraMode){
      const indoor=next==='inside';
      assemblies.forEach(a=>{a.group.visible=false;});
      assembly(next).group.visible=true;orbit.enabled=!indoor;
      camera.fov=indoor?71:35;camera.near=indoor?.06:.32;camera.updateProjectionMatrix();
      scene.background=new T.Color(indoor?0x20292d:0x28343a);
      scene.fog=indoor?new T.FogExp2(0x272a2c,.015):new T.Fog(0x28343a,96,185);
      ambient.intensity=indoor?1.11:1.8;sun.visible=rim.visible=backplate.visible=!indoor;
      bayLamp.visible=indoor;
      canvas.style.cursor=indoor?'crosshair':'grab';
      mode=next;held.current.clear();resetCamera();
    }
    const resize=new ResizeObserver(()=>{
      const w=host.clientWidth,h=host.clientHeight;if(w<1||h<1)return;
      renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
      if(mode==='cutaway')resetCamera();
    });
    resize.observe(host);
    function down(e:PointerEvent){
      canvas.focus({preventScroll:true});
      if(mode!=='inside'||e.button!==0)return;
      drag=e.pointerId;mx=e.clientX;my=e.clientY;canvas.setPointerCapture(e.pointerId);
    }
    function move(e:PointerEvent){
      if(mode!=='inside'||drag!==e.pointerId)return;
      yaw+=(e.clientX-mx)*.005;pitch=clamp(pitch-(e.clientY-my)*.004,-1.07,1.1);mx=e.clientX;my=e.clientY;
    }
    function up(e:PointerEvent){if(e.pointerId===drag)drag=null;}
    function zoom(e:WheelEvent){
      if(mode!=='inside'||stationRef.current!=='loading')return;
      e.preventDefault();
      camera.fov=clamp(camera.fov*Math.exp(clamp(e.deltaY,-180,180)*.001),34,75);
      camera.updateProjectionMatrix();
    }
    function keydown(e:KeyboardEvent){
      const direction=directions[e.code];
      if(mode==='inside'&&direction){e.preventDefault();held.current.add(direction);}
    }
    function keyup(e:KeyboardEvent){if(directions[e.code])held.current.delete(directions[e.code]);}
    const blur=()=>{drag=null;held.current.clear();};
    const lost=()=>setFailed(true);
    canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);
    canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
    canvas.addEventListener('wheel',zoom,{passive:false});
    canvas.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);
    canvas.addEventListener('blur',blur);window.addEventListener('blur',blur);canvas.addEventListener('webglcontextlost',lost);
    function moveEye(dt:number){
      const keys=held.current;
      const forward=Number(keys.has('forward'))-Number(keys.has('back'));
      const right=Number(keys.has('right'))-Number(keys.has('left'));
      yaw+=dt*1.44*(Number(keys.has('turnRight'))-Number(keys.has('turnLeft')));
      const speed=stationRef.current==='loading'?0:dt*4.5/Math.max(1,Math.hypot(forward,right));
      const nextX=eye.x+speed*(forward*Math.sin(yaw)+right*Math.cos(yaw));
      const nextZ=eye.z+speed*(-forward*Math.cos(yaw)+right*Math.sin(yaw));
      if(groundIsClear(nextX,eye.z))eye.x=nextX;
      if(groundIsClear(eye.x,nextZ))eye.z=nextZ;
      camera.position.copy(eye);camera.rotation.order='YXZ';camera.rotation.set(pitch,-yaw,0);
    }
    let frame=0,last=0,snapshotAt=0,previousState:State|undefined,previousSpeed=0,previousRunning=false;
    const markerPosition=new T.Vector3();
    function placeLabel(el:HTMLSpanElement|null,x:number,y:number,z:number){
      if(!el)return;
      markerPosition.set(x,y,z).project(camera);
      const w=canvas.clientWidth,h=canvas.clientHeight;
      const sx=(1+markerPosition.x)*w/2,sy=(1-markerPosition.y)*h/2;
      el.style.visibility=markerPosition.z<1&&sx>40&&sx<w-40&&sy>45&&sy<h-35?'visible':'hidden';
      el.style.left=sx.toFixed(1)+'px';el.style.top=sy.toFixed(1)+'px';
      return sx;
    }
    function render(now:number){
      const p=live.current;
      if(p.cameraMode!==mode)setMode(p.cameraMode);
      const st=p.state.stopes.find(s=>s.id==='S-01')!;
      if(previousState!==p.state||previousSpeed!==p.speed||previousRunning!==p.running){
        snapshotAt=now;previousState=p.state;previousRunning=p.running;previousSpeed=p.speed;
      }
      const poseTime=p.running?clamp((now-snapshotAt)/1000,0,.25)*p.speed:0;
      // Interpolate only the continuous pose within the authoritative phase. Cargo,
      // phase transitions, stops, and snapshots remain owned by the simulation engine.
      assembly(p.cameraMode).contents.update(st);fleet.update(displayPose(st,p.state,poseTime));process.update(st,p.state);
      if(mode==='inside')moveEye(Math.min(.06,Math.max(0,(now-last)/1000)));
      else orbit.update();
      last=now;renderer.render(scene,camera);
      if(mode==='cutaway'){
        const a=placeLabel(drawLabel.current,0,.8,L.drawZ+1.5);
        const b=placeLabel(haulLabel.current,L.passX+L.grateOffsetX,.1,L.transferZ);
        if(a!==undefined&&b!==undefined&&Math.abs(a-b)<92&&haulLabel.current)haulLabel.current.style.visibility='hidden';
      }
      frame=requestAnimationFrame(render);
    }
    frame=requestAnimationFrame(render);
    return()=>{
      cancelAnimationFrame(frame);resize.disconnect();orbit.dispose();tools.current=null;held.current.clear();
      canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',up);
      canvas.removeEventListener('wheel',zoom);
      canvas.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);
      canvas.removeEventListener('blur',blur);window.removeEventListener('blur',blur);canvas.removeEventListener('webglcontextlost',lost);
      destroyScene(scene,renderer);
    };
  },[failed]);
  useEffect(()=>{tools.current?.reset();},[props.reset]);
  if(failed)return <div className="s01-error"><p role="status">三维绘图不可用，已切换到同一采场的工程图。</p><S01Atlas state={props.state}/></div>;
  return <div className="s01-showcase">
    <div className="s01-canvas" ref={mount}/>
    {props.cameraMode==='cutaway'&&<><span className="s01-map-label" ref={drawLabel}>出矿点</span><span className="s01-map-label" ref={haulLabel}>溜井受矿口</span></>}
    <div className="s01-caption"><strong>S-01 <span>−240 m</span></strong><small>{stageLabels[stope.stage]} · {props.running?'模拟运行中':'模拟已暂停'}</small></div>
    {props.cameraMode==='inside'?<div className="s01-inside-controls">
      <div className="s01-stations" role="group" aria-label="巷内观察位置">{(['drawpoint','bay','loading'] as const).map(id=>
        <button type="button" key={id} aria-pressed={station===id} onClick={()=>tools.current?.station(id)}>
          {{drawpoint:'出矿点',bay:'装车湾',loading:'装载近景'}[id]}</button>)}</div>
      <span>{station==='loading'?'拖动环视 · 滚轮变焦':'拖动环视 · WASD 行走 · ← → 转身'}</span>
      {station!=='loading'&&<div className="s01-walk">{([['left','左移'],['forward','前进'],['back','后退'],['right','右移']] as const).map(([dir,label])=>
        <button key={dir} type="button" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);held.current.add(dir);}} onPointerUp={()=>held.current.delete(dir)} onPointerCancel={()=>held.current.delete(dir)} onLostPointerCapture={()=>held.current.delete(dir)} aria-label={label}>{label}</button>)}</div>}
    </div>:<div className="s01-hint">拖动旋转 · 滚轮缩放</div>}
  </div>;
}
