import {describe,it,expect} from 'vitest';
import {act,blockReason,clearance,initialState,lastTruckReturning,mine,parseSave,passInventory,tick,toggleSystem} from './engine';
import type {State} from './engine';
import {throughGrateFraction} from './truckDumpMotion';
const id='S-01';
function openSlot(start:State,id:string) {
  const cfg=mine.simulation;
  let s=tick(act(start,id,'prepare'),cfg.prepareDuration);
  s=tick(act(s,id,'startRaise'),cfg.raiseDuration);
  return tick(act(act(s,id,'confirmRaise'),id,'cut'),cfg.cutDuration);
}
function drilled(){return tick(act(openSlot(initialState(),id),id,'drill'),15);}
function blasted(){return act(clearance(drilled(),id,true),id,'blast');}
// A historical v6 stope already had all 600 t broken in one release. Preserve the
// existing haulage/stopped-equipment regression fixtures against that migrated state.
function ready(){
  const s=act(tick(blasted(),12),id,'inspect');
  s.stopes[0].solid=0;s.stopes[0].broken=600;
  return parseSave({...s,version:6});
}
function mass(s:State) {
  return s.stopes.reduce((n,st) => n + st.solid + st.broken + st.loader.cargo + st.truck.cargo, 0)
    + s.grizzly.oversize + passInventory(s) + s.bin + s.skip.cargo + s.surface;
}
function finishTransport(state: State) {
  let s = state;
  const cfg=mine.simulation, trucks=Math.ceil(600/cfg.truckCapacity);
  const truckCycle=2*cfg.truckLeg+Object.values(cfg.truckUnloadSeconds).reduce((a,b)=>a+b,0);
  const loading=Math.ceil(600/cfg.loaderCapacity)*Object.values(cfg.loaderSeconds).reduce((a,b)=>a+b,0);
  const timeout=loading+trucks*(truckCycle+2)+cfg.passTransitSeconds+60;
  for(let t=0;t<timeout;t+=60) s=tick(s,60);
  return s;
}
function cycle(s:State,id:string){
  s=openSlot(s,id);
  for(let i=0;i<mine.simulation.panelsPerStope;i++){
    s=tick(act(s,id,'drill'),15);s=act(clearance(s,id,true),id,'blast');
    s=act(tick(s,12),id,'inspect');s=finishTransport(act(s,id,'muck'));
  }
  s=tick(act(s,id,'fill'),15);s=tick(s,25);return act(s,id,'accept');
}
function firstArrivalWithHoistOff() {
  let s=toggleSystem(act(ready(),id,'muck'),'hoist');
  for(let i=0;i<400&&!s.stopes[0].unload;i++) s=tick(s,.25);
  expect(s.stopes[0].unload?.phase).toBe('raise');
  return s;
}
describe('engineering teaching state machine',()=>{
  it('rejects out-of-order actions and locked stopes',()=>{const s=act(initialState(),id,'blast');expect(s.stopes[0].stage).toBe('planned');expect(blockReason(s,'S-02','prepare')).toContain('S-01');});
  it('requires clearance before recovering only the current panel, preserving mass',()=>{const d=drilled();expect(blockReason(d,id,'blast')).toContain('撤人');const s=blasted();expect(s.stopes[0].solid).toBe(400);expect(s.stopes[0].broken).toBe(200);expect(mass(s)).toBe(3600);});
  it('never automatically grants re-entry after elapsed time',()=>{let s=blasted();expect(blockReason(s,id,'inspect')).toContain('污染');s=tick(s,20);expect(s.stopes[0].stage).toBe('ventilating');expect(s.stopes[0].inspected).toBe(false);expect(act(s,id,'inspect').stopes[0].stage).toBe('ready');});
  it('does not clear contamination with fan off',()=>{const s=tick(toggleSystem(blasted(),'fan'),30);expect(s.stopes[0].contaminant).toBe(100);expect(blockReason(s,id,'inspect')).toContain('通风');});
  it('revokes re-entry and cancels mucking after ventilation loss',()=>{let s=tick(act(ready(),id,'muck'),2);const removed=s.stopes[0].removed;s=toggleSystem(s,'fan');s=tick(s,10);expect(s.stopes[0].stage).toBe('ventilating');expect(s.stopes[0].inspected).toBe(false);expect(s.stopes[0].removed).toBe(removed);s=toggleSystem(s,'fan');expect(blockReason(s,id,'muck')).not.toBeNull();s=act(s,id,'inspect');expect(blockReason(s,id,'muck')).toBeNull();});
  it('fills the bin and then the pass, holding an intact truckload until space is freed',()=>{
    const off=finishTransport(toggleSystem(act(ready(),id,'muck'),'hoist'));
    expect(off.bin).toBe(mine.simulation.binCapacity);
    expect(passInventory(off)).toBe(mine.simulation.passCapacity);
    expect(off.stopes[0].truck).toEqual({position:1,cargo:30});
    expect(off.surface).toBe(0);
    expect(mass(off)).toBe(3600);
    const drained=finishTransport(toggleSystem(off,'hoist'));
    expect(drained.surface).toBe(600);
  });
  it('holds each bucket on the loader until it tips and holds the truck until its final bucket clears',()=>{
    let s=act(ready(),id,'muck');
    for(let bucket=1;bucket<=6;bucket++){
      s=tick(s,1);
      expect(s.stopes[0].loader).toEqual({phase:'carry',progress:0,cargo:5});
      expect(s.stopes[0].broken).toBe(600-5*bucket);
      s=tick(s,3);
      expect(s.stopes[0].loader).toEqual({phase:'tip',progress:0,cargo:5});
      expect(s.stopes[0].truck).toEqual({position:0,cargo:(bucket-1)*5});
      expect(parseSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
      s=tick(s,1);
      expect(s.stopes[0].loader).toEqual({phase:'return',progress:0,cargo:0});
      expect(s.stopes[0].truck).toEqual({position:0,cargo:bucket*5});
      expect(mass(s)).toBe(3600);
      if(bucket<6) s=tick(s,3);
    }
    expect(s.bin+s.surface).toBe(0);
    s=tick(s,1);
    expect(s.stopes[0].truck.position).toBe(0);
    s=tick(s,1);
    expect(s.stopes[0].truck.position).toBeGreaterThan(0);
    expect(s.stopes[0].truck.cargo).toBe(30);
  });
  it('resumes a loaded bucket at its former position after loss of ventilation and explicit release',()=>{
    const travel=tick(act(ready(),id,'muck'),2);
    const held=tick(toggleSystem(travel,'fan'),10);
    expect(held.stopes[0].loader).toEqual(travel.stopes[0].loader);
    expect(parseSave(held)).toEqual(held);
    const ventilated=tick(toggleSystem(held,'fan'),10);
    expect(ventilated.stopes[0].loader).toEqual(held.stopes[0].loader);
    const cleared=act(ventilated,id,'inspect');
    const tipped=tick(act(cleared,id,'muck'),3);
    expect(tipped.stopes[0].truck).toEqual({position:0,cargo:5});
    expect(tipped.stopes[0].broken).toBe(595);
    expect(mass(tipped)).toBe(3600);
  });
  it('dispatches the final truck with a partial last bucket and waits for its delivery before filling',()=>{
    const staged=ready();
    staged.stopes[0].broken=8;
    staged.stopes[0].removed=592;
    staged.surface=592;
    let s=tick(act(parseSave(staged),id,'muck'),9);
    expect(s.stopes[0].loader.cargo).toBe(3);
    expect(s.stopes[0].truck.cargo).toBe(5);
    expect(s.stopes[0].broken).toBe(0);
    expect(blockReason(s,id,'fill')).not.toBeNull();
    s=tick(s,4);
    expect(s.stopes[0].truck).toEqual({position:0,cargo:8});
    s=tick(s,60);
    expect(s.surface).toBe(600);
    expect(s.stopes[0].stage).toBe('empty');
    expect(mass(s)).toBe(3600);
  });
  it('restores a stopped loaded skip without double booking ore',()=>{
    let s=act(ready(),id,'muck');
    for(let step=0;step<400 && s.skip.cargo===0;step++) s=tick(s,.25);
    expect(s.skip.cargo).toBeGreaterThan(0);
    expect(s.skip.cargo).toBeLessThanOrEqual(mine.simulation.skipCapacity);
    const stopped=tick(toggleSystem(s,'hoist'),5);
    expect(stopped.skip).toEqual(s.skip);
    expect(parseSave(JSON.parse(JSON.stringify(stopped)))).toEqual(stopped);
    expect(mass(stopped)).toBe(3600);
  });
  it('clears the tip after the last load while backfill progresses, respecting site interlocks',()=>{
    let s=firstArrivalWithHoistOff(),st=s.stopes[0];
    st.broken=0;st.removed=600;s.surface=570;
    s=tick(parseSave(s),8);st=s.stopes[0];
    expect(st.stage).toBe('empty');
    expect(lastTruckReturning(st)).toBe(true);
    expect(st.truck.position).toBe(1);
    s=tick(act(s,id,'fill'),2);
    expect(s.stopes[0].truck.position).toBe(1-2/mine.simulation.truckLeg);
    const filling=s.stopes[0].job!.progress;
    const stopped=tick(toggleSystem(s,'fan'),1);
    expect(stopped.stopes[0].truck).toEqual(s.stopes[0].truck);
    expect(stopped.stopes[0].job!.progress).toBe(filling);
    s=toggleSystem(stopped,'fan');s.water=70;
    const wet=tick(s,1);
    expect(wet.stopes[0].truck).toEqual(s.stopes[0].truck);
    s.water=0;
    s=tick(parseSave(s),mine.simulation.truckLeg-2);
    expect(s.stopes[0].stage).toBe('curing');
    expect(s.stopes[0].truck.position).toBe(0);
    expect(lastTruckReturning(s.stopes[0])).toBe(false);
    expect(mass(s)).toBeCloseTo(3600,8);
  });
  it('parks historically completed v4 trucks while allowing a newly unloaded truck to return',()=>{
    const current=initialState();
    for(const st of current.stopes.slice(0,3)){
      Object.assign(st,{stage:'complete',solid:0,removed:600,cure:100,truck:{position:1,cargo:0}});
    }
    current.stopes[2].stage='empty';current.stopes[2].cure=0;current.surface=1800;
    const {grizzly:_grizzly,pass:_pass,...legacy}=current;
    const restored=parseSave({...legacy,version:4});
    expect(restored.stopes.slice(0,3).map(st=>st.truck.position)).toEqual([0,0,1]);
    expect(tick(restored,4).stopes[2].truck.position).toBe(.75);
    expect(parseSave(JSON.parse(JSON.stringify(restored)))).toEqual(restored);
  });
  it('migrates an in-progress v1 save while preserving every stock',()=>{
    const state=ready();
    const {grizzly:_grizzly,skip: _skip,pass: _pass,...old}=state;
    const legacy={...old,version:1,bin:7.5,surface:22.5,stopes:old.stopes.map(({truck: _truck,loader: _loader,unload: _unload,...st})=>st)};
    Object.assign(legacy.stopes[0],{broken:570,removed:30,job:{kind:'muck',progress:5}});
    const migrated=parseSave(legacy);
    expect(migrated.skip.cargo).toBe(0);
    expect(migrated.bin).toBe(7.5);
    expect(finishTransport(migrated).surface).toBe(600);
  });
  it('preserves a v2 truck already on the road and initializes an empty parked loader',()=>{
    const modern=act(ready(),id,'muck');
    modern.stopes[0].broken=570;
    modern.stopes[0].removed=30;
    modern.stopes[0].truck={position:.5,cargo:30};
    const {grizzly:_grizzly,pass:_pass,...v2}=modern;
    const old={...v2,version:2,stopes:modern.stopes.map(({loader: _loader,unload: _unload,...rest})=>rest)};
    const migrated=parseSave(old);
    expect(migrated.stopes[0].loader).toEqual({phase:'scoop',progress:0,cargo:0});
    const moved=tick(migrated,.25);
    expect(moved.stopes[0].truck.position).toBeGreaterThan(.5);
    expect(moved.stopes[0].broken).toBe(570);
    expect(mass(moved)).toBe(3600);
  });
  it('credits the pass first and models a delayed, rate-limited draw into the bin',()=>{
    const s=firstArrivalWithHoistOff();
    const half=tick(s,4.25);
    expect(half.stopes[0].truck.cargo).toBe(15);
    expect(passInventory(half)).toBe(15);
    expect(half.bin).toBe(0);
    expect(half.pass.transit.length).toBeGreaterThan(0);
    const released=tick(s,6);
    expect(passInventory(released)).toBe(27);
    expect(released.grizzly.oversize).toBe(3);
    expect(released.bin).toBe(0);
    const drawing=tick(released,3);
    expect(drawing.bin).toBeGreaterThan(0);
    expect(drawing.pass.settled).toBeGreaterThan(0);
    expect(drawing.bin+passInventory(drawing)).toBeCloseTo(27,8);
    const saved=parseSave(JSON.parse(JSON.stringify(drawing)));
    expect(saved).toEqual(drawing);
    const oneSecond=tick(saved,1);
    expect(oneSecond.bin-drawing.bin).toBeCloseTo(mine.simulation.passOutletRate,8);
    expect(oneSecond).toEqual(tick(drawing,1));
    expect(tick(drawing,20).bin).toBe(30);
  });
  it('migrates a v4 truck in mid-pour without re-booking ore already received by the bin',()=>{
    const s=firstArrivalWithHoistOff();
    const half=tick(s,4.25);
    const {grizzly:_grizzly,pass:_pass,...v4}=half;
    const old={...v4,version:4,bin:15};
    const restored=parseSave(old);
    expect(restored.version).toBe(8);
    expect(restored.pass).toEqual({settled:0,transit:[]});
    expect(restored.stopes[0].truck.cargo).toBe(15);
    expect(restored.bin).toBe(15);
    const finished=tick(restored,3);
    expect(finished.stopes[0].truck.cargo).toBe(0);
    expect(passInventory(finished)).toBe(15);
    expect(finished.bin).toBe(15);
    expect(tick(finished,12).bin).toBe(30);
    expect(mass(finished)).toBeCloseTo(3600,8);
  });
  it('validates the stored pass, arrivals and reserved receiving space on restore',()=>{
    const staged=ready();
    staged.stopes[0].broken-=30;staged.stopes[0].removed=30;
    staged.pass.transit=[{tonnes:30,arrivesAt:staged.time+2}];
    expect(parseSave(staged)).toEqual(staged);
    staged.pass.transit[0].arrivesAt=staged.time;
    expect(()=>parseSave(staged)).toThrow();
    staged.pass.transit[0].arrivesAt=staged.time+5;
    expect(()=>parseSave(staged)).toThrow();
    staged.pass.transit=[];
    staged.stopes[0].broken=530;staged.stopes[0].removed=70;
    staged.pass.settled=40;
    staged.stopes[0].truck={cargo:30,position:1};
    staged.stopes[0].unload={phase:'raise',load:30,progress:0};
    expect(()=>parseSave(staged)).toThrow('容量');
  });
  it('retains one boulder, waits for truck clearance, then transfers it once at the final impact',()=>{
    let s=tick(firstArrivalWithHoistOff(),6);
    expect(s.grizzly).toEqual({oversize:3,phase:'waiting',progress:0});
    expect(s.stopes[0].unload?.phase).toBe('lower');
    s=tick(s,5.75);
    expect(s.grizzly.phase).toBe('waiting');
    expect(s.stopes[0].truck.position).toBeGreaterThan(.75);
    s=tick(s,.25);
    expect(s.grizzly).toEqual({oversize:3,phase:'positioning',progress:0});
    s=tick(s,2);
    expect(s.grizzly.phase).toBe('breaking');
    s=tick(s,3);
    const working=s.grizzly;
    expect(working).toEqual({oversize:3,phase:'breaking',progress:.75});
    const stopped=tick(toggleSystem(s,'fan'),5);
    expect(stopped.grizzly).toEqual(working);
    const workingAgain=toggleSystem(stopped,'fan');
    const wet={...workingAgain,water:75};
    expect(tick(wet,.25).grizzly).toEqual(working);
    const saved=parseSave(JSON.parse(JSON.stringify(workingAgain)));
    const released=tick(saved,1);
    expect(released.grizzly).toEqual({oversize:0,phase:'retracting',progress:0});
    expect(released.pass.transit).toContainEqual({tonnes:3,arrivesAt:released.time+mine.simulation.passTransitSeconds});
    expect(tick(parseSave(released),2).grizzly.phase).toBe('idle');
    expect(tick(released,10).bin).toBe(30);
    expect(mass(released)).toBe(3600);
  });
  it('holds an incoming truck outside the tip until the hammer has returned to rest',()=>{
    const s=tick(firstArrivalWithHoistOff(),18),st=s.stopes[0];
    expect(s.grizzly.phase).toBe('retracting');
    st.broken-=30;st.removed+=30;st.truck={cargo:30,position:.46};
    const held=tick(parseSave(s),1);
    expect(held.stopes[0].truck.position).toBe(.47);
    expect(blockReason(held,id,'fill')).not.toBeNull();
    expect(tick(held,1).grizzly.phase).toBe('idle');
    expect(tick(held,1.25).stopes[0].truck.position).toBeGreaterThan(.47);
    const invalid=structuredClone(s);invalid.stopes[0].truck.position=1;
    expect(()=>parseSave(invalid)).toThrow('破碎臂');
  });
  it('keeps room downstream for the retained boulder even when the lower bin cannot accept ore',()=>{
    const s=firstArrivalWithHoistOff(),st=s.stopes[0];
    s.bin=180;s.pass.settled=30;s.surface=60;
    st.broken=300;st.removed=300; // This is the tenth 30 t load.
    const retained=tick(parseSave(s),6);
    expect(passInventory(retained)).toBe(57);
    expect(retained.grizzly.oversize).toBe(3);
    const overbooked=structuredClone(retained);
    overbooked.pass.settled+=1;overbooked.surface-=1;
    expect(()=>parseSave(overbooked)).toThrow('容量');
    const full=tick(parseSave(retained),20);
    expect(passInventory(full)).toBe(60);
    expect(full.grizzly.oversize).toBe(0);
    expect(full.bin).toBe(180);
    expect(mass(full)).toBe(3600);
  });
  it('restores pre-grizzly v5 saves late in a pour without reclassifying or duplicating received ore',()=>{
    const modern=firstArrivalWithHoistOff();
    const {grizzly:_grizzly,...old}=modern;
    const st=old.stopes[0],progress=.75;
    const delivered=30*throughGrateFraction(progress);
    st.unload={load:30,phase:'pour',progress};
    st.truck.cargo=30-delivered;
    old.pass.settled=delivered;
    const restored=parseSave({...old,version:5});
    const end=tick(restored,20);
    expect(end.bin).toBeCloseTo(30,8);
    expect(end.grizzly).toEqual({oversize:0,phase:'idle',progress:0});
    expect(mass(end)).toBeCloseTo(3600,8);
  });
  it('high water blocks active work and pump recovery resumes it',()=>{let s=initialState();s.systems.pump=false;s.water=66;s=act(s,id,'prepare');expect(s.stopes[0].job).toBeNull();s=toggleSystem(s,'pump');s=tick(s,5);s=act(s,id,'prepare');s=tick(s,1);const progress=s.stopes[0].job!.progress;s.systems.pump=false;s.water=70;s=tick(s,2);expect(s.stopes[0].job!.progress).toBe(progress);s=tick(toggleSystem(s,'pump'),30);expect(s.stopes[0].stage).toBe('raisePending');});
  it('bounds every inventory through all 120 buckets and 20 truckloads',()=>{
    let s=act(ready(),id,'muck');
    for(let i=0;i<8000 && s.surface<600;i++){
      s=tick(s,.25);
      expect(s.bin).toBeGreaterThanOrEqual(0);
      expect(s.bin).toBeLessThanOrEqual(mine.simulation.binCapacity);
      expect(passInventory(s)).toBeGreaterThanOrEqual(0);
      expect(passInventory(s)).toBeLessThanOrEqual(mine.simulation.passCapacity);
      expect(s.stopes[0].loader.cargo).toBeLessThanOrEqual(mine.simulation.loaderCapacity);
      expect(s.stopes[0].truck.cargo).toBeLessThanOrEqual(mine.simulation.truckCapacity);
      expect(mass(s)).toBeCloseTo(3600,6);
    }
    expect(s.surface).toBeCloseTo(600,7);
  });
  it('requires curing and explicit acceptance to unlock the next stope',()=>{let s=finishTransport(act(ready(),id,'muck'));s=tick(act(s,id,'fill'),15);expect(s.stopes[0].stage).toBe('curing');expect(blockReason(s,'S-02','prepare')).not.toBeNull();s=tick(s,25);expect(s.stopes[0].stage).toBe('review');expect(blockReason(s,'S-02','prepare')).not.toBeNull();s=act(s,id,'accept');expect(blockReason(s,'S-02','prepare')).toBeNull();});
  it('completes all six cycles with mass conservation and valid save',()=>{let s=initialState();for(const meta of mine.stopes){s=cycle(s,meta.id);expect(s.stopes.find(x=>x.id===meta.id)!.stage).toBe('complete');expect(mass(s)).toBeCloseTo(3600,6);expect(parseSave(JSON.parse(JSON.stringify(s)))).toEqual(s);}s=tick(s,10);expect(s.surface).toBeCloseTo(3600,6);expect(s.bin).toBeCloseTo(0,6);});
  it('rejects corrupt and structurally invalid saves',()=>{const s=initialState();s.surface=100;expect(()=>parseSave(s)).toThrow();expect(()=>parseSave({...initialState(),version:99})).toThrow();const t=initialState();t.stopes[1].stage='prepared';expect(()=>parseSave(t)).toThrow();const u=initialState();u.stopes[0].stage='complete';expect(()=>parseSave(u)).toThrow();const v=initialState();v.stopes[1].job={kind:'prepare',progress:1};expect(()=>parseSave(v)).toThrow();});
  it('speed changes preserve results and does not mutate inputs',()=>{const s=act(ready(),id,'muck');const original=JSON.stringify(s);let slow=s;for(let i=0;i<48;i++)slow=tick(slow,.25);const fast=tick(s,12);expect(fast).toEqual(slow);expect(JSON.stringify(s)).toBe(original);expect(tick(s,NaN)).toBe(s);});
});
