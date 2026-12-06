import { z } from 'zod';
import mine from './data/mine.json';
import { backfillHandoff, migrateLinearFillProgress } from './backfillHandoff';
import { parcelRelease, throughGrateFraction, TO_GRATE } from './truckDumpMotion';
export { mine };
const afterRaise = ['prepared','cut','drilled','ventilating','ready','empty','curing','review','complete'] as const;
const legacyStages = ['planned',...afterRaise] as const;
export const stages = ['planned','raisePending','raiseReview',...afterRaise] as const;
export type Stage = typeof stages[number];
export const stageLabels: Record<Stage,string> = { planned:'待采准',raisePending:'待起始井施工',raiseReview:'待起始井交接',prepared:'待切割',cut:'待生产凿岩',drilled:'待回采爆破',ventilating:'通风待检',ready:'出矿作业',empty:'待充填',curing:'充填养护',review:'待验收',complete:'已完成' };
export type Job = 'prepare'|'startRaise'|'cut'|'drill'|'muck'|'fill';
export type Action = Job|'confirmRaise'|'blast'|'inspect'|'accept';
export const actionLabels: Record<Action,string> = {prepare:'开始采准',startRaise:'开始起始井施工',confirmRaise:'确认起始井交接',cut:'开始切割',drill:'开始生产凿岩',blast:'执行回采爆破',inspect:'检查并放行',muck:'启动出矿运输',fill:'开始胶结充填',accept:'验收充填体'};
const jobSchema=z.object({kind:z.enum(['prepare','startRaise','cut','drill','muck','fill']),progress:z.number().min(0).max(100)}).strict();
const parked = () => ({ position: 0, cargo: 0 });
function carrierSchema(capacity: number) {
  return z.object({
    position: z.number().min(0).max(1),
    cargo: z.number().min(0).max(capacity),
  }).strict();
}
const loaderSchema = z.object({
  phase: z.enum(['scoop','carry','tip','return']),
  progress: z.number().min(0).max(1),
  cargo: z.number().min(0).max(mine.simulation.loaderCapacity),
}).strict();
const parkedLoader = (): z.infer<typeof loaderSchema> => ({phase:'scoop',progress:0,cargo:0});
const unloading = z.object({
  phase: z.enum(['raise','pour','lower']),
  progress: z.number().min(0).max(1),
  load: z.number().positive().max(mine.simulation.truckCapacity),
  // An old save can be halfway through a load it already started as all fines.
  legacyFines: z.literal(true).optional(),
}).strict();
const stopeSchema=z.object({legacyRelease:z.literal(true).optional(),unload:unloading.nullable(),loader:loaderSchema,id:z.string(),stage:z.enum(stages),truck:carrierSchema(mine.simulation.truckCapacity),solid:z.number().min(0).max(600),broken:z.number().min(0).max(600),removed:z.number().min(0).max(600),contaminant:z.number().min(0).max(100),inspected:z.boolean(),cleared:z.boolean(),cure:z.number().min(0).max(100),job:jobSchema.nullable()}).strict();
const passSchema = z.object({
  settled: z.number().min(0).max(mine.simulation.passCapacity),
  transit: z.array(z.object({tonnes:z.number().positive().max(mine.simulation.passCapacity),arrivesAt:z.number().nonnegative()}).strict()),
}).strict();
const emptyPass = ():z.infer<typeof passSchema> => ({settled:0,transit:[]});
const oversizeTonnes=3;
const grizzlySchema=z.object({
  oversize:z.number().min(0).max(oversizeTonnes),
  phase:z.enum(['idle','waiting','positioning','breaking','retracting']),
  progress:z.number().min(0).max(1),
}).strict();
const idleGrizzly=():z.infer<typeof grizzlySchema>=>({oversize:0,phase:'idle',progress:0});
const stateSchema=z.object({version:z.literal(8),grizzly:grizzlySchema,pass:passSchema,skip:carrierSchema(mine.simulation.skipCapacity),time:z.number().min(0).max(1e9),stopes:z.array(stopeSchema).length(mine.stopes.length),systems:z.object({fan:z.boolean(),pump:z.boolean(),hoist:z.boolean()}).strict(),water:z.number().min(0).max(100),bin:z.number().min(0).max(mine.simulation.binCapacity),surface:z.number().min(0).max(3600),logs:z.array(z.object({time:z.number().min(0),text:z.string().max(300)}).strict()).max(80)}).strict();
export type State=z.infer<typeof stateSchema>;
export type Stope=State['stopes'][number];
const cfg=mine.simulation;
// Compressed teaching time shared by the job clock, section and equipment view.
const pilotFraction=.45;
export function raisePhase(st:Stope):'pending'|'pilot'|'ream'|'handover'|'complete' {
  if(st.job?.kind==='startRaise') return st.job.progress/100+1e-10<pilotFraction?'pilot':'ream';
  if(st.stage==='planned'||st.stage==='raisePending') return 'pending';
  return st.stage==='raiseReview'?'handover':'complete';
}
const panelSize=(st:Stope)=>(st.solid+st.broken+st.removed)/cfg.panelsPerStope;
// Cue positions on the teaching playback bar, shared by simulation and rendering.
const developmentCues={withdrawal:40,blast:60,clearance:74,check:84,resume:90};
type DevelopmentPhase='drilling'|'withdrawn'|'blast'|'clearance';
const developmentIntervals:Record<DevelopmentPhase,readonly [number,number]>={
  drilling:[0,developmentCues.withdrawal],withdrawn:[developmentCues.withdrawal,developmentCues.blast],
  blast:[developmentCues.blast,developmentCues.clearance],clearance:[developmentCues.clearance,100],
};
export function developmentPhase(st:Stope):DevelopmentPhase|null {
  const job=st.job;
  if(job?.kind!=='prepare' && job?.kind!=='cut') return null;
  const at=job.progress+1e-8;
  if(at<developmentCues.withdrawal) return 'drilling';
  if(at<developmentCues.blast) return 'withdrawn';
  if(at<developmentCues.clearance) return 'blast';
  return 'clearance';
}
export function developmentPhaseProgress(st:Stope):number {
  const phase=developmentPhase(st);
  if(!phase || !st.job) return 0;
  const [start,end]=developmentIntervals[phase];
  return Math.max(0,Math.min(1,(st.job.progress-start)/(end-start)));
}

