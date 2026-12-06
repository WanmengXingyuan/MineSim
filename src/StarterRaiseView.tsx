import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import * as T from 'three';
import {productionProgress,raisePhase,type Stope} from './engine';
import {stopeGeology} from './geology';
import {onReplayTextureReady,replayTextures} from './blastReplayTexture';
import {cuttingHeight,type RaisePose} from './raiseEquipment';
import {createRaiseStation,raiseSpan} from './raiseStation';
import {raiseFrame,raisePreviewSeconds} from './raisePlayback';
import './starterRaise.css';

type CameraView='section'|'detail';
const titles={pending:'钻机就位',pilot:'向下钻导孔',ream:'自下向上扩孔',handover:'贯通待交接',complete:'起始井已交接'};
const captions={
  pending:'上分段为钻机提供作业位置。下分段留有接收位置，两者之间的岩体保持完整。',
  pilot:'上分段的钻机带动钻杆向下。细导孔止于钻头，钻头下方仍是连续岩体。',
  ream:'导孔已贯通。下分段接入的扩孔头随钻杆上行，较宽的井身留在刀盘下方。',
  handover:'刀盘回到上分段，钻具已退出。上下分段贯通，切割区保留到下一道工序。',
  complete:'起始井已交接。此处保留成井当时的断面，可与回采纵剖中的后续切割范围对照。',
};

function SectionFallback({p,view}:{p:RaisePose;view:CameraView}){
  const uid=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const top=69,bottom=237,x=220,head=bottom-(bottom-top)*cuttingHeight(p);
  const pilotEnd=top+(bottom-top)*p.pilot,reamEnd=bottom-(bottom-top)*p.starter;
  const machine=p.phase==='pending'||p.phase==='pilot'||p.phase==='ream';
  return <svg data-testid="starter-raise-canvas" role="img" aria-label={'起始井图解 · '+titles[p.phase]}
    viewBox={view==='section'?'0 0 440 282':`147 ${Math.min(196,Math.max(0,head-56))} 146 96`} preserveAspectRatio="xMidYMid meet">
    <defs><pattern id={uid+'-rock'} width="39" height="23" patternUnits="userSpaceOnUse" patternTransform="rotate(-16)">
      <rect width="39" height="23" fill="#756754"/><path d="M-4 5q14-4 27 0l18-2M-3 18l15-3 11 2 22-3" fill="none" stroke="#998671" strokeWidth="1.4"/>
      <path d="M7-3l8 10-4 3m16 7 4 9" fill="none" stroke="#504d45"/></pattern>
      <pattern id={uid+'-bore'} width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#242d2d"/><path d="M-3 9l13-4" stroke="#5b5d51" strokeWidth="1.3"/></pattern>
    </defs>
    <rect width="440" height="282" fill="#192b31"/>
    <path d="M61 24H379M61 264H379" stroke="#525c57" strokeWidth="5"/>
    {[43,252].map(y=><g key={y}><path d={`M61 ${y}H379`} stroke="#546569" strokeWidth="2"/>
      {[102,331].map(xx=><rect key={xx} x={xx} y={y-8} width="12" height="2" fill="#f4d096"/>)}</g>)}
    <rect x="61" y={top} width="318" height={bottom-top} fill={`url(#${uid}-rock)`}/>
    {p.pilot>0&&<rect x={x-3} y={top} width="6" height={pilotEnd-top} fill={`url(#${uid}-bore)`}/>}
    {p.starter>0&&<rect x={x-15} y={reamEnd} width="30" height={bottom-reamEnd} fill={`url(#${uid}-bore)`}/>}
    {machine&&<g transform="translate(220 68)"><path d="M-17-2v-27h4v27m26 0v-27h4v27" stroke="#94a4a3" strokeWidth="2" fill="#a77540"/>
      <path d="M-20-31h40v6H-20Zm-1 28h11v4h-11zm31 0h11v4H10Z" fill="#d1974b"/>
      <path d="M-5-26H5v9H-5Z" fill="#788382"/></g>}
    {(p.phase==='pilot'||p.phase==='ream')&&<path d={`M${x} ${top-18}V${head}`} stroke="#cfdbd5" strokeWidth="2.3"/>}
    {p.phase==='pilot'&&<path d={`M${x-3} ${head-4}h6l-3 6z`} fill="#e1ac59"/>}
    {p.phase==='ream'&&<g transform={`translate(${x} ${head})`}><path d="M-15 4l4-5 7-3 4 1 4-1 7 3 4 5-4 7h-22z" fill="#c48a45" stroke="#eacba0" strokeWidth="1.3"/>
      {[-10,-5,0,5,10].map(dx=><ellipse key={dx} cx={dx} cy={dx===0?-2:0} rx="2.3" ry="3.2" fill="#a7b3ad"/>)}</g>}
    {!machine&&<path d="M201 68v-12h38v12m-38-6h38" stroke="#e1ac59" strokeWidth="2.1" fill="none"/>}
  </svg>;
}

