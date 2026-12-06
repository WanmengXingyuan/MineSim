import { developmentPhase, developmentRecovery, mine, raisePhase, stageLabels, type Job, type State, type Stope } from './engine';

const jobLabels: Record<Job, string> = {
  prepare: '采准掘进', startRaise: '起始井施工', cut: '切割施工', drill: '生产凿岩', muck: '出矿运输', fill: '胶结充填',
};

export function stopeStatus(state:State, st:Stope):string {
  const phase=developmentPhase(st);
  if(phase){
    if(phase==='clearance'){
      const recovery=developmentRecovery(st);
      if(recovery==='inspection')return '通风与水位复核';
      return recovery==='handover'?'清渣交接':'爆后通风';
    }
    const work=st.job!.kind==='prepare'?'掘进':'切割';
    return {drilling:work+'凿岩',withdrawn:work+'撤离封闭',blast:work+'爆破'}[phase];
  }
  if (st.job?.kind==='startRaise') return raisePhase(st)==='pilot'?'起始井向下导孔':'起始井向上回扩';
  if (st.job) return jobLabels[st.job.kind];
  const prerequisite=mine.stopes.find(meta=>meta.id===st.id)?.prerequisite;
  if (prerequisite && state.stopes.find(item=>item.id===prerequisite)?.stage!=='complete') return '待前序采场验收';
  return st.stage==='ready' ? '待出矿' : stageLabels[st.stage];
}
