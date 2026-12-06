import * as T from 'three';
import {S01_LAYOUT as L} from './s01Layout';
import {sequence,sectionAt} from './s01Rock';
import {batchGalleryFixtures} from './s01RenderBudget';
import {developmentPhase,developmentPhaseProgress,developmentRecovery,jobBlocked,productionProgress,raisePhase,type State,type Stope} from './engine';
import {createFaceCarrier,kit} from './productionEquipment';
import {faceHeight,faceZ,headingSurfaceZ,panelBounds} from './productionBody';
import {stopeGeology} from './geology';
import {createReleaseTrace,upperDriftSection} from './productionSection';
import {raiseCutaway} from './raiseInStope';
import {backfillHandoff} from './backfillHandoff';
import {createBackfillBulkhead} from './backfillBulkhead';

export type WorkShot='heading'|'headingRemote'|'raise'|'slotRig'|'slot'|'rig'|'recovery'|'air'|'draw'|'paste';
export function workShot(st:Stope):WorkShot{
  const phase=developmentPhase(st);
  if(st.stage==='planned')return phase&&phase!=='drilling'?'headingRemote':'heading';
  if(st.stage==='raisePending'||st.stage==='raiseReview')return 'raise';
  if(st.stage==='prepared')return phase==='drilling'?'slotRig':'slot';
  if(st.stage==='cut'||st.job?.kind==='drill')return 'rig';
  if(st.stage==='drilled')return 'recovery';
  if(st.stage==='ventilating')return st.contaminant>61&&st.broken>0?'recovery':'air';
  if(st.stage==='ready')return 'draw';
  return 'paste';
}
export const longitudinalShot=(s:WorkShot)=>s==='raise'||s==='rig'||s==='slotRig'||s==='slot'||s==='recovery'||s==='paste';
export function workCaption(st:Stope,shot:WorkShot){
  if(shot==='raise')return {pending:'上分段反井钻机就位',pilot:'导孔自上分段向下延伸',ream:'扩孔头自下分段向上回扩',handover:'起始井贯通 · 上分段交接',complete:'窄起始井已交接'}[raisePhase(st)];
  const phase=developmentPhase(st);
  if(phase){
    const label=st.job?.kind==='cut'?'切割':'掘进';
    if(phase==='drilling')return label+'作业 · 作业台车凿岩';
    if(phase==='withdrawn')return '设备已撤离 · 远程观察';
    if(phase==='blast')return label+'爆破 · 远程观察';
    const handoff=developmentRecovery(st);
    if(handoff==='handover')return '工况复核通过 · 清渣交接';
    if(handoff==='inspection')return '通风与水位复核 · 远程观察';
    return '爆后通风 · 远程观察';
  }
  return {heading:'采准掌子面',headingRemote:'采准工作面',slotRig:'切割作业位置',slot:'切割空间 · 纵剖',
    rig:'上分段回采凿岩',recovery:st.stage==='ventilating'?'回采爆破后 · 纵剖':'回采单元 · 纵剖',
    air:'通风检查点',draw:'底部出矿点',paste:'采空区充填 · 纵剖'}[shot];
}
export const panelWorkX=[-3.9,.45,4.55];
export function workFocus(st:Stope,shot:WorkShot){
  const {headingOpening,panel}=productionProgress(st);
  if(shot==='heading'){
    const face=faceZ(headingOpening);
    return {eye:[2.62,2.12,face+8.05],at:[-.54,1.14,face+3.35],fov:68};
  }
  if(shot==='headingRemote')return {eye:[1.62,2.77,23.3],at:[-.12,2.13,12.2],fov:55};
  if(shot==='raise')return {eye:[-6.3,15.5,43.5],at:[-6.2,13,3.1],fov:44};
  if(shot==='rig'||shot==='slotRig'){
    const face=shot==='slotRig'?-5.75:panelWorkX[panel-1];
    return {eye:[face+1.0,L.upperY+2.06,L.upperOreZ+7.40],at:[face+2.85,L.upperY+1.02,L.upperOreZ-.17],fov:37};
  }
  if(shot==='air')return {eye:[2.25,2.02,10.1],at:[-1.57,2.56,5.75],fov:59};
  if(shot==='draw')return {eye:[2.30,2.38,8.65],at:[-.18,1.35,.23],fov:63};
  if(shot==='slot'){
    const y=15.5,s=sectionAt(y),x=-s.rx*.76;
    return {eye:[x-3.4,y+4.9,s.z+46],at:[x,y,s.z],fov:46};
  }
  const aim=shot==='recovery'?[-1.1,0,1.1][panel-1]??0:0;
  return {eye:[aim+4.8,19.6,52.6],at:[aim,15.5,3.24],fov:46};
}

