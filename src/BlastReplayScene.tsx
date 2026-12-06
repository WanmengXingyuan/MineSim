import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { buildReplayStage } from './blastReplayStage';
import BlastStructureScene from './BlastStructureScene';
import { cellPose, dustEnvelope, eased, makeReplaySection, pileGrowth, unit } from './blastReplayModel';
import type { ReplayKind, ReplaySection, SectionPoint } from './blastReplayModel';

export interface BlastReplaySceneProps {
  kind: ReplayKind; stopeId: string; panel: number; progress: number;
  view?:'section'|'camera'|'structure'; showTrace?:boolean; traceProgress?:number;
  courseStage?:'hole'|'withdrawn'|'release'|'ventilation'|'inspection'|'handover';
}
const shotNames = { heading:'巷道掌子面', slot:'切割槽', production:'回采分区' };

function ReplaySectionFallback({section:s,progress:p}:{section:ReplaySection;progress:number}) {
  const id=useId().replace(/:/g,''), heading=s.kind==='heading';
  const scale=heading?40:27.4, base=244;
  const project=(x:number,y:number,z=0)=>[270+(x-s.centerX)*scale + z*scale*(heading?.08:.18),base-y*scale+z*scale*.12];
  const path=(points:number[][])=>points.map(point=>point.join(',')).join(' ');
  const perimeter=s.outline.map(([x,y])=>project(x,y));
  const upper=s.outline.slice(2);
  const env=dustEnvelope(p), growth=pileGrowth(p);
  const wall=(px:number,py:number)=>project(px,py,-.2);
  const border=s.outline.map(([x,y])=>project(x,y,s.back));
  const palette=['#827970','#8d8172','#736f69','#9b8d7b','#827668','#a0927f'];
  const side=(a:SectionPoint,b:SectionPoint)=>path([project(...a),project(...b),project(...b,s.back),project(...a,s.back)]);
  return <svg data-renderer="section" data-view="section" role="img" aria-label={shotNames[s.kind]+'岩体剖面对照'} viewBox="0 0 540 294" preserveAspectRatio="xMidYMid meet"
    style={{position:'absolute',inset:0,width:'100%',height:'100%',background:'#25292a'}}>
    <defs>
      <linearGradient id={id+'w'} x2=".18" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#635e56"/><stop offset=".48" stopColor="#81796d"/><stop offset="1" stopColor="#4e4d49"/></linearGradient>
      <radialGradient id={id+'b'}><stop stopColor="#787269"/><stop offset="1" stopColor="#393a39"/></radialGradient>
      <radialGradient id={id+'d'}><stop stopColor="#aea596" stopOpacity=".95"/><stop offset=".48" stopColor="#9e958a" stopOpacity=".73"/><stop offset="1" stopColor="#918c83" stopOpacity="0"/></radialGradient>
      <pattern id={id+'r'} width="72" height="54" patternUnits="userSpaceOnUse"><path d="M-14 12l22 6 13-6 15 8 20-6 17 2M20 36l10-3 12 7 17-1 17 5M14 17l-8 12 5 4-6 14M56 0l-8 8 8 7" fill="none" stroke="#282b29" strokeOpacity=".31" strokeWidth=".9"/></pattern>
    </defs>
    <rect width="540" height="294" fill={'url(#'+id+'w)'}/>
    <rect width="540" height="294" fill={'url(#'+id+'r)'}/>
    <polygon points={'0,294 0,249 540,249 540,294'} fill="#57554f"/>
    {heading?<g><polygon points={path([wall(-10,-1),...upper.slice().reverse().map(([x,y])=>wall(x,y)),wall(10,-1)])} fill="#454443"/>
      {[-1,1].map(sideSign=><path key={sideSign} d={'M '+project(sideSign*3.15,2.65).join(' ')+' L '+[270+sideSign*290,89].join(' ')}
        stroke="#807563" strokeWidth="3"/>)}</g>:<g>
      {s.previousOpeningWidth>0&&<polygon points={path([project(s.outline[0][0]-s.previousOpeningWidth,.05),project(s.outline[0][0],.05),project(s.outline[3][0],s.height),project(s.outline[3][0]-s.previousOpeningWidth,s.height)])} fill="#494945"/>}
    </g>}
    <polygon points={path(perimeter)} fill={'url(#'+id+'b)'}/>
    <polygon points={path(border)} fill={'url(#'+id+'r)'}/>
    {s.outline.map((a,i)=><polygon key={i} points={side(a,s.outline[(i+1)%s.outline.length])} fill={i%2?'#4c4d49':'#5e5b52'} opacity={s.previousOpeningWidth>0&&i===3?.7*(1-eased(.24,.55,p)):.7}/>)}
    {growth>0&&<path d={'M '+project(s.centerX-s.heapWidth,0).join(' ')+' Q '+project(s.centerX-.5,s.heapHeight*growth*1.65).join(' ')+' '+project(s.centerX+s.heapWidth,.02).join(' ')+' Q '+project(s.centerX,.01,s.heapDepth*1.55).join(' ')+' '+project(s.centerX-s.heapWidth,0).join(' ')+' Z'} fill="#777065"/>}
    {s.cells.map((cell,i)=>{
      const pose=cellPose(s,cell,p),a=pose.rotation[2],shrink=1-.17*Math.abs(pose.rotation[0]),corners=cell.polygon.map(([x,y])=>{
        const dx=x-cell.x, dy=y-cell.y;
        return project(pose.x+Math.cos(a)*dx-Math.sin(a)*dy,pose.y+(Math.sin(a)*dx+Math.cos(a)*dy)*shrink,pose.z);
      });
      return <g key={i}><polygon points={path(corners)} fill={palette[Math.floor(cell.tint*palette.length)]} stroke="#3e3e38" strokeWidth=".4"/>
        <polygon points={path(corners)} fill={'url(#'+id+'r)'}/></g>;
    })}
    {env>.001&&<g opacity={env}>{[0,1,2,3,4,5,6].map((k)=>{
      const [x,y]=project(s.centerX+Math.sin(k*9.1)*s.width*.39,s.height*(.13+k*.103),1.1);
      return <ellipse key={k} cx={x} cy={y} rx={scale*(1.65+.19*Math.sin(k))} ry={scale*1.62} fill={'url(#'+id+'d)'}/>;
    })}</g>}
    {p>=.72&&<polygon points={path(perimeter)} fill="none" stroke="#a0c7be" strokeWidth="1.1" strokeDasharray="5 4" opacity={eased(.72,.79,p)}/>}
    <text x="12" y="281" fill="#edeae3" fontSize="10" fontFamily="sans-serif">二维剖面</text>
  </svg>;
}