export function developmentRecovery(st:Stope):'ventilation'|'inspection'|'handover'|null {
  if(developmentPhase(st)!=='clearance' || !st.job) return null;
  if(st.job.progress+1e-8 < developmentCues.check) return 'ventilation';
  return st.inspected ? 'handover' : 'inspection';
}

export function faceAccessClosed(s:State,st:Stope):boolean {
  if(!s.systems.fan || s.water>=cfg.waterLimit)return true;
  if(st.stage==='ventilating' || (st.stage==='drilled' && st.cleared))return true;
  const phase=developmentPhase(st);
  return phase!==null && phase!=='drilling' && developmentRecovery(st)!=='handover';
}

/** Production geometry follows the actual phase and its material balance. */
export function productionProgress(st:Stope) {
  const panels=cfg.panelsPerStope;
  const released=Math.round(panels-st.solid/panelSize(st));
  const beforeSlot=['planned','raisePending','raiseReview'].includes(st.stage);
  const beforeRelease=beforeSlot||['prepared','cut','drilled'].includes(st.stage);
  const panel=Math.min(panels,Math.max(1,released+(beforeRelease?1:0)));
  const progress=(st.job?.progress??0)/100;
  const prep=st.stage==='planned'?progress:1;
  const raise=st.stage==='planned'?0:st.stage==='raisePending'?(st.job?.kind==='startRaise'?progress:0):1;
  const pilot=Math.min(1,raise/pilotFraction);
  const starter=Math.max(0,Math.min(1,(raise-pilotFraction)/(1-pilotFraction)));
  const cut=st.stage==='prepared'?progress:beforeSlot?0:1;
  const drill=st.stage==='cut'?progress:beforeRelease&&st.stage!=='drilled'?0:1;
  const fill=backfillHandoff(st).filled;
  const phase=developmentPhase(st);
  const open=phase==='blast'||phase==='clearance';
  const headingOpening=st.stage!=='planned'||open?1:0;
  const slotOpening=beforeSlot?0:st.stage!=='prepared'||open?1:0;
  return {prep,raise,pilot,starter,cut,headingOpening,slotOpening,drill,fill,cure:st.cure/100,panel,panels,released,legacyRelease:st.legacyRelease===true};
}
export function passInventory(s:State):number {
  return s.pass.transit.reduce((total,batch)=>total+batch.tonnes,s.pass.settled);
}
function passSpace(s:State):number {
  const reserved=s.stopes.reduce((total,st)=>total+(st.unload ? st.truck.cargo : 0),0);
  return cfg.passCapacity - passInventory(s) - s.grizzly.oversize - reserved;
}
export function deliveredToPass(st: Stope): number {
  return st.removed - st.loader.cargo - st.truck.cargo;
}
function haulProgress(st: Stope): number {
  const target=st.legacyRelease ? st.solid+st.broken+st.removed : panelSize(st);
  const remaining=st.broken+st.loader.cargo+st.truck.cargo;
  return Math.max(0,Math.min(100,100*(target-remaining)/target));
}
export function initialState():State { return {version:8,grizzly:idleGrizzly(),pass:emptyPass(),skip:parked(),time:0,stopes:mine.stopes.map(s=>({id:s.id,unload:null,loader:parkedLoader(),truck:parked(),stage:'planned',solid:s.reserve,broken:0,removed:0,contaminant:0,inspected:false,cleared:false,cure:0,job:null})),systems:{fan:true,pump:true,hoist:true},water:12,bin:0,surface:0,logs:[{time:0,text:'矿山系统就绪。选择 S-01，开始第一个生产循环。'}]}; }
function log(s:State,text:string){s.logs=[{time:s.time,text},...s.logs].slice(0,80);}
export function availableAction(s:Stope):Action|null {return ({planned:'prepare',raisePending:'startRaise',raiseReview:'confirmRaise',prepared:'cut',cut:'drill',drilled:'blast',ventilating:'inspect',ready:'muck',empty:'fill',review:'accept'} as Partial<Record<Stage,Action>>)[s.stage]??null;}
export function blockReason(s:State,id:string,action:Action):string|null {
  const st=s.stopes.find(x=>x.id===id); if(!st)return '采场不存在';
  if(st.job)return '当前工序正在进行';
  if(availableAction(st)!==action)return '当前阶段不能执行此工序';
  const pre=mine.stopes.find(x=>x.id===id)?.prerequisite;
  if(pre&&s.stopes.find(x=>x.id===pre)?.stage!=='complete')return `先完成 ${pre} 的充填验收（演示顺序约束）`;
  if(!s.systems.fan)return '主通风机已关闭，请恢复通风';
  if(s.water>=cfg.waterLimit)return '集水仓水位过高，请先排水';
  if(action==='blast'&&!st.cleared)return '请先确认模拟撤人、警戒与作业区封闭';
  if(action==='inspect'&&st.contaminant>cfg.inspectionThreshold)return '污染指数尚未降至演示检查阈值';
  if(action==='muck'&&!st.inspected)return '需要重新检查并放行';
  if(action==='fill'&&st.broken>0)return '采场内仍有未运出的矿石';
  return null;
}
export function act(state:State,id:string,action:Action):State {
  const s=structuredClone(state),reason=blockReason(s,id,action); if(reason){log(s,`操作未执行：${reason}`);return s;}
  const st=s.stopes.find(x=>x.id===id)!;
  if(['prepare','startRaise','cut','drill','muck','fill'].includes(action))st.job={kind:action as Job,progress:action==='muck'?haulProgress(st):0};
  if(action==='blast'){
    const tonnes=Math.min(st.solid,panelSize(st));
    st.broken+=tonnes;st.solid-=tonnes;
    st.stage='ventilating';st.contaminant=100;st.inspected=false;st.cleared=false;
    log(s,`${id} · 第 ${productionProgress(st).released} 分区回采爆破，${tonnes} t 原位矿石转为崩落矿石。`);
  }
  if(action==='confirmRaise')st.stage='prepared';
  if(action==='inspect'){st.inspected=true;st.stage='ready';}
  if(action==='accept'){st.stage='complete';}
  if(action!=='blast') log(s,`${id} · ${actionLabels[action]}${action==='inspect'?'：模拟气体与作业区检查通过':''}`);
  return s;
}
export function clearance(state:State,id:string,value:boolean):State {
  const st=state.stopes.find(x=>x.id===id);
  if(st?.stage!=='drilled'||st.cleared===value) return state;
  if(value && (!state.systems.fan || state.water>=cfg.waterLimit)) return state;
  const s=structuredClone(state);
  s.stopes.find(x=>x.id===id)!.cleared=value;
  log(s,id+(value?' · 模拟撤离、警戒与封闭已确认。':' · 模拟撤离警戒确认已撤销。'));
  return s;
}
export function toggleSystem(state:State,key:keyof State['systems']):State {
  const s=structuredClone(state);s.systems[key]=!s.systems[key];
  log(s,`${{fan:'主通风机',pump:'排水泵',hoist:'提升系统'}[key]}${s.systems[key]?'已启动':'已关闭'}`);
  if(key==='fan'&&!s.systems.fan){for(const st of s.stopes){st.inspected=false;st.cleared=false;if(st.stage==='ready'){st.stage='ventilating';st.job=null;}} log(s,'通风中断：作业暂停，出矿采场需恢复通风后重新检查。');}return s;
}
export function jobBlocked(s:State,st:Stope):string|null {
  if(!s.systems.fan)return '通风中断，工序暂停';
  if(s.water>=cfg.waterLimit)return '水位过高，工序暂停';
  if(st.job?.kind==='muck' && !st.unload && st.truck.cargo>0 &&
      st.truck.position>=entryHoldPoint && s.grizzly.phase!=='idle')
    return '卸矿支巷待行，等待格筛清空、破碎臂收回';
  if(st.job?.kind==='muck' && !st.unload && st.truck.position===1 && st.truck.cargo>passSpace(s)+1e-7)
    return '溜井余量不足以接收整车，等待下口放矿';
  return null;
}
// position is the fraction of one leg, from the loading point (0) to discharge (1).
function advanceHoist(s: State, dt: number) {
  if (!s.systems.hoist) return;
  const skip = s.skip;
  if (skip.cargo > 0) {
    skip.position = Math.min(1, skip.position + dt / cfg.skipLeg);
    if (skip.position === 1) {
      s.surface += skip.cargo;
      skip.cargo = 0;
    }
  } else if (skip.position > 0) {
    skip.position = Math.max(0, skip.position - dt / cfg.skipLeg);
  } else {
    skip.cargo = Math.min(cfg.skipCapacity, s.bin);
    s.bin -= skip.cargo;
  }
}

