import { z } from 'zod';
import mine from './data/mine.json';
export { mine };
export const stages = ['planned','prepared','drilled','ventilating','ready','empty','curing','review','complete'] as const;
export type Stage = typeof stages[number];
export const stageLabels: Record<Stage,string> = { planned:'待采准',prepared:'待凿岩',drilled:'待爆破',ventilating:'通风待检',ready:'出矿作业',empty:'待充填',curing:'充填养护',review:'待验收',complete:'已完成' };
export type Job = 'prepare'|'drill'|'muck'|'fill';
export type Action = Job|'blast'|'inspect'|'accept';
export const actionLabels: Record<Action,string> = {prepare:'开始采准',drill:'开始凿岩',blast:'执行模拟爆破',inspect:'检查并放行',muck:'启动出矿运输',fill:'开始胶结充填',accept:'验收充填体'};
const jobSchema=z.object({kind:z.enum(['prepare','drill','muck','fill']),progress:z.number().min(0).max(100)}).strict();
const parked = () => ({ position: 0, cargo: 0 });
function carrierSchema(capacity: number) {
  return z.object({
    position: z.number().min(0).max(1),
    cargo: z.number().min(0).max(capacity),
  }).strict();
}
const stopeSchema=z.object({id:z.string(),stage:z.enum(stages),truck:carrierSchema(mine.simulation.truckCapacity),solid:z.number().min(0).max(600),broken:z.number().min(0).max(600),removed:z.number().min(0).max(600),contaminant:z.number().min(0).max(100),inspected:z.boolean(),cleared:z.boolean(),cure:z.number().min(0).max(100),job:jobSchema.nullable()}).strict();
const stateSchema=z.object({version:z.literal(2),skip:carrierSchema(mine.simulation.skipCapacity),time:z.number().min(0).max(1e9),stopes:z.array(stopeSchema).length(mine.stopes.length),systems:z.object({fan:z.boolean(),pump:z.boolean(),hoist:z.boolean()}).strict(),water:z.number().min(0).max(100),bin:z.number().min(0).max(mine.simulation.binCapacity),surface:z.number().min(0).max(3600),logs:z.array(z.object({time:z.number().min(0),text:z.string().max(300)}).strict()).max(80)}).strict();
export type State=z.infer<typeof stateSchema>;
export type Stope=State['stopes'][number];
const cfg=mine.simulation;
export function initialState():State { return {version:2,skip:parked(),time:0,stopes:mine.stopes.map(s=>({id:s.id,truck:parked(),stage:'planned',solid:s.reserve,broken:0,removed:0,contaminant:0,inspected:false,cleared:false,cure:0,job:null})),systems:{fan:true,pump:true,hoist:true},water:12,bin:0,surface:0,logs:[{time:0,text:'矿山系统就绪。选择 S-01，开始第一个生产循环。'}]}; }
function log(s:State,text:string){s.logs=[{time:s.time,text},...s.logs].slice(0,80);}
export function availableAction(s:Stope):Action|null {return ({planned:'prepare',prepared:'drill',drilled:'blast',ventilating:'inspect',ready:'muck',empty:'fill',review:'accept'} as Partial<Record<Stage,Action>>)[s.stage]??null;}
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
  if(['prepare','drill','muck','fill'].includes(action))st.job={kind:action as Job,progress:0};
  if(action==='blast'){st.broken=st.solid;st.solid=0;st.stage='ventilating';st.contaminant=100;st.inspected=false;st.cleared=false;}
  if(action==='inspect'){st.inspected=true;st.stage='ready';}
  if(action==='accept'){st.stage='complete';}
  log(s,`${id} · ${actionLabels[action]}${action==='inspect'?'：模拟气体与作业区检查通过':''}`);return s;
}
export function clearance(state:State,id:string,value:boolean):State {const s=structuredClone(state);const st=s.stopes.find(x=>x.id===id);if(st?.stage==='drilled')st.cleared=value;return s;}
export function toggleSystem(state:State,key:keyof State['systems']):State {
  const s=structuredClone(state);s.systems[key]=!s.systems[key];
  log(s,`${{fan:'主通风机',pump:'排水泵',hoist:'提升系统'}[key]}${s.systems[key]?'已启动':'已关闭'}`);
  if(key==='fan'&&!s.systems.fan){for(const st of s.stopes){st.inspected=false;st.cleared=false;if(st.stage==='ready'){st.stage='ventilating';st.job=null;}} log(s,'通风中断：作业暂停，出矿采场需恢复通风后重新检查。');}return s;
}
export function jobBlocked(s:State,st:Stope):string|null {
  if(!s.systems.fan)return '通风中断，工序暂停';
  if(s.water>=cfg.waterLimit)return '水位过高，工序暂停';
  if(st.job?.kind==='muck'&&st.truck.cargo>0&&st.truck.position===1&&s.bin>=cfg.binCapacity)return '井底矿仓已满，等待提升';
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

function advanceHaulage(s: State, st: Stope, dt: number) {
  const truck = st.truck;
  if (truck.cargo > 0) {
    truck.position = Math.min(1, truck.position + dt / cfg.truckLeg);
    if (truck.position < 1) return;
    const delivered = Math.min(truck.cargo, cfg.binCapacity - s.bin);
    truck.cargo -= delivered;
    s.bin += delivered;
    if (st.broken === 0 && truck.cargo === 0) {
      st.stage = 'empty';
      st.job = null;
      log(s, st.id + ' · 末车卸矿完成，可开始充填。');
    }
  } else if (truck.position > 0) {
    truck.position = Math.max(0, truck.position - dt / cfg.truckLeg);
  } else {
    truck.cargo = Math.min(cfg.truckCapacity, st.broken);
    st.broken -= truck.cargo;
    st.removed += truck.cargo;
  }
  if (st.job) st.job.progress = (st.removed - truck.cargo) / (st.solid + st.broken + st.removed) * 100;
}

export function tick(state:State,dt:number):State {
  if(!Number.isFinite(dt)||dt<=0)return state;
  // Bounded substeps make speed changes deterministic and preserve capacity/mass constraints.
  let s=structuredClone(state);let remaining=Math.min(dt,60);
  while(remaining>1e-8){const d=Math.min(remaining,0.25);remaining-=d;s.time+=d;
    s.water=Math.max(0,Math.min(100,s.water+(cfg.waterInflow-(s.systems.pump?cfg.pumpRate:0))*d));
    advanceHoist(s, d);
    for(const st of s.stopes){
      if(s.systems.fan)st.contaminant=Math.max(0,st.contaminant*Math.exp(-cfg.contaminantDecay*d));
      if(st.stage==='curing'){st.cure=Math.min(100,st.cure+100/cfg.cureDuration*d);if(st.cure>=100){st.stage='review';log(s,`${st.id} · 养护演示结束，等待充填体验收。`);}}
      if(!st.job||jobBlocked(s,st))continue;
      if(st.job.kind==='muck'){
        advanceHaulage(s, st, d);
        continue;
      }
      const duration={prepare:cfg.prepareDuration,drill:cfg.drillDuration,fill:cfg.fillDuration}[st.job.kind];
      st.job.progress=Math.min(100,st.job.progress+100/duration*d);
      if(st.job.progress>=100-1e-8){const kind=st.job.kind;st.job=null;st.stage=({prepare:'prepared',drill:'drilled',fill:'curing'} as const)[kind];log(s,`${st.id} · ${{prepare:'采准完成',drill:'凿岩完成',fill:'充填完成，进入养护演示'}[kind]}`);}
    }
  }return s;
}
export function parseSave(input:unknown):State {
  // Version 1 accounted for every transported tonne directly in the bin or on surface.
  const legacy = stateSchema.omit({skip:true,version:true,stopes:true}).extend({
    version: z.literal(1), stopes: z.array(stopeSchema.omit({truck:true})).length(mine.stopes.length),
  });
  const old = legacy.safeParse(input);
  const s = stateSchema.parse(old.success ? {
    ...old.data, version: 2, skip: parked(),
    stopes: old.data.stopes.map(st => ({...st, truck: parked()})),
  } : input);
  const close=(a:number,b:number)=>Math.abs(a-b)<0.001;
  for(let i=0;i<s.stopes.length;i++){
    const st=s.stopes[i],meta=mine.stopes[i];
    if(st.id!==meta.id||!close(st.solid+st.broken+st.removed,meta.reserve))throw Error('采场编号或矿石守恒校验失败');
    if(meta.prerequisite&&(st.stage!=='planned'||st.job!==null)&&s.stopes.find(x=>x.id===meta.prerequisite)?.stage!=='complete')throw Error('采场顺序不一致');
    if (st.truck.cargo > st.removed || (st.truck.cargo > 0 && !['ready','ventilating'].includes(st.stage))) throw Error('车载矿量与采场不一致');
    const before=['planned','prepared','drilled'].includes(st.stage);
    if(before?!close(st.solid,meta.reserve):!close(st.solid,0))throw Error('矿石状态与工序不一致');
    if(['empty','curing','review','complete'].includes(st.stage)&&!close(st.removed,meta.reserve))throw Error('未完成出矿');
    if(st.job&&({prepare:'planned',drill:'prepared',muck:'ready',fill:'empty'}[st.job.kind]!==st.stage))throw Error('任务与阶段不匹配');
    if(st.stage==='ready'&&(!st.inspected||!s.systems.fan))throw Error('缺少有效检查');
    if(['review','complete'].includes(st.stage)&&!close(st.cure,100))throw Error('养护状态不完整');
  }
  if(!close(s.stopes.reduce((n,x)=>n+x.removed,0),s.bin+s.surface+s.skip.cargo+s.stopes.reduce((n,st)=>n+st.truck.cargo,0)))throw Error('运输矿量守恒校验失败');
  return s;
}
