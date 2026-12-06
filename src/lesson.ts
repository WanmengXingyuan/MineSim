import {
  act, blockReason, clearance, initialState, mine, parseSave, tick,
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