// Parcels travel below the collar before reaching the lower gate. A full bin
// stops the gate, while gravel already in the pass keeps descending.
function advanceOrePass(s:State,dt:number) {
  const pass=s.pass;
  let cursor=s.time-dt;
  function dischargeUntil(end:number) {
    const tonnes=Math.min(pass.settled, Math.max(0,cfg.binCapacity-s.bin),
      Math.max(0,end-cursor)*cfg.passOutletRate);
    pass.settled-=tonnes;
    s.bin+=tonnes;
    cursor=end;
  }
  while(pass.transit.length && pass.transit[0].arrivesAt<=s.time) {
    const batch=pass.transit.shift()!;
    dischargeUntil(batch.arrivesAt);
    pass.settled+=batch.tonnes;
  }
  dischargeUntil(s.time);
}

// The loaded vehicle stops before reversing off the tramming drift. On exit
// it has a different route; wait until its rear has cleared the tip area.
const entryHoldPoint=.47, clearOnExit=.75;
function truckInBreakerZone(st:Stope):boolean {
  if(st.unload) return true;
  return st.truck.cargo>0 ? st.truck.position>entryHoldPoint : st.truck.position>clearOnExit;
}
export const BOULDER_RELEASE=parcelRelease(.95);
export const BOULDER_RECEIPT=BOULDER_RELEASE+TO_GRATE;
export const breakerSeconds={positioning:2,breaking:4,retracting:2} as const;

