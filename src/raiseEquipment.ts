import * as T from 'three';
import {batchGalleryFixtures} from './s01RenderBudget';

export type RaisePose={pilot:number;starter:number;phase:'pending'|'pilot'|'ream'|'handover'|'complete'};
export const cuttingHeight=(p:RaisePose)=>p.phase==='pilot'?1-p.pilot:p.phase==='ream'?p.starter:1;

// Origin of the machine is the upper collar. Origin of each head is the
// cutting face: the pilot teeth point down and the reamer's cutters face up.
export function raiseTools(){
  const machine=new T.Group(),pilot=new T.Group(),reamer=new T.Group();
  const mat=(color:number,metalness=.25,roughness=.64)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const paint=mat(0xd69746),frame=mat(0x394e53),steel=mat(0x829499,.52,.46),teeth=mat(0xc1b299,.58,.40),rubber=mat(0x20292b,.08,.88);
  const part=(g:T.Group,geo:T.BufferGeometry,m:T.Material,x:number,y:number,z:number)=>{
    const mesh=new T.Mesh(geo,m);mesh.position.set(x,y,z);g.add(mesh);return mesh;
  };
  const box=(g:T.Group,x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material)=>part(g,new T.BoxGeometry(w,h,d),m,x,y,z);
  const barrel=(g:T.Group,x:number,y:number,z:number,top:number,base:number,h:number,m:T.Material,sides=16)=>
    part(g,new T.CylinderGeometry(top,base,h,sides),m,x,y,z);
  for(const x of [-.79,.79]){
    box(machine,x,.10,0,.39,.20,1.52,frame);
    for(const z of [-.57,.57]) barrel(machine,x,.235,z,.105,.105,.07,steel,6);
    barrel(machine,x,.76,-.04,.19,.19,1.13,paint);
    barrel(machine,x,1.46,-.04,.112,.112,.53,steel);
    box(machine,x,1.06,-.37,.20,1.86,.21,frame);
    for(const z of [-.31,.27])box(machine,x,.41,z,.42,.13,.15,steel);
  }
  box(machine,0,.29,-.55,1.83,.23,.23,frame);
  box(machine,0,1.84,-.08,1.99,.27,.62,paint);
  barrel(machine,0,1.52,-.03,.34,.29,.50,frame);
  barrel(machine,0,1.24,-.03,.22,.25,.16,steel);
  box(machine,.77,.62,-.53,.61,.64,.57,paint);
  for(let i=0;i<4;i++)box(machine,.77,.47+i*.092,-.22,.41,.031,.047,rubber);
  for(const x of [-.71,.62]){
    const path=new T.CatmullRomCurve3([new T.Vector3(x,1.83,.10),new T.Vector3(x*1.54,1.55,.25),
      new T.Vector3(x*1.63,.81,.22),new T.Vector3(x*1.28,.43,.05)]);
    part(machine,new T.TubeGeometry(path,12,.031,5,false),rubber,0,0,0);
  }
  barrel(pilot,0,.12,0,.09,.13,.20,steel);
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3;
    barrel(pilot,.068*Math.cos(a),.016,.068*Math.sin(a),.068,.030,.105,teeth,8);
  }
  barrel(reamer,0,-.245,0,.54,.68,.31,frame,24);
  barrel(reamer,0,-.45,0,.66,.31,.12,paint,24);
  barrel(reamer,0,-.10,0,.18,.38,.27,steel);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,bracket=new T.Group();
    bracket.position.set(.43*Math.cos(a),-.10,.43*Math.sin(a));bracket.rotation.y=-a;reamer.add(bracket);
    box(bracket,0,-.075,0,.48,.12,.17,paint);
    const roller=barrel(bracket,.018,.024,0,.12,.09,.26,steel,10);roller.rotation.z=Math.PI*.57;
    for(const offset of [-.083,0,.083]){
      const tooth=barrel(bracket,.018+offset,.024,0,.128,.12,.035,teeth,8);tooth.rotation.z=Math.PI*.57;
    }
  }
  for(const group of [machine,pilot,reamer])batchGalleryFixtures(group);
  const rod=new T.Mesh(new T.CylinderGeometry(.050,.050,1,10),steel);
  rod.name='从上分段连接刀具的钻杆';machine.name='上分段反井钻机';pilot.name='向下导孔钻头';reamer.name='向上滚刀扩孔头';
  return {machine,pilot,reamer,rod};
}

// A longitudinally exposed core has three parallel ribbons. The middle one
// withdraws down from the collar, the two flanking ribbons withdraw upwards.
// Constant clipping planes let all six stopes keep their prebuilt meshes.
export function splitRaiseCore(low:number,high:number,make:(a:number,b:number,planes:T.Plane[])=>T.Mesh) {
  const core=new T.Group(),pilotPlane=new T.Plane(new T.Vector3(0,-1,0),high);
  const reamPlane=new T.Plane(new T.Vector3(0,1,0),-low);
  const centre=make(.42,.58,[pilotPlane]),left=make(0,.42,[reamPlane]),right=make(.58,1,[reamPlane]);
  centre.name='导孔岩芯';left.name='回扩左侧岩体';right.name='回扩右侧岩体';core.name='起始空区内原岩';core.add(left,centre,right);
  return {core,update(p:Pick<RaisePose,'pilot'|'starter'>){
    pilotPlane.constant=T.MathUtils.lerp(high,low,p.pilot);
    reamPlane.constant=-T.MathUtils.lerp(low,high,p.starter);
    centre.visible=p.pilot<1;left.visible=right.visible=core.visible=p.starter<1;
  }};
}
