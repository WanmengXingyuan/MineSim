import {useEffect, useId, useMemo, useRef, useState} from 'react';
import * as T from 'three';
import {drawingSize, structureFrame, type Piece, type Point, type StructureFrame, type Surface} from './blastStructure';
import {onReplayTextureReady, replayTextures} from './blastReplayTexture';
import type {ReplaySection} from './blastReplayModel';
import './blastStructure.css';

const tones:Record<Surface,string>={country:'#838883',ore:'#bb8d60',floor:'#93928a',back:'#34403e',fresh:'#809189',muck:'#ac9577'};
const strokes={trace:'#ffc674',old:'#a6b5b1',edge:'#85d5c2'};
const stroke=(color:'rock'|'void'|'trace')=>color==='trace'?strokes.trace:color==='void'?strokes.edge:strokes.old;
const offset=(p:Point,d:number):Point=>[p[0]+d*.49,p[1]-d*.37];
const list=(p:Point[])=>p.map(v=>v.join(',')).join(' ');
const frameBox='0 0 '+drawingSize.width+' '+drawingSize.height;

function StructureLabels({frame:f,heading}:{frame:StructureFrame;heading:boolean}) {
  return <svg className="structure-labels" aria-hidden="true" viewBox={frameBox} preserveAspectRatio="xMidYMid meet"
    style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',fontFamily:'system-ui,sans-serif'}}>
    {f.lines.map((line,i)=><polyline key={i} points={list(line.points)} stroke={strokes[line.color]} fill="none"
      strokeWidth={line.color==='trace'?2.6:1.6} strokeOpacity={line.color==='old'?.67:.95} strokeDasharray={line.dashed?'5 4':undefined}/>)}
    {f.trace&&<g fill={f.trace.historical?'#182627':'#e3a856'} stroke="#ffd085" strokeWidth="1.8">
      <circle cx={f.trace.start[0]} cy={f.trace.start[1]} r="4"/>
      <path d={`M${f.trace.end[0]} ${f.trace.end[1]-4.6} l4.6 4.6 -4.6 4.6 -4.6 -4.6Z`}/>
    </g>}
    {f.traceLabel&&<text x={f.traceLabel[0]} y={f.traceLabel[1]} textAnchor="middle" fill="#ffcf8e" fontSize="12.5"
      stroke="#1a2527" strokeWidth="4" paintOrder="stroke">{f.trace?.historical?'爆前孔深（示意）':'孔深（示意）'}</text>}
    {f.advance&&<g>
      <path d={`M${f.advance.start[0]} 304v12 m0 -6H${f.advance.end[0]} m0 -6v12`}
        stroke="#9edbce" strokeWidth="1.7" fill="none"/>
      <text x={(f.advance.start[0]+f.advance.end[0])/2} y="333" fill="#b5e6da" textAnchor="middle" fontSize="13.5" fontWeight="600">本轮进尺</text>
    </g>}
    {f.marks.map(m=>{
      const [x,y]=m.label,dir=m.align==='end'?-1:1;
      return <g key={m.wording}>
        <polyline points={list([m.anchor,[x-dir*7,y-2],[x-dir*2,y-2]])} stroke={stroke(m.color)} strokeOpacity=".9" strokeWidth="1.1" fill="none"/>
        <text x={x} y={y} fill={m.color==='trace'?'#ffcf8e':'#e2eeea'} textAnchor={m.align??'start'} stroke="#1a2628" strokeWidth="4"
          strokeLinejoin="round" paintOrder="stroke" fontSize="13" fontWeight="600">{m.wording}</text>
      </g>;
    })}
    <text x="23" y="354" fill="#9eb2ae" fontSize="11.5">{heading?'沿巷道纵剖':'采场沿走向剖切'} · 示意，不按比例</text>
  </svg>;
}

