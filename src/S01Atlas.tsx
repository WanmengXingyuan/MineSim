import {drawbellRoof,panelWindow,starterOpeningEnd,stockpileProfile,MIDDLE_PANEL} from './panelLayout';
import { stopeStatus } from './stopeStatus';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { mine, passInventory, productionProgress, type State } from './engine';
import { stopeGeology } from './geology';
import { BREAKER, S01_LAYOUT as g, TIP } from './s01Layout';
import { LOADER_ROUTE, loaderPose } from './s01Route';
import { truckRoutePose } from './s01TruckRoute';
import { truckBedAngle } from './truckDumpMotion';
import { BOULDER, breakerPose } from './s01BreakerPose';
import { breakerStatus } from './breakerLabels';
import './atlas.css';

type Stope = State['stopes'][number];
type Plate = 'work' | 'plan' | 'section' | 'tip';
const tone = { lhd: '#71dfc8', truck: '#f3bc79', ink: '#c8dadd', stone: '#41616b' };

function Stamp({x,y,text,side='start'}:{x:number;y:number;text:string;side?:'start'|'end'|'middle'}) {
  return <text className="s01a-stamp" x={x} y={y} textAnchor={side}>{text}</text>;
}

function Note({x,y,title,leader,anchor='start'}:{
  x:number; y:number; title:string; leader:string; anchor?:'start'|'end'|'middle';
}) {
  return <g><path d={leader} className="s01a-leader"/><text x={x} y={y} textAnchor={anchor} className="s01a-note">{title}</text></g>;
}

function Paper({title,summary,children}:{title:string;summary:string;children:(id:string)=>ReactNode}) {
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  return <svg className="s01a-paper" viewBox="0 0 560 340" role="img" aria-label={title} aria-describedby={id+'-description'}>
    <title>{title}</title><desc id={id+'-description'}>{summary}</desc>
    <defs>
      <pattern id={id+'-grid'} width="28" height="28" patternUnits="userSpaceOnUse"><path d="M0 0H28M0 0V28" fill="none" stroke="#34505b" strokeWidth=".55"/></pattern>
      <pattern id={id+'-ore'} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(26)"><rect width="8" height="8" fill="#654c35"/><line x1="0" y1="0" x2="0" y2="8" stroke="#ac8251" strokeWidth="2"/></pattern>
      <pattern id={id+'-fill'} width="9" height="7" patternUnits="userSpaceOnUse"><rect width="9" height="7" fill="#385d58"/><path d="M1 3h2m3 2h2" stroke="#80b7a2"/></pattern>
      <pattern id={id+'-broken'} width="13" height="11" patternUnits="userSpaceOnUse"><rect width="13" height="11" fill="#504337"/><path d="m1 8 2-5 4 2-1 3Zm8-5 2-2 2 2-1 2Z" fill="#c59968"/></pattern>
    </defs>
    <rect x="0" y="0" width="560" height="340" fill="#14242b"/>
    <rect x="0" y="0" width="560" height="340" fill={`url(#${id}-grid)`}/>
    {children(id)}
  </svg>;
}

function Drift({path,width}:{path:string;width:number}) {
  return <g strokeLinejoin="round" fill="none"><path d={path} stroke="#8b9fa6" strokeWidth={width+2}/><path d={path} stroke={tone.stone} strokeWidth={width}/></g>;
}

function Station({x,y}:{x:number;y:number}) {
  return <circle cx={x} cy={y} r="5" stroke="#c3d7db" strokeWidth="2" fill="#15262c"/>;
}

function Arrow({x,y,rotation,color}:{x:number;y:number;rotation:number;color:string}) {
  return <path transform={`translate(${x} ${y}) rotate(${rotation})`} d="m-5-4 8 4-8 4" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>;
}

const scale=5.2, xp=(x:number)=>355+x*scale, zp=(z:number)=>61+(z-g.drawZ)*scale;
const fullRoute=Array.from({length:120},(_,i)=>{
  const p=truckRoutePose(i/119);
  return xp(p.x).toFixed(2)+','+zp(p.z).toFixed(2);
}).join(' ');

