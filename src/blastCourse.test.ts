import { expect, it } from 'vitest';
import { courseStageAt, liveCoursePosition, siteAccess } from './blastCourse';
import { act, blockReason, clearance, developmentRecovery, faceAccessClosed, initialState, mine, parseSave, tick, toggleSystem } from './engine';
import { createProductionLesson } from './lesson';
import { workCaption, workShot } from './s01Process';

it('locates the actual production step, including a complete hole awaiting withdrawal',()=>{
  let s=createProductionLesson('S-06','drill',3);
  const now=()=>courseStageAt(liveCoursePosition(s.stopes[5]));
  s=tick(act(s,'S-06','drill'),mine.simulation.drillDuration/2);
  expect(now()).toBe('hole');
  expect(liveCoursePosition(s.stopes[5])).toBeCloseTo(.08);
  s=tick(s,mine.simulation.drillDuration/2);
  expect(now()).toBe('hole');
  expect(siteAccess(s,s.stopes[5])).toBe('待撤离警戒确认');
  s=clearance(s,'S-06',true);
  expect(now()).toBe('withdrawn');
  expect(faceAccessClosed(s,s.stopes[5])).toBe(true);
  s=act(s,'S-06','blast');
  expect(s.stopes[5].broken).toBe(200);
  expect(now()).toBe('ventilation');
  s=tick(s,40);
  expect(now()).toBe('inspection');
  expect(s.stopes[5].inspected).toBe(false);
  s=act(s,'S-06','inspect');
  expect(now()).toBe('handover');
  expect(faceAccessClosed(s,s.stopes[5])).toBe(false);
  s=toggleSystem(s,'fan');
  expect(faceAccessClosed(s,s.stopes[5])).toBe(true);
  expect(siteAccess(s,s.stopes[5])).toContain('停风');
  s=toggleSystem(s,'fan');
  expect(now()).toBe('inspection');
  expect(blockReason(s,'S-06','muck')).not.toBe(null);
});

it.each(['prepare','cut'] as const)('checks working conditions before handing off %s debris',job=>{
  const id='S-01',duration=job==='prepare'?mine.simulation.prepareDuration:mine.simulation.cutDuration;
  let s=act(createProductionLesson(id,job),id,job);
  s=tick(s,duration*.86);
  expect(developmentRecovery(s.stopes[0])).toBe('inspection');
  expect(workCaption(s.stopes[0],workShot(s.stopes[0]))).toContain('复核');
  expect(faceAccessClosed(s,s.stopes[0])).toBe(true);
  s=tick(s,duration*.07);
  expect(developmentRecovery(s.stopes[0])).toBe('handover');
  expect(workCaption(s.stopes[0],workShot(s.stopes[0]))).toContain('清渣交接');
  expect(faceAccessClosed(s,s.stopes[0])).toBe(false);
  s=toggleSystem(s,'fan');
  expect(faceAccessClosed(s,s.stopes[0])).toBe(true);
  expect(developmentRecovery(s.stopes[0])).toBe('inspection');
  const before=s.stopes[0].job!.progress;
  s=tick(s,2);
  expect(s.stopes[0].job!.progress).toBe(before);
  s=tick(toggleSystem(s,'fan'),.25);
  expect(developmentRecovery(s.stopes[0])).toBe('handover');
  expect(s.logs.filter(row=>row.text.includes('工况复核通过')).length).toBe(job==='prepare'?2:3);
  s=tick(s,duration);
  expect(parseSave(s).stopes[0]).toMatchObject({inspected:false,solid:600,broken:0});
});

it('does not preserve a new withdrawal confirmation entered during a ventilation outage',()=>{
  const state=createProductionLesson('S-02','recover',2);
  let s=clearance(state,'S-02',true);
  s=toggleSystem(s,'fan');
  s=clearance(s,'S-02',true);
  expect(s.stopes[1].cleared).toBe(false);
  s=toggleSystem(s,'fan');
  expect(blockReason(s,'S-02','blast')).toContain('撤人');
  expect(siteAccess(initialState(),initialState().stopes[1])).toBe('待前序采场验收');
});
