import { expect, it } from 'vitest';
import * as T from 'three';
import { act, initialState, jobBlocked, parseSave, passInventory, tick, toggleSystem } from './engine';
import type { State } from './engine';
import { createS01Vehicles } from './s01Vehicles';
import { TIP } from './s01Layout';
import { atGrizzly, inFlight, passBedTonnes } from './s01PassDischarge';
import { parcelRelease, sillFraction, throughGrateFraction } from './truckDumpMotion';

function inbound(load:number, last=false) {
  const s=initialState(),st=s.stopes[0];
  st.stage='ready';st.inspected=true;st.solid=0;st.removed=last?600:load;
  st.broken=600-st.removed;st.truck={cargo:load,position:.99};
  st.job={kind:'muck',progress:0};s.surface=st.removed-load;s.systems.hoist=false;
  return parseSave(s);
}

function ledger(s:State) {
  return s.surface+s.bin+s.grizzly.oversize+passInventory(s)+s.skip.cargo+s.stopes.reduce((n,st)=>n+st.solid+st.broken+st.truck.cargo+st.loader.cargo,0);
}

it('unloads after parking and credits only ore that has reached the grate, then lowers before returning',()=>{
  let s=tick(inbound(30),.25);
  expect(s.stopes[0].unload).toEqual({phase:'raise',progress:0,load:30});
  const stations=new Set<string>();
  for(let frame=0;frame<32;frame++){
    const st=s.stopes[0],u=st.unload!;
    stations.add(u.phase);
    expect(st.truck.position).toBe(1);
    const received=passInventory(s)+s.bin;
    if(u.phase==='raise') expect([st.truck.cargo,received]).toEqual([30,0]);
    if(u.phase==='pour'){
      expect(received).toBeCloseTo(Math.min(27,30*throughGrateFraction(u.progress)),8);
      expect(st.truck.cargo+received+s.grizzly.oversize).toBeCloseTo(30,8);
      expect(passBedTonnes(st,st.truck.cargo)).toBeLessThanOrEqual(st.truck.cargo);
    }
    if(u.phase==='lower') {expect(st.truck.cargo).toBe(0);expect(received).toBeCloseTo(27,8);expect(s.grizzly.oversize).toBe(3);}
    expect(parseSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(ledger(s)).toBeCloseTo(3600,8);
    s=tick(s,.25);
  }
  expect(stations).toEqual(new Set(['raise','pour','lower']));
  expect(s.stopes[0].unload).toBeNull();
  expect(s.stopes[0].truck).toEqual({position:1,cargo:0});
  expect(tick(s,.25).stopes[0].truck.position).toBeLessThan(1);
});

it('holds a truck level at a full pass until the gate makes room for the entire truckload',()=>{
  const start=inbound(30,true);
  start.bin=180;start.pass.settled=60;start.surface-=240;
  const held=tick(start,12);
  expect(held.stopes[0].truck).toEqual({position:1,cargo:30});
  expect(held.stopes[0].unload).toBeNull();
  expect(jobBlocked(held,held.stopes[0])).toContain('整车');
  let resumed=toggleSystem(held,'hoist');
  for(let n=0;n<64 && !resumed.stopes[0].unload;n++)resumed=tick(resumed,.25);
  expect(resumed.stopes[0].unload?.phase).toBe('raise');
  const done=tick(resumed,13);
  expect(done.stopes[0].stage).toBe('empty');
  expect(ledger(done)).toBeCloseTo(3600,8);
});

it('keeps the last partial truck locked in its spot until the empty body is fully down, including a ventilation interruption',()=>{
  let s=tick(inbound(8,true),4.25);
  expect(s.stopes[0].unload?.phase).toBe('pour');
  const held=tick(toggleSystem(s,'fan'),3);
  expect(held.stopes[0].unload).toEqual(s.stopes[0].unload);
  expect(held.bin+passInventory(held)).toBeCloseTo(s.bin+passInventory(s),8);
  s=act(act(toggleSystem(parseSave(held),'fan'),'S-01','inspect'),'S-01','muck');
  s=tick(s,2);
  expect(s.stopes[0].unload?.phase).toBe('lower');
  expect(s.stopes[0].job?.kind).toBe('muck');
  expect(s.stopes[0].stage).toBe('ready');
  expect(s.bin+passInventory(s)).toBeCloseTo(8,8);
  s=tick(s,2);
  expect(s.stopes[0].stage).toBe('empty');
});

it('migrates v3 without re-unloading an empty returning truck or losing a loaded truck waiting at the pass',()=>{
  for(const load of [0,30]){
    const s=inbound(30);
    s.stopes[0].truck={position:1,cargo:load};s.bin=30-load;
    const {grizzly:_grizzly,pass:_pass,...legacy}=s;
    const old={...legacy,version:3,stopes:s.stopes.map(({unload:_old,...st})=>st)};
    const migrated=parseSave(old);
    expect(migrated.version).toBe(8);
    expect(migrated.stopes[0].unload).toBeNull();
    expect(tick(migrated,.25).stopes[0].unload?.phase).toBe(load?'raise':undefined);
    expect(ledger(migrated)).toBeCloseTo(3600,8);
  }
});

it('spills clear of the apron and catch beams, then falls through slots or rolls off a bar before passing through',()=>{
  const st=inbound(30).stopes[0];st.truck.position=1;
  const fleet=createS01Vehicles();
  const bed=fleet.group.getObjectByName('货厢')!;
  const stream=fleet.group.getObjectByName('溜井卸矿流') as T.InstancedMesh;
  const m=new T.Matrix4(), center=new T.Vector3(), scale=new T.Vector3();
  let visible=0,atGrate=0,resting=0,crossed=0;
  for(let k=0;k<=200;k++){
    const progress=k/200;
    st.unload={phase:'pour',progress,load:30};st.truck.cargo=30*(1-throughGrateFraction(progress));
    fleet.update(st);fleet.group.updateMatrixWorld(true);
    expect(bed.rotation.z).toBeGreaterThan(0);
    for(let j=0;j<stream.count;j++){
      stream.getMatrixAt(j,m);scale.setFromMatrixScale(m);m.premultiply(stream.matrixWorld);
      center.setFromMatrixPosition(m);visible++;
      const r=Math.max(...scale.toArray());
      if(center.y<.08+r && center.y>TIP.grizzlyY-.20-r) {
        // Leave both end beams and the platform clear above the grate.
        expect(center.z-r).toBeGreaterThan(TIP.edgeZ+.288);
        expect(center.z+r).toBeLessThan(TIP.farZ-.288);
      }
      if(center.y-r<=TIP.grizzlyY+.018 && center.y+r>TIP.grizzlyY-.17){
        atGrate++;
        const x=center.x-TIP.x;
        expect(Math.abs(x)+r).toBeLessThan(2.05);
        const nearest=TIP.firstBarX+Math.round((x-TIP.firstBarX)/TIP.barPitch)*TIP.barPitch;
        const overBar=Math.abs(x-nearest)<TIP.barWidth*.5+r;
        if(overBar) {expect(center.y-r).toBeGreaterThanOrEqual(TIP.grizzlyY-1e-5);resting++;}
        else crossed++;
      }
    }
  }
  expect(visible).toBeGreaterThan(1000);
  expect(atGrate).toBeGreaterThan(20);
  expect(resting).toBeGreaterThan(10);expect(crossed).toBeGreaterThan(20);
  st.unload=null;st.truck.position=.9;st.truck.cargo=0;
  fleet.update(st);expect(stream.count).toBe(0);expect(bed.rotation.z).toBe(0);
});

it('keeps a natural flight line to the grate and deflects a chip only after contact with a bar',()=>{
  const lip=new T.Vector3(-2.9,1.9,.02),r=.07;
  const sample=(lane:number,t:number)=>atGrizzly(new T.Vector3(),lip,-4.3,lane,t,r);
  for(const t of [.2,.6,.98,1]){
    const ballistic=inFlight(new T.Vector3(),lip,-4.3,.025,t,r);
    expect(sample(.025,t)).toEqual(ballistic);
  }
  expect(sample(.025,1.06).y-r).toBeGreaterThan(TIP.grizzlyY);
  expect(sample(.025,1.5).z-r).toBeGreaterThan(TIP.barWidth/2);
  expect(sample(.025,1.5).y+r).toBeLessThan(TIP.grizzlyY);
  const clearLane=.24;
  expect(sample(clearLane,1.3)).toEqual(inFlight(new T.Vector3(),lip,-4.3,clearLane,1.3,r));
});

it('preserves horizontal velocity through the grate while gravity accelerates the fall and the tail dwindles',()=>{
  const lip=new T.Vector3(-2.88,1.9,.72);
  const samples=[.5,.7,.9,1.1].map(t=>inFlight(new T.Vector3(),lip,-3.63,.51,t));
  const steps=samples.slice(1).map((p,i)=>p.clone().sub(samples[i]));
  for(const d of steps){
    expect(d.x).toBeCloseTo(-.15,10);
    expect(d.z).toBeCloseTo(-.042,10);
  }
  expect(steps[2].y).toBeLessThan(steps[1].y);
  expect(steps[1].y).toBeLessThan(steps[0].y);
  for(const share of [.05,.25,.5,.8,.95])expect(sillFraction(parcelRelease(share))).toBeCloseTo(share,10);
  expect(parcelRelease(.99)-parcelRelease(.90)).toBeGreaterThan(parcelRelease(.55)-parcelRelease(.46));
});
