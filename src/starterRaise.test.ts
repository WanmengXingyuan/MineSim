import {expect,it} from 'vitest';
import {act,availableAction,blockReason,initialState,mine,parseSave,productionProgress,raisePhase,tick,toggleSystem} from './engine';
import {createProductionLesson} from './lesson';
import {committedBlast} from './blastObservation';

const id='S-01',cfg=mine.simulation;

it('connects the two drifts in two directions and keeps the slot and production ore intact until handover',()=>{
  let s=tick(act(initialState(),id,'prepare'),cfg.prepareDuration);
  const st=()=>s.stopes[0],read=()=>productionProgress(st());
  expect(raisePhase(st())).toBe('pending');
  expect(read()).toMatchObject({prep:1,pilot:0,starter:0,slotOpening:0,cut:0});
  expect(availableAction(st())).toBe('startRaise');
  expect(blockReason(s,id,'cut')).toBeTruthy();
  expect(blockReason(s,id,'confirmRaise')).toBeTruthy();
  s=tick(act(s,id,'startRaise'),cfg.raiseDuration*.225);
  expect(raisePhase(st())).toBe('pilot');
  expect(read().pilot).toBeCloseTo(.5);
  expect(read().starter).toBe(0);
  const resumed=parseSave(s);
  s=tick(resumed,cfg.raiseDuration*.225);
  expect(raisePhase(st())).toBe('ream');
  expect(read().pilot).toBeCloseTo(1);
  expect(read().starter).toBeCloseTo(0);
  s=tick(parseSave(s),cfg.raiseDuration*.275);
  expect(read().starter).toBeCloseTo(.5);
  expect(read().slotOpening).toBe(0);
  expect(parseSave(s)).toEqual(s);
  s=tick(parseSave(s),cfg.raiseDuration*.275);
  expect(raisePhase(st())).toBe('handover');
  expect(availableAction(st())).toBe('confirmRaise');
  expect(blockReason(s,id,'cut')).toBeTruthy();
  expect(read()).toMatchObject({pilot:1,starter:1,cut:0,slotOpening:0,released:0});
  expect(s.logs.filter(item=>item.text.includes('导孔到达下分段'))).toHaveLength(1);
  expect(s.logs.filter(item=>item.text.includes('回扩完成'))).toHaveLength(1);
  expect(committedBlast(resumed,s)).toBeNull();
  s=act(parseSave(s),id,'confirmRaise');
  expect(raisePhase(st())).toBe('complete');
  expect(availableAction(st())).toBe('cut');
  expect(st()).toMatchObject({solid:600,broken:0,removed:0});
  expect(s.surface).toBe(0);
});

it.each(['fan','water'] as const)('holds geometry and handover while the %s interlock is active',reason=>{
  let s=tick(act(createProductionLesson(id,'raise'),id,'startRaise'),cfg.raiseDuration*.6);
  const before=productionProgress(s.stopes[0]);
  if(reason==='fan') s=toggleSystem(s,'fan');
  else {s=toggleSystem(s,'pump');s.water=cfg.waterLimit+1;}
  s=tick(parseSave(s),3);
  expect(productionProgress(s.stopes[0])).toEqual(before);
  s=toggleSystem(s,reason==='fan'?'fan':'pump');
  s=tick(s,60);
  expect(availableAction(s.stopes[0])).toBe('confirmRaise');
  if(reason==='fan') s=toggleSystem(s,'fan');
  else s.water=cfg.waterLimit;
  expect(blockReason(s,id,'confirmRaise')).toBeTruthy();
  expect(act(s,id,'confirmRaise').stopes[0].stage).toBe('raiseReview');
});

it('preserves v7 cutting and inventories, while old unfinished headings and the following stope still require a new raise',()=>{
  const save=(kind:'prepare'|'cut')=>{
    const old=tick(act(createProductionLesson(id,kind),id,kind),2);
    return {...old,version:7};
  };
  const oldCut=save('cut'),restored=parseSave(oldCut);
  expect(restored).toEqual({...oldCut,version:8});
  expect(productionProgress(restored.stopes[0])).toMatchObject({starter:1,cut:.2});
  const priorPrepared=parseSave({...createProductionLesson(id,'cut'),version:7});
  expect(availableAction(priorPrepared.stopes[0])).toBe('cut');
  expect(blockReason(priorPrepared,'S-02','startRaise')).toBeTruthy();
  const heading=tick(parseSave(save('prepare')),cfg.prepareDuration);
  expect(availableAction(heading.stopes[0])).toBe('startRaise');
  const later=parseSave({...createProductionLesson('S-02','prepare'),version:7});
  const pending=tick(act(later,'S-02','prepare'),cfg.prepareDuration);
  expect(availableAction(pending.stopes[1])).toBe('startRaise');
  expect(pending.surface).toBe(600);
  expect(()=>parseSave({...heading,version:7})).toThrow();
  const forged=structuredClone(heading);
  forged.stopes[0].job={kind:'cut',progress:10};
  expect(()=>parseSave(forged)).toThrow();
});