function PlanDrawing({st,grizzly}:{st:Stope;grizzly:State['grizzly']}) {
  const x=xp(0), y=zp(g.drawZ), z=zp(g.transferZ), pass=xp(TIP.x);
  const halfCross=g.crosscutWidth/2, nearRail=g.transferZ-g.haulWidth/2, farRail=g.transferZ+g.haulWidth/2;
  // The 3D union of main drift, crosscut, and flared bay has one external floor outline.
  const bayLip=21.6-11.7/(2*.95);
  const floorOutline=[
    [-halfCross,g.drawZ-.8],[halfCross,g.drawZ-.8],[halfCross,bayLip],[10.5,bayLip],
    [10.5,nearRail],[15,nearRail],[15,farRail],[TIP.x+9,farRail],[TIP.x+4.7,34],
    [TIP.x+4.7,TIP.farZ+1],[TIP.x-4.7,TIP.farZ+1],[TIP.x-4.7,34],[TIP.x-9,farRail],
    [TIP.haulWest,farRail],[TIP.haulWest,nearRail],[-halfCross,nearRail],
  ].map(([xx,zz])=>`${xp(xx)},${zp(zz)}`).join(' ');
  const {faceZ, turnStartZ: turnStart, turnRadiusX: turnRadius, tipX, truckLoadX} = LOADER_ROUTE;
  const handover=xp(truckLoadX+1.3);
  const carryRoute=`M ${x} ${zp(faceZ)} V ${zp(turnStart)} A ${turnRadius*scale} ${(g.transferZ-turnStart)*scale} 0 0 0 ${xp(turnRadius)} ${z} H ${xp(tipX)}`;
  const active=st.stage==='ready'||st.loader.cargo>0||st.truck.cargo>0||(st.stage==='ventilating'&&st.removed>0);
  const prepared=productionProgress(st).headingOpening;
  const loader=loaderPose(st.loader.phase, st.loader.progress);
  // SVG +Y points toward exhibit +Z. The marker's nose initially points up the sheet.
  const markerAngle = 90 - loader.heading * 180 / Math.PI;
  const truck=truckRoutePose(st.truck.position,!st.truck.cargo&&!st.unload);
  return <Paper title="出矿中段运输平面" summary="俯视，正X向右，正Z向下。铲运机从出矿点沿穿脉巷向下盘交接处行驶。运输车沿走向向负X侧的溜井口运矿。">
    {id=><>
      <Stamp x={19} y={24} text="俯视   +X 向右 · +Z 向下"/>
      <path d={`M${x-88} ${y-10} q42 -9 82 -1 t80 1`} fill="none" stroke="#b28c59" strokeWidth="13" opacity=".6"/>
      <polygon points={floorOutline} fill={tone.stone} stroke="#8b9fa6" strokeWidth="2" strokeLinejoin="round"/>
      <path d={`M ${x} ${y-39} V ${z+45}`} fill="none" stroke="#c1cfd0" strokeDasharray="10 4 2 4" opacity=".6"/>
      {[y-39,z+45].map((yy,i)=><g key={i}><path d={`M ${x-21} ${yy} h17 m-5 -4 5 4 -5 4`} stroke="#d9e2e0" fill="none"/><text x={x-24} y={yy+4} textAnchor="end" className="s01a-small">A{i===1?'′':''}</text></g>)}
      <path d={carryRoute} stroke={tone.lhd} strokeDasharray="6 5" fill="none" strokeWidth="2" opacity={prepared<1?.3:1}/>
      <polyline points={fullRoute} stroke={tone.truck} strokeDasharray="7 5" fill="none" strokeWidth="2"/>
      <Arrow x={x} y={(z+y)/2} rotation={90} color={tone.lhd}/><Arrow x={(x+pass)/2} y={z} rotation={180} color={tone.truck}/>
      {prepared<1&&<g>
        <rect x={x-halfCross*scale+1} y={y} width={halfCross*scale*2-2} height={(zp(bayLip)-y)*(1-prepared)} fill="#233039" stroke="#7e7566" strokeDasharray="3 3"/>
        <path d={`M ${x-halfCross*scale} ${y+(zp(bayLip)-y)*(1-prepared)} h${halfCross*scale*2}`} stroke="#e4b174" strokeWidth="3"/>
      </g>}
      <Station x={x} y={y}/><Station x={handover} y={z}/>
      <rect x={xp(TIP.x-TIP.halfWidth)} y={zp(TIP.edgeZ)} width={2*scale*TIP.halfWidth} height={scale*(TIP.farZ-TIP.edgeZ)} fill="#09181e" stroke="#c4aba0"/>
      {Array.from({length:9},(_,i)=><line key={i} x1={xp(TIP.x+TIP.firstBarX+i*TIP.barPitch)} x2={xp(TIP.x+TIP.firstBarX+i*TIP.barPitch)} y1={zp(TIP.edgeZ)} y2={zp(TIP.farZ)} stroke="#9eacaa" strokeWidth=".9"/>)}
      <circle cx={xp(TIP.x+BREAKER.pedestalX)} cy={zp(TIP.edgeZ+BREAKER.pedestalZ)} r="3.3" fill="#778e94" stroke="#d0dddc"/>
      {grizzly.oversize>0&&<path transform={`translate(${xp(TIP.x+BREAKER.boulderX)} ${zp(TIP.edgeZ+BREAKER.boulderZ)})`} d="m-4 1 1-4 4-1 3 3-2 4-4 1Z" fill="#d8a46a" stroke="#715236"/>}
      {active&&<>
        <g transform={`translate(${xp(loader.x)} ${zp(loader.z)}) rotate(${markerAngle})`}>
          <rect x="-4" y="-7" width="8" height="15" rx="2" fill={tone.lhd} stroke="#102a27" strokeWidth="1.5"/>
        </g>
        <g transform={`translate(${xp(truck.x)} ${zp(truck.z)}) rotate(${-truck.heading*180/Math.PI})`}>
          <rect x="-13" y="-5" width="28" height="10" rx="2" fill={tone.truck} stroke="#3e342b" strokeWidth="1.4"/><path d="M8 -4v8" stroke="#5e492d" strokeWidth="2"/>
        </g>
      </>}
      <Note x={x+31} y={y-13} title="出矿点" leader={`M ${x+3} ${y-2} l14 -15 h8`}/>
      <Note x={x-57} y={(z+y)/2-5} anchor="end" title="穿脉出矿巷" leader={`M ${x-21} ${(z+y)/2+2} h-28`}/>
      <Note x={pass-28} y={zp(TIP.edgeZ)-18} anchor="end" title="卸矿支巷" leader={`M ${pass-6} ${zp(35)} h-16`}/>
      <Note x={pass+35} y={zp(TIP.farZ)+4} title={grizzly.oversize>0?'格筛 · 有大块':'溜井格筛'} leader={`M ${pass+9} ${zp(41)} l12 8 h10`}/>
      <Note x={xp(11)} y={zp(11)} title="装车硐室" leader={`M ${xp(8)} ${zp(bayLip)} l9 -20 h6`}/>
      <Note x={x+31} y={z+54} title="装车交接处" leader={`M ${handover+4} ${z+6} l32 25 h14 v15`}/>
      <text x={(x+pass)/2} y={z-32} textAnchor="middle" className="s01a-note">下盘运输巷</text>
      <circle cx="31" cy="313" r="4" fill={tone.lhd}/><Stamp x={42} y={318} text="铲运路线"/>
      <circle cx="135" cy="313" r="4" fill={tone.truck}/><Stamp x={146} y={318} text="车辆路线"/>
      <rect x="275" y="311" width="20" height="4" fill={`url(#${id}-ore)`}/><Stamp x={304} y={318} text="矿体接触带示意"/>
    </>}
  </Paper>;
}

