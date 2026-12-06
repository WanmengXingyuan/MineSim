import * as T from 'three';
import {expect,it} from 'vitest';
import {act,clearance,initialState,mine,parseSave,productionProgress,tick} from './engine';
import {stopeGeology} from './geology';
import {createContents} from './s01Contents';
import {faceHeight,faceZ,headingPlug,headingSurfaceZ,panelBounds,productionBody} from './productionBody';
import {panelWorkX,workFocus,workShot} from './s01Process';
import {createReleaseTrace} from './productionSection';
import {createFaceCarrier,kit} from './productionEquipment';
import {S01_LAYOUT as layout} from './s01Layout';
import {sectionAt} from './s01Rock';
import {groundIsClear,nearestWalkZ} from './S01Showcase';
import {createProductionLesson} from './lesson';
import {createS01Vehicles} from './s01Vehicles';

it('advances the real heading, opens only the starter slot and exposes one production panel per release',()=>{
  const id='S-01',cfg=mine.simulation,tex=new T.Texture(),profile=stopeGeology(id);
  const cutaway=createContents(tex,'longitudinal',profile);
  const gallery=createContents(tex,'interior',profile);
  let state=initialState();
  const view=()=>{cutaway.update(state.stopes[0]);gallery.update(state.stopes[0]);};
  const plug=gallery.group.getObjectByName('底部穿脉掌子面')!;
  const slot=cutaway.group.getObjectByName('切割空间内原岩') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  const panel=(n:number)=>cutaway.group.getObjectByName('第'+n+'回采单元')!;
  view();
  expect(plug.scale.z+plug.position.z).toBeCloseTo(faceZ(0));
  state=tick(act(state,id,'prepare'),cfg.prepareDuration/2);view();
  expect(plug.scale.z+plug.position.z).toBeCloseTo(faceZ(0));
  expect(workShot(state.stopes[0])).toBe('headingRemote');
  state=tick(state,cfg.prepareDuration*.15);view();expect(plug.visible).toBe(false);
  state=tick(state,cfg.prepareDuration*.35);view();
  state=tick(act(state,id,'startRaise'),cfg.raiseDuration);
  state=act(state,id,'confirmRaise');
  state=tick(act(state,id,'cut'),cfg.cutDuration/2);view();
  expect(slot.visible).toBe(true);
  state=tick(state,cfg.cutDuration*.14);view();expect(slot.visible).toBe(false);
  expect(panel(1).visible).toBe(true);
  state=tick(state,cfg.cutDuration*.36);view();
  state=tick(act(state,id,'drill'),cfg.drillDuration);
  state=act(clearance(state,id,true),id,'blast');view();
  expect(panel(1).visible).toBe(false);expect(panel(2).visible&&panel(3).visible).toBe(true);
  const trace=createReleaseTrace(profile.seed,profile.oreColor);
  trace.update(state.stopes[0],state,state.time);expect(trace.ore.visible).toBe(true);expect(trace.ore.count).toBeGreaterThan(30);
  const old={...state,logs:[{time:state.time,text:id+' · 回采本分区'}]};
  trace.update(old.stopes[0],old,old.time);expect(trace.ore.visible).toBe(true);
  trace.update(state.stopes[0],state,state.time+3);expect(trace.ore.visible).toBe(false);
  const focus=workFocus(state.stopes[0],workShot(state.stopes[0]));
  expect(focus.eye[2]).toBeGreaterThan(30);
});

it('keeps a narrow starting void separate from the slot and the production reserve at all six stopes',()=>{
  for(const spec of mine.stopes){
    const cutaway=createContents(new T.Texture(),'longitudinal',stopeGeology(spec.id));
    const starter=cutaway.group.getObjectByName('起始空区内原岩')!;
    const slot=cutaway.group.getObjectByName('切割空间内原岩')!;
    const panel=cutaway.group.getObjectByName('第1回采单元')!;
    const base=initialState().stopes.find(st=>st.id===spec.id)!;
    cutaway.update(base);
    expect([starter.visible,slot.visible,panel.visible]).toEqual([true,true,true]);
    const sample=createProductionLesson(spec.id,'cut');
    const step=(state:typeof sample)=>state.stopes.find(st=>st.id===spec.id)!;
    cutaway.update(step(sample));
    expect([starter.visible,slot.visible,panel.visible]).toEqual([false,true,true]);
    const after=step(tick(act(sample,spec.id,'cut'),mine.simulation.cutDuration));
    cutaway.update(after);
    expect([starter.visible,slot.visible,panel.visible]).toEqual([false,false,true]);
    expect(after.solid).toBe(base.solid);
    expect(after.broken).toBe(0);
  }
});

