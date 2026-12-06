import { expect, it } from 'vitest';
import { act, clearance, initialState, mine, tick, toggleSystem } from './engine';
import { createProductionLesson } from './lesson';
import { committedBlast, currentObservation } from './blastObservation';
import { createPlaybackClock } from './playbackClock';

it.each([['prepare', 'heading'], ['cut', 'slot']] as const)('observes %s once, including a delayed timer that crosses the entire event', (job, kind) => {
  const start = act(createProductionLesson('S-01', job), 'S-01', job);
  const duration = job === 'prepare' ? mine.simulation.prepareDuration : mine.simulation.cutDuration;
  const before = tick(start, duration * .5);
  expect(committedBlast(start, before)).toBeNull();
  const stopped = toggleSystem(before, 'fan');
  expect(committedBlast(stopped, tick(stopped, duration))).toBeNull();
  for (const elapsed of [duration * .15, duration]) {
    const after = tick(before, elapsed);
    expect(committedBlast(before, after)).toEqual({kind, stopeId:'S-01', panel:1});
    expect(committedBlast(after, tick(after, duration))).toBeNull();
  }
});

it('observes only an authorized production blast and selects its actual district', () => {
  const before = createProductionLesson('S-01', 'recover', 3);
  expect(committedBlast(before, act(before, 'S-01', 'blast'))).toBeNull();
  const ready = clearance(before, 'S-01', true);
  const after = act(ready, 'S-01', 'blast');
  expect(committedBlast(ready, after)).toEqual({kind:'production', stopeId:'S-01', panel:3});
  expect(committedBlast(after, tick(after, 12))).toBeNull();
  expect(currentObservation(after.stopes[0])).toEqual({kind:'production', stopeId:'S-01', panel:3});
});

it('can preview a locked stope without consuming ore or modifying logs, time or prerequisites', () => {
  const state = initialState();
  const snapshot = structuredClone(state);
  expect(currentObservation(state.stopes[5])).toEqual({kind:'heading', stopeId:'S-06', panel:1});
  expect(state).toEqual(snapshot);
});

it('binds an automatic observation to the working stope on either level', () => {
  for (const {id} of mine.stopes) {
    const before = createProductionLesson(id, 'cut');
    const working = act(before, id, 'cut');
    const after = tick(working, mine.simulation.cutDuration);
    expect(committedBlast(working, after)).toEqual({kind:'slot', stopeId:id, panel:1});
  }
});

it('preserves fractional production time across an independent replay at 12×', () => {
  const clock = createPlaybackClock(12, 0);
  expect(clock.poll(28)).toBe(.25);
  clock.hold(37);
  clock.rebase(9037);
  expect(clock.poll(9042)).toBe(.25);
  expect(clock.poll(9043)).toBe(0);
});
