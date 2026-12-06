import * as T from 'three';
import {BOULDER_RECEIPT,BOULDER_RELEASE,breakerSeconds,retainedLoadTonnes,type State,type Stope} from './engine';
import {TIP} from './s01Layout';
import {BOULDER} from './s01BreakerPose';
import {truckBedAngle} from './truckDumpMotion';
import {sequence} from './s01Rock';

const halfHeight=.52;
const contactY=TIP.grizzlyY+halfHeight;
const ease=(p:number)=>{const t=T.MathUtils.clamp(p,0,1);return t*t*(3-2*t);};

// A single angular rock, about 1.5 by 1.2 by 1.06 m. Both halves share their
// uneven outer vertices and the two fracture faces meet until the hammer works.
function boulderHalves(material:T.MeshStandardMaterial){
  const layers=[
    {y:-halfHeight,rx:.56,rz:.45,offset:0},
    {y:-.19,rx:.77,rz:.61,offset:-.05},
    {y:.27,rx:.68,rz:.54,offset:.055},
    {y:BOULDER.height-halfHeight,rx:.35,rz:.26,offset:.035},
  ];
  const random=sequence(87342),count=10;
  const rings=layers.map(({y,rx,rz,offset},row)=>
    Array.from({length:count},(_,i)=>{
      const angle=Math.PI/2+2*Math.PI*i/count,rough=.94+.12*random();
      return new T.Vector3(rx*rough*Math.cos(angle)+offset,
        y+(row===1||row===2?(random()-.5)*.12:0),rz*rough*Math.sin(angle));
    }));
  const shades=[0x8e7e6e,0x847d70,0xa68b74,0x837c73,0x978b7f,0xad917c];
  return [-1,1].map((side,k)=>{
    const pos:number[]=[],rgb:number[]=[],start=k*count/2,end=start+count/2;
    const tint=new T.Color();
    function triangle(a:T.Vector3,b:T.Vector3,c:T.Vector3,color:number){
      tint.setHex(color);
      for(const v of [a,b,c]){pos.push(v.x,v.y,v.z);rgb.push(tint.r,tint.g,tint.b);}
    }
    for(let i=start;i<end;i++){
      const a=i%count,b=(i+1)%count;
      for(let row=0;row<rings.length-1;row++){
        const shade=shades[Math.floor(random()*shades.length)];
        const lower=rings[row],upper=rings[row+1];
        triangle(lower[a],upper[a],upper[b],shade);
        triangle(lower[a],upper[b],lower[b],shade);
      }
      triangle(new T.Vector3(layers[3].offset,layers[3].y,0),rings[3][b],rings[3][a],0xa38e77);
      triangle(new T.Vector3(layers[0].offset,layers[0].y,0),rings[0][a],rings[0][b],0x766e63);
    }
    for(let j=0;j<layers.length-1;j++){
      const lo=rings[j],hi=rings[j+1],a=start%count,b=end%count;
      triangle(lo[b],hi[b],hi[a],0x68655f);
      triangle(lo[b],hi[a],lo[a],0x706e66);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);mesh.name='大块裂面';mesh.castShadow=mesh.receiveShadow=true;
    return {mesh,side};
  });
}

// Truck is stationary and aligned down the side chamber throughout these
// transforms. The body initially hides part of the rock under the fine ore.
function bedCentre(out:T.Vector3,u:number,v:number,angle:number){
  const c=Math.cos(angle),s=Math.sin(angle);
  return out.set(BOULDER.x,1.53+s*u+c*v,TIP.stopZ-TIP.edgeZ+2.56-c*u+s*v);
}
export function incomingBoulder(out:T.Vector3,phase:'raise'|'pour'|'lower',p:number){
  const fall=(p-BOULDER_RELEASE)/(BOULDER_RECEIPT-BOULDER_RELEASE);
  if(phase==='lower'||(phase==='pour'&&fall>=1))return out.set(BOULDER.x,contactY,BOULDER.z);
  const angle=truckBedAngle(phase,p);
  const start=1.58,travel=phase==='pour'?ease(p/BOULDER_RELEASE):0;
  if(phase==='raise'||fall<0){
    const u=start*(1-travel),bedFloor=.03+.39*Math.max(0,1-u/.62);
    return bedCentre(out,u,bedFloor+halfHeight+.76*(1-travel),angle);
  }
  bedCentre(out,0,.42+halfHeight,truckBedAngle('pour',BOULDER_RELEASE));
  out.z=T.MathUtils.lerp(out.z,BOULDER.z,fall);
  out.y=out.y-.14*fall-(out.y-contactY-.14)*fall*fall;
  return out;
}

