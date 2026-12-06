import {describe,it,expect} from 'vitest';
import {act,blockReason,clearance,initialState,mine,parseSave,tick,toggleSystem} from './engine';
import type {State} from './engine';
const id='S-01';
function drilled(){let s=initialState();s=tick(act(s,id,'prepare'),13);return tick(act(s,id,'drill'),15);}
function blasted(){return act(clearance(drilled(),id,true),id,'blast');}
function ready(){return act(tick(blasted(),12),id,'inspect');}
function mass(s:State) {
  return s.stopes.reduce((n,st) => n + st.solid + st.broken + st.loader.cargo + st.truck.cargo, 0)
    + s.bin + s.skip.cargo + s.surface;
}
function finishTransport(state: State) {
  let s = state;
  // Model S-01 through 120 individual bucket trips as well as shaft clearing time.
  for(let i=0;i<24;i++) s=tick(s,60);
  return s;
}
function cycle(s:State,id:string){s=tick(act(s,id,'prepare'),13);s=tick(act(s,id,'drill'),15);s=act(clearance(s,id,true),id,'blast');s=act(tick(s,12),id,'inspect');s=finishTransport(act(s,id,'muck'));s=tick(act(s,id,'fill'),15);s=tick(s,25);return act(s,id,'accept');}
describe('engineering teaching state machine',()=>{
  it('rejects out-of-order actions and locked stopes',()=>{const s=act(initialState(),id,'blast');expect(s.stopes[0].stage).toBe('planned');expect(blockReason(s,'S-02','prepare')).toContain('S-01');});
  it('requires clearance before blasting, preserving mass through the blast',()=>{const d=drilled();expect(blockReason(d,id,'blast')).toContain('撤人');const s=blasted();expect(s.stopes[0].solid).toBe(0);expect(s.stopes[0].broken).toBe(600);expect(mass(s)).toBe(3600);});
  it('never automatically grants re-entry after elapsed time',()=>{let s=blasted();expect(blockReason(s,id,'inspect')).toContain('污染');s=tick(s,20);expect(s.stopes[0].stage).toBe('ventilating');expect(s.stopes[0].inspected).toBe(false);expect(act(s,id,'inspect').stopes[0].stage).toBe('ready');});
  it('does not clear contamination with fan off',()=>{const s=tick(toggleSystem(blasted(),'fan'),30);expect(s.stopes[0].contaminant).toBe(100);expect(blockReason(s,id,'inspect')).toContain('通风');});
  it('revokes re-entry and cancels mucking after ventilation loss',()=>{let s=tick(act(ready(),id,'muck'),2);const removed=s.stopes[0].removed;s=toggleSystem(s,'fan');s=tick(s,10);expect(s.stopes[0].stage).toBe('ventilating');expect(s.stopes[0].inspected).toBe(false);expect(s.stopes[0].removed).toBe(removed);s=toggleSystem(s,'fan');expect(blockReason(s,id,'muck')).not.toBeNull();s=act(s,id,'inspect');expect(blockReason(s,id,'muck')).toBeNull();});
  it('buffers ore until the bin fills, holding the last load until the hoist resumes',()=>{
    const off=finishTransport(toggleSystem(act(ready(),id,'muck'),'hoist'));
    expect(off.bin).toBe(mine.simulation.binCapacity);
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
    s=tick(s,20);
    expect(s.surface).toBe(600);
    expect(s.stopes[0].stage).toBe('empty');
    expect(mass(s)).toBe(3600);
  });
  it('restores a stopped loaded skip without double booking ore',()=>{
    let s=act(ready(),id,'muck');
    for(let step=0;step<240 && s.skip.cargo===0;step++) s=tick(s,.25);
    expect(s.skip.cargo).toBeGreaterThan(0);
    expect(s.skip.cargo).toBeLessThanOrEqual(mine.simulation.skipCapacity);
    const stopped=tick(toggleSystem(s,'hoist'),5);
    expect(stopped.skip).toEqual(s.skip);
    expect(parseSave(JSON.parse(JSON.stringify(stopped)))).toEqual(stopped);
    expect(mass(stopped)).toBe(3600);
  });
  it('migrates an in-progress v1 save while preserving every stock',()=>{
    const state=ready();
    const {skip: _skip,...old}=state;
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
    const old={...modern,version:2,stopes:modern.stopes.map(({loader: _loader,unload: _unload,...rest})=>rest)};
    const migrated=parseSave(old);
    expect(migrated.stopes[0].loader).toEqual({phase:'scoop',progress:0,cargo:0});
    const moved=tick(migrated,.25);
    expect(moved.stopes[0].truck.position).toBeGreaterThan(.5);
    expect(moved.stopes[0].broken).toBe(570);
    expect(mass(moved)).toBe(3600);
  });
  it('high water blocks active work and pump recovery resumes it',()=>{let s=initialState();s.systems.pump=false;s.water=66;s=act(s,id,'prepare');expect(s.stopes[0].job).toBeNull();s=toggleSystem(s,'pump');s=tick(s,5);s=act(s,id,'prepare');s=tick(s,1);const progress=s.stopes[0].job!.progress;s.systems.pump=false;s.water=70;s=tick(s,2);expect(s.stopes[0].job!.progress).toBe(progress);s=tick(toggleSystem(s,'pump'),30);expect(s.stopes[0].stage).toBe('prepared');});
  it('bounds every inventory through all 120 buckets and 20 truckloads',()=>{
    let s=act(ready(),id,'muck');
    for(let i=0;i<5600 && s.surface<600;i++){
      s=tick(s,.25);
      expect(s.bin).toBeGreaterThanOrEqual(0);
      expect(s.bin).toBeLessThanOrEqual(mine.simulation.binCapacity);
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