function SectionDrawing({st}:{st:Stope}) {
  // +Z is screen-right for an observer at negative X, looking along strike toward +X.
  const scale=7, zp=(z:number)=>185+z*scale, yp=(y:number)=>251-(y-g.floorY)*scale;
  const floor=yp(g.floorY), top=yp(g.upperY), centre=zp(g.upperOreZ), draw=zp(g.drawZ), wall=zp(g.transferZ);
  const geo=stopeGeology(st.id), production=productionProgress(st);
  const span=top-floor, halfWidth=5*scale*geo.widthFactor;
  const cavity=`M ${draw} ${floor} L ${draw-halfWidth} ${floor+span*.26} L ${centre-halfWidth} ${top} H ${centre+halfWidth} L ${draw+halfWidth} ${floor+span*.26} Z`;
  const fill=production.fill;
  const reserve=st.broken+st.removed+st.solid;
  const ore=st.solid>0 && production.released<MIDDLE_PANEL;
  const toeHeight=-span*stockpileProfile(production.released,st.broken,reserve,production.legacyRelease).height(.5);
  const bottomCentre=floor-g.crosscutHeight*scale/2, upperCentre=top-g.crosscutHeight*scale/2;
  const cutAt=(cy:number)=>`M${wall-g.haulWidth*scale/2} ${cy} q0 -15 15 -15 h${g.haulWidth*scale-30} q15 0 15 15 v${g.haulHeight*scale-15} h-${g.haulWidth*scale}z`;
  return <Paper title="沿倾向的 A—A′ 竖剖面" summary="从负X向正X看。上部凿岩巷与下部出矿巷分处两个标高，从右侧下盘通向倾斜的采场。沿走向的车辆运输巷仅见断面。">
    {id=><>
      <defs><clipPath id={id+'-panel'}><path d={cavity}/></clipPath></defs>
      <Stamp x={19} y={24} text="A—A′ · 分区 2   由 −X 望 +X · 下盘在右"/>
      <path d={`M ${centre-38} 40 L ${draw-52} 291 M ${centre+51} 40 L ${draw+37} 291`} stroke="#a17e54" opacity=".55" strokeDasharray="5 5" fill="none"/>
      <path d={cavity} fill={ore?`url(#${id}-ore)`:'#0c1a20'} stroke="#d0a26c" strokeWidth="2"/>
      <g clipPath={`url(#${id}-panel)`}>
        {ore && production.headingOpening>0 && <rect x={draw-80} y={floor+span*drawbellRoof(.5)} width="160" height={-span*drawbellRoof(.5)} fill="#102027"/>}
        {st.broken>0&&<path d={`M ${draw-54} ${floor} l54 ${-toeHeight} 54 ${toeHeight} Z`} fill={`url(#${id}-broken)`}/>}
        {fill>0&&<rect x={draw-80} y={floor+span*fill} width="180" height={-span*fill} fill={`url(#${id}-fill)`}/>}
      </g>
      <Drift path={`M ${wall-(wall-centre)*production.headingOpening} ${upperCentre} H ${wall}`} width={g.crosscutHeight*scale}/>
      <Drift path={`M ${wall-(wall-draw)*production.headingOpening} ${bottomCentre} H ${wall}`} width={g.crosscutHeight*scale}/>
      <path d={cutAt(floor-g.haulHeight*scale+15)} fill="#20313a" stroke="#aebfc1" strokeWidth="2"/>
      <path d={cutAt(top-g.haulHeight*scale+15)} fill="#20313a" stroke="#aebfc1" strokeWidth="2"/>
      {[{height:top,label:geo.upperLevel+' m'},{height:floor,label:geo.level+' m'}].map(({height,label})=><g key={label}>
        <path d={`M ${wall+g.haulWidth*scale/2+3} ${height} H 438`} fill="none" stroke="#94aeb2" strokeWidth="1" strokeDasharray="5 4"/>
        <Stamp x={445} y={height+4} text={label}/>
      </g>)}
      <text x={82} y={(floor+top)/2} className="s01a-stamp">上盘</text><text x={wall+47} y={(floor+top)/2} className="s01a-stamp">下盘</text>
      <Note x={105} y={top+26} title="上部凿岩巷" anchor="end" leader={`M${centre+5} ${upperCentre} H146 l-27 31 h-9`}/>
      <Note x={124} y={floor+19} title="底部出矿点" anchor="end" leader={`M${draw} ${bottomCentre} l-24 30 h-28`}/>
      <Note x={wall+30} y={floor+33} title="运输巷断面" leader={`M${wall} ${bottomCentre} v33 l19 13 h6`}/>
      <Station x={draw} y={bottomCentre}/>
      <text x={draw+53} y={(floor+top)/2+16} className="s01a-note">{fill>0?'充填体':ore?'原位矿体':st.broken>0?'碎矿与采空区':'采空区'}</text>
      <Stamp x={20} y={318} text="剖面外沿走向通向溜井"/><Stamp x={540} y={318} text="高程基准 · 出矿中段" side="end"/>
    </>}
  </Paper>;
}