function fallbackPieces(id:string,parts:Piece[]) {
  return [...parts].sort((a,b)=>a.layer-b.layer).map((part,index)=>{
    const back=part.loop.map(v=>offset(v,part.thick));
    return <g key={index}>
      {part.thick>0&&part.loop.map((point,i)=>{
        const j=(i+1)%part.loop.length;
        return <polygon key={i} points={list([point,part.loop[j],back[j],back[i]])} fill={part.material==='ore'?'#76624e':'#525f5b'} stroke="#505955" strokeWidth=".28"/>;
      })}
      <polygon points={list(part.loop)} fill={tones[part.material]}/>
      <polygon points={list(part.loop)} fill={`url(#${id})`} opacity={part.material==='back'?.30:.68}/>
    </g>;
  });
}

function rendererFor(canvas:HTMLCanvasElement) {
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'low-power'});
  renderer.resetState();
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene();scene.background=new T.Color('#1d2a2b');
  const camera=new T.OrthographicCamera(0,800,0,-370,.1,1000);
  camera.position.z=400;
  const mat=new T.MeshLambertMaterial({map:replayTextures().rock,vertexColors:true,side:T.DoubleSide});
  const geometry=new T.BufferGeometry();
  const capacity=8192;
  const position=new T.Float32BufferAttribute(new Float32Array(capacity*3),3);
  const colour=new T.Float32BufferAttribute(new Float32Array(capacity*3),3);
  const normal=new T.Float32BufferAttribute(new Float32Array(capacity*3),3);
  const uv=new T.Float32BufferAttribute(new Float32Array(capacity*2),2);
  for(const [name,attr] of Object.entries({position,color:colour,normal,uv})){
    attr.setUsage(T.DynamicDrawUsage);geometry.setAttribute(name,attr);
  }
  const mesh=new T.Mesh(geometry,mat);mesh.frustumCulled=false;scene.add(mesh);
  scene.add(new T.HemisphereLight(0xedf3f2,0xa1927d,1.75));
  const sun=new T.DirectionalLight(0xffe7c8,1.35);sun.position.set(-70,100,190);scene.add(sun);
  let previous:StructureFrame|undefined;
  const unitColors=Object.fromEntries(Object.entries(tones).map(([k,v])=>[k,new T.Color(v)])) as Record<Surface,T.Color>;
  const vertices=[new T.Vector3(),new T.Vector3(),new T.Vector3()], triangle=new T.Triangle(),n=new T.Vector3();
  function draw(f:StructureFrame) {
    previous=f;
    let index=0;
    function face(points:[Point,Point,Point],ds:[number,number,number],part:Piece,side:boolean) {
      const color=unitColors[part.material];
      for(let i=0;i<3;i++){
        const [x,y]=points[i],d=ds[i];vertices[i].set(x+d*.49,-y+d*.37,part.layer-d);
      }
      triangle.set(...vertices as [T.Vector3,T.Vector3,T.Vector3]).getNormal(n);
      if(n.z<0)n.negate();
      for(let i=0;i<3;i++){
        const [x,y]=points[i],v=vertices[i],d=ds[i];
        const light=(side?.69:1.0)*(part.material==='muck'?.92+.13*Math.sin(x*.74+y*.11):1);
        position.setXYZ(index,v.x,v.y,v.z);colour.setXYZ(index,color.r*light,color.g*light,color.b*light);
        normal.setXYZ(index,n.x,n.y,n.z);uv.setXY(index,(x+d*.46)*.017,(y+d*.87)*.017);index++;
      }
    }
    for(const part of f.pieces){
      const points=part.loop;
      const tris=T.ShapeUtils.triangulateShape(points.map(([x,y])=>new T.Vector2(x,y)),[]);
      for(const [a,b,c] of tris)face([points[a],points[b],points[c]],[0,0,0],part,false);
      if(part.thick<=0)continue;
      for(let j=0;j<points.length;j++){
        const a=points[j],b=points[(j+1)%points.length],d=part.thick;
        face([a,b,b],[0,0,d],part,true);face([a,b,a],[0,d,d],part,true);
      }
    }
    geometry.setDrawRange(0,index);
    for(const attr of [position,colour,normal,uv]){attr.clearUpdateRanges();attr.addUpdateRange(0,index*attr.itemSize);attr.needsUpdate=true;}
    renderer.render(scene,camera);
  }
  function resize(w:number,h:number) {
    if(w<1||h<1)return;
    const aspect=w/h,ref=drawingSize.width/drawingSize.height;
    const width=aspect>ref?drawingSize.height*aspect:drawingSize.width;
    const height=aspect>ref?drawingSize.height:drawingSize.width/aspect;
    camera.left=(drawingSize.width-width)/2;camera.right=camera.left+width;
    camera.top=(height-drawingSize.height)/2;camera.bottom=camera.top-height;camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5,Math.sqrt(1150000/(w*h))));
    renderer.setSize(w,h,false);
    if(previous)renderer.render(scene,camera);
  }
  const unsubscribe=onReplayTextureReady(()=>{if(previous)renderer.render(scene,camera);});
  function dispose(){unsubscribe();geometry.dispose();mat.dispose();renderer.dispose();}
  return {draw,resize,dispose};
}