function RaiseViewport({p,view,stope,animate,speed}:{p:RaisePose;view:CameraView;stope:Stope;animate:boolean;speed:number}){
  const id=stope.id,mount=useRef<HTMLDivElement>(null);
  const live=useRef({p,view,stope,animate,speed});live.current={p,view,stope,animate,speed};
  const snapshotAt=useRef(0);
  const redraw=useRef<()=>void>(()=>{}),[failed,setFailed]=useState(false);
  useLayoutEffect(()=>{
    snapshotAt.current=performance.now();redraw.current();
  },[id,p.pilot,p.starter,p.phase,animate,speed]);
  useEffect(()=>{
    const el=mount.current;if(!el||failed)return;
    let renderer:T.WebGLRenderer;
    try{renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});}catch{setFailed(true);return;}
    renderer.setPixelRatio(Math.min(1.6,window.devicePixelRatio||1));
    renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.20;
    const canvas=renderer.domElement;canvas.setAttribute('data-testid','starter-raise-canvas');
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label',id+' 起始井与反井钻机纵剖');el.appendChild(canvas);
    const scene=new T.Scene();scene.background=new T.Color(0x17282d);
    const camera=new T.OrthographicCamera(-8,8,6,-6,.1,80);
    const maps=replayTextures(),station=createRaiseStation(maps.rock,stopeGeology(id).oreColor);scene.add(station.group);
    const sky=new T.HemisphereLight(0xf2e7d2,0x657b80,1.75),key=new T.DirectionalLight(0xffecd3,2.16),
      fill=new T.DirectionalLight(0xa1cacc,1.25);key.position.set(-3,10,7);fill.position.set(4,2,5);scene.add(sky,key,fill);
    const center=new T.Vector3(),offset=new T.Vector3();
    let frame=0,visible=true,lastWidth=0,lastHeight=0;
    function draw(time:number){
      frame=0;if(!el||!visible||document.hidden)return;
      const width=el.clientWidth,height=el.clientHeight;if(!width||!height)return;
      const state=live.current,mode=state.view;
      const elapsed=Math.max(0,(time-snapshotAt.current)*state.speed/1000);
      const now=state.animate?raiseFrame(state.stope,elapsed):state.p;station.update(now);
      const aspect=width/height,close=mode==='detail',toolY=raiseSpan*cuttingHeight(now);
      if(close)center.set(0,toolY+(now.phase==='pending'||now.phase==='complete'||now.phase==='handover'?.65:-.07),-.02);
      else center.set(0,4.16,-.73);
      const half=close?Math.max(1.56,2.05/aspect):Math.max(6.44,6.03/aspect);
      camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;
      camera.position.copy(center).add(close?offset.set(2.8,2.15,12):offset.set(2.15,1.75,20));
      camera.lookAt(center);camera.updateProjectionMatrix();
      if(width!==lastWidth||height!==lastHeight){renderer.setSize(width,height,false);lastWidth=width;lastHeight=height;}
      renderer.render(scene,camera);
      if(state.animate&&elapsed<raisePreviewSeconds)wake();
    }
    const wake=()=>{if(!frame&&visible&&!document.hidden)frame=requestAnimationFrame(draw);};redraw.current=wake;
    const resize=new ResizeObserver(wake);resize.observe(el);
    function visibilityChanged(){
      if(!visible||document.hidden){cancelAnimationFrame(frame);frame=0;}else{snapshotAt.current=performance.now();wake();}
    }
    const viewport=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;visibilityChanged();});viewport.observe(el);
    document.addEventListener('visibilitychange',visibilityChanged);
    const lost=()=>setFailed(true);canvas.addEventListener('webglcontextlost',lost);
    const unsubscribe=onReplayTextureReady(wake);wake();
    return ()=>{
      redraw.current=()=>{};cancelAnimationFrame(frame);unsubscribe();resize.disconnect();viewport.disconnect();canvas.removeEventListener('webglcontextlost',lost);
      document.removeEventListener('visibilitychange',visibilityChanged);
      const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
      station.group.traverse(o=>{if(o instanceof T.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
      geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());renderer.dispose();renderer.forceContextLoss();canvas.remove();
    };
  },[failed,id]);
  useEffect(()=>redraw.current(),[view]);
  return <div className="raise-stage" ref={mount}>{failed&&<SectionFallback p={p} view={view}/>}</div>;
}

