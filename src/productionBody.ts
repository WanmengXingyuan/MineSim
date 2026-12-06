import * as T from 'three';
import {sectionAt,rockNoise} from './s01Rock';
import {stopeGeology} from './geology';
import {S01_LAYOUT as L} from './s01Layout';
import {drawbellRoof as normalizedRoof} from './panelLayout';

export const faceHeight=30.35;
// The longitudinal cut has a starter opening at its western end, followed by
// three teaching panels along strike.
export type Exposure='interior'|'transverse'|'longitudinal';
export {panelBounds} from './panelLayout';
export const faceZ=(progress:number,upper=false)=>(upper?4.85:2.52)+(1-progress)*(upper?10.9:13.65);
// During the last part of breakthrough the bottom opening widens across strike.
// The remaining panels have a physical soffit above this shared receiving space.
export function drawbellRoof(strike:number) {
  return faceHeight*normalizedRoof((strike+1)/2);
}
function headingRelief(x:number,y:number,seed:number){
  return .12*(rockNoise(x*1.34+seed,y*.89,7)*.11+.04*Math.sin(3*x+.8*y));
}
export function headingSurfaceZ(progress:number,x:number,y:number,seed:number){
  return faceZ(1)+(faceZ(progress)-faceZ(1))*(1+headingRelief(x,y,seed));
}

type Profile=ReturnType<typeof stopeGeology>;
type Point=[number,number,number];

function skin(x:number,y:number,z:number,profile:Profile,paste:boolean){
  const key=profile.seed%791;
  const n=rockNoise(x*.46+key,y*.32,z*.53), grain=rockNoise(x*1.73,y*.81+key,z*1.22);
  const band=Math.abs(Math.sin(.37*y-.48*x+.16*z+1.57*n+.43*Math.sin(x*.62+y*.19)));
  if(paste){
    const layer=(y*.56+grain*.23)%1;
    return new T.Color(0x858c86).lerp(new T.Color(0xc3c1ae),.24+.28*n+.14*grain)
      .multiplyScalar(layer<.087?.80:1);
  }
  const sulphide=T.MathUtils.smoothstep(band,.76,.99);
  const paleContact=1-T.MathUtils.smoothstep(band,.035,.22);
  return new T.Color(0x606664).lerp(new T.Color(profile.oreColor),.30+.46*n)
    .lerp(new T.Color(0xd1ab75),sulphide*(.26+.38*grain))
    .lerp(new T.Color(0xbdc0af),paleContact*(.22+.29*n)).multiplyScalar(.78+.42*grain);
}