function ProductionSection({st}:{st:Stope}) {
  const geo=stopeGeology(st.id),p=productionProgress(st);
  const left=57,right=455,top=65,floor=239,width=right-left;
  const slotEdge=left+panelWindow(1).start*width, panelWidth=(right-slotEdge)/p.panels;
  const openEdge=slotEdge+panelWidth*p.released;
  const starterEdge=left+starterOpeningEnd*width;
  const starterReady=p.starter>.99999;
  const pilotX=starterEdge-4;
  const pilotToe=top+(floor-top)*p.pilot,reamFront=floor-(floor-top)*p.starter;
  const faceEdge=p.released>0?openEdge:p.slotOpening>0?slotEdge:starterEdge;
  const trace=st.job?.kind==='drill'||st.stage==='drilled' ? p.drill : 0;
  const collarX=slotEdge+(p.panel-.5)*panelWidth;
  const cavity=`M${left+13} ${top+8} Q92 61 135 67 T238 63 Q308 55 375 64 L${right-12} ${top+3} L${right} 118 L${right-4} 174 L${right-16} 217 L${right-27} ${floor} L${left+12} ${floor} Q44 217 53 164 T${left+13} ${top+8}Z`;
  const mineral='#'+geo.oreColor.toString(16).padStart(6,'0');
  const pile=stockpileProfile(p.released,st.broken,st.solid+st.broken+st.removed,p.legacyRelease);
  function footprint(low:number,high:number,height:(u:number)=>number) {
    const curve=Array.from({length:49},(_,i)=>{
      const u=low+(high-low)*i/48;
      return `L${left+width*u} ${floor-(floor-top)*height(u)}`;
    }).join(' ');
    return `M${left+width*low} ${floor} ${curve} L${left+width*high} ${floor}Z`;
  }
  function track(y:number) {
    // The crosscuts approach on Z. Seen along Z their mouths project at X=0.
    const x=(left+right)/2;
    return <g>
      <path d={`M${left} ${y}H${right}`} fill="none" stroke="#71838a" strokeDasharray="3 6" opacity=".55"/>
      <path d={`M${x-15} ${y}v-7q0-10 15-10t15 10v7Z`}
        fill={p.headingOpening===1?'#172e39':'#493f32'} fillOpacity={.16+.84*p.headingOpening}
        stroke={p.headingOpening===1?'#aec2be':'#b59b73'} strokeDasharray={p.headingOpening===1?undefined:'4 3'} strokeWidth="1.8"/>
    </g>;
  }
  return <Paper title="沿走向的采准切割回采纵剖面" summary={`${st.id}，${geo.sector}。采准 ${Math.round(p.prep*100)}%，切割 ${Math.round(p.cut*100)}%，${p.legacyRelease?'旧版整场回采':'三个回采分区已回采 '+p.released+' 个'}。原位矿石 ${st.solid} 吨，崩落矿石 ${st.broken} 吨。`}>
    {id=><>
      <defs><clipPath id={id+'-work'}><path d={cavity}/></clipPath></defs>
      <Stamp x={18} y={25} text={'沿走向展开 · '+geo.sector}/>
      <Stamp x={542} y={25} side="end" text={st.id+' / '+geo.level+' m'}/>
      <path d={cavity} fill="#0b1820" stroke="#be9d72" strokeWidth="2"/>
      <g clipPath={`url(#${id}-work)`}>
        <rect x={left-8} y={top-12} width={width+16} height={floor-top+20} fill={`url(#${id}-ore)`}/>
        <rect x={left-8} y={top-12} width={width+16} height={floor-top+20} fill={mineral} opacity=".12"/>
        {p.headingOpening>0 && <path d={footprint(0,1,drawbellRoof)} fill="#102027"/>}
        {p.pilot>0&&!p.slotOpening&&<path d={`M${pilotX} ${top-4}V${pilotToe}`} stroke="#122025" strokeWidth="3.4"/>}
        {p.starter>0&&!p.slotOpening&&<rect x={left-8} y={reamFront} width={starterEdge-left+8} height={floor-reamFront+1} fill="#102027"/>}
        {p.slotOpening>0 && <rect x={left-8} y={floor-(floor-top+12)*p.slotOpening} width={slotEdge-left+8} height={floor-top+16} fill="#102027"/>}
        {p.released>0 && <rect x={slotEdge-.5} y={top-12} width={openEdge-slotEdge+1} height={floor-top+18} fill="#102027"/>}
        {Array.from({length:p.panels-1},(_,i)=>slotEdge+(i+1)*panelWidth).map(x=><line key={x} x1={x} y1={top} x2={x} y2={floor} stroke="#b8a077" strokeDasharray="5 6" opacity=".8"/>)}
        {starterReady && p.released<p.panels && <path d={`M${faceEdge} ${floor}V${top-8}`} stroke="#99dbcc" strokeWidth="2"/>}
        {trace>0 && <g aria-label="本区孔迹剖面投影">
          <path d={`M${collarX} ${top+7}v${(floor-top)*.65*trace}`} stroke="#efb767" strokeWidth="2.5"/>
          <circle cx={collarX} cy={top+7+(floor-top)*.65*trace} r="3" fill="#efb767"/>
        </g>}
        {st.broken>0&&<path d={footprint(pile.low,pile.high,pile.height)} fill={`url(#${id}-broken)`}/>}
        {p.fill>0&&<rect x={left-8} y={floor-(floor-top+15)*p.fill} width={width+16} height={floor-top+19} fill={`url(#${id}-fill)`}/>}
      </g>
      {track(top-7)}{track(floor+6)}
      {st.job?.kind==='startRaise'&&<g aria-label={p.pilot<1?'导孔钻头向下':'扩孔刀盘向上'}>
        <path d={`M${pilotX} ${top-8}V${p.pilot<1?pilotToe:reamFront}`} stroke="#dfc997" strokeWidth="1.4"/>
        <path d={p.pilot<1?`M${pilotX-2.7} ${pilotToe-3}h5.4l-2.7 5Z`:`M${pilotX-5} ${reamFront+3}l5-5 5 5-2 2h-6Z`} fill="#efbb6d"/>
      </g>}
      <Note x={465} y={62} title={geo.upperLevel+' m'} leader="M452 58h9"/>
      <Note x={465} y={251} title={geo.level+' m'} leader="M452 245h9"/>
      <Stamp x={18} y={48} text={st.job?.kind==='startRaise'?(p.pilot<1?'导孔向下 · '+Math.round(p.pilot*100)+'%':'回扩向上 · '+Math.round(p.starter*100)+'%'):trace>0?'金线为孔迹，圆点为孔底':'拱口为穿脉巷投影'}/>
      {starterReady && p.released<p.panels && <Stamp x={542} y={48} side="end" text={p.slotOpening?'青线为当前自由面':'青线为起始空区岩壁'}/>}
      {Array.from({length:p.legacyRelease?1:p.panels},(_,i)=><g key={i}>
        <path d={`M${slotEdge+i*panelWidth+6} 266v4h${(p.legacyRelease?right-slotEdge:panelWidth)-12}v-4`} stroke={i<p.released?'#89af9e':'#827556'} fill="none"/>
        {!p.legacyRelease&&<text x={slotEdge+(i+.5)*panelWidth} y={292} textAnchor="middle" className="s01a-small">{'分区 '+(i+1)}</text>}
      </g>)}
      {p.legacyRelease&&<text x={(slotEdge+right)/2} y={292} textAnchor="middle" className="s01a-small">旧版整场回采</text>}
      <text x={left+(slotEdge-left)/2} y={292} textAnchor="middle" className="s01a-small">切割区</text>
      <Stamp x={18} y={323} text={'原位 '+st.solid.toLocaleString('zh-CN')+' t'}/>
      <Stamp x={280} y={323} side="middle" text={'崩落 '+st.broken.toLocaleString('zh-CN')+' t'}/>
      <Stamp x={542} y={323} side="end" text={'充填 '+Math.round(p.fill*100)+'%'}/>
    </>}
  </Paper>;
}

