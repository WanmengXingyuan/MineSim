import * as T from 'three';
import {receivingHeight} from './s01BedLoad';
import {dumpAngle,releaseTime} from './s01Discharge';
import {smoothStep} from './s01Route';
import mine from './data/mine.json';

const parcels=32, settling=.043, slip=.14;
const gravity=67; // metres per normalized teaching interval squared
const axle=new T.Vector3(0,0,1);
const LIP_X=1.26, FLOOR_Y=-.18;
const blank={released:0,deposited:0};

type Flight = {
  release:number; land:number; from:T.Vector3; velocity:T.Vector3;
  lane:number; radius:number; landing:T.Vector3;
};

function fractionSettled(f:Flight,t:number) {
  return smoothStep((t-f.land)/settling);
}
function inFlightPoint(f:Flight,t:number,out:T.Vector3) {
  const dt=t-f.release;
  out.copy(f.from).addScaledVector(f.velocity,dt);
  out.y-=.5*gravity*dt*dt;return out;
}

/** Precompute contact against the growing bed when a new bucket starts. Replaying
 * backward or restoring a mid-tip save yields exactly the same landing events. */
function flights(pin:T.Matrix4,boomLift:number,attachment:T.Vector3,tonnes:number,already:number) {
  const q=Math.cbrt(tonnes/mine.simulation.loaderCapacity);
  const records:Flight[]=Array.from({length:parcels},(_,i)=>{
    const release=releaseTime((i+.5)/parcels);
    const lane=.73*Math.sin(i*7.362),radius=q*(.083+.041*(.5+.5*Math.sin(i*6.19)));
    const from=new T.Vector3(LIP_X,FLOOR_Y+radius,lane)
      .applyAxisAngle(axle,dumpAngle(release)-boomLift).add(attachment).applyMatrix4(pin);
    return {release,from,land:Infinity,landing:new T.Vector3(),lane,radius,
      velocity:new T.Vector3(-2.46-.41*Math.sin(i*3.63),-1.4-.5*Math.sin(i*2.46),lane*.19)};
  });
  function visibleTonnes(t:number){
    let kg=already;
    for(const f of records)kg+=tonnes/parcels*fractionSettled(f,t);
    return kg;
  }
  const point=new T.Vector3();
  function gap(f:Flight,t:number) {
    inFlightPoint(f,t,point);
    return point.y-f.radius-receivingHeight(point.x,point.z,visibleTonnes(t));
  }
  // Narrow intervals around the ballistic impact are solved against exactly
  // the same triangular heightfield (and morph weights) that the viewer sees.
  for(let i=1;i<=220;i++){
    const t=i/200;
    for(const f of records){
      if(t<f.release || f.land!==Infinity || gap(f,t)>0)continue;
      let lo=Math.max(t-.005,f.release),hi=t;
      for(let n=0;n<12;n++){
        const middle=(lo+hi)*.5;
        if(gap(f,middle)>0)lo=middle;else hi=middle;
      }
      f.land=hi;
      inFlightPoint(f,hi,f.landing);
    }
  }
  return records;
}

export function createBucketTransfer(root:T.Group,boom:T.Group,bucket:T.Group,mat:T.Material){
  const chip=new T.DodecahedronGeometry(1,0);
  const stream=new T.InstancedMesh(chip,mat,parcels);
  const sliding=new T.InstancedMesh(chip,mat,parcels);
  stream.name='卸斗矿流';sliding.name='斗底滑动碎矿';
  for(const mesh of [stream,sliding]){
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;
    mesh.castShadow=false;mesh.count=0;
  }
  root.add(stream);bucket.add(sliding);
  const p=new T.Object3D(),point=new T.Vector3(),pin=new T.Matrix4();
  let lastBucket=-1,lastBed=-1,schedule:Flight[]=[];
  function update(t:number,q:number,already:number){
    stream.count=sliding.count=0;
    if(q<=0)return blank;
    if(q!==lastBucket||already!==lastBed){
      boom.updateWorldMatrix(true,false);
      pin.copy(root.matrixWorld).invert().multiply(boom.matrixWorld);
      schedule=flights(pin,boom.rotation.z,bucket.position,q,already);
      lastBucket=q;lastBed=already;
    }
    let deposited=0;
    for(const f of schedule)deposited+=fractionSettled(f,t)/parcels;
    const visualTonnes=already+q*deposited;
    for(let i=0;i<parcels;i++){
      const f=schedule[i];
      if(t<f.release-slip || t>=f.land+settling)continue;
      let r=f.radius,mesh=stream;
      if(t<f.release){
        const u=(t-f.release+slip)/slip;
        const emergence=smoothStep(u/.28);
        const x=T.MathUtils.lerp(.79+.10*Math.sin(i),LIP_X,u*u);
        p.position.set(x,FLOOR_Y+r+(.10+.04*Math.sin(i*7.1))*(1-u),f.lane);
        r*=emergence;mesh=sliding;
      } else if(t<f.land) {
        p.position.copy(inFlightPoint(f,t,point));
      } else {
        const u=smoothStep((t-f.land)/settling);
        const x=f.landing.x-.045*u;
        const z=f.landing.z+.033*u*Math.sin(i);
        r*=1-u;
        p.position.set(x,receivingHeight(x,z,visualTonnes)+r,z);
      }
      p.rotation.set(.46*i+3*t,1.3*i-4*t,t+i*.45);p.scale.set(r,.72*r,.84*r);p.updateMatrix();
      mesh.setMatrixAt(mesh.count++,p.matrix);
    }
    if(stream.count)stream.instanceMatrix.needsUpdate=true;
    if(sliding.count)sliding.instanceMatrix.needsUpdate=true;
    const released=T.MathUtils.clamp((t-releaseTime(0))/(releaseTime(1)-releaseTime(0)),0,1);
    return {released,deposited};
  }
  return {update};
}