/** Representative oversize distribution for the active stope's haulage. */
export function retainedLoadTonnes(st:Stope):number {
  if(!st.unload || st.unload.legacyFines) return 0;
  // The last truck of a panel can carry less than its rated capacity.
  // Count that trip before classifying the first truck of the next panel.
  const priorTonnes=Math.max(0,st.removed-st.unload.load);
  const perPanel=panelSize(st), finishedPanels=Math.floor((priorTonnes+1e-7)/perPanel);
  const priorInPanel=Math.max(0,priorTonnes-finishedPanels*perPanel);
  const previousLoads=finishedPanels*Math.ceil(perPanel/cfg.truckCapacity)
    + Math.floor((priorInPanel+1e-7)/cfg.truckCapacity);
  return previousLoads%3===0 && st.unload.load>=oversizeTonnes ? oversizeTonnes : 0;
}

function loadAtScreen(st:Stope,progress:number) {
  const load=st.unload!.load,oversize=retainedLoadTonnes(st);
  const fines=Math.min(load*throughGrateFraction(progress),load-oversize);
  const retained=progress>=BOULDER_RECEIPT ? oversize : 0;
  return {fines,retained};
}

function enterPass(s:State,tonnes:number) {
  if(tonnes>0) s.pass.transit.push({tonnes,arrivesAt:s.time+cfg.passTransitSeconds});
}

