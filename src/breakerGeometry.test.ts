import * as T from 'three';
import {expect,it} from 'vitest';
import {BOULDER_RECEIPT,BOULDER_RELEASE,initialState,type State} from './engine';
import {TIP} from './s01Layout';
import {createRockBreaker} from './s01Breaker';
import {BOULDER} from './s01BreakerPose';
import {incomingBoulder} from './s01GrizzlyOre';

it('lands one continuous boulder on several bars and brings the steel to the actual rock surface',()=>{
  const breaker=createRockBreaker(),st=initialState().stopes[0],v=new T.Vector3();
  const block=breaker.group.getObjectByName('筛上大块')!;
  const hammer=breaker.group.getObjectByName('液压破碎锤')!;
  function show(phase:State['grizzly']['phase'],progress:number){
    breaker.update(st,{phase,oversize:3,progress},progress);
    breaker.group.updateMatrixWorld(true);
  }
  for(const t of [BOULDER_RELEASE,BOULDER_RECEIPT]){
    expect(incomingBoulder(v,'pour',t-1e-8).clone().distanceTo(incomingBoulder(v,'pour',t+1e-8))).toBeLessThan(1e-5);
  }
  show('waiting',0);
  const extent=new T.Box3().setFromObject(block);
  expect(extent.min.y).toBeCloseTo(TIP.grizzlyY,5);
  const bars=Array.from({length:9},(_,i)=>TIP.x+TIP.firstBarX+i*TIP.barPitch)
    .filter(x=>x>=extent.min.x && x<=extent.max.x);
  expect(bars.length).toBeGreaterThanOrEqual(2);
  expect(new T.Box3().setFromObject(hammer).max.x).toBeLessThan(extent.min.x);
  show('breaking',0);
  const top=new T.Raycaster(new T.Vector3(TIP.x+BOULDER.x,3,TIP.edgeZ+BOULDER.z),new T.Vector3(0,-1,0))
    .intersectObject(block,true)[0];
  expect(top.point.y).toBeCloseTo(TIP.grizzlyY+BOULDER.height,5);
  expect(new T.Box3().setFromObject(hammer).min.y).toBeCloseTo(top.point.y,5);
});

it('clears the side rail and apron while reaching and passes the crushed pieces through real apertures',()=>{
  const breaker=createRockBreaker(),st=initialState().stopes[0];
  for(let i=0;i<=20;i++){
    breaker.update(st,{phase:'positioning',oversize:3,progress:i/20},i/20);
    breaker.group.updateMatrixWorld(true);
    for(const name of ['主臂','斗杆','液压破碎锤']){
      const part=breaker.group.getObjectByName(name)!;
      const box=new T.Box3().setFromObject(part,true);
      expect(box.min.z).toBeGreaterThan(TIP.edgeZ+.40);
      // Where the boom crosses the rail, its lower skin must clear the cap.
      const ray=new T.Raycaster(new T.Vector3(TIP.x-TIP.halfWidth-.32,1.33,TIP.edgeZ+1.65),new T.Vector3(0,-1,0));
      expect(ray.intersectObject(part,true)).toHaveLength(0);
    }
  }
  const stream=breaker.group.getObjectByName('破碎后过筛矿块') as T.InstancedMesh;
  const block=breaker.group.getObjectByName('筛上大块')!;
  const matrix=new T.Matrix4(),origin=new T.Vector3(),rot=new T.Quaternion(),scale=new T.Vector3();
  let checked=0;
  for(let i=0;i<30;i++){
    const progress=i/60;
    breaker.update(st,{phase:'retracting',oversize:0,progress},progress);
    expect(block.visible).toBe(false);
    if(!stream.visible)continue;
    for(let j=0;j<stream.count;j++){
      stream.getMatrixAt(j,matrix);matrix.decompose(origin,rot,scale);
      if(origin.y>=TIP.grizzlyY)continue;
      const lane=(origin.x-TIP.firstBarX)/TIP.barPitch;
      expect(Math.abs(lane-Math.round(lane))*TIP.barPitch).toBeGreaterThan(TIP.barWidth/2+scale.x);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(50);
});
