import { drawbellRoof, panelBounds } from './panelLayout';
import { eased, headingAdvance, pileGrowth, slotGuideFraction, unit, type ReplaySection } from './blastReplayModel';

// Drawing coordinates in a local, unscaled cutaway. Both renderers use these
// contours; no drilling or explosives design parameters are derived from them.
export type Point = [number, number];
export type Surface = 'country' | 'ore' | 'floor' | 'back' | 'fresh' | 'muck';
export type Piece = { role:string; material:Surface; loop:Point[]; thick:number; layer:number };
export type Mark = { wording:string; anchor:Point; label:Point; color:'rock'|'void'|'trace'; align?:'end' };
export type StructureFrame = {
  pieces:Piece[];
  lines:{ points:Point[]; color:'trace'|'old'|'edge'; dashed?:boolean }[];
  marks:Mark[];
  trace?:{ start:Point; end:Point; historical:boolean };
  advance?:{start:Point;end:Point};
  traceLabel?:Point;
};

export const drawingSize = {width:800,height:370};
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const range=(count:number)=>Array.from({length:count},(_,i)=>i/(count-1));
const rect=(x0:number,y0:number,x1:number,y1:number):Point[]=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];

const slopeAt=(u:number)=>(u+.015*Math.sin((u+1)*4.1))*282;
const top=85, bottom=228;
const pointOnStope=(u:number,y:number):Point=>[401+slopeAt(u)+(bottom-y)*.19,y];
const roofY=(u:number)=>bottom-125*drawbellRoof((u+1)/2);

export function structuralOpening(kind:'slot'|'production', panel:number, progress:number) {
  const i=kind==='slot'?0:Math.max(1,Math.min(3,panel));
  const from=panelBounds[i],to=panelBounds[i+1];
  const prior=kind==='slot'?mix(from,to,slotGuideFraction):from;
  return { start:from, prior, current:mix(prior,to,eased(.24,.70,progress)), end:to };
}

function piece(f:StructureFrame,role:string,material:Surface,loop:Point[],thick=17,layer=0) {
  f.pieces.push({role,material,loop,thick,layer});
}
function mark(f:StructureFrame,wording:string,anchor:Point,label:Point,color:Mark['color'],align?:'end') {
  f.marks.push({wording,anchor,label,color,align});
}
function addTrace(f:StructureFrame,start:Point,fullEnd:Point,amount:number,p:number) {
  const t=unit(amount),end:Point=[mix(start[0],fullEnd[0],t),mix(start[1],fullEnd[1],t)];
  f.trace={start,end,historical:p>=.24};
  f.lines.push({points:[start,end],color:'trace',dashed:p>=.24});
}
function rubble(f:StructureFrame,s:ReplaySection,p:number,center:Point,radius:number,height:number,
    source:(cell:ReplaySection['cells'][number])=>Point,ground:(x:number)=>number=()=>center[1]) {
  const growth=pileGrowth(p);
  if(p<.243)return;
  if(growth>.005){
    const groundLine=range(23).map<Point>(u=>{const x=center[0]+(2*u-1)*radius;return [x,ground(x)];});
    const edge=groundLine.map<Point>(([x,y],i)=>{
      const u=i/(groundLine.length-1);
      return [x,y-height*growth*(1-Math.abs(u*2-1)**1.25)*(.88+.11*Math.sin(u*38+s.seed))];
    });
    piece(f,'muck-pile','muck',[...edge,...groundLine.reverse()],2,2);
  }
  // A handful of individually readable outlines sits above a continuous heap.
  for(let i=0;i<s.cells.length;i+=3){
    const c=s.cells[i],t=eased(c.onset,c.onset+c.duration,p);
    if(t<=0)continue;
    const at=source(c),h=c.tint*2-1,xd=center[0]+h*radius*.9;
    const yd=ground(xd)-height*(1-Math.abs(h)**1.25)*(.38+.54*c.tint);
    const x=mix(at[0],xd,t),y=mix(at[1],yd,t*t);
    const size=2.3+c.tint*4.6,a=c.rotation[2]*t;
    const vertices:Point[]=Array.from({length:5},(_,j)=>{
      const angle=a+j*Math.PI*2/5,rad=size*(.78+.19*Math.sin(i+j*12.25));
      return [x+Math.cos(angle)*rad,y+Math.sin(angle)*rad*.70];
    });
    piece(f,'muck-fragment','muck',vertices,1.7,2.5);
  }
}

