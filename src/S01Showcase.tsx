import { stopeStatus } from './stopeStatus';
import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {State,Stope} from './engine';
import {breakerSeconds,faceAccessClosed,productionProgress,jobBlocked,lastTruckReturning,mine,previewTruckDischarge,raisePhase} from './engine';
import {S01_LAYOUT as L,TIP} from './s01Layout';
import {createS01Vehicles} from './s01Vehicles';
import {createContents} from './s01Contents';
import {rockShell,stoneTexture,sectionAt} from './s01Rock';
import {addServices} from './s01Services';
import {createProcessEquipment,workCaption,workFocus,workShot,longitudinalShot,type WorkShot} from './s01Process';
import {headingSurfaceZ,type Exposure} from './productionBody';
import {stopeGeology} from './geology';
import {collarX} from './raiseInStope';
import {createRockBreaker} from './s01Breaker';
import S01Atlas from './S01Atlas';
import {batchGalleryFixtures,frameBudget,manageGalleryLights} from './s01RenderBudget';
import {bulkheadFront} from './backfillBulkhead';
import {backfillHandoff} from './backfillHandoff';
import './s01Showcase.css';

type CameraMode='cutaway'|'inside';
type Station='workface'|'panels'|'drawpoint'|'bay'|'loading'|'pass'|'breaker';
type Props={selected?:string;workRequest?:number;state:State;cameraMode:CameraMode;reset:number;running:boolean;speed:number;rehearsal:boolean;passRequest:number;breakerRequest?:number;economy:boolean};
type Walk='forward'|'back'|'left'|'right'|'turnLeft'|'turnRight';
const directions:Record<string,Walk>={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'turnLeft',KeyD:'right',ArrowRight:'turnRight',KeyQ:'turnLeft',KeyE:'turnRight'};
const clamp=T.MathUtils.clamp;
const fixedStation=(station:Station)=>station==='workface'||station==='panels'||station==='loading'||station==='pass'||station==='breaker';
function stationFov(location:Station,aspect:number){
  if(location==='loading')return aspect<1.55?66:47;
  if(location==='pass')return aspect<1?85:78;
  if(location==='breaker')return aspect<.72?66:56;
  return 71;
}

function displayPose(st:Stope,state:State,dt:number):Stope{
  if(dt<=0||jobBlocked(state,st))return st;
  const cfg=mine.simulation;
  if(lastTruckReturning(st))return {...st,truck:{...st.truck,position:Math.max(0,st.truck.position-dt/cfg.truckLeg)}};
  if(st.job?.kind!=='muck')return st;
  const departing=st.truck.cargo>0&&(st.truck.cargo>=cfg.truckCapacity||st.broken===0&&st.loader.cargo===0);
  const movingBucket=st.loader.phase==='return'||(st.truck.position===0&&!departing);
  const loader=movingBucket ? {
    ...st.loader,progress:Math.min(1,st.loader.progress+dt/cfg.loaderSeconds[st.loader.phase]),
  }:st.loader;
  const movingTruck=!st.unload&&(st.truck.position>0&&st.truck.position<1 ||
    st.truck.position===0&&departing&&(st.loader.phase!=='return'||st.loader.progress>=.5) ||
    st.truck.position===1&&st.truck.cargo===0);
  const truck=movingTruck ? {
    ...st.truck,position:clamp(st.truck.position+(st.truck.cargo>0?dt:-dt)/cfg.truckLeg,0,1),
  }:st.truck;
  return previewTruckDischarge({...st,loader,truck},dt);
}

