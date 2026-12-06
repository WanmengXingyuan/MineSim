import * as T from 'three';
import {expect,it} from 'vitest';
import {TIP} from './s01Layout';
import {rockShell} from './s01Rock';
import {createTipStation} from './s01TipStation';

const down=new T.Vector3(0,-1,0);
function fromAbove(root:T.Object3D,x:number,z:number,top:number,depth:number) {
  root.updateMatrixWorld(true);
  return new T.Raycaster(new T.Vector3(x,top,z),down,0,depth).intersectObject(root,true);
}

it('supports the parked wheels on an uninterrupted apron in front of the pocket and clears both wheel stops',()=>{
  const station=createTipStation();
  const tyreRadius=.83;
  for(const side of [-1,1]){
    const x=TIP.x+side*1.06;
    for(const axle of [-2.29,1.83]){
      const hits=fromAbove(station,x,TIP.stopZ+axle,1,2);
      expect(hits[0].object.name).toBe('混凝土卸矿平台');
      expect(hits[0].point.y).toBeCloseTo(.034,4);
    }
    const tyreCentre=new T.Vector3(x,.83,TIP.stopZ+1.83);
    const chock=station.children.find(item=>item.name==='钢包混凝土车挡'&&Math.sign(item.position.x)===side) as T.Mesh;
    const extent=new T.Box3().setFromObject(chock);
    expect(extent.max.z).toBeLessThan(TIP.edgeZ);
    expect(extent.max.y-extent.min.y).toBeGreaterThan(tyreRadius*2/3);
    const pos=chock.geometry.attributes.position,face=new T.Triangle(),nearest=new T.Vector3();
    let clearance=Infinity;
    for(let i=0;i<pos.count;i+=3){
      face.a.fromBufferAttribute(pos,i).applyMatrix4(chock.matrixWorld);
      face.b.fromBufferAttribute(pos,i+1).applyMatrix4(chock.matrixWorld);
      face.c.fromBufferAttribute(pos,i+2).applyMatrix4(chock.matrixWorld);
      clearance=Math.min(clearance,face.closestPointToPoint(tyreCentre,nearest).distanceTo(tyreCentre)-tyreRadius);
    }
    expect(clearance).toBeGreaterThan(.04);
  }
});

it('keeps an open vertical ore path through the lower grizzly into the shaft in both rock views',()=>{
  const station=createTipStation();
  const centreZ=(TIP.edgeZ+TIP.farZ)/2;
  const bar=fromAbove(station,TIP.x,centreZ,1,3)[0];
  expect(bar.object.name).toBe('分级格筛条');
  expect(bar.point.y).toBeCloseTo(TIP.grizzlyY,5);
  for(const cutaway of [true,false]){
    const scene=new T.Group();
    scene.add(rockShell(cutaway,new T.Texture()),station);
    for(const offset of [-.75,-.25,.25,.75]){
      const through=fromAbove(scene,TIP.x+offset,centreZ,.8,12.65);
      expect(through).toHaveLength(0);
    }
    const road=fromAbove(scene,TIP.x,24,1.5,2.0);
    expect(road.length).toBeGreaterThan(0);
    expect(Math.abs(road[0].point.y)).toBeLessThan(.08);
  }
});
