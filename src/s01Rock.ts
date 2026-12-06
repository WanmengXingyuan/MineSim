import * as T from 'three';
import { S01_LAYOUT as L } from './s01Layout';

const clamp = T.MathUtils.clamp;
const mix = T.MathUtils.lerp;
function hash(x:number,y:number,z:number) {
  const n=Math.imul(x+31,73856093)^Math.imul(y+47,19349663)^Math.imul(z+73,83492791);
  return ((Math.imul(n^(n>>>13),1274126177)>>>0)/4294967295);
}
function noise(x:number,y:number,z:number) {
  const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z);
  const smooth=(v:number)=>v*v*(3-2*v);
  const u=smooth(x-a),v=smooth(y-b),w=smooth(z-c);
  return mix(mix(mix(hash(a,b,c),hash(a+1,b,c),u),mix(hash(a,b+1,c),hash(a+1,b+1,c),u),v),
    mix(mix(hash(a,b,c+1),hash(a+1,b,c+1),u),mix(hash(a,b+1,c+1),hash(a+1,b+1,c+1),u),v),w);
}
export {noise as rockNoise};
export function sequence(seed:number){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
}
export function stoneTexture(){
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d')!;
  const pixels=ctx.createImageData(256,256),rand=sequence(317);
  function tiledNoise(i:number,j:number,frequency:number){
    const x=i*frequency/256,y=j*frequency/256,ix=Math.floor(x),iy=Math.floor(y);
    const u=x-ix,v=y-iy;
    return mix(mix(hash(ix%frequency,iy%frequency,12),hash((ix+1)%frequency,iy%frequency,12),u),
      mix(hash(ix%frequency,(iy+1)%frequency,12),hash((ix+1)%frequency,(iy+1)%frequency,12),u),v);
  }
  for(let j=0;j<256;j++)for(let i=0;i<256;i++){
    const large=tiledNoise(i,j,5),medium=tiledNoise(i,j,17),fine=tiledNoise(i,j,53),grit=rand();
    const value=144+42*large+37*medium+23*fine+25*grit+(grit>.981?22:0);
    const k=(j*256+i)*4;pixels.data[k]=value;pixels.data[k+1]=value*1.007;pixels.data[k+2]=value*1.016;pixels.data[k+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  for(let f=0;f<16;f++){
    let x=rand()*256,y=rand()*256,angle=rand()*Math.PI*2;
    ctx.strokeStyle='rgba(42,53,60,.30)';ctx.lineWidth=.55+rand()*.76;ctx.beginPath();ctx.moveTo(x,y);
    for(let k=0;k<8;k++){angle+=(rand()-.5)*1.23;const length=2+rand()*5.6;x+=Math.cos(angle)*length;y+=Math.sin(angle)*length;ctx.lineTo(x,y);}ctx.stroke();
  }
  const map=new T.CanvasTexture(c);map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}

const upperSlope=L.upperOreZ/L.upperY;
export function sectionAt(y:number) {
  const t=clamp((y+.5)/6.8,0,1);
  return {rx:mix(2.6,9.2,t)*(1+.045*Math.sin(y*.68)),rz:mix(1.9,5.25,t)*(1+.055*Math.sin(y*.52+1.8)),z:L.drawZ+upperSlope*y};
}
// Negative values lie inside a void. A flat floor, near-vertical lower walls and
// elliptical crown form a continuous travel envelope. Shared dimensions also drive the vehicles.
function arch(lateral:number,y:number,width:number,height:number) {
  const r=width/2, crown=Math.max(1.2,height*.42), spring=height-crown;
  const roof=(Math.hypot(lateral/r,Math.max(0,y-spring)/crown)-1)*Math.min(r,crown);
  return Math.max(roof,-y);
}
function cavity(x:number,y:number,z:number){
  const body=sectionAt(y);
  const chamber=Math.max((Math.hypot(x/body.rx,(z-body.z)/body.rz)-1)*body.rz,-y,y-30.6);
  const heading=Math.max(arch(x,y,L.crosscutWidth,L.crosscutHeight),L.drawZ-.8-z,z-L.transferZ);
  const haul=Math.max(arch(z-L.transferZ,y,L.haulWidth,L.haulHeight),L.passX-4.8-x,x-15);
  const upper=Math.max(arch(x,y-L.upperY,5.8,4.9),L.upperOreZ-5-z,z-L.transferZ-1);
  const upperStrike=Math.max(arch(z-L.transferZ,y-L.upperY,5.9,5),-13-x,x-11);
  // A flared junction provides the physical swept space for articulated equipment.
  const bay=Math.max(arch((z-21.6)*.95,y,11.7,6.3),-1.8-x,x-10.5);
  const passMouth=Math.max(Math.abs(x-(L.passX+L.grateOffsetX))-2.15,Math.abs(z-L.transferZ)-2.35,-2.16-y,y-.62);
  return Math.min(chamber,heading,haul,upper,upperStrike,bay,passMouth);
}
function density(x:number,y:number,z:number,cut:boolean){
  const rough=(noise(x*.8,y*.8,z*.8)-.5)*.44+(noise(x*.24,y*.26,z*.21)-.5)*.72;
  const relief=1.25*Math.sin(z*.32+x*.13)+.63*Math.sin(x*.84+z*.49);
  // The long haul drift is exposed as a smaller specimen wing, attached to the main block.
  const tower=Math.max(-13-x,x-12,(-8.8)-z,z-(L.transferZ+4.8),-3.3-y,y-(33.7+relief));
  const wing=Math.max((L.passX-5.4)-x,x-15.5,(L.transferZ-5.3)-z,z-(L.transferZ+5.2),-3.3-y,y-(8.4+.38*relief));
  const outer=Math.min(tower,wing);
  const open=cavity(x,y,z);
  const preserveFloor=clamp(y/1.1,0,1);
  let solid=Math.max(outer,-open+rough*preserveFloor);
  if(cut){
    // Remove the observer-facing half above the sill. Rebuilding the iso-surface
    // produces a visible, continuous cut face rather than open back-facing polygons.
    solid=Math.max(solid,Math.min(x-0.6,y-.36),Math.min(z-(L.transferZ+.6),y-.36));
  }
  return solid;
}
const tet=[[0,5,1,6],[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6]];
const corner=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const base=new T.Color('#465563'), light=new T.Color('#899499'), rust=new T.Color('#8d7561'), seam=new T.Color('#485159');
function rockColor(x:number,y:number,z:number){
  const coarse=noise(x*.20,y*.23,z*.16);
  const grain=noise(x*.82+.7,y*.63,z*.57);
  const shear=noise(x*.15,y*.37+z*.17+coarse*.8,z*.11);
  const c=base.clone().lerp(light,clamp(.14+.56*coarse+.25*grain,0,.82));
  c.lerp(rust,clamp((shear-.66)*1.35,0,.33));
  c.lerp(seam,clamp((.25-grain)*1.34,0,.34));
  return c.multiplyScalar(.77+.40*grain);
}
export function rockShell(cut:boolean,map:T.Texture) {
  const step=.88,nx=77,ny=48,nz=49;
  const origin=new T.Vector3(L.passX-7.2,-4.72,-10.55);
  const vals=new Float32Array(nx*ny*nz);
  const id=(x:number,y:number,z:number)=>x+nx*(y+ny*z);
  for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)
    vals[id(x,y,z)]=density(origin.x+step*x,origin.y+step*y,origin.z+step*z,cut);
  const verts:number[]=[],tints:number[]=[],uv:number[]=[];
  const points=Array.from({length:8},()=>new T.Vector3());
  const values=new Array<number>(8);
  const normal=new T.Vector3(),ab=new T.Vector3(),ac=new T.Vector3(),toward=new T.Vector3();
  function face(a:T.Vector3,b:T.Vector3,c:T.Vector3,inside:T.Vector3){
    normal.crossVectors(ab.subVectors(b,a),ac.subVectors(c,a));
    if(normal.lengthSq()<1e-12)return;
    if(normal.dot(toward.subVectors(inside,a))>0){[b,c]=[c,b];normal.negate();}
    const ax=Math.abs(normal.x),ay=Math.abs(normal.y),az=Math.abs(normal.z);
    const col=rockColor((a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3,(a.z+b.z+c.z)/3);
    for(const v of [a,b,c]){
      verts.push(v.x,v.y,v.z);tints.push(col.r,col.g,col.b);
      if(ax>ay&&ax>az)uv.push(v.z*.34,v.y*.34);
      else if(ay>az)uv.push(v.x*.34,v.z*.34);
      else uv.push(v.x*.34,v.y*.34);
    }
  }
  function point(i:number,j:number){const t=values[i]/(values[i]-values[j]);return points[i].clone().lerp(points[j],t);}
  for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
    let neg=0;
    for(let i=0;i<8;i++){const [dx,dy,dz]=corner[i];values[i]=vals[id(x+dx,y+dy,z+dz)];if(values[i]<0)neg++;}
    if(neg===0||neg===8)continue;
    corner.forEach(([dx,dy,dz],i)=>points[i].set(origin.x+(x+dx)*step,origin.y+(y+dy)*step,origin.z+(z+dz)*step));
    for(const t of tet){
      const inV=t.filter(i=>values[i]<0),out=t.filter(i=>values[i]>=0);
      if(!inV.length||!out.length)continue;
      const inside=points[inV[0]];
      if(inV.length===2){
        const a=point(inV[0],out[0]),b=point(inV[0],out[1]),c=point(inV[1],out[0]),d=point(inV[1],out[1]);
        face(a,b,c,inside);face(b,d,c,inside);
      }else{
        const one=inV.length===1?inV:out,three=inV.length===1?out:inV;
        face(point(one[0],three[0]),point(one[0],three[1]),point(one[0],three[2]),inside);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({map,vertexColors:true,roughness:.9,metalness:.04}));
  mesh.receiveShadow=true;mesh.castShadow=true;return mesh;
}
