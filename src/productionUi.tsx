import { productionProgress, type Stage, type Stope } from './engine';

export const workflowSteps = ['采准', '切割', '生产凿岩', '回采爆破', '通风检查', '出矿运输', '胶结充填', '养护', '验收'];
export const workflowIndex: Record<Stage, number> = {
  planned: 0, prepared: 1, cut: 2, drilled: 3, ventilating: 4, ready: 5,
  empty: 6, curing: 7, review: 8, complete: 9,
};
export const phaseGuide: Record<Stage, string> = {
  planned: '启动采准循环。台车先在掌子面凿岩，撤离封闭后发生掘进爆破，工作面随之推进，再进入通风清渣。',
  prepared: '采准交接时，切割端已有窄起始空区。启动切割循环后可观察它扩展成槽，旁侧裸露岩面为首个回采区提供自由面。采场储量仍在原位。',
  cut: '在上分段进行本轮生产凿岩，观察本轮原位矿石与前一轮采空区的相对位置。',
  drilled: '确认模拟撤人和封闭后，执行本分区回采爆破。起爆时本区原位矿量转为崩落矿量。',
  ventilating: '保持通风，观察污染指数下降。达到教学检查条件后，手动检查并放行。',
  ready: '铲运机从出矿点取矿并装车。卡车向格筛卸料，小块直接入井，大块等待破碎。运净本轮矿石后可进入下一轮或充填。',
  empty: '采场矿石已运出。启动胶结充填，跟踪浆体进入采空区后充填面逐步抬升。',
  curing: '充填已结束。养护期间继续计时，进度达到 100% 后手动验收。',
  review: '核对采场状态和充填养护进度，完成本采场验收。',
  complete: '采场已验收。仍在溜井、井底矿仓和箕斗中的矿石会继续运往地表。',
};
const entries = [
  ['prepare', '采准掘进'], ['cut', '切割空间'], ['drill', '生产凿岩'],
  ['recover', '回采爆破'], ['ventilate', '通风检查'], ['muck', '出矿运输'],
  ['fill', '胶结充填'], ['cure', '养护'], ['review', '采场验收'],
] as const;
export type LessonPoint = typeof entries[number][0];
export function hasPanelChoice(point:LessonPoint) {
  return point==='drill'||point==='recover'||point==='ventilate'||point==='muck';
}

export function LessonChooser({id,inLesson,point,panel,onPanel,onPoint,onStart,onHaul,onExit}:{
  id:string;inLesson:boolean;point:LessonPoint;panel:number;onPanel:(panel:number)=>void;onPoint:(point:LessonPoint)=>void;
  onStart:()=>void;onHaul:()=>void;onExit:()=>void;
}) {
  return <section className="production-lesson" aria-label="独立工序演练">
    <div className="lesson-title">
      <strong>{id} {inLesson?'独立演练中':'工序演练'}</strong>
      <small>{inLesson?'结束演练可返回原矿山进度。':'可从任一工序开始，正式矿山进度单独保存。'}</small>
    </div>
    <div className="lesson-choices">
      <label>起始工序
        <select value={point} onChange={event=>onPoint(event.target.value as LessonPoint)}>
          {entries.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {hasPanelChoice(point)&&<label>回采分区
        <select value={panel} onChange={event=>onPanel(Number(event.target.value))}>
          {[1,2,3].map(value=><option key={value} value={value}>分区 {value}</option>)}
        </select>
      </label>}
      <button type="button" onClick={onStart}>{inLesson?'载入所选工序':'进入工序演练'}</button>
      {inLesson?<button type="button" className="lesson-exit" onClick={onExit}>结束演练并返回</button>:
        <button type="button" className="lesson-exit" onClick={onHaul}>进入出矿演练</button>}
    </div>
  </section>;
}

export function ProductionReadings({st}:{st:Stope}) {
  const p=productionProgress(st);
  const pct=(n:number)=>Math.round(100*n)+'%';
  const occupied=['empty','curing','review','complete'].includes(st.stage);
  return <div className="production-readings" aria-label={st.id+' 工序状态'}>
    <div><span>{occupied?'充填进度':'采准循环进度'}</span><strong>{pct(occupied?p.fill:p.prep)}</strong></div>
    <div><span>{occupied?'养护进度':'切割循环进度'}</span><strong>{pct(occupied?p.cure:p.cut)}</strong></div>
    <div><span>{p.legacyRelease?'历史回采':'已回采分区'}</span><strong>{p.legacyRelease?'整场':<>{p.released} <small>/ {p.panels}</small></>}</strong></div>
    <div><span>原位余矿</span><strong>{st.solid.toLocaleString('zh-CN')} <small>t</small></strong></div>
  </div>;
}