function headingFrame(f:StructureFrame,s:ReplaySection,p:number,showTrace:boolean,traceProgress:number) {
  const left=68,right=725,old=338,crown=110,floor=249,travel=135;
  const face:Point[]=range(34).map(v=>[old+headingAdvance(v,p)*travel,crown+(floor-crown)*v]);
  const mid=face[Math.floor(face.length*.52)];
  piece(f,'gallery-back','back',rect(left,crown,right,floor),0,-22);
  piece(f,'heading-roof','country',[[left,70],[right,66],[right,crown],...range(20).reverse().map<Point>(v=>[left+(right-left)*v,crown+1.3*Math.sin(v*29)])]);
  piece(f,'heading-floor','floor',[[left,floor],[right,floor],[right,283],[left,286]],21);
  piece(f,'heading-solid','country',[...face,[right,floor],[right,crown]],21,0);
  if(p>.24)f.lines.push({points:[[old,crown],[old,floor]],color:'old',dashed:true});
  f.lines.push({points:face,color:'edge'});
  rubble(f,s,p,[old-7,floor-2],83,31,c=>[old+4,floor-((c.y/s.height)*(floor-crown))]);
  mark(f,'已开巷道',[172,184],[96,179],'void');
  mark(f,p<.24?'掌子面':p<.53?'局部凹腔':'新掌子面',mid,[mid[0]+89,297],'void');
  if(p>=.24)mark(f,'爆前迎头',[old,120],[old-58,65],'rock','end');
  if(p>=.72)f.advance={start:[old,311],end:[mid[0],311]};
  if(showTrace){
    const start:Point=[old,181],end:Point=[520,181];
    addTrace(f,start,end,traceProgress,p);
    if(traceProgress>.28)f.traceLabel=[mix(start[0],f.trace!.end[0],.54),202];
    if(p<.24)mark(f,'孔口',start,[old-45,129],'trace','end');
    if(traceProgress>.055)mark(f,p<.24?'孔底':'原孔底',f.trace!.end,[Math.max(f.trace!.end[0]+32,old+80),129],'trace');
  }
}

