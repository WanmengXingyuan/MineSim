import { stopeStatus } from './stopeStatus';
import {useId,useState} from 'react';
import {mine, passInventory, productionProgress, type State} from './engine';
import {stopeGeology} from './geology';
import './mine-drawings.css';

type Props={state:State;selected:string;onSelect:(id:string)=>void};
const numberFormat=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1});
const tonnes=(n:number)=>numberFormat.format(n)+' t';

function StrikeSheet({state,selected,onSelect}:Props) {
  const reserve=mine.stopes.reduce((n,st)=>n+st.reserve,0);
  const solid=state.stopes.reduce((n,st)=>n+st.solid,0);
  return <>
    <div className="ms-drawing-title"><b>Ⅰ号铜锌矿体 · 走向纵投影</b><span>西 → 东</span></div>
    <div className="ms-levels" aria-label="按中段与走向选择采场">
      <span/><small>西段</small><small>中段</small><small>东段</small>
      {mine.levels.map(level=>{
        const stopes=mine.stopes.filter(s=>s.level===level).sort((a,b)=>a.x-b.x);
        return <div className="ms-level" key={level}>
          <strong>{level} m</strong>
          {stopes.length?stopes.map(meta=>{
            const st=state.stopes.find(s=>s.id===meta.id)!;
            const phase=productionProgress(st);
            const status=stopeStatus(state,st);
            return <button key={st.id} type="button" aria-pressed={st.id===selected}
              aria-label={`选择 ${st.id}，${stopeGeology(st.id).sector}，${status}`} onClick={()=>onSelect(st.id)}>
              <b>{st.id}</b><span>{status}</span>
              <i aria-hidden="true">{Array.from({length:phase.panels},(_,i)=><em key={i}
                className={phase.fill>0?'ms-fill':i<phase.released?'ms-open':'ms-solid'}/>)}</i>
            </button>;
          }):<span className="ms-access">开拓与运输中段</span>}
        </div>;
      })}
    </div>
    <div className="ms-drawing-caption"><span>储量 {tonnes(reserve)} · 尚存原位 {tonnes(solid)}</span><span>色带表示各采场的三个回采单元</span></div>
  </>;
}

