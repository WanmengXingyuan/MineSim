import {
  act, blockReason, clearance, initialState, jobBlocked, mine, parseSave, tick,
} from './engine';
import type { Action, State } from './engine';

/** Rehearsal starts at a reachable handover, with the site cleared for mucking. */
export function createMuckingLesson(): State {
  const id = mine.stopes[0].id;
  const cfg = mine.simulation;
  function apply(state: State, action: Action) {
    const reason = blockReason(state, id, action);
    if (reason) throw new Error(reason);
    return act(state, id, action);
  }

  let simulation = tick(apply(initialState(), 'prepare'), cfg.prepareDuration);
  simulation = tick(apply(simulation, 'drill'), cfg.drillDuration);
  simulation = apply(clearance(simulation, id, true), 'blast');
  const inspectionTime = Math.ceil(Math.log(100 / cfg.inspectionThreshold) / cfg.contaminantDecay);
  simulation = tick(simulation, inspectionTime);
  return parseSave(apply(simulation, 'inspect'));
}

export function firstTruckLoaded(state: State): boolean {
  const st = state.stopes[0];
  return st.removed === mine.simulation.truckCapacity && st.truck.position === 0
    && st.truck.cargo === mine.simulation.truckCapacity;
}

export function advanceLessonClock(state: State, seconds: number): State {
  let next = state;
  for (let left = seconds; left > 0 && !firstTruckLoaded(next); left -= .25) {
    next = tick(next, Math.min(.25,left));
  }
  return next;
}

export function nextUnloading(state: State, stopAtFirstTruck: boolean): State {
  const current = state.stopes[0];
  if (stopAtFirstTruck && firstTruckLoaded(state)) return state;
  if (current.stage !== 'ready' || (current.job ? jobBlocked(state,current) : blockReason(state,current.id,'muck'))) return state;
  let next = current.job ? state : act(state,current.id,'muck');
  const cfg=mine.simulation;
  const limit=loaderCycleSeconds() + 2*cfg.truckLeg + dumpSeconds() + 2;
  for (let t=0; t<limit; t+=.25) {
    next=tick(next,.25);
    const st=next.stopes[0];
    if (!st.job || jobBlocked(next,st) || (stopAtFirstTruck && firstTruckLoaded(next))) break;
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
export function nextTruckUnloading(state: State): State {
  const initial = state.stopes[0];
  if (initial.unload || initial.stage !== 'ready' ||
      (initial.job ? jobBlocked(state,initial) : blockReason(state,initial.id,'muck'))) return state;
  let next = initial.job ? state : act(state,initial.id,'muck');
  const cfg = mine.simulation;
  const buckets = Math.ceil(cfg.truckCapacity/cfg.loaderCapacity);
  const limit = (buckets+1)*loaderCycleSeconds() + cfg.truckLeg*2 + 2;
  for (let seconds=0; seconds<limit; seconds+=.25) {
    next = tick(next,.25);
    const st = next.stopes[0];
    if (st.unload || !st.job || jobBlocked(next,st)) break;
  }
  return next;
}

/** Reach an actual retained load with the truck clear and the boom still parked. */
export function nextGrizzlyBreaking(state:State):State {
  if(!state.systems.fan || state.water>=mine.simulation.waterLimit) return state;
  const st=state.stopes[0];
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
    const truck=next.stopes[0];
    if((!truck.job && next.grizzly.phase==='idle') || next.water>=cfg.waterLimit) break;
    if(!next.systems.hoist && truck.truck.position===1 && !truck.unload && jobBlocked(next,truck)) break;
  }
  return state;
}
