import * as T from 'three';
import {sequence} from './s01Rock';
import {LOADER_ROUTE} from './s01Route';
import {S01_LAYOUT} from './s01Layout';
import mine from './data/mine.json';

const columns=28,rows=16,rx=1.56,rz=.94;
const count=(columns+1)*(rows+1),capacity=mine.simulation.truckCapacity;
const stages=6,step=capacity/stages;
const floor=-.12, worldFloor=1.56;
const mouthX=-.60;
const centerX=LOADER_ROUTE.truckLoadX+.48, centerZ=S01_LAYOUT.transferZ;

function gridXY(i:number) {
  return [(i%(columns+1)/columns*2-1)*rx, (Math.floor(i/(columns+1))/rows*2-1)*rz];
}

// Granular material accumulates around the impact zone. Its surface spreads until
// constrained by the sides and the open rear sill. These slopes are exhibit dimensions.
const shell=Array.from({length:count},(_,i)=>{
  const [x,z]=gridXY(i);
  const radius=Math.hypot(x/rx,z/rz);
  return radius>=1?0:1.64*Math.pow(1-radius*radius,.68);
});
const heights = Array.from({length:stages+1},()=>new Float32Array(count));
const finalVolume=shell.reduce((total,h)=>total+h,0);
for(let layer=1;layer<=stages;layer++){
  const row=heights[layer],old=heights[layer-1];
  const volume=finalVolume*layer/stages;
  const cx=mouthX+(layer-1)*.065,cz=.11*Math.sin(layer*1.9);
  const distance=shell.map((_,i)=>{const [x,z]=gridXY(i);return .93*Math.hypot(x-cx,z-cz);});
  let low=0,high=3.9;
  for(let iter=0;iter<27;iter++) {
    const level=(low+high)/2;let sum=0;
    for(let i=0;i<count;i++){
      row[i]=Math.max(old[i],Math.min(shell[i],level-distance[i]));
      sum+=row[i];
    }
    if(sum<volume)low=level;else high=level;
  }
  if(layer===stages)row.set(shell);
}

function interpolateGrid(field:Float32Array,x:number,z:number){
  const gx=T.MathUtils.clamp((x/rx+1)*columns/2,0,columns),gz=T.MathUtils.clamp((z/rz+1)*rows/2,0,rows);
  const ix=Math.min(columns-1,Math.floor(gx)),iz=Math.min(rows-1,Math.floor(gz));
  const i=iz*(columns+1)+ix,u=gx-ix,v=gz-iz;
  if(u+v<=1)return field[i]*(1-u-v)+field[i+1]*u+field[i+columns+1]*v;
  return field[i+columns+2]*(u+v-1)+field[i+columns+1]*(1-u)+field[i+1]*(1-v);
}
export function settledThickness(x:number,z:number,tonnes:number){
  const f=T.MathUtils.clamp(tonnes/step,0,stages),i=Math.min(stages-1,Math.floor(f));
  return T.MathUtils.lerp(interpolateGrid(heights[i],x,z),interpolateGrid(heights[i+1],x,z),f-i);
}
export function receivingHeight(x:number,z:number,tonnes:number) {
  // Bed +X/+Z face opposite exhibit +X/+Z when the truck is parked.
  return worldFloor+settledThickness(centerX-x,centerZ-z,tonnes);
}

export function makeBedLoad(bed:T.Group,source:T.MeshStandardMaterial){
  const group=new T.Group();group.name='车厢矿堆';group.position.set(2.08,.15,0);bed.add(group);
  const nodes:{x:number,z:number,relief:number}[]=[],colors:number[]=[],indices:number[]=[];
  const random=sequence(95481);
  const material=source.clone();material.color.setHex(0xffffff);material.vertexColors=true;material.flatShading=true;
  const tint=new T.Color();
  function node(x:number,z:number,relief:number,shade:number) {
    nodes.push({x,z,relief});tint.setHex(shade).multiplyScalar(.88+random()*.16);colors.push(tint.r,tint.g,tint.b);
    return nodes.length-1;
  }
  for(let i=0;i<count;i++){
    const [x,z]=gridXY(i);node(x,z,0,0x7f7668);
    if(i%(columns+1)<columns&&Math.floor(i/(columns+1))<rows){
      indices.push(i,i+columns+1,i+1,i+columns+1,i+columns+2,i+1);
    }
  }
  const colorsOfRock=[0x626669,0x968370,0x807b6f,0x726b62];
  for(let j=0;j<135;j++){
    const a=random()*Math.PI*2,r=.94*Math.sqrt(random());
    const x=Math.cos(a)*rx*r,z=Math.sin(a)*rz*r,rad=.028+.064*random();
    const shade=colorsOfRock[j%colorsOfRock.length],first=nodes.length;
    for(let k=0;k<5;k++){
      const angle=k*1.2566+a;
      node(x+rad*Math.cos(angle),z+rad*Math.sin(angle)*.8,-.011,shade);
    }
    const peak=node(x+rad*.13,z-rad*.20,rad*(.55+.40*random()),shade);
    for(let k=0;k<5;k++)indices.push(first+k,peak,first+(k+1)%5);
  }
  function cloud(layer:number) {
    const arr=new Float32Array(nodes.length*3);
    nodes.forEach(({x,z,relief},i)=>{
      const h=interpolateGrid(heights[layer],x,z);
      // Bare portions of the bed remain visible until the material advances over them.
      arr[3*i]=x;arr[3*i+1]=floor+h-.006+relief*Math.min(1,h/.11);arr[3*i+2]=z;
    });
    return new T.Float32BufferAttribute(arr,3);
  }
  const geo=new T.BufferGeometry();geo.setIndex(indices);geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('position',cloud(0));geo.computeVertexNormals();
  // A few fixed snapshots keep the GPU animation deterministic during replay
  // and keep the cost of repeated in-cab frames independent of the vertex count.
  geo.morphAttributes.position=heights.slice(1).map((_,i)=>cloud(i+1));
  // Sliding the full rectangular mesh would expose a flat apron in mid-air
  // behind the tail. Pin its rear boundary to the inner sill as cargo migrates.
  const towardSill=cloud(0);
  for(let i=0;i<nodes.length;i++){
    const x=nodes[i].x;
    towardSill.setX(i,x-Math.min(1.37,(x+2.08-.04)*.94));
  }
  geo.morphAttributes.position.push(towardSill);
  const mesh=new T.Mesh(geo,material);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  let last=-1,lastShift=0;
  function setTonnes(tonnes:number,shift=0) {
    if(last===tonnes && lastShift===shift)return;
    last=tonnes;lastShift=shift;
    group.visible=tonnes>0;
    const f=T.MathUtils.clamp(tonnes/step,0,stages),i=Math.floor(f);
    const weights=mesh.morphTargetInfluences!;
    weights.fill(0);
    if(i>0)weights[i-1]=1-(f-i);
    if(i<stages)weights[i]=f-i;
    weights[stages]=T.MathUtils.clamp(-shift/1.37,0,1);
  }
  return {group,setTonnes};
}
