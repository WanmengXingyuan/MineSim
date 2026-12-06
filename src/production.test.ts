import {expect,it} from 'vitest';
import {act,blockReason,clearance,developmentPhase,developmentPhaseProgress,initialState,mine,parseSave,passInventory,productionProgress,tick,toggleSystem} from './engine';
import {stopeStatus} from './stopeStatus';
import {createProductionLesson,firstTruckLoaded,nextGrizzlyBreaking,nextTruckUnloading} from './lesson';
import type {ProductionCheckpoint} from './lesson';
import type {State} from './engine';

const id='S-01', cfg=mine.simulation;
function conserved(s:State) {
  return s.stopes.reduce((sum,st)=>sum+st.solid+st.broken+st.loader.cargo+st.truck.cargo,0)
    +s.grizzly.oversize+passInventory(s)+s.bin+s.skip.cargo+s.surface;
}

it.each(['prepare','cut'] as const)('opens the rock only at the %s blast and logs each event once across pauses and saves',kind=>{
  const duration=kind==='prepare'?cfg.prepareDuration:cfg.cutDuration;
  const opening=kind==='prepare'?'headingOpening':'slotOpening';
  const jobName=kind==='prepare'?'掘进':'切割';
  let s=act(createProductionLesson(id,kind),id,kind);
  const current=()=>s.stopes[0];
  const events=()=>s.logs.filter(item=>item.text.includes(jobName+'爆破')).length;
  expect(developmentPhase(current())).toBe('drilling');
  expect(stopeStatus(s,current())).toBe(jobName+'凿岩');
  s=tick(s,duration*.45);
  expect(developmentPhase(current())).toBe('withdrawn');
  expect(productionProgress(current())[opening]).toBe(0);
  s=tick(toggleSystem(s,'fan'),duration);
  expect(developmentPhase(current())).toBe('withdrawn');
  expect(events()).toBe(0);
  s=tick(toggleSystem(parseSave(s),'fan'),duration*.15);
  expect(developmentPhase(current())).toBe('blast');
  expect(developmentPhaseProgress(current())).toBeCloseTo(0);
  expect(stopeStatus(s,current())).toBe(jobName+'爆破');
  expect(productionProgress(current())[opening]).toBe(1);
  expect(events()).toBe(1);
  s=tick(parseSave(s),duration*.07);
  expect(developmentPhaseProgress(current())).toBeCloseTo(.5);
  s=tick(s,duration*.12);
  expect(developmentPhase(current())).toBe('clearance');
  expect(stopeStatus(s,current())).toBe('爆后通风');
  expect(current().inspected).toBe(false);
  s=tick(parseSave(s),duration);
  expect(events()).toBe(1);
  expect(current().solid).toBe(600);
  expect(current().broken).toBe(0);
  expect(developmentPhase(current())).toBeNull();
  expect(productionProgress(current())[opening]).toBe(1);
});

it('forms the working openings before cutting, and pauses their construction during a site interlock',()=>{
  let s=initialState();
  expect(blockReason(s,id,'cut')).toBeTruthy();
  s=tick(act(s,id,'prepare'),cfg.prepareDuration*.5);
  expect(productionProgress(s.stopes[0]).prep).toBeCloseTo(.5);
  expect(productionProgress(s.stopes[0])).toMatchObject({cut:0,fill:0,released:0});
  s=tick(s,cfg.prepareDuration*.5);
  expect(blockReason(s,id,'drill')).toBeTruthy();
  s=tick(act(s,id,'startRaise'),cfg.raiseDuration);
  s=act(s,id,'confirmRaise');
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
    if(panel>1) {
      // At the quickest possible handover the previous tail truck still has
      // two seconds of returning left when this panel is released.
      const position=s.stopes[0].truck.position;
      expect(position).toBeCloseTo(1-cfg.drillDuration/cfg.truckLeg);
      const stopped=tick(toggleSystem(s,'fan'),1);
      expect(stopped.stopes[0].truck.position).toBe(position);
      expect(tick(parseSave(s),1).stopes[0].truck.position).toBeCloseTo(position-1/cfg.truckLeg);
      expect(tick(s,2).stopes[0].truck.position).toBe(0);
    }
    expect(s.stopes[0].broken).toBe(200);
    expect(s.stopes[0].solid).toBe(600-200*panel);
    expect(blockReason(s,id,'inspect')).toBeTruthy();
    s=act(tick(s,12),id,'inspect');
    expect(blockReason(s,id,'fill')).toBeTruthy();
    s=act(s,id,'muck');
    expect(s.stopes[0].job!.progress).toBe(0);
    const loads:number[]=[];
    for(let step=0;step<3200 && s.stopes[0].job;step++){
      const old=s.stopes[0].unload;
      s=tick(s,.25);
      const unload=s.stopes[0].unload;
      if(!old&&unload) loads.push(unload.load);
      if(unload?.phase==='lower' && loads.length===7) expect(s.stopes[0].job!.progress).toBe(100);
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

it('restores the current panel haul percentage from its ledger and holds an interrupted haul until released',()=>{
  const first=nextTruckUnloading(createProductionLesson(id,'muck',2),id);
  const moved=tick(first,9);
  const st=moved.stopes[0];
  expect(st.truck.position).toBeGreaterThan(0);
  expect(st.job!.progress).toBe(15);
  st.job!.progress=100*230/600; // v0.5.0 stored the cumulative percentage.
  const restored=parseSave(moved);
  expect(restored.stopes[0].job!.progress).toBe(15);
  let waiting=toggleSystem(restored,'fan');
  waiting=tick(toggleSystem(waiting,'fan'),12);
  expect(waiting.stopes[0].truck.position).toBe(st.truck.position);
  waiting=tick(act(waiting,id,'inspect'),1);
  expect(waiting.stopes[0].truck.position).toBe(st.truck.position);
  expect(tick(act(waiting,id,'muck'),1).stopes[0].truck.position).toBeCloseTo(st.truck.position-1/cfg.truckLeg);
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
    prepare:'planned',raise:'raisePending',raiseReview:'raiseReview',cut:'prepared',drill:'cut',recover:'drilled',ventilate:'ventilating',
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
  expect(restored.stopes[1].job!.progress).toBe(2.5);
  const after=tick(restored,4);
  expect(after.grizzly.oversize).toBe(0);
  expect(conserved(after)).toBe(3600);
});
