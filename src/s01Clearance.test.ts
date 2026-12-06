import { expect, it } from 'vitest';
import * as T from 'three';
import { initialState } from './engine';
import type { Stope } from './engine';
import { dischargeFractions } from './s01Discharge';
import { LOADER_ROUTE } from './s01Route';
import { S01_LAYOUT } from './s01Layout';
import { createS01Vehicles } from './s01Vehicles';

// Exercise the assembled render meshes. Paint decals, light pools and contact
// shadows do not define physical surfaces.
function solids(root:T.Object3D) {
  const meshes:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[];
  root.traverse(o=>{
    if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial &&
      !(o.geometry instanceof T.PlaneGeometry)) {
      o.geometry.computeBoundingBox();
      meshes.push(o);
    }
  });
  return meshes;
}

function visible(mesh:T.Object3D):boolean {
  for(let p:T.Object3D|null=mesh;p;p=p.parent) if(!p.visible)return false;
  return true;
}

// Bounding-box broad phase, followed by an actual loader triangle vs a padded
// receiver-mesh envelope. Keeping out of the envelope is conservative even
// for the open bed and its irregular pile.
function intersectsReceiver(mesh:T.Mesh,truckBoxes:T.Box3[]) {
  const bounds=mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
  const nearby=truckBoxes.filter(box=>box.intersectsBox(bounds));
  if(!nearby.length)return false;
  const triangle=new T.Triangle(), index=mesh.geometry.index, pos=mesh.geometry.attributes.position;
  function vertex(out:T.Vector3,i:number) {
    return out.fromBufferAttribute(pos,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld);
  }
  for(let i=0;i<(index?.count??pos.count);i+=3){
    vertex(triangle.a,i); vertex(triangle.b,i+1); vertex(triangle.c,i+2);
    if(nearby.some(box=>box.intersectsTriangle(triangle)))return true;
  }
  return false;
}

it('keeps loader steel and retained ore clear of the waiting truck through approach, discharge and withdrawal',()=>{
  const fleet=createS01Vehicles(),st=initialState().stopes[0];
  const loader=solids(fleet.group.getObjectByName('铲运机')!);
  const truck=solids(fleet.group.getObjectByName('地下运矿车')!);
  st.stage='ready';
  const phases:Stope['loader']['phase'][]=['scoop','carry','tip','return'];
  for(const phase of phases){
    for(let i=0;i<=200;i++){
      st.loader={phase,progress:i/200,cargo:phase==='carry'||phase==='tip'?5:0};
      st.truck.cargo=phase==='return'?30:25;
      fleet.update(st); fleet.group.updateMatrixWorld(true);
      const truckBoxes=truck.filter(visible).map(mesh=>mesh.geometry.boundingBox!.clone()
        .applyMatrix4(mesh.matrixWorld).expandByScalar(.15));
      const collision=loader.filter(visible).find(mesh=>intersectsReceiver(mesh,truckBoxes));
      expect(collision,`${phase} at ${i/200}`).toBeUndefined();
    }
  }
},20000);

it('delivers ore inside the bed, above the floor, without discontinuities at bookkeeping handover',()=>{
  const fleet=createS01Vehicles(),st=initialState().stopes[0];
  st.stage='ready';
  const stream=fleet.group.getObjectByName('卸斗矿流') as T.InstancedMesh;
  const truckHeap=fleet.group.getObjectByName('车厢矿堆')!;
  const transform=new T.Matrix4(), center=new T.Vector3();
  let samples=0;
  for(const initial of [0,25]){
    st.truck.cargo=initial;
    for(let i=0;i<=100;i++){
      const t=i/100; st.loader={phase:'tip',progress:t,cargo:5};
      fleet.update(st);
      const split=dischargeFractions(t);
      expect(split.bucket+split.airborne+split.bed).toBeCloseTo(1,12);
      for(let j=0;j<stream.count;j++){
        stream.getMatrixAt(j,transform); center.setFromMatrixPosition(transform); samples++;
        // Each displayed stone is under .15 m radius. The flat bed floor
        // spans x=-1.15..+1.94 m relative to the parked truck. The receiving
        // mouth is wider at its open rear sill, reaching +2.56 m.
        expect(Math.abs(center.z-S01_LAYOUT.transferZ)).toBeLessThan(1.12-.15);
        expect(center.x-LOADER_ROUTE.truckLoadX).toBeGreaterThan(-1.15+.15);
        expect(center.x-LOADER_ROUTE.truckLoadX).toBeLessThan(2.56-.15);
        expect(center.y).toBeGreaterThan(1.56+.15);
      }
    }
    const before=truckHeap.scale.clone();
    st.loader={phase:'return',progress:0,cargo:0}; st.truck.cargo=initial+5;
    fleet.update(st);
    expect(stream.count).toBe(0);
    expect(truckHeap.scale.equals(before)).toBe(true);
  }
  expect(samples).toBeGreaterThan(100);
});
