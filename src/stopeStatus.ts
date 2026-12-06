import { developmentPhase, mine, stageLabels, type Job, type State, type Stope } from './engine';

const jobLabels: Record<Job, string> = {
  prepare: '采准掘进', cut: '切割施工', drill: '生产凿岩', muck: '出矿运输', fill: '胶结充填',
};

export function stopeStatus(state:State, st:Stope):string {
  const phase=developmentPhase(st);
  if(phase){
    const work=st.job!.kind==='prepare'?'掘进':'切割';
    return {drilling:work+'凿岩',withdrawn:work+'撤离封闭',blast:work+'爆破',clearance:'爆后通风清渣'}[phase];
  }
  if (st.job) return jobLabels[st.job.kind];
  const prerequisite=mine.stopes.find(meta=>meta.id===st.id)?.prerequisite;
  if (prerequisite && state.stopes.find(item=>item.id===prerequisite)?.stage!=='complete') return '待前序采场验收';
  return st.stage==='ready' ? '待出矿' : stageLabels[st.stage];
}