it('holds the heading and starter until each event, restoring airborne fragments only at the matching phase',()=>{
  const time=mine.simulation,id='S-01';
  for(const action of ['prepare','cut'] as const){
    const duration=action==='prepare'?time.prepareDuration:time.cutDuration;
    const s=act(createProductionLesson(id,action),id,action);
    const trace=createReleaseTrace(411,0xa37b50);
    const face=workFocus(tick(s,duration*.15).stopes[0],action==='prepare'?'heading':'slotRig');
    expect(workFocus(tick(s,duration*.39).stopes[0],action==='prepare'?'heading':'slotRig').eye).toEqual(face.eye);
    const before=tick(s,duration*.55);
    trace.update(before.stopes[0],before,before.time);expect(trace.ore.visible).toBe(false);
    const observed=tick(s,duration*.62);
    trace.update(observed.stopes[0],observed,observed.time);expect(trace.ore.visible).toBe(true);
    expect(trace.ore.count).toBeGreaterThan(5);
    const matrix=new T.Matrix4();trace.ore.getMatrixAt(0,matrix);
    const restored=parseSave(observed);
    trace.update(restored.stopes[0],restored,restored.time);
    const again=new T.Matrix4();trace.ore.getMatrixAt(0,again);expect(again.equals(matrix)).toBe(true);
    const cleared=tick(s,duration*.83);trace.update(cleared.stopes[0],cleared,cleared.time);
    expect(trace.ore.visible).toBe(false);
  }
});

it('preserves the shared geological contact and the cut through the middle panel at all six stopes',()=>{
  const tex=new T.Texture();
  for(const meta of mine.stopes){
    const profile=stopeGeology(meta.id);
    const panels=panelBounds.slice(0,-1).map((from,i)=>productionBody(profile,'longitudinal',from,panelBounds[i+1]));
    panels.forEach(g=>g.computeBoundingBox());
    for(let i=1;i<panels.length;i++)expect(panels[i].boundingBox!.min.x).toBeLessThan(panels[i-1].boundingBox!.max.x+.03);
    const mid=productionBody(profile,'transverse',panelBounds[2],panelBounds[3]);
    const far=productionBody(profile,'transverse',panelBounds[3],panelBounds[4]);
    mid.computeBoundingBox();
    expect(mid.boundingBox!.min.x).toBeLessThan(0);expect(mid.boundingBox!.max.x).toBeGreaterThanOrEqual(0);
    expect(far.hasAttribute('position')).toBe(false);
    const longitudinal=createContents(tex,'longitudinal',profile);
    const st={...initialState().stopes.find(s=>s.id===meta.id)!,stage:'empty' as const,solid:0,broken:0,removed:600,
      job:{kind:'fill' as const,progress:62},cure:0};
    longitudinal.update(st);
    const fill=longitudinal.group.getObjectByName('嗣后充填体') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    expect(fill.visible).toBe(true);
    expect(fill.material.clippingPlanes![0].constant).toBeCloseTo(productionProgress(st).fill*faceHeight);
    expect(longitudinal.group.getObjectByName('第3回采单元')!.visible).toBe(false);
    panels.forEach(g=>g.dispose());mid.dispose();far.dispose();
  }
});

it('keeps the carrier feed and the whole starter opening in frame for remote observation',()=>{
  const st=initialState().stopes[0];
  const project=(focus:ReturnType<typeof workFocus>,x:number,y:number,z:number)=>{
    const camera=new T.PerspectiveCamera(focus.fov,1.75,.06,180);
    camera.position.fromArray(focus.eye);camera.lookAt(new T.Vector3().fromArray(focus.at));camera.updateMatrixWorld();
    return new T.Vector3(x,y,z).project(camera);
  };
  for(let n=0;n<3;n++){
    const current={...st,stage:'cut' as const,removed:n*200,solid:600-n*200};
    const face=panelWorkX[n];
    const rig=workFocus(current,'rig');
    const tip=project(rig,face,layout.upperY+.25,layout.upperOreZ);
    const rear=project(rig,face+5.91,layout.upperY+.88,layout.upperOreZ);
    expect(Math.abs(tip.x-rear.x)).toBeGreaterThan(.9);
    for(const point of [tip,rear]){expect(Math.abs(point.x)).toBeLessThan(.97);expect(Math.abs(point.y)).toBeLessThan(.78);}
  }
  for(const progress of [0,18,54,89,99]){
    const current={...st,stage:'prepared' as const,job:{kind:'cut' as const,progress}};
    const y=faceHeight*progress/100,shape=sectionAt(y);
    const interfacePoint=project(workFocus(current,'slot'),-.79*shape.rx,y,shape.z);
    expect(Math.abs(interfacePoint.y)).toBeLessThan(.99);
  }
});

