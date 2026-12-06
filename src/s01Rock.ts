import * as T from 'three';
import { S01_LAYOUT as L, TIP } from './s01Layout';
import { fracturedStoneTexture, rockSurface } from './s01Materials';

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
export const stoneTexture = fracturedStoneTexture;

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
function tippingExcavation(x:number,y:number,z:number) {
  const dx=x-TIP.x,turnZ=L.transferZ+TIP.radius;
  const centre=dx<0?TIP.turnX:TIP.x+TIP.radius;
  const radius=Math.hypot(x-centre,z-turnZ);
  const turn=Math.max(arch(radius-TIP.radius,y,9.0,6.8),Math.abs(dx)-TIP.radius-1,z-turnZ-1);
  const branch=Math.max(arch(dx,y,9.1,7.85),turnZ-1.4-z,z-TIP.farZ-1.85);
  const recess=Math.max(arch(z-(TIP.edgeZ+.8),y,9.2,6.55),-dx,dx-7.25);
  // Excavation extends behind the abrasion liner. Below the collecting pocket
  // the orepass keeps its own cross section down through the specimen base.
  const passZ=(TIP.edgeZ+TIP.farZ)/2;
  const taper=clamp((-y-1)/3.4,0,1);
  const rockX=mix(TIP.halfWidth+.60,1.42,taper);
  const rockZ=mix((TIP.farZ-TIP.edgeZ)/2+.58,1.18,taper);
  const pass=Math.max(Math.abs(dx)-rockX,Math.abs(z-passZ)-rockZ,y-1.25);
  return Math.min(turn,branch,recess,pass);
}
function cavity(x:number,y:number,z:number){
  const body=sectionAt(y);
  const chamber=Math.max((Math.hypot(x/body.rx,(z-body.z)/body.rz)-1)*body.rz,-y,y-30.6);
  const heading=Math.max(arch(x,y,L.crosscutWidth,L.crosscutHeight),L.drawZ-.8-z,z-L.transferZ);
  const haul=Math.max(arch(z-L.transferZ,y,L.haulWidth,L.haulHeight),TIP.haulWest-x,x-15);
  const upper=Math.max(arch(x,y-L.upperY,5.8,4.9),L.upperOreZ-5-z,z-L.transferZ-1);
  const faceDrift=Math.max(arch(z-L.upperOreZ,y-L.upperY,4.90,4.13),-9.2-x,x-10.9);
  const upperStrike=Math.max(arch(z-L.transferZ,y-L.upperY,5.9,5),-13-x,x-11);
  // A flared junction provides the physical swept space for articulated equipment.
  const bay=Math.max(arch((z-21.6)*.95,y,11.7,6.3),-5.2-x,x-10.5);
  const station=x<-17&&z>18?tippingExcavation(x,y,z):Infinity;
  return Math.min(chamber,heading,haul,upper,faceDrift,upperStrike,bay,station);
}
type SectionCut=boolean|'longitudinal';
function density(x:number,y:number,z:number,cut:SectionCut){
  const rough=(noise(x*.8,y*.8,z*.8)-.5)*.44+(noise(x*.24,y*.26,z*.21)-.5)*.72;
  const relief=1.25*Math.sin(z*.32+x*.13)+.63*Math.sin(x*.84+z*.49);
  // The long haul drift is exposed as a smaller specimen wing, attached to the main block.
  const tower=Math.max(-13-x,x-12,(-8.8)-z,z-(L.transferZ+4.8),-3.3-y,y-(33.7+relief));
  const wing=Math.max(TIP.haulWest-1.7-x,x-15.5,(L.transferZ-5.3)-z,z-(L.transferZ+5.2),-3.3-y,y-(8.4+.38*relief));
  const tipRock=Math.max(TIP.turnX-2-x,x-TIP.x-10.2,L.transferZ-z,z-TIP.farZ-2.8,-3.3-y,y-8.7);
  const shaftRock=Math.max(Math.abs(x-TIP.x)-3.6,TIP.edgeZ-1.1-z,z-TIP.farZ-1.1,-12.2-y,y);
  const outer=Math.min(tower,wing,tipRock,shaftRock);
  const open=cavity(x,y,z);
  const preserveFloor=clamp(y/1.1,0,1);
  const gallery=-open+rough*preserveFloor;
  // The indoor gallery is surrounded by rock. Clipping it to the display specimen
  // would leave less than one sampling cell of wall at some corners.
  if(!cut)return gallery;
  if(cut==='longitudinal')return Math.max(tower,gallery,z-(upperSlope*y+.49));
  return Math.max(outer,gallery,Math.min(x-0.6,y-.36),Math.min(z-(L.transferZ+.6),y-.36));
}
const tet=[[0,5,1,6],[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6]];
const corner=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const base=new T.Color('#505d60'), light=new T.Color('#919893'), rust=new T.Color('#9a7656'), seam=new T.Color('#41494a');
function rockColor(x:number,y:number,z:number) {
  const broad=noise(x*.14,y*.21,z*.16);
  const grain=noise(x*.87,y*.68,z*.58);
  // A discontinuous, oblique alteration band crosses several galleries and stays fixed in space.
  const contact=y*.68-z*.24+x*.12+1.6*broad+grain*.28;
  const vein=Math.exp(-Math.abs(contact-2.1)*3.1)*(.25+.65*broad);
  const stain=clamp((noise(x*.16+.65,y*.17,z*.23)-.56)*2.6,0,.68);
  const c=base.clone().lerp(light,.15+.46*broad+.16*grain+.20*vein);
  c.lerp(rust,stain*(.35+.50*grain));
  c.lerp(seam,clamp((.27-grain)*1.34,0,.28));
  return c.multiplyScalar(.83+.30*grain);
}
function buildRockGeometry(cut:SectionCut) {
  const step=.88,nx=77,ny=60,nz=67;
  const origin=new T.Vector3(-51.2,-15.28,-10.55);
  const vals=new Float32Array(nx*ny*nz);
  const id=(x:number,y:number,z:number)=>x+nx*(y+ny*z);
  for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)
    vals[id(x,y,z)]=density(origin.x+step*x,origin.y+step*y,origin.z+step*z,cut);

  // Share vertices reached by neighbouring tetrahedra. The gradient of the sampled
  // rock/air boundary supplies smooth, consistent normals on arches and rounded shoulders.
  const positions:number[]=[],colors:number[]=[],normals:number[]=[],uv:number[]=[],triangles:number[]=[];
  const edgeVertices=new Map<number,number>();
  const cornerIDs=new Array<number>(8);
  const point=new T.Vector3(),edgeAB=new T.Vector3(),edgeAC=new T.Vector3(),faceNormal=new T.Vector3(),out=new T.Vector3();
  const numCells=vals.length;
  function edgeVertex(a:number,b:number) {
    const lo=Math.min(a,b),hi=Math.max(a,b),key=lo*numCells+hi;
    const known=edgeVertices.get(key);if(known!==undefined)return known;
    const f=vals[a]/(vals[a]-vals[b]);
    const ax=a%nx,ay=Math.floor(a/nx)%ny,az=Math.floor(a/(nx*ny));
    const bx=b%nx,by=Math.floor(b/nx)%ny,bz=Math.floor(b/(nx*ny));
    const px=origin.x+step*mix(ax,bx,f),py=origin.y+step*mix(ay,by,f),pz=origin.z+step*mix(az,bz,f);
    function derivative(i:number,offset:number,last:number) {
      const coord=Math.floor(i/offset)%(last+1);
      if(coord===0)return 2*(vals[i+offset]-vals[i]);
      if(coord===last)return 2*(vals[i]-vals[i-offset]);
      return vals[i+offset]-vals[i-offset];
    }
    point.set(mix(derivative(a,1,nx-1),derivative(b,1,nx-1),f),mix(derivative(a,nx,ny-1),derivative(b,nx,ny-1),f),
      mix(derivative(a,nx*ny,nz-1),derivative(b,nx*ny,nz-1),f)).normalize();
    const tint=rockColor(px,py,pz);
    const index=positions.length/3;
    positions.push(px,py,pz);normals.push(point.x,point.y,point.z);colors.push(tint.r,tint.g,tint.b);
    // Three.js uses map UVs to enable its standard texture pipeline. The shader samples 3D projections.
    uv.push(px*.44,pz*.44);edgeVertices.set(key,index);return index;
  }
  const aPos=new T.Vector3(),bPos=new T.Vector3(),cPos=new T.Vector3();
  function face(a:number,b:number,c:number) {
    aPos.fromArray(positions,a*3);bPos.fromArray(positions,b*3);cPos.fromArray(positions,c*3);
    faceNormal.crossVectors(edgeAB.subVectors(bPos,aPos),edgeAC.subVectors(cPos,aPos));
    if(faceNormal.lengthSq()<1e-14)return;
    out.fromArray(normals,a*3).add(point.fromArray(normals,b*3)).add(point.fromArray(normals,c*3));
    if(faceNormal.dot(out)<0)triangles.push(a,c,b);
    else triangles.push(a,b,c);
  }
  for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
    let insideCount=0;
    for(let i=0;i<8;i++){const [dx,dy,dz]=corner[i];cornerIDs[i]=id(x+dx,y+dy,z+dz);if(vals[cornerIDs[i]]<0)insideCount++;}
    if(!insideCount||insideCount===8)continue;
    for(const t of tet){
      const inside=t.filter(i=>vals[cornerIDs[i]]<0),outside=t.filter(i=>vals[cornerIDs[i]]>=0);
      if(!inside.length||!outside.length)continue;
      const edge=(i:number,j:number)=>edgeVertex(cornerIDs[i],cornerIDs[j]);
      if(inside.length===2){
        const a=edge(inside[0],outside[0]),b=edge(inside[0],outside[1]);
        const c=edge(inside[1],outside[0]),d=edge(inside[1],outside[1]);face(a,b,c);face(b,d,c);
      }else{
        const one=inside.length===1?inside:outside,three=inside.length===1?outside:inside;
        face(edge(one[0],three[0]),edge(one[0],three[1]),edge(one[0],three[2]));
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(triangles);
  return geo;
}

// The camera can see only part of the indoor shell. Keep the identical triangles,
// normals and texture coordinates; separate index buffers let Three cull distant drifts.
function gallerySections(rock:T.BufferGeometry) {
  const pos=rock.getAttribute('position'),index=rock.getIndex()!;
  const bins=new Map<number,{indices:number[],bounds:T.Box3}>();
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(let i=0;i<index.count;i+=3){
    const ia=index.getX(i),ib=index.getX(i+1),ic=index.getX(i+2);
    a.fromBufferAttribute(pos,ia);b.fromBufferAttribute(pos,ib);c.fromBufferAttribute(pos,ic);
    const x=(a.x+b.x+c.x)/3,y=(a.y+b.y+c.y)/3,z=(a.z+b.z+c.z)/3;
    const haulSection=x < -26?0:x < -7?1:2;
    const sector=haulSection*8+Number(y>10)*4+(z>30?2:Number(z>=12));
    let bin=bins.get(sector);
    if(!bin){bin={indices:[],bounds:new T.Box3()};bins.set(sector,bin);}
    bin.indices.push(ia,ib,ic);
    bin.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  }
  return [...bins.values()].map(bin=>({
    indices:pos.count<=65535?new Uint16Array(bin.indices):new Uint32Array(bin.indices),
    sphere:bin.bounds.getBoundingSphere(new T.Sphere()),
  }));
}

// The density field is deterministic. Retain CPU source data for a return from
// the atlas or a rehearsal, while each mounted scene owns its disposable GPU buffers.
const shellCache=new Map<SectionCut,{rock:T.BufferGeometry,sections:ReturnType<typeof gallerySections>}>();
export function rockShell(cut:SectionCut,map:T.Texture,wallColor?:number){
  let source=shellCache.get(cut);
  if(!source){
    const rock=buildRockGeometry(cut);
    source={rock,sections:cut?[]:gallerySections(rock)};
    shellCache.set(cut,source);
  }
  const geometry=source.rock.clone(),material=rockSurface(map),group=new T.Group();
  if(wallColor!==undefined) material.color.setHex(0xffffff).lerp(new T.Color(wallColor),.21);
  function add(geo:T.BufferGeometry){
    const mesh=new T.Mesh(geo,material);
    mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  }
  if(cut){add(geometry);return group;}
  for(const part of source.sections){
    const geo=new T.BufferGeometry();
    for(const [name,attribute] of Object.entries(geometry.attributes))geo.setAttribute(name,attribute);
    geo.setIndex(new T.BufferAttribute(part.indices,1));
    geo.boundingSphere=part.sphere.clone();add(geo);
  }
  return group;
}