export default function StarterRaiseView({stope,running=false,speed=1,blocked=false}:{stope:Stope;running?:boolean;speed?:number;blocked?:boolean}){
  const [sample,setSample]=useState<number|null>(null),[view,setView]=useState<CameraView>('section');
  const geo=stopeGeology(stope.id);
  // A review position is local UI state. Use the normal progress map to prevent
  // the review from cutting faster or farther than the formal operation.
  const observed:Stope=sample===null?stope:sample===100?{...stope,stage:'raiseReview',job:null}:
    {...stope,stage:'raisePending',job:sample===0?null:{kind:'startRaise',progress:sample}};
  const progress=productionProgress(observed),p={phase:raisePhase(observed),pilot:progress.pilot,starter:progress.starter};
  const here=sample===null,preparation=here&&stope.stage==='planned',percent=Math.round(progress.raise*100);
  return <section className="raise-view" data-testid="starter-raise-view" data-phase={p.phase} aria-label="起始井成井观察">
    <header><div><span className="raise-kicker">{stope.id}　/　{preparation?'工前布置预览':here?'现场断面':'工序回看'}</span>
      <h3>起始井纵剖</h3></div><div className="raise-cameras" aria-label="观察视角">{(['section','detail'] as const).map(v=>
      <button type="button" key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v==='section'?'全井纵剖':'刀盘近景'}</button>)}</div></header>
    <div className="raise-plate"><RaiseViewport p={p} view={view} stope={observed} speed={speed}
      animate={here&&running&&!blocked&&stope.job?.kind==='startRaise'}/>
      {view==='section'&&<div className="raise-levels" aria-hidden="true"><div><b>上分段</b><span>{geo.upperLevel} m</span></div><div><b>下分段</b><span>{geo.level} m</span></div></div>}
      <span className="raise-plate-note">{preparation?'采准未交接 · 预计布置':view==='section'?'沿井轴剖开 · 横向放大':'刀具位置跟踪 · 局部剖开'}</span>
    </div>
    <div className="raise-explainer"><div><strong>{preparation?'待采准交接':titles[p.phase]}</strong><p>{preparation?'采准交接后，钻机才可在上分段就位。图中预览上下分段和设备的相对位置。':captions[p.phase]}</p></div>
      <dl><div><dt>导孔</dt><dd>{Math.round(p.pilot*100)}%</dd></div><div><dt>扩孔</dt><dd>{Math.round(p.starter*100)}%</dd></div></dl></div>
    <div className="raise-review"><button type="button" aria-pressed={here} onClick={()=>setSample(null)}>跟随现场</button>
      <label><span>回看进度</span><input type="range" min="0" max="100" step="1" value={percent} aria-label="回看进度"
        onChange={e=>setSample(Number(e.currentTarget.value))}/><output>{percent}%</output></label></div>
  </section>;
}