export default function BlastStructureScene({section,progress,showTrace,traceProgress}:{
  section:ReplaySection;progress:number;showTrace:boolean;traceProgress:number
}) {
  const canvas=useRef<HTMLCanvasElement>(null),host=useRef<HTMLDivElement>(null);
  const paper=useRef<HTMLDivElement>(null);
  const [zoomed,setZoomed]=useState(false);
  const stage=useRef<ReturnType<typeof rendererFor>|null>(null);
  const [fallback,setFallback]=useState(false),[restored,setRestored]=useState(0);
  const frame=useMemo(()=>structureFrame(section,progress,showTrace,traceProgress),[section,progress,showTrace,traceProgress]);
  const latest=useRef(frame);latest.current=frame;
  const id=useId().replace(/:/g,'')+'stone';
  useEffect(()=>{
    const element=canvas.current,wrapper=host.current;if(!element||!wrapper)return;
    let surface:ReturnType<typeof rendererFor>;
    try{surface=rendererFor(element);}catch{setFallback(true);return;}
    stage.current=surface;setFallback(false);
    function resize(){if(wrapper)surface.resize(wrapper.clientWidth,wrapper.clientHeight);}
    const onLost=(e:Event)=>{e.preventDefault();stage.current=null;setFallback(true);};
    const onRestore=()=>setRestored(x=>x+1);
    element.addEventListener('webglcontextlost',onLost);element.addEventListener('webglcontextrestored',onRestore);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(resize);observer?.observe(wrapper);
    window.addEventListener('resize',resize);resize();surface.draw(latest.current);
    return ()=>{observer?.disconnect();window.removeEventListener('resize',resize);element.removeEventListener('webglcontextlost',onLost);
      element.removeEventListener('webglcontextrestored',onRestore);stage.current=null;surface.dispose();};
  },[restored]);
  useEffect(()=>{stage.current?.draw(frame);},[frame]);
  return <div className="blast-structure-plot" data-structure-kind={section.kind}>
    <div className="blast-structure-scroll" ref={paper}>
    <div ref={host} className={'blast-structure-sheet'+(zoomed?' magnified':'')}>
    <canvas ref={canvas} data-renderer="three" data-view="structure" aria-label="三维工程结构剖切"
      style={{width:'100%',height:'100%',display:fallback?'none':'block'}}/>
    {fallback&&<svg viewBox={frameBox} data-renderer="section" data-view="structure" role="img" aria-label="工程结构剖切示意"
      style={{width:'100%',height:'100%',position:'absolute',inset:0}}>
      <defs><pattern id={id} width="59" height="39" patternUnits="userSpaceOnUse"><path d="M-4 12l14 2 5-4 12 3 9-5 16 1 9-3M10 30l12-5 8 4 12-3M45 10l-4 5 3 2-3 5" fill="none" stroke="#4b514b" strokeWidth=".95"/></pattern></defs>
      {fallbackPieces(id,frame.pieces)}
    </svg>}
    <StructureLabels frame={frame} heading={section.kind==='heading'}/>
    </div></div>
    <button className="structure-zoom" type="button" aria-pressed={zoomed} onClick={()=>{
      if(zoomed)paper.current?.scrollTo(0,0);
      setZoomed(!zoomed);
    }}>{zoomed?'全图':'放大剖面'}</button>
  </div>;
}