function GalleryFallback({progress:p}:{progress:number}){
  const id=useId().replace(/:/g,''), cloud=eased(.26,.42,p)*(1-eased(.57,.98,p)), drift=eased(.25,.84,p);
  const brief=eased(.235,.273,p)*(1-eased(.277,.345,p));
  const arch=(cx:number,cy:number,w:number,h:number)=>'M '+(cx-w)+' '+cy+' L '+(cx-w*.97)+' '+(cy-h*.61)+' Q '+(cx-w*.88)+' '+(cy-h*.91)+' '+(cx-w*.41)+' '+(cy-h*.97)+' Q '+cx+' '+(cy-h*1.08)+' '+(cx+w*.40)+' '+(cy-h*.96)+' Q '+(cx+w*.82)+' '+(cy-h*.84)+' '+(cx+w*.96)+' '+(cy-h*.57)+' L '+(cx+w)+' '+cy+' Z';
  return <svg data-renderer="section" data-view="camera" role="img" aria-label="固定巷道机位二维回放" viewBox="0 0 540 294" preserveAspectRatio="xMidYMid slice" style={{position:'absolute',inset:0,width:'100%',height:'100%',background:'#191d1f'}}>
    <defs>
      <linearGradient id={id+'floor'} x1="0" y1="0" x2=".1" y2="1"><stop stopColor="#282b2b"/><stop offset=".53" stopColor="#61594c"/><stop offset="1" stopColor="#373b39"/></linearGradient>
      <radialGradient id={id+'fog'}><stop stopColor="#bbb3a3" stopOpacity=".94"/><stop offset=".55" stopColor="#a9a193" stopOpacity=".65"/><stop offset="1" stopColor="#8d8a80" stopOpacity="0"/></radialGradient>
      <radialGradient id={id+'light'}><stop stopColor="#fff1cd"/><stop offset=".23" stopColor="#f2cc96" stopOpacity=".65"/><stop offset="1" stopColor="#d6b47a" stopOpacity="0"/></radialGradient>
    </defs>
    <rect width="540" height="294" fill="#3b3b37"/>
    {[[263,304,332,358,'#504d47'],[254,246,244,268,'#43433e'],[247,213,154,176,'#383b38'],[240,188,84,108,'#323531'],[237,174,49,66,'#272a29'],[235,166,29,42,'#202323']].map(([cx,cy,w,h,color],i)=><path key={i} d={arch(+cx,+cy,+w,+h)} fill={String(color)}/>)}
    <path d="M0 294 211 165 261 165 540 294Z" fill={'url(#'+id+'floor)'}/>
    <path d="M0 67 211 143 M0 77 213 145 M0 83 214 147" fill="none" stroke="#7d7568" strokeWidth="1.6"/>
    {[[73,91,16],[165,126,8.8],[205,139,4.2]].map(([x,y,w])=><g key={x}><ellipse cx={x} cy={y} rx={w*2.2} ry={w*1.5} fill={'url(#'+id+'light)'}/><path d={'M'+(x-w*.5)+' '+(y-w*.10)+' l'+w+' '+w*.33} stroke="#fbe9b1" strokeWidth={w*.2}/></g>)}
    <ellipse cx="237" cy="147" rx="36" ry="25" fill={'url(#'+id+'light)'} opacity={brief*.9}/>
    <g opacity={cloud}>{Array.from({length:23},(_,i)=><ellipse key={i} cx={235+Math.sin(i*9.24)*(19+drift*90)} cy={149+Math.cos(i*5.61)*(12+drift*43)} rx={21+drift*(53+i%4*6)} ry={15+drift*(41+i%7*4)} fill={'url(#'+id+'fog)'}/>)}</g>
    <text x="12" y="281" fill="#edeae3" fontSize="10" fontFamily="sans-serif">二维巷道示意</text>
  </svg>;
}

