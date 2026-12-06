import * as T from 'three';
import { mine } from './engine';
import type { Stope } from './engine';
import { S01_LAYOUT as layout } from './s01Layout';
import { TO_GRATE, parcelRelease, sillFraction, truckBedAngle } from './truckDumpMotion';

const capacity=mine.simulation.truckCapacity;
const parcelCount=720;
const slideDuration=.12;
const lerp=T.MathUtils.lerp;

/** A unit of flight time ends at the grate face. Velocity remains horizontal
 * through the opening while gravity accelerates the downward component. */
export function inFlight(out:T.Vector3,lip:T.Vector3,targetX:number,targetZ:number,t:number) {
  const initialDrop=.14;
  return out.set(lerp(lip.x,targetX,t),lip.y-initialDrop*t-(lip.y-.035-initialDrop)*t*t,lerp(lip.z,targetZ,t));
}

export function createPassDischarge(truck:T.Group,bed:T.Group,material:T.MeshStandardMaterial) {
  const mixedOre=material.clone();mixedOre.color.setHex(0xffffff);
  const stream=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),mixedOre,parcelCount);
  stream.name='溜井卸矿流';stream.count=0;
  stream.frustumCulled=false;stream.instanceMatrix.setUsage(T.DynamicDrawUsage);
  truck.add(stream);
  const particle=new T.Object3D();
  const axis=new T.Vector3(0,0,1);
  const lip=new T.Vector3();
  let seed=8129;
  function sample(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  const shades=[0x817970,0x686761,0xb28d6e,0x979186,0xa27356,0x6f746f,0xcbab88].map(c=>new T.Color(c));
  const stones=Array.from({length:parcelCount},(_,i)=>{
    const release=parcelRelease((i+.5)/parcelCount);
    const size=sample();
    // Coarser fragments travel into the near slot; smaller chips spread further.
    const far=size<.5&&sample()<.45;
    const radius=.033+.06*size;
    const lane=1.78*(sample()-.5),targetZ=lane*.63+.045*(sample()-.5);
    const targetX=-(layout.grateOffsetX+(far?1.415:1.025))+(sample()-.5)*(size>.65?.009:.030);
    return {release,angle:truckBedAngle('pour',release),remaining:1-sillFraction(release),radius,lane,
      targetX,targetZ,upstream:1.50+.45*sample(),tint:shades[Math.floor(sample()*shades.length)],
      a:sample()*6.28,b:sample()*6.28,c:sample()*6.28};
  });

  // The raised body remains connected to its chassis by twin telescopic rams.
  const dark=new T.MeshStandardMaterial({color:0x545d5e,roughness:.58,metalness:.52});
  const steel=new T.MeshStandardMaterial({color:0xa8b1ad,roughness:.31,metalness:.64});
  const up=new T.Vector3(0,1,0),tip=new T.Vector3(),delta=new T.Vector3();
  const ramLength=.80;
  const rams=[-.47,.47].map(z=>{
    const assembly=new T.Group();
    assembly.position.set(-.88,1.11,z);truck.add(assembly);
    const sleeve=new T.Mesh(new T.CylinderGeometry(.112,.128,ramLength,9),dark);
    const middle=new T.Mesh(new T.CylinderGeometry(.084,.089,1,9),steel);
    const piston=new T.Mesh(new T.CylinderGeometry(.052,.052,1,9),steel);
    sleeve.position.y=ramLength/2;assembly.add(sleeve,middle,piston);
    return {assembly,middle,piston,z};
  });

  function updateRams(angle:number) {
    for(const {assembly,middle,piston,z} of rams) {
      tip.set(2.66,.04,z).applyAxisAngle(axis,angle).add(bed.position);
      delta.subVectors(tip,assembly.position);
      const stroke=delta.length()-ramLength;
      assembly.quaternion.setFromUnitVectors(up,delta.normalize());
      middle.position.y=ramLength+stroke*.25; middle.scale.y=stroke*.5;
      piston.position.y=ramLength+stroke*.75;piston.scale.y=stroke*.5;
    }
  }

  function update(st:Stope) {
    const u=st.unload;
    const p=u?.progress??0;
    const angle=u?truckBedAngle(u.phase,p):0;
    bed.rotation.z=angle;
    updateRams(angle);
    stream.count=0;
    if(!u || u.phase!=='pour')return;
    const scale=Math.cbrt(u.load/capacity);
    for(const stone of stones) {
      const {release,lane,targetX,targetZ}=stone;
      if(release>p+slideDuration)break;
      const flight=(p-release)/TO_GRATE;
      if(flight>1.135)continue;
      const radius=stone.radius*scale;
      lip.set(0,.42+radius,lane).applyAxisAngle(axis,stone.angle).add(bed.position);
      if(flight<0){
        const slide=1+(p-release)/slideDuration;
        const front=stone.upstream-.94*(1-stone.remaining);
        // Match horizontal speed at the sill, including its short upturned lip.
        const projected=Math.cos(stone.angle)+.39/.62*Math.sin(stone.angle);
        const exitSlope=(lip.x-targetX)*slideDuration/(TO_GRATE*projected);
        const x=(1-slide)*(front*(1-slide)+exitSlope*slide);
        const floor=.03+.39*Math.max(0,1-x/.62);
        const crown=.89*scale*stone.remaining**.45*(1-slide)**1.5;
        particle.position.set(x,floor+crown+radius,lane).applyAxisAngle(axis,angle).add(bed.position);
      } else {
        inFlight(particle.position,lip,targetX,targetZ,flight);
      }
      particle.rotation.set(stone.a+p*4,stone.b+p*5,stone.c+p*6);
      particle.scale.set(radius,radius*.78,radius*.82);
      particle.updateMatrix();stream.setMatrixAt(stream.count++,particle.matrix);
      stream.setColorAt(stream.count-1,stone.tint);
    }
    if(stream.count>0){
      stream.instanceMatrix.needsUpdate=true;
      if(stream.instanceColor)stream.instanceColor.needsUpdate=true;
    }
  }

  return {update};
}

/** Visible cargo remains in the bed only until it clears the sill. The ledger also
 * counts the material between the tail and grate to the truck until receipt. */
export function passBedTonnes(st:Stope,loadingTonnes:number) {
  const u=st.unload;
  if(!u)return loadingTonnes;
  if(u.phase==='raise')return u.load;
  return u.phase==='pour'?u.load*(1-sillFraction(u.progress)):0;
}

export function passHeapOffset(st:Stope) {
  if(st.unload?.phase!=='pour')return 0;
  return -1.37*sillFraction(st.unload.progress);
}
