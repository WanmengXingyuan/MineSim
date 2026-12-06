import { expect, it } from 'vitest';
import { act, initialState, tick, toggleSystem } from './engine';
import { advanceLessonClock, createMuckingLesson, firstTruckLoaded, nextUnloading } from './lesson';

it('starts the rehearsal before the first load and keeps each rehearsal independent', () => {
  const lesson = createMuckingLesson();
  const first = lesson.stopes[0];
  expect(first.stage).toBe('ready');
  expect(first.inspected).toBe(true);
  expect(first.broken).toBe(600);
  expect(first.loader.cargo + first.truck.cargo + lesson.bin + lesson.skip.cargo + lesson.surface).toBe(0);
  const moved = tick(act(lesson, first.id, 'muck'), .25);
  expect(moved.stopes[0].loader).toEqual({ phase:'scoop', progress:.25, cargo:0 });
  expect(moved.stopes[0].broken).toBe(600);
  const carrying=tick(moved,.75);
  expect(carrying.stopes[0].broken).toBe(595);
  expect(carrying.stopes[0].loader.cargo).toBe(5);
  expect(carrying.stopes[0].truck.cargo).toBe(0);
  expect(createMuckingLesson()).toEqual(lesson);
  expect(initialState().stopes[0].stage).toBe('planned');
});

it('seeks to real successive tipping phases, respecting the interlock and first-truck checkpoint', () => {
  let s=createMuckingLesson();
  const stopped=toggleSystem(s,'fan');
  expect(nextUnloading(stopped,true)).toBe(stopped);
  for(let bucket=0;bucket<6;bucket++){
    s=nextUnloading(s,true);
    expect(s.stopes[0].loader).toEqual({phase:'tip',progress:0,cargo:5});
    expect(s.stopes[0].truck.cargo).toBe(bucket*5);
    s=tick(s,.25);
    expect(s.stopes[0].loader.progress).toBe(.25);
  }
  s=nextUnloading(s,true);
  expect(firstTruckLoaded(s)).toBe(true);
  expect(s.stopes[0].broken).toBe(570);
});

it('stops a fast lesson frame at the sixth bucket, then lets ordinary playback clear the bay', () => {
  const start=act(createMuckingLesson(),'S-01','muck');
  const before=tick(start,44.75);
  expect(firstTruckLoaded(before)).toBe(false);
  // A 250 ms UI interval at 12× requests three simulated seconds.
  const snapshot=advanceLessonClock(before,3);
  expect(snapshot.time-start.time).toBe(45);
  expect(firstTruckLoaded(snapshot)).toBe(true);
  expect(snapshot.stopes[0].loader).toEqual({phase:'return',progress:0,cargo:0});
  expect(snapshot.stopes[0].truck).toEqual({position:0,cargo:30});
  expect(snapshot.stopes[0].broken).toBe(570);
  expect(snapshot.bin+snapshot.skip.cargo+snapshot.surface).toBe(0);
  expect(advanceLessonClock(snapshot,3)).toBe(snapshot);
  const resumed=tick(snapshot,3);
  expect(firstTruckLoaded(resumed)).toBe(false);
  expect(resumed.stopes[0].truck.position).toBeGreaterThan(0);
  expect(resumed.stopes[0].truck.cargo).toBe(30);
});
