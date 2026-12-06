import {
  act, blockReason, clearance, initialState, jobBlocked, mine, parseSave, productionProgress, tick,
} from './engine';
import type { State, Stope, Action } from './engine';

export type ProductionCheckpoint='prepare'|'raise'|'raiseReview'|'cut'|'drill'|'recover'|'ventilate'|'inspect'|'muck'|'fill'|'cure'|'review';
const firstId=mine.stopes[0].id;
const cfg=mine.simulation;
const inspectionSeconds=Math.ceil(Math.log(100/cfg.inspectionThreshold)/cfg.contaminantDecay);
const boundaries:State[]=[];

function currentStope(s:State,id:string) {
  const st=s.stopes.find(area=>area.id===id);
  if(!st) throw new Error(`未知采场 ${id}`);
  return st;
}
function apply(s:State,id:string,action:Action) {
  const reason=blockReason(s,id,action);
  if(reason) throw new Error(reason);
  return act(s,id,action);
}
/** Construct a rehearsal by actually producing and hauling all preceding ore. */
function reach(start:State,id:string,checkpoint:ProductionCheckpoint,requestedPanel=1):State {
  let s=start;
  if(checkpoint==='prepare') return s;
  s=tick(apply(s,id,'prepare'),cfg.prepareDuration);
  if(checkpoint==='raise') return s;
  s=tick(apply(s,id,'startRaise'),cfg.raiseDuration);
  if(checkpoint==='raiseReview') return s;
  s=apply(s,id,'confirmRaise');
  if(checkpoint==='cut') return s;
  s=tick(apply(s,id,'cut'),cfg.cutDuration);
  for(let panel=1;panel<=cfg.panelsPerStope;panel++) {
    const selected=panel===requestedPanel;
    if(selected&&checkpoint==='drill') return s;
    s=tick(apply(s,id,'drill'),cfg.drillDuration);
    if(selected&&checkpoint==='recover') return s;
    s=apply(clearance(s,id,true),id,'blast');
    if(selected&&checkpoint==='ventilate') return s;
    s=tick(s,inspectionSeconds);
    if(selected&&checkpoint==='inspect') return s;
    s=apply(s,id,'inspect');
    if(selected&&checkpoint==='muck') return s;
    s=apply(s,id,'muck');
    // The compressed production clock uses normal bucket, truck and grizzly cycles.
    let elapsed=0;
    while(currentStope(s,id).job?.kind==='muck') {
      if(elapsed>3600) throw new Error('演练预演未完成出矿');
      s=tick(s,30);elapsed+=30;
    }
  }
  if(checkpoint==='fill') return s;
  s=tick(apply(s,id,'fill'),cfg.fillDuration);
  return checkpoint==='cure'?s:tick(s,cfg.cureDuration);
}
export function createProductionLesson(id:string,checkpoint:ProductionCheckpoint,requestedPanel=1):State {
  const index=mine.stopes.findIndex(st=>st.id===id);
  if(index<0) throw new Error(`未知采场 ${id}`);
  if(!Number.isInteger(requestedPanel)||requestedPanel<1||requestedPanel>cfg.panelsPerStope)
    throw new Error('演练起点的回采分区无效');
  boundaries[0]??=initialState();
  for(let i=1;i<=index;i++) {
    if(boundaries[i]) continue;
    const prior=mine.stopes[i-1].id;
    boundaries[i]=tick(apply(reach(boundaries[i-1],prior,'review'),prior,'accept'),60);
  }
  return parseSave(reach(boundaries[index],id,checkpoint,requestedPanel));
}
export function createMuckingLesson(id=firstId):State { return createProductionLesson(id,'muck'); }

export function firstTruckCheckpoint(st:Stope):'upcoming'|'loaded'|'passed' {
  if(st.stage!=='ready') return 'passed';
  const {panel,panels,legacyRelease}=productionProgress(st);
  const reserve=st.solid+st.broken+st.removed;
  const prior=legacyRelease?0:(panel-1)*reserve/panels;
  const target=prior+cfg.truckCapacity;
  if(st.removed<target || (st.removed===target && st.loader.cargo>0)) return 'upcoming';
  if(st.removed===target && st.truck.position===0 && st.truck.cargo===cfg.truckCapacity) return 'loaded';
  return 'passed';
}

