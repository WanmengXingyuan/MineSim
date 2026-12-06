import * as T from 'three';
import {batchGalleryFixtures} from './s01RenderBudget';

type V=[number,number,number];
const up=new T.Vector3(0,1,0);
export function kit(){
  const mat=(color:number,roughness=.7,metalness=.16)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const steel=mat(0x52616a,.51,.55), black=mat(0x292c2d,.92,.08),paint=mat(0xd39c49,.64,.30);
  const chrome=mat(0xb0b5af,.33,.68),tread=mat(0x44403a,.92,.02),glass=mat(0x557880,.26,.46);
  const emissive=new T.MeshStandardMaterial({color:0xffecd0,emissive:0xffdc97,emissiveIntensity:1.45});
  function mesh(p:T.Group,g:T.BufferGeometry,m:T.Material,pos:V,name=''){
    const o=new T.Mesh(g,m);o.position.set(...pos);o.castShadow=o.receiveShadow=true;o.name=name;p.add(o);return o;
  }
  function box(p:T.Group,m:T.Material,pos:V,size:V){return mesh(p,new T.BoxGeometry(...size),m,pos);}
  function cylinder(p:T.Group,m:T.Material,a:V,b:V,r:number,r2=r,sides=10){
    const aa=new T.Vector3(...a),bb=new T.Vector3(...b),d=bb.clone().sub(aa);
    const o=mesh(p,new T.CylinderGeometry(r2,r,d.length(),sides),m,[0,0,0]);
    o.position.copy(aa).lerp(bb,.5);o.quaternion.setFromUnitVectors(up,d.normalize());return o;
  }
  function hose(p:T.Group,m:T.Material,pts:V[],r:number){
    return mesh(p,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(v=>new T.Vector3(...v))),14,r,6,false),m,[0,0,0]);
  }
  return {steel,black,chrome,glass,paint,emissive,tread,mat,mesh,box,cylinder,hose};
}

