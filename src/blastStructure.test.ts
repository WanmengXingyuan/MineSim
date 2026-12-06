import {expect,it} from 'vitest';
import {drawbellRoof, panelBounds, starterOpeningEnd} from './panelLayout';
import {headingAdvance, makeReplaySection} from './blastReplayModel';
import {structuralOpening, structureFrame} from './blastStructure';

it('retains a local indentation before opening the full heading profile',()=>{
  expect(headingAdvance(.53,0)).toBe(0);
  expect(headingAdvance(.53,.39)).toBeGreaterThan(.55);
  expect(headingAdvance(.03,.39)).toBe(0);
  for(const height of [.02,.53,.98])expect(headingAdvance(height,1)).toBeGreaterThan(.86);
});

it('keeps the initial opening separate from the rock to be released and the common drawpoint',()=>{
  const starter=structuralOpening('slot',1,0);
  const halfway=structuralOpening('slot',1,.39);
  const finished=structuralOpening('slot',1,1);
  expect((starter.current+1)/2).toBeCloseTo(starterOpeningEnd);
  expect(halfway.current).toBeGreaterThan(starter.current);
  expect(halfway.current).toBeLessThan(finished.current);
  expect(finished.current).toBe(panelBounds[1]);
  for(const panel of [1,2,3]){
    const section=makeReplaySection('production','S-04',panel);
    const before=structureFrame(section,0),after=structureFrame(section,1);
    expect(structuralOpening('production',panel,0).current).toBe(panelBounds[panel]);
    expect(structuralOpening('production',panel,1).current).toBeCloseTo(panelBounds[panel+1]);
    const receiver=before.pieces.find(part=>part.role==='receiver-back')!;
    expect(after.pieces.find(part=>part.role==='receiver-back')).toEqual(receiver);
    const top=receiver.loop.slice(0,-2),toe=receiver.loop.slice(-2),drift=before.pieces.find(part=>part.role==='lower-crosscut-back')!;
    expect(top.at(-1)![0]-top[0][0]).toBeGreaterThan(Math.abs(toe[1][0]-toe[0][0]));
    expect(Math.min(...top.map(p=>p[1]))).toBeCloseTo(228-125*drawbellRoof(.5),0);
    expect(drift.loop[0]).toEqual(toe[1]);
    expect(drift.loop[1]).toEqual(toe[0]);
    expect(before.pieces.some(part=>part.role==='muck-toe')).toBe(false);
    const muckToe=after.pieces.find(part=>part.role==='muck-toe')!;
    const lipX=panel===3?toe[0][0]:panel===1?toe[1][0]:undefined;
    if(lipX!==undefined)expect(muckToe.loop.some(point=>Math.abs(point[0]-lipX)<.001)).toBe(true);
    expect(after.pieces.some(part=>part.role==='drawpoint-muck')).toBe(true);
  }
});

it('grows a single schematic trace inside intact rock and retains only the historical reference after release',()=>{
  for(const kind of ['heading','slot','production'] as const){
    const section=makeReplaySection(kind,'S-01',2);
    const a=structureFrame(section,0,true,0),b=structureFrame(section,0,true,.45),c=structureFrame(section,0,true,1);
    expect(a.trace!.end).toEqual(a.trace!.start);
    const length=(f:typeof a)=>Math.hypot(f.trace!.end[0]-f.trace!.start[0],f.trace!.end[1]-f.trace!.start[1]);
    expect(length(b)).toBeCloseTo(length(c)*.45);
    expect(c.trace?.historical).toBe(false);
    expect(structureFrame(section,1,true).trace).toEqual({...c.trace,historical:true});
    expect(structureFrame(section,.4,false).trace).toBeUndefined();
    expect(a.pieces).toEqual(c.pieces);
    if(kind==='heading'){
      const endFrame=structureFrame(section,1);
      expect(a.advance).toBeUndefined();
      expect(endFrame.advance!.start[0]).toBe(endFrame.trace!.start[0]);
      expect(endFrame.advance!.end[0]).toBeLessThan(endFrame.trace!.end[0]);
    }
  }
});