function BreakerProjection({grizzly}:{grizzly:State['grizzly']}) {
  const {phase, progress}=grizzly;
  const pose=breakerPose(phase,progress);
  const screenX=(z:number)=>240+87*z/(TIP.farZ-TIP.edgeZ);
  const screenY=(y:number)=>135+12*y/TIP.grizzlyY;
  const pinX=screenX(BREAKER.pedestalZ), pinY=screenY(pose.pinY);
  const elbowX=screenX(pose.elbowZ), elbowY=screenY(pose.elbowY);
  const wristX=screenX(pose.z), wristY=screenY(pose.wristY);
  const tipY=screenY(pose.y);
  return <g strokeLinejoin="round">
    <path d={`M${pinX-10} 135v-8h4v-15l6-8 6 8v15h5v8Z`} fill="#73878a" stroke="#b6c6c2" strokeWidth="1.5"/>
    <path d={`M${pinX} ${pinY}L${elbowX} ${elbowY}L${wristX} ${wristY}`} fill="none" stroke="#6a5939" strokeWidth="7"/>
    <path d={`M${pinX} ${pinY}L${elbowX} ${elbowY}L${wristX} ${wristY}`} fill="none" stroke="#d6b675" strokeWidth="4"/>
    <path d={`M${wristX} ${wristY}V${tipY}`} fill="none" stroke="#d9e2da" strokeWidth="2"/>
    <path d={`M${wristX} ${wristY}v${(tipY-wristY)*.7}`} fill="none" stroke="#8ba3a4" strokeWidth="6"/>
    <circle cx={pinX} cy={pinY} r="3" fill="#536a6c" stroke="#cfb780"/>
    <circle cx={elbowX} cy={elbowY} r="3" fill="#536a6c" stroke="#cfb780"/>
    {grizzly.oversize>0&&<g transform={`translate(${screenX(BOULDER.z)} ${screenY(TIP.grizzlyY+BOULDER.height)})`}>
      <path d="m-13 18 1-10 7-7 10-1 9 6 1 11-7 3h-15Z" fill="#bc8b59" stroke="#e0b188" strokeWidth="1.5"/>
      <path d="m-12 8 9 3 8-11m-8 11 3 9" stroke="#855e41" fill="none"/>
      {phase==='breaking'&&progress>.35&&<path d="m0 1-2 5 3 4-2 8" fill="none" stroke="#674c39" strokeWidth="1.5"/>}
    </g>}
  </g>;
}

