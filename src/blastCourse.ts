import { developmentPhase, developmentPhaseProgress, developmentRecovery, mine, type State, type Stope } from './engine';
import type { BlastKind } from './blastObservation';
import { stopeStatus } from './stopeStatus';

export type CourseStage = 'hole'|'withdrawn'|'release'|'ventilation'|'inspection'|'handover';
export const courseStops: ReadonlyArray<{id:CourseStage; label:string; at:number}> = [
  {id:'hole',label:'成孔',at:.16}, {id:'withdrawn',label:'撤离警戒',at:.21},
  {id:'release',label:'岩体变化',at:.39}, {id:'ventilation',label:'爆后通风',at:.57},
  {id:'inspection',label:'检查准入',at:.86}, {id:'handover',label:'出矿交接',at:1},
];
export function courseStageAt(p:number):CourseStage {
  return p<.18?'hole':p<.24?'withdrawn':p<.44?'release':p<.79?'ventilation':p<.94?'inspection':'handover';
}

/** Locate the actual operation on the observation reel without advancing that operation. */
export function liveCoursePosition(st:Stope):number {
  const development=developmentPhase(st);
  if(development==='drilling')return .16*developmentPhaseProgress(st);
  if(development==='withdrawn')return .21;
  if(development==='blast')return .24+.19*developmentPhaseProgress(st);
  const recovery=developmentRecovery(st);
  if(recovery)return recovery==='ventilation'?.57:recovery==='inspection'?.86:1;
  if(['planned','raisePending','raiseReview','prepared'].includes(st.stage))return 0;
  if(st.stage==='cut')return .16*(st.job?.progress??0)/100;
  if(st.stage==='drilled')return st.cleared?.21:.16;
  if(st.stage==='ventilating')return st.contaminant>mine.simulation.inspectionThreshold?.57:.86;
  return 1;
}
export function siteAccess(state:State,st:Stope):string {
  const locked=mine.stopes.find(m=>m.id===st.id)?.prerequisite;
  if(locked && state.stopes.find(s=>s.id===locked)?.stage!=='complete')return '待前序采场验收';
  if(!state.systems.fan)return '停风 · 作业暂停';
  if(state.water>=mine.simulation.waterLimit)return '高水位 · 作业暂停';
  const development=developmentPhase(st);
  if(development) {
    if(development==='drilling')return '凿岩作业中';
    const recovery=developmentRecovery(st);
    if(recovery==='handover')return '工况已复核 · 清渣交接';
    if(recovery==='inspection')return '封闭 · 待工况复核';
    return '作业区封闭';
  }
  if(st.stage==='drilled')return st.cleared?'撤离警戒已确认':'待撤离警戒确认';
  if(st.stage==='ventilating')return st.contaminant>mine.simulation.inspectionThreshold?'封闭 · 通风中':'待人工检查放行';
  if(st.stage==='ready')return st.inspected?'出矿已放行':'待检查';
  return stopeStatus(state,st);
}

export function courseCaption(kind:BlastKind,stage:CourseStage):string {
  switch(stage){
    case 'hole': return kind==='heading'
      ? '沿孔迹从旧掌子面的孔口看到岩体内的孔底。孔深和新掌子面的进尺分别观察。'
      : '从作业位置沿孔迹辨认孔口与孔底。此时矿岩仍在原位，孔迹终点标示孔在岩体内的延伸。';
    case 'withdrawn':return '凿岩结束后，设备撤离，作业区进入警戒状态。观察原岩轮廓，此时仍保持完整。';
    case 'release':return kind==='heading'
      ? '旧掌子面局部先出现向里收窄的凹腔。新暴露的岩壁构成自由面，随后可对照最终推进的迎头。'
      : kind==='slot'?'观察矿体端部已有空间与扩展的切割槽。槽壁暴露后，邻近待采矿体有了朝向空区的自由面。'
      :'当前分区向相邻空区逐渐打开，崩落矿石移向下部。沿纵剖小图核对本轮改变的位置。';
    case 'ventilation':return '烟尘遮挡视野，作业区保持封闭。切到巷道固定机位可看烟尘从深处开口涌出。';
    case 'inspection':return kind==='production'
      ? '即使巷内能见度恢复，出矿仍须等待模拟气体与作业区检查。实际放行记录显示在下方。'
      :'本模型在采准和切割作业的末段自动复核通风与水位工况，完成后才交接清渣。';
    case 'handover':return kind==='production'
      ? '崩落矿石已沿下部受矿空间汇向出矿口。检查放行后，铲运机方可进入装运。返回采场作业现场可操作出矿。'
      :'工况通过后交接清渣。本环节形成掘进或切割空间，正式回采矿量在后续分区回采时结算。';
  }
}