function advanceBreaker(s:State,dt:number) {
  const g=s.grizzly;
  if(g.phase==='idle' || !s.systems.fan || s.water>=cfg.waterLimit || s.stopes.some(truckInBreakerZone)) return;
  if(g.phase==='waiting') {
    g.phase='positioning';
    log(s,'卸矿站 · 卡车已离开卸点，破碎臂对准筛上大块。');
    return;
  }
  g.progress=Math.min(1,g.progress+dt/breakerSeconds[g.phase]);
  if(g.progress<1-1e-8) return;
  g.progress=0;
  switch(g.phase) {
    case 'positioning':
      g.phase='breaking';
      break;
    case 'breaking':
      enterPass(s,g.oversize);
      log(s,`卸矿站 · ${g.oversize} t 筛上大块破小过筛，进入溜井。`);
      g.oversize=0;
      g.phase='retracting';
      break;
    case 'retracting':
      g.phase='idle';
  }
}

export function truckDischargeLabel(st: Stope): string {
  if (st.unload) return {raise:'停车举厢',pour:'向溜井卸矿',lower:'停车落厢'}[st.unload.phase];
  if (st.truck.position===1 && st.truck.cargo>0) return '溜井口待卸';
  if (st.truck.position>0) return st.truck.cargo>0?'前往溜井':st.job || lastTruckReturning(st)?'空车返回':'空车暂停';
  return st.truck.cargo>=cfg.truckCapacity?'满载待发':'装车处';
}

/** The last truck of a completed draw continues its return as the next job begins. */
export function lastTruckReturning(st:Stope):boolean {
  if(st.truck.position===0 || st.truck.cargo>0 || st.unload) return false;
  if(st.stage==='ventilating' || st.stage==='ready') {
    // The new panel is untouched. Its working fleet takes over when hauling starts.
    return !st.job && !st.legacyRelease && st.removed>0 && st.broken===panelSize(st);
  }
  return st.stage==='empty' || st.stage==='curing' || st.stage==='review' ||
    st.stage==='complete' || st.stage==='cut' || st.stage==='drilled';
}

/** Within-phase preview for the renderer. The ledger and phase transitions belong to tick(). */
export function previewTruckDischarge(st: Stope, dt: number): Stope {
  if (!st.unload || dt<=0) return st;
  const progress = Math.min(1,st.unload.progress + dt/cfg.truckUnloadSeconds[st.unload.phase]);
  return {...st,unload:{...st.unload,progress}};
}

function advanceDischarge(s: State, st: Stope, dt: number) {
  const unload = st.unload!;
  const before=unload.progress;
  unload.progress = Math.min(1,unload.progress + dt/cfg.truckUnloadSeconds[unload.phase]);
  if (unload.progress>1-1e-9) unload.progress=1;
  if (unload.phase==='pour') {
    const previous=loadAtScreen(st,before),now=loadAtScreen(st,unload.progress);
    enterPass(s,now.fines-previous.fines);
    if(now.retained>previous.retained) {
      s.grizzly.oversize=now.retained;
      s.grizzly.phase='waiting';
      log(s,`${st.id} · 格筛截留 ${now.retained} t 大块，等待矿车撤离。`);
    }
    st.truck.cargo=unload.load-now.fines-now.retained;
  }
  if (unload.progress < 1) return;
  if (unload.phase==='raise' || unload.phase==='pour') {
    unload.phase=unload.phase==='raise'?'pour':'lower';
    unload.progress=0;
    return;
  }
  st.unload=null;
  if (st.broken===0 && st.loader.cargo===0) {
    st.stage=st.solid>0?'cut':'empty';
    st.cleared=false;st.inspected=false;
    st.job=null;
    st.loader=parkedLoader();
    log(s,st.id+(st.solid>0?' · 本分区末车卸完，下一分区可开始生产凿岩。':' · 全采场末车卸矿并落厢完成，可开始充填。'));
  }
}

function advanceTruck(s: State, st: Stope, dt: number) {
  if (st.unload) {
    advanceDischarge(s,st,dt);
    return;
  }
  const truck=st.truck;
  if (truck.cargo===0) {
    truck.position=Math.max(0,truck.position-dt/cfg.truckLeg);
    if (truck.position<1e-8) truck.position=0;
    return;
  }
  const limit=s.grizzly.phase==='idle'?1:entryHoldPoint;
  truck.position=Math.min(limit,truck.position+dt/cfg.truckLeg);
  if (truck.position>1-1e-8) truck.position=1;
  // Only a stationary truck with sufficient receiving capacity may raise its body.
  if (truck.position===1 && truck.cargo<=passSpace(s)+1e-7) {
    st.unload={phase:'raise',progress:0,load:truck.cargo};
  }
}