function stopeFrame(f:StructureFrame,s:ReplaySection,p:number,showTrace:boolean,traceProgress:number) {
  const kind=s.kind==='slot'?'slot':'production';
  const section=structuralOpening(kind,s.panel,p);
  const xAt=(u:number,y:number)=>pointOnStope(u,y)[0];
  const base=(a:number,b:number)=>range(18).map(v=>{const u=mix(a,b,v);return pointOnStope(u,roofY(u));});
  const body=(a:number,b:number):Point[]=>[pointOnStope(a,top),pointOnStope(b,top),...base(a,b).reverse()];
  const left=-1,right=1;
  piece(f,'stope-back','back',body(left,right),0,-22);
  piece(f,'hanging-rock','country',[[72,58],[725,51],[724,67],[80,70]],18);
  piece(f,'upper-drift-back','back',[[82,70],[724,67],[723,top],[81,top+1]],0,-19);
  piece(f,'west-contact','country',[[73,84],pointOnStope(left,top),pointOnStope(left,roofY(left)),[72,231]],20);
  piece(f,'east-contact','country',[pointOnStope(right,top),[724,83],[723,229],pointOnStope(right,roofY(right))],20);
  if(section.current<right-.0001)piece(f,'in-situ-ore','ore',body(section.current,right),18);
  const edge=[pointOnStope(section.current,top),pointOnStope(section.current,roofY(section.current))];
  f.lines.push({points:edge,color:'edge'});
  for(let i=1;i<panelBounds.length-1;i++){
    const u=panelBounds[i];
    if(u>section.current+.012)f.lines.push({points:[pointOnStope(u,top+3),pointOnStope(u,roofY(u)-2)],color:'old',dashed:true});
  }
  if(p>=.24)f.lines.push({points:[pointOnStope(section.prior,top),pointOnStope(section.prior,roofY(section.prior))],color:'old',dashed:true});
  const midX=xAt(0,bottom),throat=22;
  const leftRim=pointOnStope(-.76,roofY(-.76)),rightRim=pointOnStope(.76,roofY(.76));
  const leftToe:Point=[midX-throat,272],rightToe:Point=[midX+throat,272];
  const lip=base(-.76,.76), rockBottom=298;
  piece(f,'receiver-back','back',[...lip,rightToe,leftToe],0,-19);
  piece(f,'left-draw-slope','country',[[72,230],leftRim,[leftRim[0]+53,245],leftToe,[leftToe[0],rockBottom],[72,rockBottom]],20);
  piece(f,'right-draw-slope','country',[rightRim,[724,230],[724,rockBottom],[rightToe[0],rockBottom],rightToe,[rightRim[0]-58,245]],20);
  // The bottom crosscut is directed towards the observer, out of the strike section.
  piece(f,'lower-crosscut-back','back',[leftToe,rightToe,[rightToe[0],rockBottom],[leftToe[0],rockBottom]],0,-19);
  piece(f,'crosscut-floor','floor',[[leftToe[0],rockBottom],[rightToe[0],rockBottom],[rightToe[0]+36,321],[leftToe[0]+36,321]],2,0);
  piece(f,'crosscut-far-wall','fresh',[[leftToe[0],273],[leftToe[0]+36,296],[leftToe[0]+36,321],[leftToe[0],rockBottom]],1.5,1);
  piece(f,'crosscut-cut-edge','country',[[rightToe[0],290],[rightToe[0]+36,313],[rightToe[0]+36,321],[rightToe[0],rockBottom]],1.5,1);
  const center=(section.start+section.end)*.5,x=xAt(center,roofY(center));
  const profile:Point[]=[[60,230],leftRim,[leftRim[0]+53,245],leftToe,rightToe,[rightRim[0]-58,245],rightRim,[730,230]];
  const baseAt=(x:number)=>{
    const i=profile.findIndex(v=>v[0]>=x);
    if(i<=0)return 230;
    const a=profile[i-1],b=profile[i];
    return mix(a[1],b[1],(x-a[0])/(b[0]-a[0]));
  };
  const toward=Math.sign(midX-x),width=kind==='slot'?26:48;
  const heapCenter:Point=[x+toward*10,baseAt(x+toward*10)];
  const sampleCell=(c:ReplaySection['cells'][number])=>pointOnStope(mix(section.start,section.end,unit((c.x-s.centerX)/s.width+.5)),mix(roofY(center),top,c.y/s.height));
  const growth=pileGrowth(p);
  if(kind==='production'&&growth>.005){
    const lipX=midX-toward*throat;
    const edge=mix(heapCenter[0],lipX,eased(.39,.76,p));
    const trail=range(18).map<Point>(u=>{const xx=mix(heapCenter[0],edge,u);return [xx,baseAt(xx)];});
    const depth=9*growth;
    const upper=trail.map<Point>(([xx,yy],i)=>[xx,yy-depth*(1-i/trail.length*.70)*(.9+.1*Math.sin(i*7.7))]);
    piece(f,'muck-toe','muck',[...upper,...trail.reverse()],2,2);
    const atBrow=eased(.65,.83,p);
    if(atBrow>.001){
      const toe:Point=[midX+toward*6,rockBottom];
      piece(f,'drawpoint-muck','muck',[[lipX,272],[lipX-toward*8,272-4*growth],
        [lipX+toward*10,rockBottom-8*atBrow],toe,[lipX,rockBottom]],1.5,3);
    }
  }
  rubble(f,s,p,heapCenter,width,kind==='slot'?19:30,sampleCell,baseAt);
  if(kind==='slot')mark(f,'起始空区',pointOnStope(mix(-1,section.prior,.45),170),[57,175],'void');
  else mark(f,s.panel===1?'既有切割槽':'前序已采区',pointOnStope(mix(-1,section.prior,.55),151),[61,157],'void');
  mark(f,kind==='slot'?(p<.24?'初始自由面':'扩展槽壁'):(p<.24?'本区暴露面':'回采新边界'),pointOnStope(section.current,114),[Math.min(660,Math.max(118,xAt(section.current,top)+28)),47],'void');
  mark(f,'底部受矿空间',[(leftToe[0]+leftRim[0])*.5,232],[155,315],'void');
  mark(f,'出矿穿脉',[midX+20,304],[midX+97,332],'void');
  if(showTrace){
    const pos=mix(section.prior,section.end,.57),start=pointOnStope(pos,top);
    const end=pointOnStope(pos,190);
    addTrace(f,start,end,traceProgress,p);
    mark(f,p<.24?'孔口':'爆前孔口',start,[Math.min(684,start[0]+35),72],'trace');
    if(traceProgress>.055)mark(f,p<.24?'孔底':'原孔底',f.trace!.end,[Math.min(682,f.trace!.end[0]+68),f.trace!.end[1]+14],'trace');
  }
}

export function structureFrame(s:ReplaySection,progress:number,showTrace=true,traceProgress=1) {
  const f:StructureFrame={pieces:[],lines:[],marks:[]},p=unit(progress);
  if(s.kind==='heading')headingFrame(f,s,p,showTrace,unit(traceProgress));
  else stopeFrame(f,s,p,showTrace,unit(traceProgress));
  return f;
}
