import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { stageLabels, type State } from './engine';
import { S01_LAYOUT as g } from './s01Layout';
import { LOADER_ROUTE, loaderPose } from './s01Route';
import './atlas.css';

type Stope = State['stopes'][number];
type Plate = 'plan' | 'section';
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
  return <svg className="s01a-paper" viewBox="0 0 560 340" role="img" aria-label={title}>
    <title>{title}</title><desc>{summary}</desc>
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

function PlanDrawing({st}:{st:Stope}) {
  const scale=6, xp=(x:number)=>382+x*scale, zp=(z:number)=>88+(z-g.drawZ)*scale;
  const x=xp(0), y=zp(g.drawZ), z=zp(g.transferZ), pass=xp(g.passX);
  const halfCross=g.crosscutWidth/2, nearRail=g.transferZ-g.haulWidth/2, farRail=g.transferZ+g.haulWidth/2;
  // The 3D union of main drift, crosscut, and flared bay has one external floor outline.
  const bayLip=21.6-11.7/(2*.95);
  const floorOutline=[
    [-halfCross,g.drawZ-.8],[halfCross,g.drawZ-.8],[halfCross,bayLip],[10.5,bayLip],
    [10.5,nearRail],[15,nearRail],[15,farRail],[g.passX-4.8,farRail],
    [g.passX-4.8,nearRail],[-halfCross,nearRail],
  ].map(([xx,zz])=>`${xp(xx)},${zp(zz)}`).join(' ');
  const {faceZ, turnStartZ: turnStart, turnRadiusX: turnRadius, tipX, truckLoadX} = LOADER_ROUTE;
  const parkedTruck=xp(truckLoadX), handover=xp(truckLoadX+1.3);
  const carryRoute=`M ${x} ${zp(faceZ)} V ${zp(turnStart)} A ${turnRadius*scale} ${(g.transferZ-turnStart)*scale} 0 0 0 ${xp(turnRadius)} ${z} H ${xp(tipX)}`;
  const active=st.stage==='ready'||st.loader.cargo>0||st.truck.cargo>0||(st.stage==='ventilating'&&st.removed>0);
  const loader=loaderPose(st.loader.phase, st.loader.progress);
  // SVG +Y points toward exhibit +Z. The marker's nose initially points up the sheet.
  const markerAngle = 90 - loader.heading * 180 / Math.PI;
  const truckX=parkedTruck+(pass-parkedTruck)*st.truck.position, grate=xp(g.passX+g.grateOffsetX);
  return <Paper title="出矿中段运输平面" summary="俯视，正X向右，正Z向下。铲运机从出矿点沿穿脉巷向下盘交接处行驶。运输车沿走向向负X侧的溜井口运矿。">
    {id=><>
      <Stamp x={19} y={24} text="俯视   +X 向右 · +Z 向下"/>
      <path d={`M${x-88} ${y-10} q42 -9 82 -1 t80 1`} fill="none" stroke="#b28c59" strokeWidth="13" opacity=".6"/>
      <polygon points={floorOutline} fill={tone.stone} stroke="#8b9fa6" strokeWidth="2" strokeLinejoin="round"/>
      <path d={`M ${x} ${y-39} V ${z+45}`} fill="none" stroke="#c1cfd0" strokeDasharray="10 4 2 4" opacity=".6"/>
      {[y-39,z+45].map((yy,i)=><g key={i}><path d={`M ${x-21} ${yy} h17 m-5 -4 5 4 -5 4`} stroke="#d9e2e0" fill="none"/><text x={x-24} y={yy+4} textAnchor="end" className="s01a-small">A{i===1?'′':''}</text></g>)}
      <path d={carryRoute} stroke={tone.lhd} strokeDasharray="6 5" fill="none" strokeWidth="2"/>
      <path d={`M${parkedTruck} ${z} H${pass}`} stroke={tone.truck} strokeDasharray="7 5" fill="none" strokeWidth="2"/>
      <Arrow x={x} y={(z+y)/2} rotation={90} color={tone.lhd}/><Arrow x={(x+pass)/2} y={z} rotation={180} color={tone.truck}/>
      <Station x={x} y={y}/><Station x={handover} y={z}/>
      <circle cx={grate} cy={z} r="12" fill="#142229" stroke="#c4aba0" strokeWidth="2"/><path d={`M ${grate-6} ${z-5} l6 9 6-9`} fill="none" stroke="#dbc5a9" strokeWidth="2"/>
      {active&&<>
        <g transform={`translate(${xp(loader.x)} ${zp(loader.z)}) rotate(${markerAngle})`}>
          <rect x="-4" y="-7" width="8" height="15" rx="2" fill={tone.lhd} stroke="#102a27" strokeWidth="1.5"/>
        </g>
        <rect x={truckX-9} y={z-4} width="18" height="8" rx="2" fill={tone.truck} stroke="#3e342b" strokeWidth="1.4"/>
      </>}
      <Note x={x+31} y={y-13} title="出矿点" leader={`M ${x+3} ${y-2} l14 -15 h8`}/>
      <Note x={x-57} y={(z+y)/2-5} anchor="end" title="穿脉出矿巷" leader={`M ${x-21} ${(z+y)/2+2} h-28`}/>
      <Note x={grate+11} y={z+66} title="溜井口" leader={`M ${grate} ${z+14} v34 l7 9`}/>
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
  const span=top-floor, halfWidth=5*scale;
  const cavity=`M ${draw} ${floor} L ${draw-halfWidth} ${floor+span*.26} L ${centre-halfWidth} ${top} H ${centre+halfWidth} L ${draw+halfWidth} ${floor+span*.26} Z`;
  const fill=st.job?.kind==='fill'?st.job.progress/100:(['curing','review','complete'].includes(st.stage)?1:0);
  const reserve=st.broken+st.removed+st.solid;
  const ore=st.solid>0;
  const bottomCentre=floor-g.crosscutHeight*scale/2, upperCentre=top-g.crosscutHeight*scale/2;
  const cutAt=(cy:number)=>`M${wall-g.haulWidth*scale/2} ${cy} q0 -15 15 -15 h${g.haulWidth*scale-30} q15 0 15 15 v${g.haulHeight*scale-15} h-${g.haulWidth*scale}z`;
  return <Paper title="沿倾向的 A—A′ 竖剖面" summary="从负X向正X看。上部凿岩巷与下部出矿巷分处两个标高，从右侧下盘通向倾斜的采场。沿走向的车辆运输巷仅见断面。">
    {id=><>
      <defs><clipPath id={id+'-panel'}><path d={cavity}/></clipPath></defs>
      <Stamp x={19} y={24} text="A—A′   由 −X 望 +X · 下盘在右"/>
      <path d={`M ${centre-38} 40 L ${draw-52} 291 M ${centre+51} 40 L ${draw+37} 291`} stroke="#a17e54" opacity=".55" strokeDasharray="5 5" fill="none"/>
      <path d={cavity} fill={ore?`url(#${id}-ore)`:'#0c1a20'} stroke="#d0a26c" strokeWidth="2"/>
      <g clipPath={`url(#${id}-panel)`}>
        {st.broken>0&&<path d={`M ${draw-74} ${floor} l74 ${span*.64*st.broken/reserve} 74 ${-span*.64*st.broken/reserve} Z`} fill={`url(#${id}-broken)`}/>}
        {fill>0&&<rect x={draw-80} y={floor+span*fill} width="180" height={-span*fill} fill={`url(#${id}-fill)`}/>}
      </g>
      <Drift path={`M ${centre} ${upperCentre} H ${wall}`} width={g.crosscutHeight*scale}/>
      <Drift path={`M ${draw} ${bottomCentre} H ${wall}`} width={g.crosscutHeight*scale}/>
      <path d={cutAt(floor-g.haulHeight*scale+15)} fill="#20313a" stroke="#aebfc1" strokeWidth="2"/>
      <path d={cutAt(top-g.haulHeight*scale+15)} fill="#20313a" stroke="#aebfc1" strokeWidth="2"/>
      {[{height:top,label:'−215 m'},{height:floor,label:'−240 m'}].map(({height,label})=><g key={label}>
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

export default function S01Atlas({state}:{state:State}) {
  const [plate,setPlate]=useState<Plate>('plan');
  const st=state.stopes.find(item=>item.id==='S-01');
  if(!st)return null;
  const titles:Record<Plate,string>={plan:'运输平面',section:'采场剖面'};
  return <section className="s01a" aria-label="S-01 平剖对照图">
    <div className="s01a-heading"><div><h3>采场平剖图</h3><p>S-01 · −240 m 中段</p></div><span>{stageLabels[st.stage]}</span></div>
    <div className="s01a-tabs" role="group" aria-label="选择图纸">
      {(['plan','section'] as const).map(view=><button type="button" key={view} aria-pressed={view===plate} onClick={()=>setPlate(view)}>{titles[view]}</button>)}
    </div>
    <div className="s01a-pair" data-plate={plate}>
      <figure className="s01a-plan"><figcaption>下部运输平面</figcaption><PlanDrawing st={st}/></figure>
      <figure className="s01a-section"><figcaption>A—A′ 采场剖面</figcaption><SectionDrawing st={st}/></figure>
    </div>
    <p className="s01a-foot">A—A′ 穿过出矿点和下盘运输巷，箭头指向 +X。矿车停在交叉口的溜井一侧，给铲运机留出回转空间。</p>
  </section>;
}