function advanceBucket(st: Stope, dt: number) {
  const bucket = st.loader;
  bucket.progress = Math.min(1, bucket.progress + dt / cfg.loaderSeconds[bucket.phase]);
  if (bucket.progress < 1 - 1e-8) return;
  bucket.progress = 0;
  switch (bucket.phase) {
    case 'scoop':
      bucket.cargo = Math.min(cfg.loaderCapacity, st.broken, cfg.truckCapacity - st.truck.cargo);
      st.broken -= bucket.cargo;
      st.removed += bucket.cargo;
      bucket.phase = 'carry';
      break;
    case 'carry':
      bucket.phase = 'tip';
      break;
    case 'tip':
      st.truck.cargo += bucket.cargo;
      bucket.cargo = 0;
      bucket.phase = 'return';
      break;
    case 'return':
      bucket.phase = 'scoop';
  }
}

function advanceHaulage(s: State, st: Stope, dt: number) {
  const truck = st.truck;
  const bucket = st.loader;
  const departing = truck.cargo > 0 && (truck.cargo >= cfg.truckCapacity || st.broken === 0 && bucket.cargo === 0);
  const truckCanMove = truck.position > 0 || departing && (bucket.phase !== 'return' || bucket.progress >= .5);
  if (bucket.phase === 'return' || (!departing && truck.position === 0)) advanceBucket(st, dt);
  if (truckCanMove) advanceTruck(s, st, dt);
  if (st.job) st.job.progress = haulProgress(st);
}

