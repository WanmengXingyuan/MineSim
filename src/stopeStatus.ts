import { mine, stageLabels, type Job, type State, type Stope } from './engine';

const jobLabels: Record<Job, string> = {
  prepare: '采准掘进', cut: '切割施工', drill: '回采凿岩', muck: '出矿运输', fill: '胶结充填',
};

export function stopeStatus(state:State, st:Stope):string {
  if (st.job) return jobLabels[st.job.kind];
  const prerequisite=mine.stopes.find(meta=>meta.id===st.id)?.prerequisite;
  if (prerequisite && state.stopes.find(item=>item.id===prerequisite)?.stage!=='complete') return '待前序采场验收';
  return st.stage==='ready' ? '待出矿' : stageLabels[st.stage];
}
