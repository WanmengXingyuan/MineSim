import { expect, it } from 'vitest';
import { act, initialState, tick } from './engine';
import { createMuckingLesson } from './lesson';

it('starts the rehearsal before the first load and keeps each rehearsal independent', () => {
  const lesson = createMuckingLesson();
  const first = lesson.stopes[0];
  expect(first.stage).toBe('ready');
  expect(first.inspected).toBe(true);
  expect(first.broken).toBe(600);
  expect(first.truck.cargo + lesson.bin + lesson.skip.cargo + lesson.surface).toBe(0);
  const moved = tick(act(lesson, first.id, 'muck'), .25);
  expect(moved.stopes[0].truck.cargo).toBe(30);
  expect(moved.stopes[0].broken).toBe(570);
  expect(createMuckingLesson()).toEqual(lesson);
  expect(initialState().stopes[0].stage).toBe('planned');
});
