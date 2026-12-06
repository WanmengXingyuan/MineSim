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