export function firstTruckLoaded(state: State,id=firstId): boolean {
  return firstTruckCheckpoint(currentStope(state,id))==='loaded';
}

export function advanceLessonClock(state: State, seconds: number,id=firstId): State {
  let next = state;
  for (let left = seconds; left > 0 && !firstTruckLoaded(next,id); left -= .25) {
    next = tick(next, Math.min(.25,left));
  }
  return next;
}

export function nextUnloading(state: State, stopAtFirstTruck: boolean,id=firstId): State {
  const current = currentStope(state,id);
  if (stopAtFirstTruck && firstTruckLoaded(state,id)) return state;
  if (current.stage !== 'ready' || (current.job ? jobBlocked(state,current) : blockReason(state,current.id,'muck'))) return state;
  let next = current.job ? state : act(state,current.id,'muck');
  const cfg=mine.simulation;
  const limit=loaderCycleSeconds() + 2*cfg.truckLeg + dumpSeconds() + 2;
  for (let t=0; t<limit; t+=.25) {
    next=tick(next,.25);
    const st=currentStope(next,id);
    if (!st.job || jobBlocked(next,st) || (stopAtFirstTruck && firstTruckLoaded(next,id))) break;
    if (st.loader.phase==='tip' && st.loader.progress===0) break;
  }
  return next;
}

function loaderCycleSeconds() {
  return Object.values(mine.simulation.loaderSeconds).reduce((a,b)=>a+b,0);
}

function dumpSeconds() {
  const {raise, pour, lower} = mine.simulation.truckUnloadSeconds;
  return raise + pour + lower;
}

/** Advance the actual rehearsal to the next parked truck, preserving every transfer and interlock. */
export function nextTruckUnloading(state: State,id=firstId): State {
  const initial = currentStope(state,id);
  if (initial.unload || initial.stage !== 'ready' ||
      (initial.job ? jobBlocked(state,initial) : blockReason(state,initial.id,'muck'))) return state;
  let next = initial.job ? state : act(state,initial.id,'muck');
  const cfg = mine.simulation;
  const buckets = Math.ceil(cfg.truckCapacity/cfg.loaderCapacity);
  const limit = (buckets+1)*loaderCycleSeconds() + cfg.truckLeg*2 + 2;
  for (let seconds=0; seconds<limit; seconds+=.25) {
    next = tick(next,.25);
    const st = currentStope(next,id);
    if (st.unload || !st.job || jobBlocked(next,st)) break;
  }
  return next;
}

/** Reach an actual retained load with the truck clear and the boom still parked. */
export function nextGrizzlyBreaking(state:State,id=firstId):State {
  if(!state.systems.fan || state.water>=mine.simulation.waterLimit) return state;
  const st=currentStope(state,id);
  if(state.grizzly.phase==='positioning' || state.grizzly.phase==='breaking') return state;
  if(st.stage!=='ready' && state.grizzly.phase!=='waiting') return state;
  let next=state;
  if(st.stage==='ready' && !st.job) {
    if(blockReason(state,st.id,'muck')) return state;
    next=act(state,st.id,'muck');
  }
  const cfg=mine.simulation;
  const loading=Math.ceil(cfg.truckCapacity/cfg.loaderCapacity)*loaderCycleSeconds();
  const limit=3*(loading+2*cfg.truckLeg+dumpSeconds()+2)+cfg.truckLeg;
  for(let elapsed=0;elapsed<limit;elapsed+=.25) {
    next=tick(next,.25);
    if(next.grizzly.phase==='positioning') return next;
    const truck=currentStope(next,id);
    if((!truck.job && next.grizzly.phase==='idle') || next.water>=cfg.waterLimit) break;
    if(!next.systems.hoist && truck.truck.position===1 && !truck.unload && jobBlocked(next,truck)) break;
  }
  return state;
}
