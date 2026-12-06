import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {State,Stope} from './engine';
import {BREAKER,TIP} from './s01Layout';
import {createGrizzlyOre} from './s01GrizzlyOre';
import {arm,breakerPose} from './s01BreakerPose';

const {pedestalX,pedestalZ}=BREAKER;
const {pinY,boomLength,stickLength,toolLength}=arm;
type Vec=[number,number,number];
const paint=0xd6963b,edge=0xa86929,steel=0x424a4c,pin=0xaaa99a,oil=0x3c4343;
const up=new T.Vector3(0,1,0);

// One colour-batched mesh per rigid link. Joints, telescoping rods and the
// hammer steel retain their separate pivots without adding a draw per bolt.
function rigid(parent:T.Group,material:T.MeshStandardMaterial,name:string){
  const group=new T.Group();group.name=name;parent.add(group);
  const faces:T.BufferGeometry[]=[];
  function add(geo:T.BufferGeometry,color:number,at:Vec,rotation:Vec=[0,0,0]){
    const flat=geo.index?geo.toNonIndexed():geo;
    if(flat!==geo)geo.dispose();
    flat.deleteAttribute('uv');
    const tint=new T.Color(color),rgb=new Float32Array(flat.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3){rgb[i]=tint.r;rgb[i+1]=tint.g;rgb[i+2]=tint.b;}
    flat.setAttribute('color',new T.BufferAttribute(rgb,3));
    const m=new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)).setPosition(...at);
    faces.push(flat.applyMatrix4(m));
  }
  function box(w:number,h:number,d:number,at:Vec,color:number){add(new T.BoxGeometry(w,h,d),color,at);}
  function cylinder(r:number,r2:number,h:number,at:Vec,color:number,axis:'y'|'z'='y',segments=12){
    add(new T.CylinderGeometry(r,r2,h,segments),color,at,axis==='z'?[Math.PI/2,0,0]:undefined);
  }
  function plate(outline:number[][],depth:number,z:number,color:number){
    const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)));
    add(new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:1}),color,[0,0,z-depth/2]);
  }
  function tube(points:Vec[],radius:number,color:number){
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    add(new T.TubeGeometry(curve,10,radius,5,false),color,[0,0,0]);
  }
  function finish(){
    const geo=mergeGeometries(faces)!;faces.forEach(g=>g.dispose());
    const mesh=new T.Mesh(geo,material);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
    return group;
  }
  return {box,cylinder,plate,tube,finish};
}

