import {expect,it} from 'vitest';
import {act,blockReason,clearance,initialState,mine,parseSave,passInventory,productionProgress,tick,toggleSystem} from './engine';
import {createProductionLesson,firstTruckLoaded,nextGrizzlyBreaking,nextTruckUnloading} from './lesson';
import type {ProductionCheckpoint} from './lesson';
import type {State} from './engine';

const id='S-01', cfg=mine.simulation;
function conserved(s:State) {
  return s.stopes.reduce((sum,st)=>sum+st.solid+st.broken+st.loader.cargo+st.truck.cargo,0)
    +s.grizzly.oversize+passInventory(s)+s.bin+s.skip.cargo+s.surface;
}

it('forms the working openings before cutting, and pauses their construction during a site interlock',()=>{
  let s=initialState();
  expect(blockReason(s,id,'cut')).toBeTruthy();
  s=tick(act(s,id,'prepare'),cfg.prepareDuration*.5);
  expect(productionProgress(s.stopes[0]).prep).toBeCloseTo(.5);
  expect(productionProgress(s.stopes[0])).toMatchObject({cut:0,fill:0,released:0});
  s=tick(s,cfg.prepareDuration*.5);
  expect(blockReason(s,id,'drill')).toBeTruthy();
  s=tick(act(s,id,'cut'),cfg.cutDuration*.5);
  const cut=productionProgress(s.stopes[0]).cut;
  expect(cut).toBeCloseTo(.5);
  s=tick(toggleSystem(s,'fan'),20);
  expect(productionProgress(s.stopes[0]).cut).toBe(cut);
  s=tick(toggleSystem(parseSave(s),'fan'),cfg.cutDuration*.5);
  expect(productionProgress(s.stopes[0])).toMatchObject({prep:1,cut:1,panel:1,released:0});
  expect(s.stopes[0].solid).toBe(600);
});

it('releases, ventilates and draws three independent production panels before opening backfill',()=>{
  let s=createProductionLesson(id,'drill');
  for(let panel=1;panel<=cfg.panelsPerStope;panel++){
    const st=s.stopes[0];
    expect(productionProgress(st)).toMatchObject({panel,released:panel-1,drill:0});
    s=tick(act(s,id,'drill'),cfg.drillDuration);
    expect(blockReason(s,id,'blast')).toBeTruthy();
    s=act(clearance(s,id,true),id,'blast');
    expect(s.stopes[0].broken).toBe(200);
    expect(s.stopes[0].solid).toBe(600-200*panel);
    expect(blockReason(s,id,'inspect')).toBeTruthy();
    s=act(tick(s,12),id,'inspect');
    expect(blockReason(s,id,'fill')).toBeTruthy();
    s=act(s,id,'muck');
    const loads:number[]=[];
    for(let step=0;step<3200 && s.stopes[0].job;step++){
      const old=s.stopes[0].unload;
      s=tick(s,.25);
      const unload=s.stopes[0].unload;
      if(!old&&unload) loads.push(unload.load);
      expect(conserved(s)).toBeCloseTo(3600,7);
    }
    expect(loads).toEqual([30,30,30,30,30,30,20]);
    expect(s.stopes[0].stage).toBe(panel<3?'cut':'empty');
    expect(parseSave(s)).toEqual(s);
  }
  s=tick(act(s,id,'fill'),cfg.fillDuration/2);
  expect(productionProgress(s.stopes[0]).fill).toBeCloseTo(.5);
  s=tick(s,cfg.fillDuration/2+cfg.cureDuration/2);
  expect(productionProgress(s.stopes[0]).cure).toBeCloseTo(.5);
  expect(blockReason(s,'S-02','prepare')).toBeTruthy();
  const complete=act(tick(s,cfg.cureDuration/2),id,'accept');
  expect(blockReason(complete,'S-02','prepare')).toBeNull();
});

it('reaches all six teaching stopes by normal commands with correct source, load, screening and predecessor accounting',()=>{
  for(const [i,meta] of mine.stopes.entries()) {
    const s=createProductionLesson(meta.id,'muck');
    expect(s.stopes.slice(0,i).every(st=>st.stage==='complete')).toBe(true);
    expect(s.surface).toBe(i*600);
    const start=act(s,meta.id,'muck');
    const loaded=tick(start,45);
    expect(firstTruckLoaded(loaded,meta.id)).toBe(true);
    expect(loaded.stopes[i].broken).toBe(170);
    const delivery=nextTruckUnloading(loaded,meta.id);
    expect(delivery.stopes[i].unload?.load).toBe(30);
    const breakage=nextGrizzlyBreaking(delivery,meta.id);
    expect(breakage.grizzly).toEqual({phase:'positioning',oversize:3,progress:0});
    expect(parseSave(breakage)).toEqual(breakage);
    const finish=createProductionLesson(meta.id,'review');
    expect(finish.stopes[i].cure).toBe(100);
    expect(conserved(finish)).toBe(3600);
  }
});

it('reaches each rehearsal handover without changing a prior lesson or its cached boundary',()=>{
  const checkpoints:Partial<Record<ProductionCheckpoint,string>>={
    prepare:'planned',cut:'prepared',drill:'cut',recover:'drilled',ventilate:'ventilating',
    inspect:'ventilating',muck:'ready',fill:'empty',cure:'curing',review:'review',
  };
  for(const [key,stage] of Object.entries(checkpoints)){
    const s=createProductionLesson('S-06',key as ProductionCheckpoint);
    expect(s.stopes[5].stage).toBe(stage);
    expect(conserved(s)).toBe(3600);
    expect(parseSave(s)).toEqual(s);
    if(key==='inspect') expect(blockReason(s,'S-06','inspect')).toBeNull();
    if(key==='ventilate') expect(blockReason(s,'S-06','inspect')).toBeTruthy();
    s.stopes[0].removed=0;
  }
});

it('restores v6 in-progress drilling and a historical non-S01 fine-only load partway through unloading',()=>{
  const drilling=initialState();
  drilling.stopes[0].stage='prepared';
  drilling.stopes[0].job={kind:'drill',progress:50};
  const resume=parseSave({...drilling,version:6});
  expect(resume.stopes[0].stage).toBe('cut');
  expect(productionProgress(resume.stopes[0])).toMatchObject({cut:1,drill:.5});
  const old=createProductionLesson('S-02','muck');
  const st=old.stopes[1];
  Object.assign(st,{solid:0,broken:570,removed:30,truck:{position:1,cargo:15},
    unload:{phase:'pour',progress:.5625,load:30},job:{kind:'muck',progress:2.5}});
  old.pass.transit.push({tonnes:15,arrivesAt:old.time+2});
  const restored=parseSave({...old,version:6});
  expect(restored.stopes[1].unload?.legacyFines).toBe(true);
  const after=tick(restored,4);
  expect(after.grizzly.oversize).toBe(0);
  expect(conserved(after)).toBe(3600);
});