function CloseView({section,progress,view}:{section:ReplaySection;progress:number;view:'section'|'camera'}) {
  const kind=section.kind;
  const canvasRef=useRef<HTMLCanvasElement>(null), hostRef=useRef<HTMLDivElement>(null);
  const stageRef=useRef<ReturnType<typeof buildReplayStage>|null>(null), progressRef=useRef(0);
  const [fallback,setFallback]=useState(false), [restore,setRestore]=useState(0);
  progressRef.current=unit(Number.isFinite(progress)?progress:0);
  useEffect(()=>{
    const canvas=canvasRef.current, host=hostRef.current;
    if(!canvas || !host)return;
    let stage:ReturnType<typeof buildReplayStage>;
    try { stage=buildReplayStage(canvas,section,view); } catch { setFallback(true);return; }
    stageRef.current=stage;setFallback(false);
    let lost=false;
    function onLost(e:Event){e.preventDefault();lost=true;stageRef.current=null;setFallback(true);}
    function onRestored(){setRestore(n=>n+1);}
    function resize(){if(!host||lost)return;stage.resize(host.clientWidth,host.clientHeight);stage.draw(progressRef.current);}
    canvas.addEventListener('webglcontextlost',onLost);
    canvas.addEventListener('webglcontextrestored',onRestored);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(resize);
    observer?.observe(host);window.addEventListener('resize',resize);resize();
    return ()=>{
      observer?.disconnect();window.removeEventListener('resize',resize);
      canvas.removeEventListener('webglcontextlost',onLost);canvas.removeEventListener('webglcontextrestored',onRestored);
      stageRef.current=null;stage.dispose();
    };
  },[section,restore,view]);
  useEffect(()=>{stageRef.current?.draw(progressRef.current);},[section,progress]);
  return <div ref={hostRef} style={{position:'absolute',inset:0,overflow:'hidden',background:'#25292a'}}>
    <canvas ref={canvasRef} aria-label={shotNames[kind]+(view==='camera'?'巷道固定机位':'三维远距教学回放')} data-renderer="three" data-view={view} aria-hidden={fallback}
      style={{display:fallback?'none':'block',width:'100%',height:'100%'}}/>
    {fallback&&(view==='camera'?<GalleryFallback progress={progressRef.current}/>:<ReplaySectionFallback section={section} progress={progressRef.current}/>)}
  </div>;
}

export default function BlastReplayScene({kind,stopeId,panel,progress,view='section',showTrace=true,traceProgress=1}:BlastReplaySceneProps) {
  const section=useMemo(()=>makeReplaySection(kind,stopeId,panel),[kind,stopeId,panel]);
  if(view==='structure')return <BlastStructureScene section={section} progress={progress} showTrace={showTrace} traceProgress={traceProgress}/>;
  return <CloseView section={section} progress={progress} view={view}/>;
}
