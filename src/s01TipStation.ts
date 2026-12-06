import * as T from 'three';
import {TIP} from './s01Layout';

// Origin is the edge of the tipping apron. +Z continues beyond the rear wheels.
export function createTipStation(road?:T.MeshStandardMaterial) {
  const group=new T.Group();
  group.name='支巷卸矿站';
  group.position.set(TIP.x,0,TIP.edgeZ);
  const make=(color:number,roughness:number,metalness=0)=>
    new T.MeshStandardMaterial({color,roughness,metalness});
  const concrete=make(0x818076,.94),shoulder=make(0x666960,.94);
  const steel=make(0x495055,.76,.52),wear=make(0x92918a,.53,.54);
  const anchor=make(0x514c43,.75,.53),yellow=make(0xc99b48,.69,.29);
  const liner=make(0x66574a,.87,.26),inset=make(0x454848,.91,.15);
  const gridDepth=TIP.farZ-TIP.edgeZ;
  if(road)for(const material of [concrete,shoulder]){
    material.map=road.map;material.bumpMap=road.bumpMap;material.bumpScale=.025;
  }
  function mesh(name:string,geometry:T.BufferGeometry,material:T.Material,x:number,y:number,z:number){
    if(material===concrete || material===shoulder){
      const {position,normal,uv}=geometry.attributes;
      for(let i=0;i<position.count;i++){
        const ax=Math.abs(normal.getX(i)),ay=Math.abs(normal.getY(i));
        const u=ax>.7?position.getZ(i)+z:position.getX(i)+x;
        const v=ay>.7?position.getZ(i)+z:position.getY(i)+y;
        uv.setXY(i,u*.82,v*.82);
      }
    }
    const object=new T.Mesh(geometry,material);
    object.name=name;object.position.set(x,y,z);object.castShadow=true;object.receiveShadow=true;group.add(object);
    return object;
  }
  function box(name:string,w:number,h:number,d:number,x:number,y:number,z:number,mat:T.Material){
    return mesh(name,new T.BoxGeometry(w,h,d),mat,x,y,z);
  }
  // Steel-clad concrete at the lip remains a solid floor across the entire axle width.
  box('混凝土卸矿平台',7.72,.68,5.7,0,-.306,-2.85,concrete);
  box('平台护角',7.72,.15,.095,0,-.045,-.0475,steel);
  for(const side of [-1,1]){
    // Short survey paint marks remain on the margins, outside the tyre tracks.
    for(const z of [-1.42,-.82])box('平台边缘示标',.40,.006,.11,side*2.79,.040,z,yellow);
  }
  const outer=TIP.halfWidth+.32;
  for(const sign of [-1,1]){
    const x=sign*(TIP.halfWidth+.855);
    box('井缘基础',1.71,1.04,gridDepth+.5,x,-.48,(gridDepth+.5)/2,concrete);
    box('井缘踢脚',.25,.36,gridDepth+.55,sign*outer,.18,(gridDepth+.15)/2,shoulder);
  }
  box('后挡墙基础',2*TIP.halfWidth,1.05,1.20,0,-.48,gridDepth+.60,concrete);
  box('卸矿口后挡墙',2*outer+.25,1.48,.39,0,.74,gridDepth+.29,concrete);

  // Wheel stops have an inclined approach face and a level, visible crest. A
  // stationary rear tyre remains clear of that face at the teaching stopping point.
  for(const sign of [-1,1]){
    const x=sign*1.06;
    const shape=new T.Shape();
    shape.moveTo(.32,0);shape.lineTo(0,0);shape.lineTo(.005,.64);shape.lineTo(.12,.64);shape.closePath();
    const chock=new T.ExtrudeGeometry(shape,{depth:.94,bevelEnabled:false,curveSegments:1});
    chock.translate(0,0,-.47);chock.rotateY(Math.PI/2);
    mesh('钢包混凝土车挡',chock,concrete,x,.037,-.012);
    box('车挡顶磨耗板',.95,.025,.116,x,.686,-.075,steel);
    for(const dx of [-.30,0,.30]){
      const stripe=box('车挡反光条',.135,.12,.011,x+dx,.47,-.203,yellow);
      stripe.rotation.x=.303;
    }
  }

  // The bearing frame supports replaceable bars below road level. Neither the
  // grid nor the pocket has a solid bottom face. Four sloping wear plates
  // narrow to the rock pass, which continues below this specimen.
  const grateY=TIP.grizzlyY;
  for(const x of [-TIP.halfWidth,TIP.halfWidth]){
    box('篦座侧梁',.14,.32,gridDepth,x,grateY-.17,gridDepth/2,steel);
  }
  for(const z of [0,gridDepth]){
    box('篦座端梁',TIP.halfWidth*2+.14,.28,.14,0,grateY-.15,z,steel);
  }
  for(let x=TIP.firstBarX;x<=TIP.halfWidth;x+=TIP.barPitch){
    const width=TIP.barWidth;
    const section=new T.Shape();
    section.moveTo(-width*.5,0);section.lineTo(width*.5,0);section.lineTo(width*.32,-.17);
    section.lineTo(-width*.32,-.17);section.closePath();
    const bar=new T.ExtrudeGeometry(section,{depth:gridDepth+.07,bevelEnabled:false,curveSegments:1});
    mesh('分级格筛条',bar,wear,x,grateY,-.035);
  }
  // Separate structural catch beams span the opening at its shoulders. Both
  // ends seat in concrete outside the falling rock envelope.
  for(const z of [.16,gridDepth-.16]){
    box('防坠横梁上翼缘',2*outer+.2,.065,.255,0,-.255,z,steel);
    box('防坠横梁腹板',2*outer+.2,.285,.072,0,-.428,z,anchor);
    box('防坠横梁下翼缘',2*outer+.2,.055,.235,0,-.59,z,steel);
    for(const side of [-1,1])box('横梁压座',.30,.24,.40,side*(TIP.halfWidth+.11),-.20,z,concrete);
  }

  type Point=[number,number,number];
  function ring(y:number,halfX:number,halfZ:number):Point[]{
    const z=gridDepth/2;
    return [[-halfX,y,z-halfZ],[halfX,y,z-halfZ],[halfX,y,z+halfZ],[-halfX,y,z+halfZ]];
  }
  function shell(top:Point[],bottom:Point[],material:T.MeshStandardMaterial,name:string){
    const vertices:number[]=[],indices:number[]=[];
    for(let i=0;i<4;i++){
      const n=(i+1)%4,b=vertices.length/3;
      vertices.push(...top[i],...top[n],...bottom[n],...bottom[i]);
      indices.push(b,b+1,b+2,b,b+2,b+3);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(Array.from({length:4},()=>[0,1,1,1,1,0,0,0]).flat(),2));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    material.side=T.DoubleSide;
    mesh(name,geometry,material,0,0,0);
  }
  const top=ring(.005,TIP.halfWidth,gridDepth/2);
  const collar=ring(-1.12,TIP.halfWidth,gridDepth/2);
  const throat=ring(-3.85,1.08,.87);
  shell(top,collar,inset,'井口锁口内壁');
  shell(collar,throat,liner,'受矿斗斜衬板');
  shell(throat,ring(-5.20,1.08,.87),inset,'溜井上段衬套');
  // Edge protection is on the shoulders and far bank, leaving one truck tipping face.
  for(const sign of [-1,1]){
    const x=sign*outer;
    for(const z of [-.30,1.48,gridDepth+.25]){
      box('护栏底板',.20,.042,.20,x,.372,z,anchor);
      box('护栏立柱',.078,.94,.078,x,.85,z,yellow);
    }
    for(const y of [.74,1.29])box('侧边护栏',.064,.066,gridDepth+.61,x,y,(gridDepth-.05)/2,yellow);
  }
  return group;
}
