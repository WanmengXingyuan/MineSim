import { expect,it } from 'vitest';
import * as T from 'three';
import { truckRoutePose } from './s01TruckRoute';
import { createS01Vehicles } from './s01Vehicles';
import { initialState } from './engine';
import { S01_LAYOUT as L,TIP } from './s01Layout';
import { LOADER_ROUTE } from './s01Route';
import { rockShell } from './s01Rock';
import { createTipStation } from './s01TipStation';

it('drives past the junction, pauses to reverse into the tip, and drives forwards on the empty return haul',()=>{
  expect(truckRoutePose(0)).toMatchObject({x:LOADER_ROUTE.truckLoadX,z:L.transferZ,heading:Math.PI});
  expect(truckRoutePose(.48)).toEqual(truckRoutePose(.52));
  expect(truckRoutePose(.50)).toMatchObject({x:TIP.turnX,z:L.transferZ,heading:Math.PI,travel:'stop'});
  expect(truckRoutePose(1)).toMatchObject({x:TIP.x,z:TIP.stopZ,heading:Math.PI/2,travel:'stop'});
  expect(truckRoutePose(1,true)).toEqual(truckRoutePose(1));
  expect(truckRoutePose(0,true).x).toBeCloseTo(LOADER_ROUTE.truckLoadX,9);
  let forwardReturn=0,returnDistance=0;
  for(const returning of [false,true]){
    let prev=truckRoutePose(returning?1:0,returning);
    for(let i=1;i<=800;i++){
      const now=truckRoutePose(returning?1-i/800:i/800,returning);
      const dx=now.x-prev.x,dz=now.z-prev.z,distance=Math.hypot(dx,dz);
      expect(Math.abs(now.heading-prev.heading)).toBeLessThan(.045);
      if(now.travel!=='stop'&&distance>.00001){
        const longitudinal=dx*Math.cos(now.heading)-dz*Math.sin(now.heading);
        expect(longitudinal*(now.travel==='forward'?1:-1)/distance).toBeGreaterThan(.998);
        expect(Math.abs(Math.abs(now.rollingDistance-prev.rollingDistance)-distance)).toBeLessThan(.00013);
        if(returning){returnDistance+=distance;if(now.travel==='forward')forwardReturn+=distance;}
      }
      prev=now;
    }
  }
  expect(forwardReturn/returnDistance).toBeGreaterThan(.80);
});

it('keeps the lowered truck swept envelope in the excavated drift and both turning bays',()=>{
  const rock=rockShell(false,new T.Texture());
  const cells=new Map<string,T.Triangle[]>(),width=4;
  const body=new T.Box3(new T.Vector3(-3.03,.20,-1.36),new T.Vector3(3.85,3.06,1.36));
  const bounds=new T.Box3(),matrix=new T.Matrix4(),inverse=new T.Matrix4(),triangle=new T.Triangle();
  function buckets(b:T.Box3,visit:(key:string)=>void){
    for(let x=Math.floor(b.min.x/width);x<=Math.floor(b.max.x/width);x++){
      for(let z=Math.floor(b.min.z/width);z<=Math.floor(b.max.z/width);z++)visit(x+','+z);
    }
  }
  rock.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    const pos=o.geometry.attributes.position,index=o.geometry.index!;
    for(let i=0;i<index.count;i+=3){
      const face=new T.Triangle();
      face.a.fromBufferAttribute(pos,index.getX(i));
      face.b.fromBufferAttribute(pos,index.getX(i+1));
      face.c.fromBufferAttribute(pos,index.getX(i+2));
      bounds.setFromPoints([face.a,face.b,face.c]);
      if(bounds.max.y<body.min.y || bounds.min.y>body.max.y)continue;
      buckets(bounds,key=>{
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key)!.push(face);
      });
    }
  });
  for(const returning of [false,true])for(let i=0;i<=256;i++){
    const p=truckRoutePose(i/256,returning);
    matrix.makeRotationY(p.heading).setPosition(p.x,0,p.z);inverse.copy(matrix).invert();
    bounds.copy(body).applyMatrix4(matrix);
    let clear=true;
    buckets(bounds,key=>{
      for(const face of cells.get(key)??[]){
        triangle.copy(face);triangle.a.applyMatrix4(inverse);triangle.b.applyMatrix4(inverse);triangle.c.applyMatrix4(inverse);
        if(body.intersectsTriangle(triangle)){clear=false;break;}
      }
    });
    expect(clear,'rock clearance at '+i+'/256, return='+returning).toBe(true);
  }
},20000);

it('parks all four tyres on the approach behind the wheel stops, clear of the receiving opening',()=>{
  const st=initialState().stopes[0];st.stage='ready';st.truck={position:1,cargo:30};
  const fleet=createS01Vehicles();fleet.update(st);fleet.group.updateMatrixWorld(true);
  const truck=fleet.group.getObjectByName('地下运矿车')!;
  const wheels=truck.children.filter(c=>c.name==='车轮');expect(wheels.length).toBe(4);
  const station=createTipStation();station.updateMatrixWorld(true);
  const apron=station.getObjectByName('混凝土卸矿平台')!;
  const chocks=station.children.filter(o=>o.name==='钢包混凝土车挡');
  const ray=new T.Raycaster(),v=new T.Vector3();
  const rayStart=new T.Vector3(),alongRoad=new T.Vector3(0,0,1);
  let lipGap=Infinity,chockGap=Infinity;
  for(const wheel of wheels){
    wheel.getWorldPosition(v);ray.set(v,new T.Vector3(0,-1,0));
    expect(ray.intersectObject(apron).length).toBeGreaterThan(0);
    wheel.traverse(o=>{
      if(!(o instanceof T.Mesh))return;
      const positions=o.geometry.attributes.position;
      for(let i=0;i<positions.count;i++){
        v.fromBufferAttribute(positions,i).applyMatrix4(o.matrixWorld);
        lipGap=Math.min(lipGap,TIP.edgeZ-v.z);
        if(v.z>TIP.edgeZ-1){
          rayStart.set(v.x,v.y,TIP.edgeZ-2);
          ray.set(rayStart,alongRoad);
          const face=ray.intersectObjects(chocks)[0];
          if(face)chockGap=Math.min(chockGap,face.point.z-v.z);
        }
      }
    });
  }
  expect(lipGap).toBeGreaterThan(.12);
  expect(chockGap).toBeLessThan(.25); // Verify that the facing surfaces were actually sampled.
  expect(chockGap).toBeGreaterThan(0);
});

it('preserves tyre rotation as the returning truck parks and starts receiving the next load',()=>{
  const st=initialState().stopes[0];st.stage='ready';st.removed=30;st.truck={position:.00001,cargo:0};
  const fleet=createS01Vehicles();
  const wheel=fleet.group.getObjectByName('地下运矿车')!.getObjectByName('车轮')!;
  fleet.update(st);const returning=wheel.rotation.z;
  st.truck.position=0;fleet.update(st);
  expect(wheel.rotation.z).toBeCloseTo(returning,5);
  const parked=wheel.rotation.z;
  st.removed=35;st.truck.cargo=5;fleet.update(st);
  expect(wheel.rotation.z).toBe(parked);
});
