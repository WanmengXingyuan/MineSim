import { expect, it } from 'vitest';
import { act, initialState, mine, parseSave, passInventory, tick, toggleSystem } from './engine';
import { advanceLessonClock, createMuckingLesson, createProductionLesson, firstTruckCheckpoint, firstTruckLoaded, nextGrizzlyBreaking, nextUnloading, nextTruckUnloading } from './lesson';
import { createPlaybackClock } from './playbackClock';

it('reaches later panels through earlier production while preserving the selected stope and first-panel default',()=>{
  const id='S-06',size=mine.stopes[5].reserve/mine.simulation.panelsPerStope;
  for(const panel of [1,2,3]) {
    const before=createProductionLesson(id,'recover',panel);
    expect(before.stopes.slice(0,5).every(st=>st.stage==='complete')).toBe(true);
    expect(before.stopes[5]).toMatchObject({stage:'drilled',removed:(panel-1)*size,solid:(4-panel)*size,broken:0});
    const after=createProductionLesson(id,'muck',panel);
    expect(after.stopes[5]).toMatchObject({stage:'ready',removed:(panel-1)*size,solid:(3-panel)*size,broken:size});
    expect(after.time).toBeGreaterThan(before.time);
  }
  expect(createProductionLesson(id,'recover').stopes[5].removed).toBe(0);
  expect(()=>createProductionLesson(id,'recover',4)).toThrow();
});

it('starts the rehearsal before the first load and keeps each rehearsal independent', () => {
  const lesson = createMuckingLesson();
  const first = lesson.stopes[0];
  expect(first.stage).toBe('ready');
  expect(first.inspected).toBe(true);
  expect(first.broken).toBe(200);
  expect(first.loader.cargo + first.truck.cargo + lesson.bin + lesson.skip.cargo + lesson.surface).toBe(0);
  const moved = tick(act(lesson, first.id, 'muck'), .25);
  expect(moved.stopes[0].loader).toEqual({ phase:'scoop', progress:.25, cargo:0 });
  expect(moved.stopes[0].broken).toBe(200);
  const carrying=tick(moved,.75);
  expect(carrying.stopes[0].broken).toBe(195);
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
  expect(s.stopes[0].broken).toBe(170);
});

it('stops a fast lesson frame at the sixth bucket, then lets ordinary playback clear the bay', () => {
  const start=act(createMuckingLesson(),'S-01','muck');
  const before=tick(start,44.75);
  expect(firstTruckLoaded(before)).toBe(false);
  // A delayed foreground callback can contain several engine steps.
  const snapshot=advanceLessonClock(before,3);
  expect(snapshot.time-start.time).toBe(45);
  expect(firstTruckLoaded(snapshot)).toBe(true);
  expect(nextUnloading(snapshot,true)).toBe(snapshot);
  expect(snapshot.stopes[0].loader).toEqual({phase:'return',progress:0,cargo:0});
  expect(snapshot.stopes[0].truck).toEqual({position:0,cargo:30});
  expect(snapshot.stopes[0].broken).toBe(170);
  expect(snapshot.bin+snapshot.skip.cargo+snapshot.surface).toBe(0);
  expect(advanceLessonClock(snapshot,3)).toBe(snapshot);
  const resumed=tick(snapshot,3);
  expect(firstTruckLoaded(resumed)).toBe(false);
  expect(resumed.stopes[0].truck.position).toBeGreaterThan(0);
  expect(resumed.stopes[0].truck.cargo).toBe(30);
});

it.each([2,3])('captures the first full truck of panel %i without restarting its stope screening schedule',panel=>{
  const id='S-06';
  const start=createProductionLesson(id,'muck',panel);
  const prior=(panel-1)*200;
  expect(firstTruckCheckpoint(start.stopes[5])).toBe('upcoming');
  const closed=toggleSystem(start,'fan');
  expect(nextUnloading(closed,true,id)).toBe(closed);
  const loading=act(start,id,'muck');
  const snapshot=advanceLessonClock(loading,60,id);
  expect(firstTruckLoaded(snapshot,id)).toBe(true);
  expect(snapshot.stopes[5]).toMatchObject({removed:prior+30,broken:170,truck:{cargo:30,position:0}});
  expect(nextUnloading(snapshot,true,id)).toBe(snapshot);
  const outbound=tick(snapshot,3);
  expect(firstTruckCheckpoint(outbound.stopes[5])).toBe('passed');
  expect(outbound.stopes[5].truck.position).toBeGreaterThan(0);
  const delivered=tick(nextTruckUnloading(outbound,id),6);
  expect(delivered.grizzly.oversize).toBe(0);
  expect(delivered.stopes[5].truck.cargo).toBe(0);
});