export function createFaceCarrier(k:ReturnType<typeof kit>){
  const machine=new T.Group();machine.name='低矮液压台车';
  const frame=new T.Group();machine.add(frame);
  const {box,cylinder,hose,paint,steel,black,glass,chrome,emissive,tread}=k;
  box(frame,steel,[0,.62,.07],[1.41,.39,3.65]);
  box(frame,paint,[-.11,1.02,.99],[1.26,.53,1.48]);
  box(frame,steel,[-.11,1.31,1.00],[1.30,.075,1.50]);
  // Recessed radiator, panel latches and ladder on the outboard maintenance side.
  box(frame,black,[-.03,1.354,1.14],[.76,.030,.76]);
  for(let i=0;i<8;i++)box(frame,steel,[-.03,1.379,.80+i*.095],[.72,.026,.035]);
  for(const z of [.66,1.44]){
    box(frame,chrome,[-.750,1.09,z],[.035,.079,.20]);
    box(frame,steel,[-.743,.96,z+.12],[.015,.35,.019]);
  }
  for(let i=0;i<7;i++)box(frame,black,[.526,.98,.47+i*.15],[.025,.25,.064]);
  box(frame,black,[-.11,1.02,1.742],[.99,.31,.045]);
  for(let i=0;i<5;i++)box(frame,steel,[-.11,.89+i*.061,1.772],[.93,.028,.027]);
  for(const side of [-1,1]){
    box(frame,paint,[.63*side,.96,1.76],[.16,.24,.056]);
    const mark=box(frame,black,[.63*side,.97,1.793],[.16,.041,.014]);mark.rotation.z=side*.47;
  }
  hose(frame,paint,[[-.74,1.28,.19],[-.85,1.59,.14],[-.85,1.58,-.29],[-.80,1.10,-.41]],.031);
  for(const h of [.42,.67])box(frame,steel,[-.83,h,-.22],[.36,.055,.44]);
  for(const z of [-.42,-.03])cylinder(frame,steel,[-.95,.40,z],[-.78,.88,z],.028);
  box(frame,steel,[0,.60,1.92],[1.54,.17,.22]);
  cylinder(frame,chrome,[-.23,.58,2.04],[.23,.58,2.04],.074);
  for(const side of [-1,1]){
    for(const z of [-1.08,1.26]){
      const x=.79*side;
      cylinder(frame,black,[x-.18,.475,z],[x+.18,.475,z],.47,.47,20);
      cylinder(frame,paint,[x-.205,.475,z],[x+.205,.475,z],.285,.285,16);
      cylinder(frame,steel,[x-.222,.475,z],[x+.222,.475,z],.134);
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6,bar=box(frame,tread,[x,.475+Math.sin(a)*.456,z+Math.cos(a)*.456],[.35,.065,.145]);
        bar.rotation.x=-a;
      }
      box(frame,paint,[x,.99,z],[.51,.1,1.01]);
    }
    // Stabilizer feet and reflective strips.
    cylinder(frame,steel,[side*.70,.94,-1.47],[side*.97,.30,-1.47],.091);
    cylinder(frame,chrome,[side*.97,.30,-1.47],[side*1.03,.10,-1.47],.056);
    box(frame,black,[side*1.03,.065,-1.47],[.30,.085,.32]);
    box(frame,emissive,[side*.64,1.07,-1.26],[.22,.116,.072]);
  }
  const cabX=-.43;
  box(frame,black,[cabX,1.03,-.44],[.55,.16,.59]);
  const seat=box(frame,black,[cabX,1.33,-.16],[.53,.54,.12]);seat.rotation.x=-.12;
  box(frame,steel,[cabX,1.41,-.87],[.62,.17,.21]);
  for(const x of [-.81,-.03])for(const z of [-1.07,.04]){
    cylinder(frame,steel,[x,1.04,z],[x,2.06,z-.12],.051);
  }
  const windshield=box(frame,glass,[cabX,1.69,-1.125],[.74,.54,.044]);windshield.rotation.x=-.11;
  box(frame,paint,[cabX,2.09,-.58],[1.04,.13,1.60]);
  for(const x of [-.72,-.12])box(frame,emissive,[x,2.065,-1.40],[.14,.108,.045]);
  // A power pack with a reel and cable. These components remain static on the carrier.
  cylinder(frame,steel,[.52,1.26,.35],[.89,1.26,.35],.27);
  for(const x of [.51,.90])cylinder(frame,paint,[x-.024,1.26,.35],[x+.024,1.26,.35],.335);
  for(let x=.56;x<.90;x+=.055)cylinder(frame,black,[x,1.26,.35],[x+.024,1.26,.35],.281);
  hose(frame,black,[[.79,1.26,.07],[.82,.95,-.19],[.49,1.18,-.87],[.27,1.17,-1.18]],.038);
  batchGalleryFixtures(frame);
  const hinge=new T.Group();hinge.position.set(.28,1.00,-1.05);machine.add(hinge);
  cylinder(hinge,paint,[-.20,0,0],[.20,0,0],.20,.20,12);
  box(hinge,paint,[0,.06,-.72],[.29,.33,1.62]);
  cylinder(hinge,steel,[.22,-.15,-.08],[.22,-.06,-.85],.095);
  cylinder(hinge,chrome,[.22,-.06,-.85],[.22,.05,-1.37],.054);
  box(hinge,steel,[0,.12,-1.72],[.19,.205,1.10]);
  const guide=new T.Group();guide.position.set(0,.28,-2.10);
  const carriage=new T.Group();
  for(const x of [-.125,.125])box(guide,chrome,[x,0,-.30],[.065,.08,1.57]);
  box(guide,paint,[0,-.09,-.30],[.22,.10,1.61]);
  box(carriage,steel,[0,.12,0],[.31,.27,.41]);cylinder(carriage,chrome,[0,.10,-.20],[0,.10,-.75],.046);
  hose(hinge,black,[[.17,.01,-.08],[.28,.27,-.62],[.20,.30,-1.48],[.18,.26,-2.01]],.033);
  batchGalleryFixtures(hinge);batchGalleryFixtures(guide);guide.add(carriage);hinge.add(guide);
  // The exposed steel spans the distance from the feed nose to the rock surface.
  const steelBar=cylinder(machine,chrome,[0,0,0],[0,1,0],.049,.049,10);
  const bit=cylinder(machine,steel,[0,0,0],[0,1,0],.081,.075,10);
  const tip=new T.Object3D();tip.name='钎头接触点';machine.add(tip);
  const nose=new T.Vector3(),axis=new T.Vector3();
  return {group:machine,pose(p:number,upper=false,working=false,headingFace?:(x:number,y:number)=>number){
    hinge.rotation.x=upper?-.386+.006*Math.cos(p*2*Math.PI):.17+.14*Math.sin(p*Math.PI*2);
    hinge.rotation.y=.05*Math.sin(p*2*Math.PI);
    carriage.position.z=-.15-.28*(.5-.5*Math.cos(p*Math.PI*8));
    hinge.updateMatrix();guide.updateMatrix();
    nose.set(0,.09,-1.06).applyMatrix4(guide.matrix).applyMatrix4(hinge.matrix);
    axis.set(0,0,-1).applyQuaternion(hinge.quaternion);
    let reach=.28;
    if(working&&upper)reach=(.009-nose.y)/axis.y;
    else if(working&&headingFace){
      reach=(headingFace(nose.x,nose.y)-nose.z)/axis.z;
      reach=(headingFace(nose.x+axis.x*reach,nose.y+axis.y*reach)-nose.z)/axis.z;
    }
    reach=Math.max(.10,reach);
    steelBar.scale.y=reach-.054;steelBar.quaternion.setFromUnitVectors(up,axis);
    steelBar.position.copy(nose).addScaledVector(axis,(reach-.054)/2);
    bit.scale.y=.054;bit.quaternion.copy(steelBar.quaternion);bit.position.copy(nose).addScaledVector(axis,reach-.027);
    tip.position.copy(nose).addScaledVector(axis,reach);
  }};
}
