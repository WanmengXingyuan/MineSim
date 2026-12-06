import {describe,it,expect} from 'vitest';
import {act,blockReason,clearance,initialState,mine,parseSave,tick,toggleSystem} from './engine';
import type {State} from './engine';
const id='S-01';
function drilled(){let s=initialState();s=tick(act(s,id,'prepare'),13);return tick(act(s,id,'drill'),15);}
function blasted(){return act(clearance(drilled(),id,true),id,'blast');}
function ready(){return act(tick(blasted(),12),id,'inspect');}
function mass(s:State){return s.stopes.reduce((n,x)=>n+x.solid+x.broken,0)+s.bin+s.surface+s.skip.cargo+s.stopes.reduce((n,st)=>n+st.truck.cargo,0);}
function finishTransport(state: State) {
  let s = state;
  for(let i=0;i<6;i++) s=tick(s,60);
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
  it('restores a loaded truck and a stopped loaded skip without double booking ore',()=>{
    let s=tick(act(ready(),id,'muck'),.25);
    expect(s.stopes[0].truck.cargo).toBe(30);
    expect(s.bin+s.surface).toBe(0);
    s=tick(s,3.25);
    expect(s.skip.cargo).toBe(20);
    const stopped=tick(toggleSystem(s,'hoist'),5);
    expect(stopped.skip).toEqual(s.skip);
    expect(parseSave(JSON.parse(JSON.stringify(stopped)))).toEqual(stopped);
    expect(mass(stopped)).toBe(3600);
  });
  it('migrates an in-progress v1 save while preserving every stock',()=>{
    const state=ready();
    const {skip: _skip,...old}=state;
    const legacy={...old,version:1,bin:7.5,surface:22.5,stopes:old.stopes.map(({truck: _truck,...st})=>st)};
    Object.assign(legacy.stopes[0],{broken:570,removed:30,job:{kind:'muck',progress:5}});
    const migrated=parseSave(legacy);
    expect(migrated.skip.cargo).toBe(0);
    expect(migrated.bin).toBe(7.5);
    expect(finishTransport(migrated).surface).toBe(600);
  });
  it('high water blocks active work and pump recovery resumes it',()=>{let s=initialState();s.systems.pump=false;s.water=66;s=act(s,id,'prepare');expect(s.stopes[0].job).toBeNull();s=toggleSystem(s,'pump');s=tick(s,5);s=act(s,id,'prepare');s=tick(s,1);const progress=s.stopes[0].job!.progress;s.systems.pump=false;s.water=70;s=tick(s,2);expect(s.stopes[0].job!.progress).toBe(progress);s=tick(toggleSystem(s,'pump'),30);expect(s.stopes[0].stage).toBe('prepared');});
  it('bounds mine-bin capacity at every transport step',()=>{let s=act(ready(),id,'muck');for(let i=0;i<1200;i++){s=tick(s,.25);expect(s.bin).toBeGreaterThanOrEqual(0);expect(s.bin).toBeLessThanOrEqual(mine.simulation.binCapacity);expect(mass(s)).toBeCloseTo(3600,6);}expect(s.surface).toBeCloseTo(600,7);});
  it('requires curing and explicit acceptance to unlock the next stope',()=>{let s=finishTransport(act(ready(),id,'muck'));s=tick(act(s,id,'fill'),15);expect(s.stopes[0].stage).toBe('curing');expect(blockReason(s,'S-02','prepare')).not.toBeNull();s=tick(s,25);expect(s.stopes[0].stage).toBe('review');expect(blockReason(s,'S-02','prepare')).not.toBeNull();s=act(s,id,'accept');expect(blockReason(s,'S-02','prepare')).toBeNull();});
  it('completes all six cycles with mass conservation and valid save',()=>{let s=initialState();for(const meta of mine.stopes){s=cycle(s,meta.id);expect(s.stopes.find(x=>x.id===meta.id)!.stage).toBe('complete');expect(mass(s)).toBeCloseTo(3600,6);expect(parseSave(JSON.parse(JSON.stringify(s)))).toEqual(s);}s=tick(s,10);expect(s.surface).toBeCloseTo(3600,6);expect(s.bin).toBeCloseTo(0,6);});
  it('rejects corrupt and structurally invalid saves',()=>{const s=initialState();s.surface=100;expect(()=>parseSave(s)).toThrow();expect(()=>parseSave({...initialState(),version:99})).toThrow();const t=initialState();t.stopes[1].stage='prepared';expect(()=>parseSave(t)).toThrow();const u=initialState();u.stopes[0].stage='complete';expect(()=>parseSave(u)).toThrow();const v=initialState();v.stopes[1].job={kind:'prepare',progress:1};expect(()=>parseSave(v)).toThrow();});
  it('speed changes preserve results and does not mutate inputs',()=>{const s=act(ready(),id,'muck');const original=JSON.stringify(s);let slow=s;for(let i=0;i<48;i++)slow=tick(slow,.25);const fast=tick(s,12);expect(fast).toEqual(slow);expect(JSON.stringify(s)).toBe(original);expect(tick(s,NaN)).toBe(s);});
});