it('keeps the one historical first-truck checkpoint for whole-stope releases',()=>{
  const id='S-01';
  for(const prior of [0,200,400]) {
    const old=createMuckingLesson();
    Object.assign(old.stopes[0],{solid:0,broken:600-prior,removed:prior});
    old.surface=prior;
    const restored=parseSave({...old,version:6});
    const loaded=tick(act(restored,id,'muck'),45);
    expect(loaded.stopes[0].legacyRelease).toBe(true);
    expect(loaded.stopes[0].truck).toEqual({position:0,cargo:30});
    expect(firstTruckLoaded(loaded,id)).toBe(prior===0);
  }
});

it('locates the parked full truck without bypassing inventory or interlocks, then can find the next bucket',()=>{
  const start=createMuckingLesson();
  const arrived=nextTruckUnloading(start);
  const first=arrived.stopes[0];
  expect(first.unload).toEqual({phase:'raise',progress:0,load:30});
  expect(first.truck).toEqual({position:1,cargo:30});
  expect(first.broken).toBe(170);
  // Six actual bucket cycles, clearance of the last bucket, then the full loaded haul.
  const expectedArrival=45+1.5+mine.simulation.truckLeg;
  expect(arrived.time-start.time).toBeGreaterThanOrEqual(expectedArrival);
  expect(arrived.time-start.time).toBeLessThanOrEqual(expectedArrival+.25);
  expect(arrived.bin+arrived.skip.cargo+arrived.surface).toBe(0);
  const pouring=tick(arrived,4.5);
  expect(nextTruckUnloading(pouring)).toBe(pouring);
  const nextBucket=nextUnloading(arrived,false).stopes[0];
  expect(nextBucket.loader).toEqual({phase:'tip',progress:0,cargo:5});
  expect(nextBucket.broken).toBe(165);
  const stopped=toggleSystem(start,'fan');
  expect(nextTruckUnloading(stopped)).toBe(stopped);
  const id='S-02';
  let blocked=toggleSystem(createMuckingLesson(id),'hoist');
  blocked.surface-=90;blocked.bin=90;
  const parkedLoads=(mine.simulation.binCapacity-90+mine.simulation.passCapacity)/mine.simulation.truckCapacity;
  for(let i=0;i<parkedLoads;i++) blocked=tick(nextTruckUnloading(blocked,id),8);
  blocked=nextTruckUnloading(blocked,id);
  expect(blocked.bin).toBe(180);
  expect(passInventory(blocked)).toBe(60);
  expect(blocked.stopes[1].unload).toBeNull();
  expect(blocked.stopes[1].truck).toEqual({position:1,cargo:30});
  expect(nextTruckUnloading(blocked,id)).toBe(blocked);
});

it('keeps quarter-second engine steps at all playback rates and excludes hidden time',()=>{
  for(const speed of [1,4,12]) {
    const clock=createPlaybackClock(speed,0);
    let elapsed=0;
    for(let ms=13;ms<=975;ms+=13) {
      const step=clock.poll(ms);
      expect([0,.25]).toContain(step);
      elapsed+=step;
    }
    expect(elapsed+clock.poll(1000)).toBe(speed);
    clock.rebase(60000);
    expect(clock.poll(60000)).toBe(0);
    expect(clock.nextDelayMs()).toBe(Math.ceil(250/speed));
    expect(clock.poll(60250)).toBe(speed/4);
  }
});

it('seeks a real retained load, skips two all-fines loads, and leaves the timeline alone when blocked',()=>{
  const start=createMuckingLesson();
  const stopped=toggleSystem(start,'fan');
  expect(nextGrizzlyBreaking(stopped)).toBe(stopped);
  const first=nextGrizzlyBreaking(start);
  expect(first.grizzly).toEqual({phase:'positioning',oversize:3,progress:0});
  expect(first.stopes[0].truck.position).toBe(.75);
  expect(first.stopes[0].removed).toBe(30);
  expect(nextGrizzlyBreaking(first)).toBe(first);
  let s=tick(first,8);
  for(const removed of [60,90]) {
    s=tick(nextTruckUnloading(s),6);
    expect(s.stopes[0].removed).toBe(removed);
    expect(s.grizzly).toEqual({phase:'idle',oversize:0,progress:0});
    s=tick(s,2);
  }
  const fourth=nextGrizzlyBreaking(s);
  expect(fourth.grizzly.oversize).toBe(3);
  expect(fourth.stopes[0].removed).toBe(120);
});