export function tick(state:State,dt:number):State {
  if(!Number.isFinite(dt)||dt<=0)return state;
  // Bounded substeps make speed changes deterministic and preserve capacity/mass constraints.
  let s=structuredClone(state);let remaining=Math.min(dt,60);
  while(remaining>1e-8){const d=Math.min(remaining,0.25);remaining-=d;s.time+=d;
    s.water=Math.max(0,Math.min(100,s.water+(cfg.waterInflow-(s.systems.pump?cfg.pumpRate:0))*d));
    advanceHoist(s, d);
    advanceOrePass(s, d);
    for(const st of s.stopes){
      if(s.systems.fan)st.contaminant=Math.max(0,st.contaminant*Math.exp(-cfg.contaminantDecay*d));
      if(st.stage==='curing'){st.cure=Math.min(100,st.cure+100/cfg.cureDuration*d);if(st.cure>=100-1e-8){st.cure=100;st.stage='review';log(s,`${st.id} · 养护演示结束，等待充填体验收。`);}}
      const returning=lastTruckReturning(st);
      if((!st.job&&!returning)||jobBlocked(s,st))continue;
      if(returning) advanceTruck(s,st,d);
      if(!st.job)continue;
      if(st.job.kind==='muck'){
        advanceHaulage(s, st, d);
        continue;
      }
      const duration={prepare:cfg.prepareDuration,startRaise:cfg.raiseDuration,cut:cfg.cutDuration,drill:cfg.drillDuration,fill:cfg.fillDuration}[st.job.kind];
      const before=st.job.progress+1e-8;
      st.job.progress=Math.min(100,st.job.progress+100/duration*d);
      if(st.job.kind==='startRaise' && before<100*pilotFraction && st.job.progress+1e-8>=100*pilotFraction)
        log(s,st.id+' · 导孔到达下分段，扩孔头从下分段开始向上回扩。');
      if(st.job.kind==='prepare'||st.job.kind==='cut') {
        const now=st.job.progress+1e-8;
        if(before<developmentCues.withdrawal && now>=developmentCues.withdrawal)
          log(s,st.id+' · 凿岩结束，设备撤离，作业区封闭。');
        if(before<developmentCues.blast && now>=developmentCues.blast) {
          st.inspected=false;
          log(s,st.id+(st.job.kind==='prepare'?' · 掘进爆破，采准工作面推进。':' · 切割爆破，窄起始空区扩展成槽。'));
        }
        if(before<developmentCues.clearance && now>=developmentCues.clearance)
          log(s,st.id+' · 爆后通风，作业区继续封闭。');
        // Development is one supervised teaching job. Its cleanup handoff is
        // evaluated only after jobBlocked has admitted ventilation and pumping conditions.
        if(now>=developmentCues.resume && !st.inspected) {
          st.inspected=true;
          log(s,st.id+' · 模拟通风、水位工况复核通过，转入清渣交接。');
        }
      }
      if(st.job.progress>=100-1e-8){const kind=st.job.kind;st.job=null;if(kind==='prepare'||kind==='cut')st.inspected=false;st.stage=({prepare:'raisePending',startRaise:'raiseReview',cut:'cut',drill:'drilled',fill:'curing'} as const)[kind];log(s,`${st.id} · ${{prepare:'采准完成，上下分段作业巷道就绪',startRaise:'回扩完成，窄起始井贯通上下分段，等待交接',cut:'切割空间形成，第一分区具备回采条件',drill:'本分区凿岩完成',fill:'充填完成，进入养护演示'}[kind]}`);}
    }
    advanceBreaker(s,d);
  }return s;
}
export function parseSave(input:unknown):State {
  const legacyStope=stopeSchema.extend({
    stage:z.enum(legacyStages),
    job:jobSchema.extend({kind:z.enum(['prepare','cut','drill','muck','fill'])}).nullable(),
  });
  const legacyStopes=z.array(legacyStope).length(mine.stopes.length);
  const v3Stope = legacyStope.omit({unload:true});
  const previousStope = v3Stope.omit({loader:true});
  const legacyBase = stateSchema.omit({version:true,stopes:true,pass:true,grizzly:true});
  const v1 = legacyBase.omit({skip:true}).extend({version:z.literal(1),
    stopes:z.array(previousStope.omit({truck:true})).length(mine.stopes.length)});
  const v2 = legacyBase.extend({version:z.literal(2),stopes:z.array(previousStope).length(mine.stopes.length)});
  const v3 = legacyBase.extend({version:z.literal(3),stopes:z.array(v3Stope).length(mine.stopes.length)});
  const v4 = legacyBase.extend({version:z.literal(4),stopes:legacyStopes});
  const v5 = v4.extend({version:z.literal(5),pass:passSchema});
  const prior = stateSchema.extend({version:z.union([z.literal(6),z.literal(7)]),stopes:legacyStopes});
  let candidate = input;
  const version = z.object({version:z.number()}).parse(input).version;
  if (version === 1) {
    const old = v1.parse(input);
    candidate = {...old,version:8,grizzly:idleGrizzly(),pass:emptyPass(),skip:parked(),stopes:old.stopes.map(st=>({...st,truck:parked(),loader:parkedLoader(),unload:null}))};
  } else if (version === 2) {
    const old = v2.parse(input);
    candidate = {...old,version:8,grizzly:idleGrizzly(),pass:emptyPass(),stopes:old.stopes.map(st=>({...st,loader:parkedLoader(),unload:null}))};
  } else if (version === 3) {
    const old = v3.parse(input);
    candidate = {...old,version:8,grizzly:idleGrizzly(),pass:emptyPass(),stopes:old.stopes.map(st=>({...st,unload:null}))};
  } else if(version===4 || version===5) {
    const old=version===4?v4.parse(input):v5.parse(input);
    if(old.version===4 && old.stopes.some(st=>st.unload && old.bin+st.truck.cargo>cfg.binCapacity+.001)) throw Error('旧存档接收容量不一致');
    for(const st of old.stopes) if(st.unload) st.unload.legacyFines=true;
    candidate={...old,version:8,grizzly:idleGrizzly(),pass:old.version===5?old.pass:emptyPass()};
  } else if(version===6 || version===7) {
    // These saves already supplied a starter opening at the prepared stage.
    candidate={...prior.parse(input),version:8};
  }
  const s = stateSchema.parse(candidate);
  const close=(a:number,b:number)=>Math.abs(a-b)<0.001;
  let previousArrival=s.time;
  for(const batch of s.pass.transit) {
    if(batch.arrivesAt<=s.time || batch.arrivesAt<previousArrival ||
      batch.arrivesAt>s.time+cfg.passTransitSeconds+1e-7) throw Error('溜井运行时间不一致');
    previousArrival=batch.arrivesAt;
  }
  if(passSpace(s)<-.001) throw Error('溜井内矿量和卸矿预留超过容量');
  const g=s.grizzly, holdsRock=['waiting','positioning','breaking'].includes(g.phase);
  if(!close(g.oversize,holdsRock?oversizeTonnes:0) || (['waiting','idle'].includes(g.phase)&&g.progress!==0) ||
    (!['waiting','idle'].includes(g.phase)&&s.stopes.some(truckInBreakerZone)))
    throw Error('格筛存矿、破碎臂状态或矿车位置不一致');
  for(let i=0;i<s.stopes.length;i++){
    const st=s.stopes[i],meta=mine.stopes[i];
    if(version<8 && st.job?.kind==='fill') st.job.progress=migrateLinearFillProgress(st.job.progress);
    if(version<7) {
      // A saved drilling job already has its working opening. Unstarted cutting
      // is shown explicitly for a newly prepared, idle stope.
      if(st.stage==='prepared' && st.job?.kind==='drill') st.stage='cut';
      if(st.solid===0) st.legacyRelease=true;
      if(st.id!=='S-01' && st.unload) st.unload.legacyFines=true;
    }
    if(st.id!==meta.id||!close(st.solid+st.broken+st.removed,meta.reserve))throw Error('采场编号或矿石守恒校验失败');
    if(meta.prerequisite&&(st.stage!=='planned'||st.job!==null)&&s.stopes.find(x=>x.id===meta.prerequisite)?.stage!=='complete')throw Error('采场顺序不一致');
    const unload=st.unload;
    if (unload) {
      const receipt=loadAtScreen(st,unload.phase==='pour'?unload.progress:unload.phase==='lower'?1:0);
      const expected=unload.load-receipt.fines-receipt.retained;
      if (st.truck.position!==1 || !['ready','ventilating'].includes(st.stage) ||
          !close(expected,st.truck.cargo) ||
          (receipt.retained>0 && g.phase!=='waiting') ||
          unload.load>st.removed+.001) throw Error('卸矿阶段、车辆位置或接收容量不一致');
    }
    const loader = st.loader;
    const loadedBucket = loader.phase === 'carry' || loader.phase === 'tip';
    const loaderActive = loader.phase !== 'scoop' || loader.progress > 0;
    if (loadedBucket !== (loader.cargo > 0) ||
        (loaderActive && !['ready','ventilating'].includes(st.stage)) ||
        (loadedBucket && (st.truck.position > 0 || loader.cargo + st.truck.cargo > cfg.truckCapacity)))
      throw Error('铲运机状态与交接矿量不一致');
    if (st.truck.cargo + loader.cargo > st.removed || (st.truck.cargo > 0 && !['ready','ventilating'].includes(st.stage))) throw Error('车载矿量与采场不一致');
    const size=meta.reserve/cfg.panelsPerStope;
    if((st.legacyRelease && st.solid!==0) || !close(st.solid/size,Math.round(st.solid/size)) ||
      (['planned','raisePending','raiseReview','prepared'].includes(st.stage) && !close(st.solid,meta.reserve)) ||
      (['cut','drilled'].includes(st.stage) && (st.solid<=0 || st.broken>0)) ||
      (['ready','ventilating'].includes(st.stage) && st.solid>=meta.reserve))
      throw Error('分区矿量与工序不一致');
    if(['empty','curing','review','complete'].includes(st.stage)&&!close(st.removed,meta.reserve))throw Error('未完成出矿');
    if(st.job&&({prepare:'planned',startRaise:'raisePending',cut:'prepared',drill:'cut',muck:'ready',fill:'empty'}[st.job.kind]!==st.stage))throw Error('任务与阶段不匹配');
    // Earlier v7 saves recorded cumulative stope progress in the current hauling job.
    if(st.job?.kind==='muck') st.job.progress=haulProgress(st);
    if(st.stage==='ready'&&(!st.inspected||!s.systems.fan))throw Error('缺少有效检查');
    if(['review','complete'].includes(st.stage)&&!close(st.cure,100))throw Error('养护状态不完整');
  }
  if(!close(s.stopes.reduce((n,x)=>n+x.removed,0),g.oversize+passInventory(s)+s.bin+s.surface+s.skip.cargo+s.stopes.reduce((n,st)=>n+st.truck.cargo+st.loader.cargo,0)))throw Error('运输矿量守恒校验失败');
  // Older versions left every finished truck at the tip, even after curing or
  // acceptance. Park those historical empty trucks; the most recent unloading
  // at a stope still awaiting fill can continue its actual return in v5.
  if(version<5) for(const st of s.stopes){
    if(st.stage!=='empty' && lastTruckReturning(st)) st.truck.position=0;
  }
  return s;
}