function TipSection({state,st}:{state:State;st:Stope}) {
  const u=st.unload, parked=st.truck.position===1;
  const angle=u?truckBedAngle(u.phase,u.progress)*180/Math.PI:0;
  const flowing=u?.phase==='pour' && u.progress>.15 && u.progress<.85;
  const format=(n:number)=>n.toLocaleString('zh-CN',{maximumFractionDigits:2});
  const grizzly=state.grizzly;
  return <Paper title="卸矿站纵剖面" summary={`侧看卸矿支巷。筛侧碎石机${breakerStatus(state)}，筛上大块 ${format(grizzly.oversize)} 吨，溜井存矿 ${format(passInventory(state))} 吨，井底矿仓 ${format(state.bin)} 吨。下部巷道已缩短绘示。`}>
    {()=><>
      <Stamp x={17} y={25} text="纵剖 · 井筒缩短绘示"/>
      <path d="M20 135H239V153L265 187V238L258 253H242V292H20Z M328 135H540V292H472V230H410V215H301V187L328 153Z" fill="#344851" stroke="#71878c" strokeWidth="2"/>
      <path d="M20 135H239" stroke="#ccb791" strokeWidth="4"/>
      <path d="M232 135v-9h-4l-4 9Z" fill="#dfb15d"/>
      <path d="M240 147h87" stroke="#c7d4d0" strokeWidth="4" strokeDasharray="5 4"/>
      <BreakerProjection grizzly={grizzly}/>
      <path d="M241 151l24 37v51m61-88-25 37v27" fill="none" stroke="#aababc" strokeWidth="3"/>
      <path d="M258 219l47-7m-47 13 47-7" stroke="#91a4a2" strokeWidth="1.6"/>
      <path d="M265 239l45 18 69 4 22 18m-99-64 21 21 67 5 28 20" fill="none" stroke="#8da9af" strokeWidth="3"/>
      {state.pass.transit.map((batch,i)=>{
        const t=Math.max(0,Math.min(1,1-(batch.arrivesAt-state.time)/mine.simulation.passTransitSeconds));
        return <circle key={batch.arrivesAt} cx={280+7*Math.sin(batch.arrivesAt*3)} cy={151+82*t} r={2+Math.min(2,batch.tonnes*.6)} fill={i%2?'#bc9672':'#dcc197'}/>;
      })}
      {state.pass.settled>.001&&<path d={`M266 238V${235-34*state.pass.settled/mine.simulation.passCapacity}l20-4 13 3v12l-26 10Z`} fill="#ad8c67"/>}
      <path d="M386 257v29l23 14h27l28-16v-27" fill="#25383d" stroke="#aebfc1" strokeWidth="2"/>
      {state.bin>0&&<path d={`M389 281l26 -${4+state.bin/180*15} 44 5v15l-24 11h-25Z`} fill="#ac8759"/>}
      {parked&&<g>
        <path d="M128 116l5-19h17l6 14h63l8 9h-98Z" fill="#c99749" stroke="#edc57f" strokeWidth="1.8"/>
        <path d="M135 99h12l4 9h-17Z" fill="#34535a"/>
        {[144,209].map(x=><g key={x}><circle cx={x} cy="125" r="10" fill="#16242a" stroke="#9aa6a1" strokeWidth="2"/><circle cx={x} cy="125" r="4" fill="#8c7c62"/></g>)}
        <g transform={`rotate(${angle} 228 110)`}><path d="M156 85l10 23h61l5-6-4 12h-65l-13-29Z" fill="#e0aa56" stroke="#ffe1a5" strokeWidth="2"/></g>
      </g>}
      {flowing&&<path d="M230 104q12 7 22 38" fill="none" stroke="#d4a370" strokeWidth="3" strokeDasharray="3 3"/>}
      <Note x={50} y={157} title="实体地坪" leader="M112 147l10-10"/>
      <Note x={150} y={184} title="车挡" leader="M190 176l38-33 1-16"/>
      <Note x={351} y={66} title="固定式碎石机" leader="M344 64h-30l-28 37"/>
      <Note x={351} y={103} title="受矿格筛" leader="M344 105l-31 31-13 10"/>
      <Note x={337} y={183} title="溜井井筒" leader="M332 179l-16 5-13 12"/>
      <Note x={145} y={263} title="下口放矿" leader="M221 259l36-9 12-9"/>
      <Note x={435} y={219} title="井底矿仓" leader="M451 224l-8 17-10 20"/>
      <Stamp x={20} y={322} text={`筛上大块 ${format(grizzly.oversize)} t`}/>
      <Stamp x={277} y={322} side="middle" text={`溜井存矿 ${format(passInventory(state))} t`}/>
      <Stamp x={540} y={322} side="end" text={`井底矿仓 ${format(state.bin)} t`}/>
    </>}
  </Paper>;
}