// Closed ore volume bounded by two longitudinal sections. The cut face, footwall
// and hanging wall share their boundary vertices. Keeping the mesh in geological
// coordinates lets cut and fill use the same outline at every elevation.
export function productionBody(profile:Profile,exposure:Exposure,far:number,near:number,low=0,high=faceHeight,paste=false){
  const p:number[]=[],rgb:number[]=[],uv:number[]=[],opened:number[]=[];
  const width=Math.min(.987,Math.max(.83,.93*profile.widthFactor));
  function vertex(v:Point){
    const [y,t,w]=v;
    const xyz=point(y,t,w);
    p.push(...xyz);const c=skin(...xyz,profile,paste);rgb.push(c.r,c.g,c.b);
    uv.push((xyz[2]+xyz[0]*.47)*.44,(xyz[1]+xyz[0]*.16)*.44);
    if(!paste){
      const raised=y+drawbellRoof(t)*Math.max(0,1-y/6);
      opened.push(...point(raised,t,w));
    }
  }
  function quad(a:Point,b:Point,c:Point,d:Point){
    for(const v of [a,b,d,b,c,d])vertex(v);
  }
  // The hull is the same chamber on every panel; variations occur within its walls.
  function point(y:number,t:number,w:number):Point{
    const s=sectionAt(y),r=Math.sqrt(Math.max(0,1-t*t));
    const lo=-s.rz*r*.957,hi=exposure==='longitudinal'?.095:s.rz*r*.957;
    return [s.rx*t*width,y,s.z+T.MathUtils.lerp(lo,hi,w)];
  }
  if(exposure==='transverse')near=Math.min(.014,near);
  if(near<=far) return new T.BufferGeometry();
  const rows=Math.max(1,Math.ceil((high-low)*1.08));
  const lanes=Math.max(2,Math.ceil((near-far)*14));
  for(let i=0;i<rows;i++){
    const a=T.MathUtils.lerp(low,high,i/rows),b=T.MathUtils.lerp(low,high,(i+1)/rows);
    for(let j=0;j<lanes;j++){
      const l=T.MathUtils.lerp(far,near,j/lanes),r=T.MathUtils.lerp(far,near,(j+1)/lanes);
      for(const w of [0,1])quad([a,l,w],[b,l,w],[b,r,w],[a,r,w]);
      if(i===0)quad([a,l,0],[a,r,0],[a,r,1],[a,l,1]);
      if(i===rows-1)quad([b,l,0],[b,l,1],[b,r,1],[b,r,0]);
    }
    for(const t of [far,near])quad([a,t,0],[a,t,1],[b,t,1],[b,t,0]);
  }
  const geo=new T.BufferGeometry();
  if(!paste){
    const hollow=new T.BufferGeometry();
    hollow.setAttribute('position',new T.Float32BufferAttribute(opened,3));hollow.computeVertexNormals();
    geo.morphAttributes.position=[hollow.attributes.position as T.BufferAttribute];
    geo.morphAttributes.normal=[hollow.attributes.normal as T.BufferAttribute];
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.computeVertexNormals();return geo;
}

// A shallow irregular brow closes the already meshed drift. Its leading cap has
// the arch and relief of a heading, rather than the flat end of a scaled box.
export function headingPlug(section:boolean,width:number,height:number,seed:number){
  const p:number[]=[],rgb:number[]=[],uv:number[]=[];
  const samples=16,rows=9;
  const left=-width/2,right=section?.18:width/2;
  function sample(i:number,j:number,front:boolean):Point{
    const x=T.MathUtils.lerp(left,right,i/samples);
    const roof=height*(.54+.46*Math.sqrt(Math.max(0,1-(2*x/width)**2)));
    const y=roof*j/rows-.035;
    return [x,y,front?1+headingRelief(x,y,seed):0];
  }
  function v(a:Point){
    p.push(...a);uv.push((a[0]*.6+a[2]*.61),a[1]*.62);
    const n=rockNoise(a[0]*.94+seed,a[1]*.87,a[2]);
    const c=new T.Color(0x5d6461).lerp(new T.Color(0x999183),.24+.65*n);
    rgb.push(c.r,c.g,c.b);
  }
  const quad=(a:Point,b:Point,c:Point,d:Point)=>{[a,b,d,b,c,d].forEach(v);};
  for(let i=0;i<samples;i++)for(let j=0;j<rows;j++){
    quad(sample(i,j,true),sample(i+1,j,true),sample(i+1,j+1,true),sample(i,j+1,true));
    if(i===samples-1||i===0){
      const k=i===0?0:samples;
      quad(sample(k,j,false),sample(k,j,true),sample(k,j+1,true),sample(k,j+1,false));
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.computeVertexNormals();return geo;
}

export function upperOpening(material:T.MeshStandardMaterial,progress:{value:number}){
  material.onBeforeCompile=shader=>{
    shader.uniforms.driveCompletion=progress;
    shader.vertexShader='varying vec3 bodyPoint;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','bodyPoint=transformed;\n#include <project_vertex>');
    shader.fragmentShader='uniform float driveCompletion; varying vec3 bodyPoint;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
        float lowerY=bodyPoint.y;
        vec2 lowerArch=vec2(bodyPoint.x/3.18,max(0.0,lowerY-2.98)/2.21);
        if(lowerY>=0.0 && dot(lowerArch,lowerArch)<1.0 && bodyPoint.z>mix(16.17,2.52,driveCompletion)) discard;
        float y=bodyPoint.y-${L.upperY.toFixed(1)};
        vec2 roof=vec2(bodyPoint.x/2.75,max(0.0,y-2.75)/1.9);
        vec2 rib=vec2((bodyPoint.z-5.50)/2.45,max(0.0,y-2.40)/1.73);
        if(y>=0.0 && bodyPoint.x>-9.2*smoothstep(0.56,1.0,driveCompletion) && bodyPoint.x<10.9*smoothstep(0.56,1.0,driveCompletion) && dot(rib,rib)<1.0) discard;
        if (y>=0.0 && bodyPoint.z>mix(16.8,${(L.upperOreZ-4).toFixed(1)},driveCompletion) && dot(roof,roof)<1.0) discard;`);
  };
}