function SystemsSheet({state}:Pick<Props,'state'>) {
  const binClip=useId();
  const active=state.stopes.find(s=>s.job||s.stage==='ventilating'||s.stage==='curing');
  const flow=state.systems.fan;
  const airLevel=active && stopeGeology(active.id).level===-360?212:160;
  const airPath=`M52 55V${airLevel}H164V65`;
  const waterLevel=72*state.water/100;
  const binLevel=68*state.bin/mine.simulation.binCapacity;
  const skipY=207-150*state.skip.position;
  const line='#6b8587',air=flow?'#4fbbad':'#738487',rock='#ba9469';
  return <>
    <div className="ms-drawing-title"><b>辅助系统 · 运行剖面</b><span>模拟时钟驱动</span></div>
    <svg className="ms-systems" viewBox="0 0 680 271" role="img" aria-label={`通风${flow?'运行':'停止'}，水仓 ${state.water.toFixed(0)}%，矿仓 ${tonnes(state.bin)}，箕斗 ${tonnes(state.skip.cargo)}`}>
      <defs><clipPath id={binClip}><path d="M424 159h74v50l-19 16h-35l-20-16Z"/></clipPath></defs>
      <path d="M14 52h650M14 108h650m-650 52h650m-650 60h650" stroke="#415252" strokeWidth="1" strokeDasharray="3 6"/>
      <path d="M52 51v161h112V52M52 160h112" fill="none" stroke={line} strokeWidth="7" strokeLinejoin="round"/>
      {flow&&<g fill={air}>
        <path d={airPath} fill="none" stroke={air} strokeWidth="3" strokeDasharray="8 3" strokeDashoffset={-Math.floor(state.time*7)%11}/>
        <path d={`M46 125l6 9 6-9Z M105 ${airLevel-6}l9 6-9 6Z M158 93l6-9 6 9Z`}/>
      </g>}
      <circle cx="164" cy="51" r="14" fill="#1b3033" stroke={air} strokeWidth="2.5"/>
      <g fill={air} transform={`rotate(${flow?(state.time*75)%360:0} 164 51)`}>
        {[0,120,240].map(a=><path key={a} d="M164 51q-13-1-9-8 8-3 9 8" transform={`rotate(${a} 164 51)`}/>)}
      </g>
      <text x="25" y="30">进风井</text><text x="132" y="30">回风机</text>
      <text x="27" y="249">通风{flow?'运行':'停止'}</text>
      <path d="M212 138h92v75h-92Z" fill="#1b292d" stroke={line} strokeWidth="2"/>
      <rect x="214" y={212-waterLevel} width="88" height={waterLevel} fill="#548b9b"/>
      <path d="M258 203v-51h62V65h19" fill="none" stroke={state.systems.pump?'#82bcc6':line} strokeWidth="4"/>
      <circle cx="258" cy="196" r="7" fill="#283136" stroke="#99bec2" strokeWidth="2"/>
      <text x="210" y="118">集水仓</text><text x="209" y="249">{state.water.toFixed(0)}% · {state.systems.pump?'排水运行':'排水暂停'}</text>
      <path d="M374 85h49l-12 22v55l22 23" fill="none" stroke={line} strokeWidth="3"/>
      <path d="M374 85l8 22v53l44 40" fill="none" stroke={line} strokeWidth="3"/>
      <path d="M373 83h48" stroke={rock} strokeWidth="5" strokeDasharray="5 3"/>
      {state.pass.transit.map((batch,i)=>{
        const t=Math.max(0,1-(batch.arrivesAt-state.time)/mine.simulation.passTransitSeconds);
        return <circle key={i} cx={393+i%3*4} cy={91+60*t} r={2.3} fill="#e2b674"/>;
      })}
      {state.pass.settled>0&&<path d={`M384 160v${-Math.max(2,16*state.pass.settled/mine.simulation.passCapacity)}h25V160Z`} fill={rock}/>}
      <text x="362" y="62">溜井 {tonnes(passInventory(state))}</text>
      <path d="M423 158h76v52l-19 16h-37l-20-16Z" fill="#27373a" stroke={line} strokeWidth="2"/>
      {binLevel>0&&<rect x="424" y={226-binLevel} width="74" height={binLevel} fill={rock} clipPath={`url(#${binClip})`}/>}
      <path d="m478 224 52-16" stroke={line} strokeWidth="4"/>
      <path d="M538 45v177m19-177v177" stroke={line} strokeWidth="3"/>
      <path d={`M548 48V${skipY-4}`} stroke="#a9c0bb" strokeWidth="1.7"/>
      <path d={`M536 ${skipY-4}h24v16l-5 6h-14l-5-6Z`} stroke="#ecd296" fill={state.skip.cargo>0?rock:'#46565a'} strokeWidth="2"/>
      <text x="529" y="30">主井箕斗</text><text x="422" y="249">矿仓 {tonnes(state.bin)}</text>
      <text x="567" y={Math.min(218,Math.max(82,skipY+8))}>{tonnes(state.skip.cargo)}</text>
    </svg>
    <div className="ms-drawing-caption"><span>{active?`${active.id} · ${stopeStatus(state,active)}`:'当前无井下作业'}</span><span>地表累计 {tonnes(state.surface)} · 提升{state.systems.hoist?'运行':'暂停'}</span></div>
  </>;
}

export default function MineDrawings(props:Props) {
  const [page,setPage]=useState<'strike'|'systems'>('strike');
  return <details className="ms-drawings">
    <summary>全矿工程图</summary>
    <div className="ms-drawing-body">
      <div className="ms-drawing-tabs" role="group" aria-label="全矿图纸">
        <button aria-pressed={page==='strike'} onClick={()=>setPage('strike')}>矿体纵投影</button>
        <button aria-pressed={page==='systems'} onClick={()=>setPage('systems')}>辅助系统剖面</button>
      </div>
      {page==='strike'?<StrikeSheet {...props}/>:<SystemsSheet state={props.state}/>}
    </div>
  </details>;
}