export function createProcessEquipment(profile:ReturnType<typeof stopeGeology>,map:T.Texture){
  const group=new T.Group(),workPlant=new T.Group(),sectionPlant=new T.Group();group.add(workPlant,sectionPlant);
  const k=kit(),{box,cylinder,hose,steel,black,paint,chrome}=k;
  const rig=createFaceCarrier(k);group.add(rig.group);
  const faceLamp=new T.SpotLight(0xffe6bf,56,11,.85,.67,2);
  faceLamp.position.set(-.38,2.04,-1.32);faceLamp.target.position.set(.1,1.12,-4.5);
  rig.group.add(faceLamp,faceLamp.target);
  const header=upperDriftSection(map,k);group.add(header.group);
  const collar=raiseCutaway(profile.widthFactor,true);
  header.group.traverse(o=>{if(o instanceof T.Mesh&&!Array.isArray(o.material))collar.bind(o.material);});
  const trace=createReleaseTrace(profile.seed,profile.oreColor);group.add(trace.ore);
  const supports=Array.from({length:7},(_,i)=>{
    const y=i<4?0:L.upperY,z=i<4?5+i*3.45:8+(i-4)*3.15;
    const g=new T.Group();g.position.set(0,y,z);workPlant.add(g);
    const r=i<4?3.2:2.9;
    for(const side of [-1,1]){
      for(const [a,h,tilt] of [[.91,3.15,.20],[.72,4.25,.68]]){
        const pl=box(g,steel,[side*r*a,h,0],[.085,.295,.30]);pl.rotation.z=side*tilt;
        cylinder(g,chrome,[side*r*a-.065*side,h,0],[side*r*a+.09*side,h+.11,0],.050);
      }
    }
    for(const x of [-.93,.94]){
      const h=i<4?5.00:4.74;
      box(g,steel,[x,h,0],[.28,.06,.32]);cylinder(g,chrome,[x,h-.075,0],[x,h+.08,0],.049);
    }
    batchGalleryFixtures(g);
    return {g,z,upper:i>=4};
  });
  // The instrument and discharge outlet are on the shoulder, away from the loader lane.
  const monitor=new T.Group();monitor.position.set(-2.67,1.24,5.3);workPlant.add(monitor);
  box(monitor,steel,[0,.18,0],[.22,.68,.53]);
  box(monitor,black,[.129,.27,.005],[.049,.41,.39]);
  const signal=k.mat(0x87c7a0);signal.emissiveIntensity=.85;
  box(monitor,signal,[.158,.32,.02],[.018,.14,.25]);
  for(const z of [-.10,.02,.14])box(monitor,chrome,[.157,.12,z],[.025,.05,.05]);
  hose(monitor,black,[[.04,-.17,.09],[.02,-.43,.09],[-.15,-.54,.37]],.027);
  const duct=new T.Group();duct.position.set(-1.64,4.36,6.48);workPlant.add(duct);
  cylinder(duct,k.mat(0x526970),[0,0,0],[0,-.18,-1.10],.35,.38,18);
  const rim=k.mat(0x89908a,.6,.35);
  cylinder(duct,rim,[0,-.17,-1.1],[0,-.18,-1.18],.402,.402,18);
  cylinder(duct,black,[0,-.18,-1.179],[0,-.18,-1.185],.337,.337,18);
  for(const x of [-.21,0,.21])box(duct,steel,[x,-.18,-1.20],[.025,x===0?.66:.53,.025]);
  batchGalleryFixtures(duct);
  const telltales=[-.20,-.03,.135].map((x,i)=>{
    const trail=new T.Group();trail.position.set(x,-.35,-1.18);duct.add(trail);
    const strip=box(trail,paint,[0,-.13,0],[.063,.26,.014]);strip.rotation.z=.16*i;
    return trail;
  });
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d')!,grad=ctx.createRadialGradient(32,32,1,32,32,31);
  grad.addColorStop(0,'rgba(255,255,255,0.85)');grad.addColorStop(.48,'rgba(255,255,255,0.38)');grad.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);
  const mistMat=new T.SpriteMaterial({map:new T.CanvasTexture(canvas),color:0xc4b39b,depthWrite:false,transparent:true});
  const residue=new T.Group();workPlant.add(residue);
  const rnd=sequence(profile.seed);
  const devDust=new T.Group();group.add(devDust);
  const dustMaterial=mistMat.clone();devDust.name='掘进切割爆后浮尘';
  for(let i=0;i<16;i++){
    const mote=new T.Sprite(dustMaterial),size=1.1+2.15*rnd();
    mote.position.set((rnd()-.5)*3.2,(rnd()-.5)*3,(rnd()-.5)*4.0);
    mote.scale.set(size,size*.85,1);devDust.add(mote);
  }
  for(let i=0;i<20;i++){
    const puff=new T.Sprite(mistMat),w=1.3+rnd()*2.4;
    puff.position.set((rnd()-.5)*4.9,.9+rnd()*2.8,rnd()*7.3);puff.scale.set(w,w*.76,1);
    residue.add(puff);
  }

  // Components visible in the longitudinal exposure and from the working level.
  const pipework=new T.Group(),stream=new T.Group();sectionPlant.add(pipework,stream);
  const pipeMat=k.mat(0x8f9f97,.59,.38),flange=k.mat(0x53625e,.53,.48);
  const deliveryY=29.3,deliveryZ=1.65;
  cylinder(pipework,pipeMat,[8.15,deliveryY,deliveryZ],[-.22,deliveryY,deliveryZ],.166,.166,14);
  for(let x=.4;x<7.9;x+=1.72){
    cylinder(pipework,flange,[x-.050,deliveryY,deliveryZ],[x+.050,deliveryY,deliveryZ],.225,.225,14);
    box(pipework,steel,[x,deliveryY+.28,deliveryZ],[.11,.56,.10]);
  }
  hose(pipework,pipeMat,[[-.21,deliveryY,deliveryZ],[-.49,deliveryY-.15,deliveryZ],[-.56,deliveryY-.39,deliveryZ],[-.56,deliveryY-.66,deliveryZ]],.164);
  box(pipework,paint,[.63,deliveryY+.28,deliveryZ],[.19,.28,.19]);
  const wheel=k.mesh(pipework,new T.TorusGeometry(.22,.035,6,14),paint,[.63,deliveryY+.48,deliveryZ]);wheel.rotation.x=Math.PI/2;
  const chute=cylinder(stream,k.mat(0xa4aaa2,.9,.04),[0,0,0],[0,1,0],.092,.127,9);
  const ripples=[0,1,2].map(i=>{
    const material=k.mat(0xabafa3-i*0x050403,.91,.04);
    const r=k.mesh(stream,new T.TorusGeometry(.63,.035,6,32),material,[0,0,0]);r.rotation.x=-Math.PI/2;return r;
  });
  const bulkhead=createBackfillBulkhead();
  sectionPlant.add(bulkhead.group);
  batchGalleryFixtures(pipework);
  const up=new T.Vector3(0,1,0),axis=new T.Vector3(),top=new T.Vector3(-.56,deliveryY-.64,deliveryZ),end=new T.Vector3();

  function update(st:Stope,state:State,time=state.time,section=false,poseSt=st){
    const p=productionProgress(st),shot=workShot(st),phase=developmentPhase(st);collar.update(p);
    // Smooth motion within the committed phase; switching crews or removing
    // rock is always tied to the same authoritative snapshot as the ledger.
    const effectProgress=phase===developmentPhase(poseSt)?developmentPhaseProgress(poseSt):1;
    trace.update(st,state,time,effectProgress);header.group.visible=section&&p.headingOpening>0;
    const retreat=p.slotOpening?sectionAt(L.upperY).rx*Math.min(.987,Math.max(.83,.93*profile.widthFactor))*panelBounds[p.released+1]:-10;
    header.update(p.headingOpening,retreat);faceLamp.visible=!section;
    rig.group.visible=shot==='heading'&&!section||shot==='rig'||shot==='slotRig';
    if(rig.group.visible){
      const lower=shot==='heading';
      const face=shot==='slotRig'?-5.75:panelWorkX[p.panel-1];
      if(lower){rig.group.position.set(-.90,.05,faceZ(p.headingOpening)+4.60);rig.group.rotation.y=0;}
      else{rig.group.position.set(face+3.9,L.upperY+.05,L.upperOreZ-.23);rig.group.rotation.y=Math.PI/2;}
      const origin=rig.group.position;
      const pose=productionProgress(poseSt);
      rig.pose(lower?pose.prep:shot==='slotRig'?pose.cut:pose.drill,!lower,Boolean(st.job),lower
        ?(x,y)=>headingSurfaceZ(p.headingOpening,x+origin.x,y+origin.y,profile.seed%73)-origin.z:undefined);
    }
    workPlant.visible=!section;
    for(const support of supports)support.g.visible=support.z>faceZ(p.headingOpening,support.upper)+.45;
    duct.visible=p.headingOpening>0;monitor.visible=p.headingOpening>0;
    telltales.forEach((trail,i)=>{trail.rotation.x=state.systems.fan?1.01+.17*Math.sin(3.4*time+i):0;});
    const haze=st.contaminant/100;
    residue.visible=st.stage==='ventilating'&&haze>.003;
    if(residue.visible){
      mistMat.opacity=.48*Math.sqrt(haze);
      residue.position.z=state.systems.fan?.35*Math.sin(time*.81):0;
    }
    devDust.visible=phase==='blast'||phase==='clearance';
    if(devDust.visible){
      const u=effectProgress,cut=st.job?.kind==='cut';
      const spread=phase==='blast'?1+.45*u:1.45+.35*u;
      devDust.position.set(cut?-6.35:0,cut?13:2.4,cut?3.1:13.7);
      devDust.scale.set(spread,cut?spread*2.4:spread,spread);
      dustMaterial.opacity=phase==='blast'?.45-.15*u:.30*(1-u);
    }
    const color=st.stage==='ventilating'?(state.systems.fan?0xffb651:0xc94739):st.inspected?0x79c990:0x657679;
    signal.color.setHex(color);signal.emissive.setHex(color);
    const handoff=backfillHandoff(st);
    const surface=p.fill*faceHeight;
    sectionPlant.visible=st.job?.kind==='fill'||p.fill>0||st.stage==='empty';
    bulkhead.update(handoff.closure,surface);
    stream.visible=handoff.phase==='placing'&&!jobBlocked(state,st)&&surface<top.y-.05;
    if(stream.visible){
      end.set(top.x,Math.max(.05,surface),top.z);
      axis.subVectors(top,end);chute.scale.y=axis.length();chute.position.copy(end).lerp(top,.5);
      // Unit cylinder starts at its centre, not its lower attachment.
      chute.quaternion.setFromUnitVectors(up,axis.normalize());
      ripples.forEach((ring,i)=>{
        const t=(time*.70+i/3)%1,r=.16+.89*t;
        ring.position.copy(end);ring.position.y+=.035;ring.scale.set(r,r*.68,1);
      });
    }
  }
  return {group,update};
}
