import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { act, initialState, mine, tick, toggleSystem, type State } from './engine';
import { createProductionLesson } from './lesson';
import MineDrawings from './MineDrawings';
import S01Atlas from './S01Atlas';
import S01Showcase from './S01Showcase';
import StopeSection from './StopeSection';
import { stopeStatus } from './stopeStatus';

it('distinguishes a locked stope, an idle drawpoint and a working fleet',()=>{
  const initial=initialState();
  expect(stopeStatus(initial,initial.stopes[5])).toBe('待前序采场验收');
  const ready=createProductionLesson('S-06','muck');
  expect(stopeStatus(ready,ready.stopes[5])).toBe('待出矿');
  const hauling=act(ready,'S-06','muck');
  expect(stopeStatus(hauling,hauling.stopes[5])).toBe('出矿运输');
});

it('labels a partially filled stope consistently across underground views and drawings',()=>{
  const selected='S-06';
  const waiting=createProductionLesson(selected,'fill');
  expect(stopeStatus(waiting,waiting.stopes[5])).toBe('待充填');
  const state=tick(act(waiting,selected,'fill'),mine.simulation.fillDuration*.415);
  expect(Math.floor(state.stopes[5].job!.progress)).toBe(41);
  const views=[
    <S01Atlas state={state} selected={selected}/>,
    <StopeSection state={state} selected={selected}/>,
    <MineDrawings state={state} selected={selected} onSelect={()=>{}}/>,
    <S01Showcase state={state} selected={selected} cameraMode="cutaway" reset={0} running={false} speed={1} rehearsal passRequest={0} economy/>,
  ];
  for (const view of views) {
    const markup=renderToStaticMarkup(view);
    expect(markup).toContain('胶结充填');
    expect(markup).not.toContain('待充填');
  }
});

it('opens the two walk-in cameras only after development cleanup has been cleared',()=>{
  const id='S-01';
  function gates(state:State) {
    const html=renderToStaticMarkup(<S01Showcase state={state} selected={id} cameraMode="inside" reset={0}
      running={false} speed={1} rehearsal passRequest={0} economy/>);
    return [...html.matchAll(/<button\b([^>]*)>(出矿点|装车湾)<\/button>/g)].map(match=>match[1].includes('disabled'));
  }
  const inProgress=act(initialState(),id,'prepare');
  const inspection=tick(inProgress,mine.simulation.prepareDuration*.86);
  const cleanup=tick(inspection,mine.simulation.prepareDuration*.07);
  expect(gates(inspection)).toEqual([true,true]);
  expect(gates(cleanup)).toEqual([false,false]);
  expect(gates(toggleSystem(cleanup,'fan'))).toEqual([true,true]);
});