export function createGrizzlyOre(){
  const group=new T.Group();group.name='格筛留块与碎料';
  const block=new T.Group();block.name='筛上大块';group.add(block);
  const ore=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.97,metalness:.06});
  const halves=boulderHalves(ore);halves.forEach(({mesh})=>block.add(mesh));
  const random=sequence(39451);
  const chips=Array.from({length:56},()=>{
    // Starting fragments fill the former stone; once split, they settle into
    // the actual lanes between adjacent bars before dropping into the pass.
    const radius=Math.sqrt(random()),angle=random()*Math.PI*2;
    const x=BOULDER.x+.64*radius*Math.cos(angle),z=BOULDER.z+.47*radius*Math.sin(angle);
    const lane=TIP.firstBarX+(Math.floor((x-TIP.firstBarX)/TIP.barPitch)+.5)*TIP.barPitch;
    const r=.085+.073*random(),y=r+(.80-.24*radius)*random();
    return {x,z,y,lane,r,twist:random()*4.8,roll:.07+.09*random()};
  });
  const fragments=new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshStandardMaterial({roughness:.96}),chips.length);
  fragments.name='破碎后过筛矿块';fragments.instanceMatrix.setUsage(T.DynamicDrawUsage);
  fragments.frustumCulled=false;fragments.receiveShadow=true;group.add(fragments);
  const palette=[0x9d897b,0x7f7970,0xa98b73,0x938e80].map(c=>new T.Color(c));
  chips.forEach((_,i)=>fragments.setColorAt(i,palette[i%palette.length]));
  const particle=new T.Object3D();
  function update(st:Stope,g:State['grizzly'],progress:number){
    const u=st.unload,load=retainedLoadTonnes(st);
    block.visible=g.oversize>0 || Boolean(load&&u&&(u.phase==='raise'||u.phase==='pour'));
    if(block.visible){
      block.rotation.set(0,0,0);
      if(u && load && g.oversize===0){
        incomingBoulder(block.position,u.phase,u.progress);
        const fall=u.phase==='pour'?(u.progress-BOULDER_RELEASE)/(BOULDER_RECEIPT-BOULDER_RELEASE):0;
        // Only the early sliding rock rides the tilted shell. At receipt its
        // broad bottom has straightened and rests across several bars.
        block.rotation.x=truckBedAngle(u.phase,u.progress)*(1-ease(fall));
      }else block.position.set(BOULDER.x,contactY,BOULDER.z);
      const open=g.phase==='breaking'?.047*ease((progress-.35)/.65):0;
      for(const {mesh,side} of halves)mesh.position.x=side*open;
    }
    const elapsed=g.phase==='retracting'?progress*breakerSeconds.retracting:Infinity;
    fragments.visible=elapsed<.90;
    if(fragments.visible){
      fragments.count=0;
      for(const chip of chips){
        const settled=ease(elapsed/chip.roll),fall=Math.max(0,elapsed-chip.roll);
        const y=TIP.grizzlyY+Math.max(chip.r,chip.y-3*elapsed*elapsed)-5*fall*fall;
        if(y < -1.9)continue;
        particle.position.set(T.MathUtils.lerp(chip.x,chip.lane,settled),y,chip.z+.11*Math.sin(chip.twist)*settled);
        particle.rotation.set(chip.twist+elapsed*4,chip.twist*.6+elapsed*3,0);
        particle.scale.set(chip.r,chip.r*.83,chip.r*.90);
        particle.updateMatrix();fragments.setMatrixAt(fragments.count++,particle.matrix);
      }
      fragments.instanceMatrix.needsUpdate=true;
    }
  }
  return {group,update};
}
