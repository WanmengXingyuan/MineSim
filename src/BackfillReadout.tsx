import {useId} from 'react';
import {backfillHandoff} from './backfillHandoff';
import {jobBlocked, type State, type Stope} from './engine';
import './backfillReadout.css';

const phases = {
  empty: ['待隔挡施工', '核对采场已经出净。启动充填后，先在底部穿脉巷形成隔挡。'],
  closing: ['隔挡施工', '下部通道正在封闭，供浆管尚未放浆。'],
  placing: ['料浆入场', '料浆由上部管口进入采空区。下部隔挡就位，充填面逐步抬升。'],
  isolated: ['停浆交接', '已停止供浆，隔挡保持就位，准备移交养护。'],
  curing: ['充填体养护', '跟踪教学养护时钟。满填与满足验收条件是两个时刻。'],
  review: ['待人工验收', '教学养护条件已满足，可在当前作业中验收并交接下一采场。'],
  accepted: ['已验收', '本采场的充填交接已记录。'],
} as const;

export default function BackfillReadout({st,state}:{st:Stope;state:State}) {
  const id = useId();
  if (!['empty','curing','review','complete'].includes(st.stage)) return null;
  const {phase, closure, filled, cure} = backfillHandoff(st);
  const blocked = st.job?.kind === 'fill' && jobBlocked(state,st);
  const flowing = phase === 'placing' && !blocked;
  const containment = closure >= 1 ? '已就位' : phase === 'closing' ? '施工中' : '待施工';
  const delivery = flowing ? '供浆中' : blocked && phase === 'placing' ? '暂停' :
    filled >= 1 ? '已停浆' : '未供浆';
  const fillY = 126 - 91 * filled;
  const cavity = 'M81 32L252 32L267 66L272 108L242 126H111L92 102L87 72Z';
  const percent = (v:number) => Math.round(v*100)+'%';
  return <section className="backfill-readout" aria-label="充填交接剖面" data-phase={phase}>
    <div className="backfill-title"><h3>充填交接剖面</h3><strong>{phases[phase][0]}{blocked?' · 暂停':''}</strong></div>
    <svg viewBox="0 0 410 155" role="img" aria-label={`下部隔挡${containment}，${delivery}，充填高度${percent(filled)}`}>
      <defs>
        <clipPath id={id+'-void'}><path d={cavity}/><path d="M225 115h55v11h-55Z"/></clipPath>
        <pattern id={id+'-paste'} width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 6l4-1m1-3h2" stroke="#83aaa3" strokeWidth=".8"/>
        </pattern>
      </defs>
      <rect width="410" height="155" rx="6" fill="#1c2a2c"/>
      <path d="M12 36h64m194 0h128M12 126h88m180 0h116" stroke="#455557" strokeDasharray="3 5"/>
      <path d={cavity} fill="#0e1b20" stroke="#9b9280" strokeWidth="2"/>
      <path d="M225 126v-11h168v11" fill="#102125" stroke="#88928b" strokeWidth="1.4"/>
      <g clipPath={`url(#${id}-void)`}>
        {filled>0&&<g>
          <rect x="78" y={fillY} width="202" height={128-fillY} fill="#527d74"/>
          <rect x="78" y={fillY} width="202" height={128-fillY} fill={`url(#${id}-paste)`}/>
          <path d={`M78 ${fillY}h202`} stroke="#bce0d0" strokeWidth="2"/>
        </g>}
        {flowing&&<path d={`M183 39v${Math.max(0,fillY-39)}`} stroke="#c9c9ac" strokeWidth="2.7"/>}
      </g>
      <path d="M331 21H190q-7 0-7 8v9" fill="none" stroke="#b6c6c0" strokeWidth="4"/>
      <path d="M263 17v7m4-7v7m-49-7v7" stroke="#738782" strokeWidth="3"/>
      <path d="M285 112v15" stroke="#d5b785" strokeDasharray="2 2"/>
      <rect x="280" y={127-17*closure} width="10" height={17*closure} fill="#bca784"/>
      <g fontFamily="system-ui,sans-serif" fill="#e0ebe6" fontSize="12">
        <text x="376" y="24" textAnchor="end">供浆管</text>
        <text x="143" y="82" textAnchor="middle">{fillY<=82?'充填体':'采空区'}</text>
        <text x="19" y="148">底部出矿中段</text><text x="279" y="147">隔挡</text><text x="331" y="108">穿脉巷</text>
      </g>
    </svg>
    <dl><div><dt>下部隔挡</dt><dd>{containment}</dd></div><div><dt>管线</dt><dd>{delivery}</dd></div>
      <div><dt>充填高度</dt><dd>{percent(filled)}</dd></div><div><dt>教学养护</dt><dd>{percent(cure)}</dd></div></dl>
    <p>{blocked?'工况联锁已暂停本项作业，保留当前隔挡和充填面。':phases[phase][1]}</p>
  </section>;
}
