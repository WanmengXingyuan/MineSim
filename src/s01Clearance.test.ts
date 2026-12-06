import { expect, it } from 'vitest';
import * as T from 'three';
import { initialState } from './engine';
import type { Stope } from './engine';
import { receivingHeight } from './s01BedLoad';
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
  let samples=0, contacts=0;
  const extent=new T.Vector3();
  const bedSurface=truckHeap.children[0] as T.Mesh;
  for(const [initial,bucket] of [[0,5],[25,5],[12.75,2.25]]){
    st.truck.cargo=initial;
    let highestLoad=initial;
    for(let i=0;i<=100;i++){
      const t=i/100; st.loader={phase:'tip',progress:t,cargo:bucket};
      fleet.update(st);
      const weights=bedSurface.morphTargetInfluences!;
      const visibleLoad=weights.reduce((q,w,i)=>q+5*(i+1)*w,0);
      expect(visibleLoad+.00001).toBeGreaterThanOrEqual(highestLoad);
      expect(visibleLoad).toBeLessThanOrEqual(initial+bucket+.00001);
      highestLoad=visibleLoad;
      for(let j=0;j<stream.count;j++){
        stream.getMatrixAt(j,transform); center.setFromMatrixPosition(transform); samples++;
        // Each displayed stone is under .15 m radius. The flat bed floor
        // spans x=-1.15..+1.94 m relative to the parked truck. The receiving
        // mouth is wider at its open rear sill, reaching +2.56 m.
        expect(Math.abs(center.z-S01_LAYOUT.transferZ)).toBeLessThan(1.12-.15);
        expect(center.x-LOADER_ROUTE.truckLoadX).toBeGreaterThan(-1.15+.15);
        expect(center.x-LOADER_ROUTE.truckLoadX).toBeLessThan(2.56-.15);
        extent.setFromMatrixScale(transform);
        const gap=center.y-extent.x-receivingHeight(center.x,center.z,visibleLoad);
        expect(gap).toBeGreaterThan(-.003);
        if(Math.abs(gap)<.008)contacts++;
      }
    }
    const before=[...bedSurface.morphTargetInfluences!];
    st.loader={phase:'return',progress:0,cargo:0}; st.truck.cargo=initial+bucket;
    fleet.update(st);
    expect(stream.count).toBe(0);
    expect(bedSurface.morphTargetInfluences).toEqual(before);
  }
  expect(samples).toBeGreaterThan(100);
  expect(contacts).toBeGreaterThan(24);
});

it('matches the receiving height to the rendered load sampled from above',()=>{
  const fleet=createS01Vehicles(),st=initialState().stopes[0];
  st.stage='ready';
  const surface=fleet.group.getObjectByName('车厢矿堆')!.children[0] as T.Mesh;
  const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
  for(const load of [3.25,8,17.75,30]){
    st.truck.cargo=load;
    fleet.update(st);fleet.group.updateMatrixWorld(true);
    for(let lane=-2;lane<=2;lane++)for(let station=-3;station<=3;station++){
      const x=LOADER_ROUTE.truckLoadX+.48+station*.24,z=S01_LAYOUT.transferZ+lane*.21;
      ray.set(new T.Vector3(x,8,z),down);
      const hit=ray.intersectObject(surface,false)[0];
      const support=receivingHeight(x,z,load);
      // The sampler follows the solid surface under each decorative crest clast.
      expect(hit).toBeDefined();
      expect(hit.point.y).toBeGreaterThan(support-.008);
      expect(hit.point.y).toBeLessThan(support+.09);
    }
  }
});