export default function S01Atlas({state,selected='S-01'}:{state:State;selected?:string}) {
  const st=state.stopes.find(item=>item.id===selected);
  const [plate,setPlate]=useState<Plate>(()=>st?.stage==='ready'?'plan':'work');
  if(!st)return null;
  const geo=stopeGeology(selected);
  const titles:Record<Plate,string>={work:'回采纵剖',plan:'运输平面',section:'倾向剖面',tip:'卸矿站剖面'};
  return <section className="s01a" aria-label={selected+' 平剖对照图'}>
    <div className="s01a-heading"><div><h3>采场平剖图</h3><p>{selected} · {geo.veinName} {geo.sector} · {geo.level} m 中段</p></div><span>{stopeStatus(state,st)}</span></div>
    <div className="s01a-tabs" role="group" aria-label="选择图纸">
      {(['work','plan','section','tip'] as const).map(view=><button type="button" key={view} aria-pressed={view===plate} onClick={()=>setPlate(view)}>{titles[view]}</button>)}
    </div>
    <div className="s01a-pair" data-plate={plate}>
      {plate==='work'&&<figure><figcaption>采准、切割与回采 · 沿走向示意</figcaption><ProductionSection st={st}/></figure>}
      {(plate==='plan'||plate==='section')&&<>
        <figure className="s01a-plan"><figcaption>下部运输平面</figcaption><PlanDrawing st={st} grizzly={state.grizzly}/></figure>
        <figure className="s01a-section"><figcaption>A—A′ 采场剖面</figcaption><SectionDrawing st={st}/></figure>
      </>}
      {plate==='tip'&&<figure><figcaption>卸矿支巷纵剖 · 碎石机{breakerStatus(state)}</figcaption><TipSection state={state} st={st}/></figure>}
    </div>
    <p className="s01a-foot">{plate==='work'?'切割端位于左侧。导孔向下贯通，刀盘从下分段回扩出窄起始井。后续切割才打开余下的切割区，向相邻回采单元暴露槽壁。棕色斜纹表示原岩。':plate==='tip'?'小块穿过格筛进入溜井。大块留在筛上，待车辆离开后由筛侧碎石机破小，过筛后计入溜井存矿。':plate==='plan'?'重车经过支巷口后停车换向，倒入卸矿硐室。格筛位于支巷尽头，主运输巷在交叉口保持畅通。':'A—A′ 穿过中间分区的出矿点和下盘运输巷，箭头指向 +X。溜井在这条剖面线之外。'}</p>
  </section>;
}
