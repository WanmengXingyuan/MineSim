import {expect,it} from 'vitest';
import * as T from 'three';
import {act, jobBlocked, parseSave, productionProgress, tick, toggleSystem} from './engine';
import {createProductionLesson} from './lesson';
import {backfillHandoff, migrateLinearFillProgress} from './backfillHandoff';
import {bulkheadZ, createBackfillBulkhead, passageHalfWidth} from './backfillBulkhead';
import {S01_LAYOUT as L} from './s01Layout';
import {groundIsClear,nearestWalkZ} from './S01Showcase';

it('closes the empty drawpoint before placing any fill and stops supply before cure',()=>{
  const s=act(createProductionLesson('S-01','fill'),'S-01','fill');
  const st=s.stopes[0];
  for(const [percent,phase,closure,filled] of [
    [0,'closing',0,0],[6,'closing',.5,0],[12,'placing',1,0],
    [50,'placing',1,.5],[88,'isolated',1,1],[99,'isolated',1,1],
  ] as const){
    st.job!.progress=percent;
    expect(backfillHandoff(st)).toMatchObject({phase,closure,cure:0});
    expect(productionProgress(st).fill).toBeCloseTo(filled,9);
  }
  const paused=toggleSystem(s,'fan');
  expect(jobBlocked(paused,paused.stopes[0])).toBeTruthy();
  expect(backfillHandoff(tick(paused,1).stopes[0])).toEqual(backfillHandoff(st));
});

it('converts linear v7 fill exactly once on import',()=>{
  const s=act(createProductionLesson('S-01','fill'),'S-01','fill');
  for(const percent of [0,8,47,90,100]){
    s.stopes[0].job!.progress=percent;
    const migrated=parseSave({...s,version:7});
    const st=migrated.stopes[0];
    expect(st.job!.progress).toBeCloseTo(migrateLinearFillProgress(percent));
    expect(backfillHandoff(st).filled).toBeCloseTo(percent/100,9);
    expect(parseSave(migrated).stopes[0].job).toEqual(st.job);
  }
});

it('retains the paste at the inner face and closes the actual arched passage',()=>{
  const detail=createBackfillBulkhead();
  const [wall,approach]=detail.group.children as T.Mesh[];
  detail.update(.5,0);
  wall.geometry.computeBoundingBox();
  expect(wall.geometry.boundingBox!.max.y).toBeCloseTo(L.crosscutHeight/2);
  expect(approach.visible).toBe(false);
  detail.update(1,2);
  for(const mesh of [wall,approach])mesh.geometry.computeBoundingBox();
  expect(wall.geometry.boundingBox!.max.y).toBeCloseTo(L.crosscutHeight);
  expect(wall.geometry.boundingBox!.min.x).toBeCloseTo(-L.crosscutWidth/2);
  expect(wall.geometry.boundingBox!.min.z).toBeCloseTo(bulkheadZ);
  expect(approach.geometry.boundingBox!.max.z).toBeCloseTo(bulkheadZ);
  expect(approach.geometry.boundingBox!.max.y).toBeCloseTo(2);
  expect(passageHalfWidth(L.crosscutHeight)).toBe(0);
  expect(passageHalfWidth(1)).toBe(L.crosscutWidth/2);
});

it('keeps walking viewpoints on the dry side as soon as backfilling starts',()=>{
  for(const x of [-2.6,0,2.6]){
    expect(groundIsClear(x,bulkheadZ,1,0)).toBe(true);
    expect(groundIsClear(x,bulkheadZ,1,0,true)).toBe(false);
    expect(groundIsClear(x,nearestWalkZ(x,1,0,true)+.01,1,0,true)).toBe(true);
  }
});
