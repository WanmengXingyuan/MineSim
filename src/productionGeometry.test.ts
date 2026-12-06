import * as T from 'three';
import {expect,it} from 'vitest';
import {act,clearance,initialState,mine,tick} from './engine';
import {stopeGeology} from './geology';
import {createContents} from './s01Contents';
import {faceHeight,faceZ,headingPlug,headingSurfaceZ,panelBounds,productionBody} from './productionBody';
import {panelWorkX,workFocus,workShot} from './s01Process';
import {createReleaseTrace} from './productionSection';
import {createFaceCarrier,kit} from './productionEquipment';
import {S01_LAYOUT as layout} from './s01Layout';
import {sectionAt} from './s01Rock';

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
  expect(plug.scale.z+plug.position.z).toBeCloseTo(faceZ(.5));
  state=tick(state,cfg.prepareDuration/2);view();expect(plug.visible).toBe(false);
  state=tick(act(state,id,'cut'),cfg.cutDuration/2);view();
  expect(-slot.material.clippingPlanes![0].constant).toBeCloseTo(faceHeight/2);
  expect(panel(1).visible).toBe(true);
  state=tick(state,cfg.cutDuration/2);view();expect(slot.visible).toBe(false);
  state=tick(act(state,id,'drill'),cfg.drillDuration);
  state=act(clearance(state,id,true),id,'blast');view();
  expect(panel(1).visible).toBe(false);expect(panel(2).visible&&panel(3).visible).toBe(true);
  const trace=createReleaseTrace(profile.seed,profile.oreColor);
  trace.update(state.stopes[0],state,state.time);expect(trace.ore.count).toBeGreaterThan(30);
  trace.update(state.stopes[0],state,state.time+3);expect(trace.ore.visible).toBe(false);
  const focus=workFocus(state.stopes[0],workShot(state.stopes[0]));
  expect(focus.eye[2]).toBeGreaterThan(30);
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
    expect(fill.material.clippingPlanes![0].constant).toBeCloseTo(.62*faceHeight);
    expect(longitudinal.group.getObjectByName('第3回采单元')!.visible).toBe(false);
    panels.forEach(g=>g.dispose());mid.dispose();far.dispose();
  }
});

it('keeps the carrier feed and moving slot interface in frame through all three panels',()=>{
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
    expect(Math.abs(interfacePoint.y)).toBeLessThan(.85);
  }
});

it('lands the active steel against the excavated face and the supported upper floor',()=>{
  const seed=stopeGeology('S-03').seed%73,carrier=createFaceCarrier(kit());
  const tip=carrier.group.getObjectByName('钎头接触点')!,point=new T.Vector3();
  const plug=new T.Mesh(headingPlug(false,6.56,5.32,seed),new T.MeshBasicMaterial({side:T.DoubleSide}));
  plug.position.z=faceZ(1);
  for(const p of [.02,.37,.62,.93]){
    const origin=carrier.group.position;
    origin.set(-.90,.05,faceZ(p)+4.60);carrier.group.rotation.y=0;
    carrier.pose(p,false,true,(x,y)=>headingSurfaceZ(p,x+origin.x,y+origin.y,seed)-origin.z);
    carrier.group.updateMatrixWorld(true);tip.getWorldPosition(point);
    plug.scale.z=faceZ(p)-faceZ(1);plug.updateMatrixWorld(true);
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
