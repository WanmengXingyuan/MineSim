import {BufferGeometry, Float32BufferAttribute, MathUtils, Vector3} from 'three';
import {dipOffset,stopeGeology} from './geology';
import {drawbellRoof,stockpileProfile} from './panelLayout';
import type {mine} from './engine';

type Layout=typeof mine.stopes[number];
function position(st:Layout,u:number,h:number,v:number) {
  const profile=stopeGeology(st.id),taper=Math.min(1,h/.23);
  const y=MathUtils.lerp(st.level+2,profile.upperLevel+2,h);
  const z=st.z+(y-st.level)*dipOffset*taper;
  return new Vector3(st.x+(2*u-1)*(3+taper*20),y,z+v*(3+taper*8)*profile.widthFactor);
}
export function outlineAt(st:Layout,h:number) {
  return [position(st,0,h,1),position(st,1,h,1),position(st,1,h,-1),position(st,0,h,-1)];
}
function meshFrom(vertices:number[]) {
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.computeVertexNormals();
  return geometry;
}
function quad(vertices:number[],a:Vector3,b:Vector3,c:Vector3,d:Vector3) {
  for(const v of [a,b,c,a,c,d])vertices.push(v.x,v.y,v.z);
}
/** Closed solid. The lower opening is shared by the stopes' individual strike panels. */
export function stopeGeometry(st:Layout,top=1,start=0,end=1,drawbell=false) {
  const vertices:number[]=[];
  const slices=drawbell?Math.max(2,Math.ceil((end-start)*32)):1;
  for(let i=0;i<slices;i++){
    const a=MathUtils.lerp(start,end,i/slices),b=MathUtils.lerp(start,end,(i+1)/slices);
    function column(u:number){
      const floor=drawbell?Math.min(top,drawbellRoof(u)):0;
      return [floor,MathUtils.clamp(.23,floor,top),top].map(h=>[position(st,u,h,-1),position(st,u,h,1)]);
    }
    const left=column(a),right=column(b);
    for(let row=0;row<2;row++){
      const [lb,lf]=left[row],[rb,rf]=right[row];
      const [lb1,lf1]=left[row+1],[rb1,rf1]=right[row+1];
      quad(vertices,lf,rf,rf1,lf1);quad(vertices,rb,lb,lb1,rb1);
      if(i===0)quad(vertices,lb,lf,lf1,lb1);
      if(i===slices-1)quad(vertices,rf,rb,rb1,rf1);
    }
    quad(vertices,left[0][0],right[0][0],right[0][1],left[0][1]);
    quad(vertices,left[2][1],right[2][1],right[2][0],left[2][0]);
  }
  return meshFrom(vertices);
}

/** Pile slopes from the released panel to the common access. In front of a
 * neighbouring intact panel, the toe stays below the excavated drawbell roof. */
export function rubbleGeometry(st:Layout,released:number,tonnes:number,legacy:boolean) {
  const {low,high,height}=stockpileProfile(released,tonnes,st.reserve,legacy);
  function top(u:number,v:number){
    const h=height(u)*Math.max(0,1-Math.abs(v-.1)/1.1);
    return position(st,u,h,v);
  }
  const vertices:number[]=[],lanes=28,rows=10;
  for(let i=0;i<lanes;i++)for(let j=0;j<rows;j++){
    const a=MathUtils.lerp(low,high,i/lanes),b=MathUtils.lerp(low,high,(i+1)/lanes);
    const v=1-2*j/rows,w=1-2*(j+1)/rows;
    quad(vertices,top(a,v),top(b,v),top(b,w),top(a,w));
    if(i===0)quad(vertices,position(st,a,0,w),position(st,a,0,v),top(a,v),top(a,w));
    if(i===lanes-1)quad(vertices,position(st,b,0,v),position(st,b,0,w),top(b,w),top(b,v));
    if(j===0)quad(vertices,position(st,a,0,v),position(st,b,0,v),top(b,v),top(a,v));
  }
  return meshFrom(vertices);
}