it('lands the active steel against the excavated face and the supported upper floor',()=>{
  const seed=stopeGeology('S-03').seed%73,carrier=createFaceCarrier(kit());
  const tip=carrier.group.getObjectByName('钎头接触点')!,point=new T.Vector3();
  const plug=new T.Mesh(headingPlug(false,6.56,5.32,seed),new T.MeshBasicMaterial({side:T.DoubleSide}));
  plug.position.z=faceZ(1);
  for(const p of [.02,.37,.62,.93]){
    const origin=carrier.group.position;
    origin.set(-.90,.05,faceZ(0)+4.60);carrier.group.rotation.y=0;
    carrier.pose(p,false,true,(x,y)=>headingSurfaceZ(0,x+origin.x,y+origin.y,seed)-origin.z);
    carrier.group.updateMatrixWorld(true);tip.getWorldPosition(point);
    plug.scale.z=faceZ(0)-faceZ(1);plug.updateMatrixWorld(true);
    const probe=new T.Raycaster(new T.Vector3(point.x,point.y,origin.z),new T.Vector3(0,0,-1));
    const hit=probe.intersectObject(plug)[0];expect(hit).toBeDefined();
    expect(Math.abs(hit.point.z-point.z)).toBeLessThan(.026);
    for(const [n,face] of panelWorkX.entries()){
      origin.set(face+3.9,layout.upperY+.05,layout.upperOreZ-.23);carrier.group.rotation.y=Math.PI/2;
      carrier.pose(p,true,true);carrier.group.updateMatrixWorld(true);tip.getWorldPosition(point);
      expect(Math.abs(point.y-(layout.upperY+.058))).toBeLessThan(.003);
      expect(point.x).toBeGreaterThan(sectionAt(layout.upperY).rx*.987*panelBounds[n+1]-.05);
    }
  }
});

it('keeps the observer behind the same rock face that blocks the unexcavated crosscut',()=>{
  for(const meta of mine.stopes){
    const seed=stopeGeology(meta.id).seed%73;
    for(const x of [-2.6,-1.1,0,1.65,2.6]){
      const front=headingSurfaceZ(0,x,1.76,seed);
      expect(groundIsClear(x,front+.2,0,seed)).toBe(false);
      expect(groundIsClear(x,front-2,0,seed)).toBe(false);
      expect(groundIsClear(x,nearestWalkZ(x,0,seed)+.02,0,seed)).toBe(true);
      expect(groundIsClear(x,8,1,seed)).toBe(true);
    }
  }
});

it('places each heap under its released panel while keeping the common drawpoint toe accessible',()=>{
  const st=initialState().stopes[0],mat=new T.Texture(),profile=stopeGeology(st.id);
  const scene=createContents(mat,'interior',profile),fleet=createS01Vehicles();
  const stock=scene.group.getObjectByName('出矿点碎矿')!;
  const bed=stock.children[0] as T.Mesh<T.BufferGeometry>;
  const down=new T.Vector3(0,-1,0),v=new T.Vector3(),hit=new T.Raycaster();
  const bucket=fleet.group.getObjectByName('铲斗钢壳')!;
  for(const panel of [1,2,3]){
    for(const amount of [200,5]){
      const remaining={...st,solid:(3-panel)*200,removed:panel*200-amount,broken:amount,stage:'ready' as const};
      scene.update(remaining);scene.group.updateMatrixWorld(true);
      const pos=bed.geometry.getAttribute('position');
      const summit=v.fromBufferAttribute(pos,0).applyMatrix4(bed.matrixWorld);
      expect(panel===1?summit.x < 0:summit.x > 0).toBe(true);
      const unopened=scene.group.children.filter(o=>o.visible&&o.name.includes('回采单元'));
      for(let i=0;i<pos.count;i+=7){
        const point=v.fromBufferAttribute(pos,i).applyMatrix4(bed.matrixWorld);
        if(point.y<.03)continue;
        hit.set(new T.Vector3(point.x,100,point.z),down);
        const above=hit.intersectObjects(unopened,false).filter(h=>h.point.y>point.y+1e-4);
        // Clear space has both roof and floor intersections above, or neither.
        const unique=above.filter((h,j)=>j===0||above[j-1].distance<h.distance-.0001);
        expect(unique.length%2,`P${panel} ${amount} t, heap at ${point.toArray()}`).toBe(0);
      }
      let touches=false;
      for(const progress of [.1,.2,.3,.4,.5,.6,.7]){
        fleet.update({...remaining,job:{kind:'muck',progress:10},loader:{phase:'scoop',progress,cargo:0}});
        fleet.group.updateMatrixWorld(true);
        const tooth=new T.Vector3(1.26,-.18,0).applyMatrix4(bucket.matrixWorld);
        hit.set(new T.Vector3(tooth.x,9,tooth.z),down);
        const surface=hit.intersectObject(bed)[0];
        if(surface && surface.point.y>tooth.y)touches=true;
      }
      expect(touches,`P${panel} physical scoop at ${amount} t`).toBe(true);
    }
  }
  for(const exposure of ['transverse','longitudinal'] as const){
    const scene=createContents(mat,exposure,profile);
    const state=createProductionLesson(st.id,'muck');
    scene.update(state.stopes[0]);
    const cap=scene.group.getObjectByName('碎矿堆剖切面') as T.Mesh;
    expect(cap.geometry.attributes.position.count).toBeGreaterThan(0);
    scene.update({...state.stopes[0],broken:0,removed:200});
    expect(scene.group.getObjectByName('底部出矿堆')!.visible).toBe(false);
  }
});