export function createRockBreaker(){
  const group=new T.Group();group.name='固定式液压碎石机';group.position.set(TIP.x,0,TIP.edgeZ);
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.67,metalness:.32});
  const foot=rigid(group,material,'锚固基座');
  foot.box(1.18,.20,1.32,[pedestalX,.13,pedestalZ],0x898479);
  foot.box(1.06,.095,1.20,[pedestalX,.28,pedestalZ],steel);
  foot.cylinder(.38,.48,.58,[pedestalX,.605,pedestalZ],edge);
  foot.cylinder(.49,.49,.135,[pedestalX,.95,pedestalZ],steel);
  for(const x of [-.43,.43])for(const z of [-.48,.48]){
    foot.cylinder(.064,.064,.08,[pedestalX+x,.368,pedestalZ+z],pin,'y',6);
  }
  foot.finish();
  const slew=new T.Group();slew.position.set(pedestalX,0,pedestalZ);group.add(slew);
  const turntable=rigid(slew,material,'回转座与耳板');
  turntable.cylinder(.42,.46,.16,[0,1.09,0],paint);
  for(const z of [-.22,.22])turntable.plate([[-.34,1.13],[-.20,1.51],[0,1.67],[.17,1.57],[.37,1.13]],.11,z,edge);
  turntable.cylinder(.13,.13,.66,[0,pinY,0],pin,'z');
  turntable.finish();

  const first=rigid(slew,material,'主臂');
  first.plate([[-.12,-.11],[.30,-.25],[1.32,-.13],[boomLength,.02],[boomLength,.17],
    [1.38,.27],[.28,.20],[-.12,.14]],.32,0,paint);
  first.cylinder(.18,.18,.43,[0,0,0],edge,'z');
  first.cylinder(.13,.13,.49,[boomLength,0,0],steel,'z');
  for(const z of [-.095,.095])first.tube([[-.13,.23,z],[.34,.33,z],[1.34,.33,z],[2.08,.23,z],[2.27,.09,z]],.025,oil);
  const boom=first.finish();boom.position.y=pinY;
  const second=rigid(slew,material,'斗杆');
  second.plate([[-.13,-.16],[.34,-.17],[stickLength,-.08],[stickLength,.08],
    [.40,.20],[-.07,.19]],.24,0,paint);
  second.cylinder(.13,.13,.50,[0,0,0],pin,'z');
  second.cylinder(.12,.12,.36,[stickLength,0,0],steel,'z');
  second.tube([[.03,.13,-.09],[.32,.29,-.09],[1.18,.18,-.09],[1.67,.16,-.09],[1.79,-.05,-.09]],.028,oil);
  const stick=second.finish();
  const tool=rigid(slew,material,'液压破碎锤');
  tool.cylinder(.10,.10,.46,[0,0,0],pin,'z');
  tool.box(.31,.57,.28,[0,-.41,0],edge);
  for(const z of [-.16,.16]){
    tool.plate([[-.16,-.08],[-.15,-.60],[-.10,-.76],[.13,-.76],[.18,-.18],[.10,.08]],.065,z,paint);
    tool.cylinder(.042,.042,.045,[.03,-.52,z*1.23],steel,'z',8);
  }
  tool.cylinder(.13,.105,.20,[0,-.80,0],steel);
  tool.cylinder(.069,.069,.25,[0,-1.01,0],pin);
  tool.cylinder(.069,.006,toolLength-1.13,[0,-(toolLength+1.13)/2,0],pin);
  const hammer=tool.finish();

  // Each ram has a rigid barrel and a chrome rod ending at the second pin.
  const pistonMaterial=new T.MeshStandardMaterial({color:0xb1b8b4,metalness:.64,roughness:.36});
  const ramAxis=new T.Vector3();
  function cylinderLink(name:string,length:number,r:number){
    const housing=rigid(slew,material,name);
    housing.cylinder(r,r,length,[0,length/2,0],steel);
    housing.cylinder(r*1.13,r*1.13,.08,[0,length-.04,0],edge);
    const barrel=housing.finish();
    const piston=new T.Mesh(new T.CylinderGeometry(r*.62,r*.62,1,8),pistonMaterial);barrel.add(piston);
    return (a:T.Vector3,b:T.Vector3)=>{
      ramAxis.subVectors(b,a);const stroke=ramAxis.length()-length;
      barrel.position.copy(a);barrel.quaternion.setFromUnitVectors(up,ramAxis.normalize());
      piston.position.y=length+stroke/2;piston.scale.y=stroke;
    };
  }
  const raise=cylinderLink('主举升油缸',.65,.095),fold=cylinderLink('斗杆油缸',.55,.077);
  const anchor=new T.Vector3(.32,1.17,.12),a=new T.Vector3(),b=new T.Vector3();
  const ore=createGrizzlyOre();group.add(ore.group);
  function update(st:Stope,grizzly:State['grizzly'],progress:number){
    ore.update(st,grizzly,progress);
    const pose=breakerPose(grizzly.phase,progress);
    slew.rotation.y=pose.yaw;boom.rotation.z=pose.shoulderAngle;stick.rotation.z=pose.elbowAngle;
    const c=Math.cos(pose.shoulderAngle),s=Math.sin(pose.shoulderAngle);
    const c2=Math.cos(pose.elbowAngle),s2=Math.sin(pose.elbowAngle);
    stick.position.set(boomLength*c,pinY+boomLength*s,0);
    hammer.position.set(stick.position.x+stickLength*c2,stick.position.y+stickLength*s2,0);
    raise(anchor,b.set(1.36*c+.16*s,pinY+1.36*s-.16*c,.12));
    fold(a.set(1.41*c-.25*s,pinY+1.41*s+.25*c,-.21),
      b.set(stick.position.x+.46*c2-.13*s2,stick.position.y+.46*s2+.13*c2,-.21));
  }
  return {group,update};
}
