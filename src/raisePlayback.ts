import {mine,productionProgress,raisePhase,type Stope} from './engine';
import type {RaisePose} from './raiseEquipment';

// The simulation commits at quarter-second intervals. Preview only the
// current pass, stopping short of either breakthrough until tick commits it.
export const raisePreviewSeconds=.25;
export function raiseFrame(st:Stope,elapsed:number):RaisePose{
  const phase=raisePhase(st),p=productionProgress(st);
  if(st.job?.kind!=='startRaise'||elapsed<=0)return {phase,pilot:p.pilot,starter:p.starter};
  const dt=Math.min(raisePreviewSeconds,elapsed);
  const progress=Math.min(100,st.job.progress+dt*100/mine.simulation.raiseDuration);
  const next=productionProgress({...st,job:{...st.job,progress}});
  if(phase==='pilot')return {phase,pilot:Math.max(p.pilot,Math.min(.99999,next.pilot)),starter:0};
  return {phase,pilot:1,starter:Math.max(p.starter,Math.min(.99999,next.starter))};
}