export function nearestWalkZ(x:number,opening:number,seed:number,backfilling=false){
  const face=opening>=1?2.65:headingSurfaceZ(opening,x,1.76,seed)+.48;
  return backfilling?Math.max(face,bulkheadFront+.48):face;
}
export function groundIsClear(x:number,z:number,opening:number,seed:number,backfilling=false){
  const cross=Math.abs(x)<L.crosscutWidth/2-.45&&z>=nearestWalkZ(x,opening,seed,backfilling)&&z<L.transferZ+.5;
  const haul=Math.abs(z-L.transferZ)<L.haulWidth/2-.45&&x>TIP.haulWest+.65&&x<13.8;
  const bay=x>-1.3&&x<9.9&&z>17.1&&z<26.1;
  const passApproach=Math.abs(x-TIP.x)<2.8 && z>=L.transferZ && z<TIP.edgeZ-1.5;
  return cross||haul||bay||passApproach;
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
  const selected=props.selected??'S-01',profile=stopeGeology(selected);
  const stope=props.state.stopes.find(st=>st.id===selected)!;
  const [station,setStationLabel]=useState<Station>(props.workRequest?'workface':props.breakerRequest?'breaker':props.passRequest>0?'pass':props.rehearsal&&stope.stage==='ready'?'loading':'workface');
  const fixedView=fixedStation(station);
  const stationRef=useRef(station);
  const mount=useRef<HTMLDivElement>(null),live=useRef(props);live.current=props;
  const sectionLabel=useRef<HTMLSpanElement>(null);
  const upperLabel=useRef<HTMLSpanElement>(null);
  const drawLabel=useRef<HTMLSpanElement>(null),haulLabel=useRef<HTMLSpanElement>(null);
  const held=useRef(new Set<Walk>());
  const tools=useRef<{reset:()=>void;station:(location:Station)=>void;wake:()=>void}|null>(null);
  const shot=workShot(stope);
  const closed=faceAccessClosed(props.state,stope);
  useEffect(()=>{
    const host=mount.current;
    if(!host||failed)return;
    let renderer:T.WebGLRenderer;
    try{renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});}
    catch{setFailed(true);return;}
    const canvas=renderer.domElement;
    canvas.tabIndex=0;canvas.setAttribute('aria-label',selected+' 地下作业空间，剖视可旋转缩放，井下可使用方向键行走并拖动观察');
    host.appendChild(canvas);
    const resolution=frameBudget(renderer);
    renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.21;
    renderer.localClippingEnabled=true;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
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
    const map=stoneTexture(),common=new T.Group();scene.add(common);addServices(common,map,selected,profile.level);
    batchGalleryFixtures(common);
    const updateLights=manageGalleryLights(common);
    const fleet=createS01Vehicles();common.add(fleet.group);
    const breaker=createRockBreaker();common.add(breaker.group);
    const process=createProcessEquipment(profile,map);scene.add(process.group);
    const assemblies=new Map<Exposure,{group:T.Group;contents:ReturnType<typeof createContents>}>();
    function assembly(exposure:Exposure){
      let part=assemblies.get(exposure);
      if(!part){
        const group=new T.Group(),cut=exposure==='longitudinal'?'longitudinal':exposure==='transverse';
        const shell=rockShell(cut,map,profile.wallColor),contents=createContents(map,exposure,profile);
        shell.traverse(m=>{if(m instanceof T.Mesh&&!Array.isArray(m.material))contents.bindRaise(m.material);});
        group.add(shell,contents.group);scene.add(group);
        part={group,contents};assemblies.set(exposure,part);
      }
      return part;
    }
    const backplate=new T.Mesh(new T.PlaneGeometry(350,350),new T.MeshStandardMaterial({color:0x28343a,roughness:.98}));
    backplate.position.y=-14;backplate.rotation.x=-Math.PI/2;backplate.receiveShadow=true;scene.add(backplate);
    let mode:CameraMode|null=null,yaw=0,pitch=0,drag:number|null=null,mx=0,my=0;
    const eye=new T.Vector3();
    let lastFocus:WorkShot|null=null;
    const lastEye=new T.Vector3();
    let exposure:Exposure|null=null;
    function focusWork(st:Stope,shot:WorkShot,reset=false){
      const focus=workFocus(st,shot);
      if(reset||shot!==lastFocus){
        const [x,y,z]=focus.eye,[ax,ay,az]=focus.at;
        eye.set(x,y,z);yaw=Math.atan2(ax-x,z-az);pitch=Math.atan2(ay-y,Math.hypot(ax-x,az-z));
        camera.fov=camera.aspect<.85?Math.min(80,focus.fov/camera.aspect):focus.fov;
        camera.zoom=1;camera.updateProjectionMatrix();
      }else if(shot==='heading'){
        eye.x+=focus.eye[0]-lastEye.x;eye.y+=focus.eye[1]-lastEye.y;eye.z+=focus.eye[2]-lastEye.z;
      }
      lastFocus=shot;lastEye.set(focus.eye[0],focus.eye[1],focus.eye[2]);
    }
    let frame=0,last=0,tracked=false,inView=true,disposed=false,continuous=false;
    let shadowDirty=true,lastShadow=-Infinity,economy=false;
    function wake(){
      if(frame===0 && inView && !disposed && !document.hidden)frame=requestAnimationFrame(render);
    }
    function setStation(location:Station){
      stationRef.current=location;
      setStationLabel(location);
      camera.fov=stationFov(location,camera.aspect);camera.zoom=1;
      camera.updateProjectionMatrix();
      lastFocus=null;
      if(location==='workface'||location==='panels'){
        const st=live.current.state.stopes.find(s=>s.id===selected)!;
        focusWork(st,location==='panels'?'recovery':workShot(st),true);
      }else if (location==='loading'){
        // Elevated side view in the flared bay, looking across the rear sill.
        eye.set(4.35,3.26,17.30);
        yaw=Math.atan2(-.95-eye.x,eye.z-L.transferZ);
        pitch=Math.atan2(2.24-eye.y,Math.hypot(eye.x+.95,L.transferZ-eye.z));
      } else if(location==='pass'){
        // East wall observation recess overlooks the road edge, open lip and recessed grizzly.
        eye.set(TIP.x+6.5,4.6,TIP.edgeZ+2.99);
        const targetZ=TIP.edgeZ-.71;
        yaw=Math.atan2(TIP.x-eye.x,eye.z-targetZ);
        pitch=Math.atan2(.90-eye.y,Math.hypot(TIP.x-eye.x,targetZ-eye.z));
      } else if(location==='breaker'){
        // A second, tighter sightline from the same excavated observation recess.
        // The full slew arc and the nearer edge of the screen stay visible.
        eye.set(TIP.x+6.72,4.45,TIP.edgeZ+4.35);
        const targetX=TIP.x-.55,targetZ=TIP.edgeZ+1.68;
        yaw=Math.atan2(targetX-eye.x,eye.z-targetZ);
        pitch=Math.atan2(.62-eye.y,Math.hypot(targetX-eye.x,targetZ-eye.z));
      } else if(location==='bay'){
        eye.set(8.45,1.77,17.75);yaw=Math.atan2(-8.45,17.75-23.35);pitch=.07;
      } else {
        const st=live.current.state.stopes.find(s=>s.id===selected)!;
        const opening=productionProgress(st).headingOpening;
        eye.set(1.65,1.76,Math.max(16.1,nearestWalkZ(1.65,opening,profile.seed%73)+2));
        yaw=Math.atan2(-1.65,15);pitch=.075;
      }
      held.current.clear();wake();
    }
    function resetCamera(){
      if(live.current.cameraMode==='inside'){setStation(stationRef.current);return;}
      orbit.target.set(-8.5,12,10);
      const ar=camera.aspect;
      const distance=ar<1.32?Math.max(1,1.32/ar):1;
      camera.position.copy(orbit.target).add(new T.Vector3(86,22,22).multiplyScalar(distance));
      orbit.update();wake();
    }
    tools.current={reset:resetCamera,station:setStation,wake};
    function setMode(next:CameraMode){
      const indoor=next==='inside';
      orbit.enabled=!indoor;
      camera.fov=indoor?71:35;camera.zoom=1;camera.near=indoor?.06:.32;camera.updateProjectionMatrix();
      scene.background=new T.Color(indoor?0x20292d:0x28343a);
      scene.fog=indoor?new T.FogExp2(0x272a2c,.015):new T.Fog(0x28343a,96,185);
      ambient.intensity=indoor?1.11:1.8;sun.visible=rim.visible=backplate.visible=!indoor;
      bayLamp.visible=indoor;
      canvas.style.cursor=indoor?'crosshair':'grab';
      mode=next;shadowDirty=true;held.current.clear();resetCamera();
    }
    const resize=new ResizeObserver(()=>{
      const w=host.clientWidth,h=host.clientHeight;if(w<1||h<1)return;
      resolution.resize(w,h);camera.aspect=w/h;
      if(mode==='inside'){
        const station=stationRef.current;
        if(station==='workface'||station==='panels')setStation(station);
        else camera.fov=stationFov(station,camera.aspect);
      }
      camera.updateProjectionMatrix();wake();
      if(mode==='cutaway')resetCamera();
    });
    resize.observe(host);
    function visibility(){
      if(!inView || document.hidden){
        cancelAnimationFrame(frame);frame=0;continuous=false;last=0;resolution.restart();
        held.current.clear();
      } else wake();
    }
    const intersection=new IntersectionObserver(entries=>{
      inView=entries.some(e=>e.isIntersecting);visibility();
    });
    intersection.observe(host);
    document.addEventListener('visibilitychange',visibility);
    orbit.addEventListener('change',wake);
    orbit.addEventListener('start',wake);
    function down(e:PointerEvent){
      canvas.focus({preventScroll:true});
      if(mode!=='inside'||e.button!==0)return;
      drag=e.pointerId;mx=e.clientX;my=e.clientY;canvas.setPointerCapture(e.pointerId);
    }
    function move(e:PointerEvent){
      if(mode!=='inside'||drag!==e.pointerId)return;
      yaw+=(e.clientX-mx)*.005;pitch=clamp(pitch-(e.clientY-my)*.004,-1.07,1.1);mx=e.clientX;my=e.clientY;wake();
    }
    function up(e:PointerEvent){if(e.pointerId===drag)drag=null;}
    function zoom(e:WheelEvent){
      if(mode!=='inside'||!fixedStation(stationRef.current))return;
      e.preventDefault();
      const effective=clamp(camera.getEffectiveFOV()*Math.exp(clamp(e.deltaY,-180,180)*.001),34,75);
      camera.zoom=Math.tan(T.MathUtils.degToRad(camera.fov/2))/Math.tan(T.MathUtils.degToRad(effective/2));
      camera.updateProjectionMatrix();wake();
    }
    function keydown(e:KeyboardEvent){
      const direction=directions[e.code];
      if(mode==='inside'&&direction){e.preventDefault();held.current.add(direction);wake();}
    }
    function keyup(e:KeyboardEvent){if(directions[e.code])held.current.delete(directions[e.code]);}
    const blur=()=>{drag=null;held.current.clear();};
    const lost=()=>setFailed(true);
    canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);
    canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
    canvas.addEventListener('wheel',zoom,{passive:false});
    canvas.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);
    canvas.addEventListener('blur',blur);window.addEventListener('blur',blur);canvas.addEventListener('webglcontextlost',lost);
    function moveEye(dt:number,opening:number,backfilling:boolean){
      const keys=held.current;
      const forward=Number(keys.has('forward'))-Number(keys.has('back'));
      const right=Number(keys.has('right'))-Number(keys.has('left'));
      yaw+=dt*1.44*(Number(keys.has('turnRight'))-Number(keys.has('turnLeft')));
      const fixed=fixedStation(stationRef.current);
      const speed=fixed?0:dt*4.5/Math.max(1,Math.hypot(forward,right));
      const nextX=eye.x+speed*(forward*Math.sin(yaw)+right*Math.cos(yaw));
      const nextZ=eye.z+speed*(-forward*Math.cos(yaw)+right*Math.sin(yaw));
      if(!fixed){
        const seed=profile.seed%73;
        if(groundIsClear(nextX,eye.z,opening,seed,backfilling))eye.x=nextX;
        if(groundIsClear(eye.x,nextZ,opening,seed,backfilling))eye.z=nextZ;
        if(Math.abs(eye.x)<L.crosscutWidth/2-.45&&eye.z<L.transferZ)
          eye.z=Math.max(eye.z,nearestWalkZ(eye.x,opening,seed,backfilling));
      }
      camera.position.copy(eye);camera.rotation.order='YXZ';camera.rotation.set(pitch,-yaw,0);
    }
    let snapshotAt=0,previousState:State|undefined,previousSpeed=0,previousRunning=false;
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
      frame=0;
      if(disposed||!inView||document.hidden)return;
      const p=live.current,modeChanged=p.cameraMode!==mode;
      if(modeChanged)setMode(p.cameraMode);
      if(economy!==p.economy){
        economy=p.economy;resolution.setEconomy(economy);
        renderer.shadowMap.enabled=sun.castShadow=taskLight.castShadow=!economy;
        shadowDirty=true;
      }
      const st=p.state.stopes.find(s=>s.id===selected)!;
      const closed=faceAccessClosed(p.state,st);
      if(mode==='inside'&&closed&&(stationRef.current==='drawpoint'||stationRef.current==='bay'))setStation('workface');
      const station=stationRef.current,shot=station==='panels'?'recovery':workShot(st);
      const workView=mode==='inside'&&(station==='workface'||station==='panels');
      const nextExposure:Exposure=mode==='cutaway'?'transverse':workView&&longitudinalShot(shot)?'longitudinal':'interior';
      const exposureChanged=exposure!==nextExposure;
      if(exposureChanged||modeChanged){
        exposure=nextExposure;assemblies.forEach(a=>a.group.visible=false);assembly(nextExposure).group.visible=true;
        const interior=nextExposure==='interior';
        common.visible=nextExposure!=='longitudinal';bayLamp.visible=interior;
        ambient.intensity=interior?1.21:1.75;sun.visible=rim.visible=backplate.visible=!interior;
        scene.background=new T.Color(interior?0x20292d:0x233038);
        scene.fog=interior?new T.FogExp2(0x272a2c,.014):new T.Fog(0x233038,90,185);
        shadowDirty=true;
      }
      const newSnapshot=previousState!==p.state;
      if(newSnapshot||previousSpeed!==p.speed||previousRunning!==p.running){
        snapshotAt=now;previousState=p.state;previousRunning=p.running;previousSpeed=p.speed;
      }
      const movingFleet=p.running&&(st.job?.kind==='muck'||lastTruckReturning(st))&&!jobBlocked(p.state,st);
      const grizzly=p.state.grizzly,phase=grizzly.phase;
      const cycleSeconds=phase==='positioning'||phase==='breaking'||phase==='retracting'?breakerSeconds[phase]:0;
      const movingBreaker=Boolean(cycleSeconds&&p.running&&p.state.systems.fan&&p.state.water<mine.simulation.waterLimit);
      const poseTime=clamp((now-snapshotAt)*p.speed/1000,0,.25);
      const job=st.job?.kind,workRunning=p.running&&!jobBlocked(p.state,st);
      const duration=job==='prepare'?mine.simulation.prepareDuration:job==='startRaise'?mine.simulation.raiseDuration:job==='cut'?mine.simulation.cutDuration:
        job==='drill'?mine.simulation.drillDuration:job==='fill'?mine.simulation.fillDuration:0;
      const animateWork=workRunning&&(duration>0||st.stage==='ventilating');
      const drawing=animateWork&&duration>0&&st.job
        ?{...st,job:{...st.job,progress:Math.min(100,st.job.progress+poseTime*100/duration)}}:st;
      const smoothFill=job==='fill'&&backfillHandoff(drawing).phase===backfillHandoff(st).phase;
      const smoothRaise=job==='startRaise'&&raisePhase(drawing)===raisePhase(st);
      const materialState=smoothFill||smoothRaise?drawing:st;
      if(workView)focusWork(st,shot);
      if(newSnapshot||modeChanged||exposureChanged||animateWork){
        assembly(nextExposure).contents.update(materialState);
        process.update(materialState,p.state,p.state.time+(animateWork?poseTime:0),nextExposure==='longitudinal',drawing);
        shadowDirty=true;
      }
      if(newSnapshot||modeChanged||movingFleet||movingBreaker||tracked!==movingFleet){
        const pose=movingFleet?displayPose(st,p.state,poseTime):st;
        if(newSnapshot||modeChanged||movingFleet||tracked!==movingFleet)fleet.update(pose);
        breaker.update(pose,grizzly,movingBreaker?Math.min(1,grizzly.progress+poseTime/cycleSeconds):grizzly.progress);
      }
      tracked=movingFleet;
      const dt=continuous?Math.min(.06,Math.max(0,(now-last)/1000)):0;
      if(mode==='inside')moveEye(dt,productionProgress(st).headingOpening,backfillHandoff(st).phase!=='empty');
      const orbitMoved=mode==='cutaway'&&orbit.update();
      updateLights(camera,mode==='inside',economy);
      if(continuous)resolution.sample(now);else resolution.restart();
      const shadowDue=(shadowDirty||movingFleet||movingBreaker)&&(now-lastShadow>=110 || !(movingFleet||movingBreaker||animateWork) || modeChanged);
      if(shadowDue&&!economy){renderer.shadowMap.needsUpdate=true;lastShadow=now;shadowDirty=false;}
      last=now;renderer.render(scene,camera);
      const openSection=nextExposure==='longitudinal'&&shot!=='rig'&&shot!=='slotRig';
      if(upperLabel.current){
        if(openSection)placeLabel(upperLabel.current,9.1,L.upperY+.35,L.upperOreZ+.17);
        else upperLabel.current.style.visibility='hidden';
      }
      if(sectionLabel.current){
        if(openSection){
          const status=productionProgress(materialState);
          const y=shot==='paste'?Math.max(.2,30.35*status.fill):shot==='raise'?
            T.MathUtils.lerp(2.67,L.upperY,status.pilot<1?1-status.pilot:status.starter):14.4;
          const section=sectionAt(y);
          const x=shot==='raise'?collarX(profile.widthFactor):shot==='paste'?2.15:shot==='slot'?-section.rx*.79:section.rx*[-.43,.14,.70][status.panel-1];
          const name=shot==='paste'?(status.fill>0?'充填面 '+Math.round(status.fill*100)+'%':'采空区'):
            shot==='raise'?(status.starter===1?'上分段贯通口':status.pilot===1?'回扩刀盘':status.pilot>0?'导孔孔底':'上分段井口'):
            shot==='slot'?(status.slotOpening?'已形成切割空间':'待形成切割空间'):
            '第 '+status.panel+' 回采分区'+(status.released>=status.panel?' · 采空':' · 原位');
          if(sectionLabel.current.textContent!==name)sectionLabel.current.textContent=name;
          placeLabel(sectionLabel.current,x,y,section.z+.26);
        }else sectionLabel.current.style.visibility='hidden';
      }
      if(mode==='cutaway'){
        const a=placeLabel(drawLabel.current,0,.8,L.drawZ+1.5);
        const b=placeLabel(haulLabel.current,TIP.x,TIP.grizzlyY,(TIP.edgeZ+TIP.farZ)/2);
        if(a!==undefined&&b!==undefined&&Math.abs(a-b)<92&&haulLabel.current)haulLabel.current.style.visibility='hidden';
      }
      continuous=Boolean(movingFleet||movingBreaker||animateWork||held.current.size||orbitMoved);
      if(continuous)wake();
    }
    wake();
    return()=>{
      disposed=true;intersection.disconnect();
      document.removeEventListener('visibilitychange',visibility);
      orbit.removeEventListener('change',wake);orbit.removeEventListener('start',wake);
      cancelAnimationFrame(frame);resize.disconnect();orbit.dispose();tools.current=null;held.current.clear();
      canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);
      canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',up);
      canvas.removeEventListener('wheel',zoom);
      canvas.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);
      canvas.removeEventListener('blur',blur);window.removeEventListener('blur',blur);canvas.removeEventListener('webglcontextlost',lost);
      destroyScene(scene,renderer);
    };
  },[failed,selected]);
  useEffect(()=>{tools.current?.reset();},[props.reset]);
  useEffect(()=>{if(props.passRequest) tools.current?.station(props.passRequest>0?'pass':'loading');},[props.passRequest]);
  useEffect(()=>{if(props.breakerRequest) tools.current?.station('breaker');},[props.breakerRequest]);
  useEffect(()=>{if(props.workRequest)tools.current?.station('workface');},[props.workRequest]);
  useEffect(()=>{tools.current?.wake();},[props.state,props.cameraMode,props.speed,props.running,props.economy]);
  if(failed)return <div className="s01-error"><p role="status">三维绘图不可用，已切换到同一采场的工程图。</p><S01Atlas state={props.state} selected={selected}/></div>;
  return <div className="s01-showcase">
    <div className="s01-canvas" ref={mount}/>
    <span className="s01-map-label s01-work-label" ref={sectionLabel}/>
    <span className="s01-map-label s01-upper-label" ref={upperLabel}>上分段凿岩巷 · {profile.upperLevel} m</span>
    {props.cameraMode==='cutaway'&&<><span className="s01-map-label" ref={drawLabel}>出矿点</span><span className="s01-map-label" ref={haulLabel}>溜井受矿口</span></>}
    <div className="s01-caption"><strong>{selected} <span>{profile.level} m · {profile.veinName}{profile.sector}</span></strong><small>{station==='panels'?'沿走向纵剖':props.cameraMode==='inside'&&station==='workface'?workCaption(stope,shot):stopeStatus(props.state,stope)} · {props.running?'模拟运行中':'模拟已暂停'}</small></div>
    {props.cameraMode==='inside'?<div className="s01-inside-controls">
      <div className="s01-stations" role="group" aria-label="巷内观察位置">{(['workface','panels','drawpoint','bay','loading','pass','breaker'] as const).map(id=>
        <button type="button" key={id} aria-pressed={station===id} disabled={closed&&(id==='drawpoint'||id==='bay')} title={closed&&(id==='drawpoint'||id==='bay')?'现场封闭，可通过工序近景远程观察':undefined} onClick={()=>tools.current?.station(id)}>
          {{workface:'工序近景',panels:'回采纵剖',drawpoint:'出矿点',bay:'装车湾',loading:'装载近景',pass:'溜井卸矿',breaker:'格上破碎'}[id]}</button>)}</div>
      <span>{fixedView?'拖动环视 · 滚轮变焦':'拖动环视 · WASD 行走 · ← → 转身'}</span>
      {!fixedView&&<div className="s01-walk">{([['left','左移'],['forward','前进'],['back','后退'],['right','右移']] as const).map(([dir,label])=>
        <button key={dir} type="button" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);held.current.add(dir);tools.current?.wake();}} onPointerUp={()=>held.current.delete(dir)} onPointerCancel={()=>held.current.delete(dir)} onLostPointerCapture={()=>held.current.delete(dir)} aria-label={label}>{label}</button>)}</div>}
    </div>:<div className="s01-hint">拖动旋转 · 滚轮缩放</div>}
  </div>;
}
