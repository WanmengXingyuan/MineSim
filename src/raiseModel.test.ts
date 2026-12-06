import * as T from 'three';
import {expect,it} from 'vitest';
import {initialState,mine,type Stope} from './engine';
import {stopeGeology} from './geology';
import {createLocalRaise} from './raiseInStope';
import {raiseFrame} from './raisePlayback';

function active(base:Stope,progress:number):Stope{
  return {...base,stage:'raisePending',job:{kind:'startRaise',progress}};
}

it('keeps a straight drill string, downward pilot and upward reamer at all six west-end stations',()=>{
  for(const st of initialState().stopes){
    const local=createLocalRaise(new T.Texture(),stopeGeology(st.id).widthFactor,'longitudinal');
    const named=(name:string)=>local.group.getObjectByName(name)!;
    const rod=named('从上分段连接刀具的钻杆'),pilot=named('向下导孔钻头'),head=named('向上滚刀扩孔头');
    const fine=named('导孔内壁'),wide=named('回扩井壁'),core=named('起始空区内原岩');
    local.update(st);
    expect([fine.visible,wide.visible,rod.visible]).toEqual([false,false,false]);
    const checkRod=(tip:T.Object3D)=>{
      const axis=new T.Vector3(0,1,0).applyQuaternion(rod.quaternion);
      const toe=rod.position.clone().addScaledVector(axis,-rod.scale.y/2);
      expect(toe.distanceTo(tip.position)).toBeLessThan(1e-6);
    };
    local.update(active(st,9));const nearCollar=pilot.position.y;checkRod(pilot);
    local.update(active(st,36));
    expect(pilot.position.y).toBeLessThan(nearCollar);checkRod(pilot);
    expect([pilot.visible,head.visible,fine.visible,wide.visible]).toEqual([true,false,true,false]);
    local.update(active(st,48));const bottom=head.position.y;
    local.update(active(st,82));expect(head.position.y).toBeGreaterThan(bottom);checkRod(head);
    expect([pilot.visible,head.visible,core.visible,wide.visible]).toEqual([false,true,true,true]);
    local.update({...st,stage:'raiseReview',job:null});
    expect([rod.visible,head.visible,core.visible,wide.visible]).toEqual([false,false,false,true]);
  }
});

it('smooths poses between clock ticks without showing a breakthrough, handover or catch-up ahead of the ledger',()=>{
  const st=initialState().stopes[0];
  for(const progress of [24,75]){
    const snapshot=active(st,progress),start=raiseFrame(snapshot,0),one=raiseFrame(snapshot,.025),two=raiseFrame(snapshot,.07);
    const axis=progress<45?'pilot':'starter';
    expect(one[axis]).toBeGreaterThan(start[axis]);expect(two[axis]).toBeGreaterThan(one[axis]);
    expect(raiseFrame(snapshot,10)).toEqual(raiseFrame(snapshot,.25));
    expect(start.phase).toBe(two.phase);
  }
  const pilot=raiseFrame(active(st,44.99),.25),ream=raiseFrame(active(st,99.99),.25);
  expect(pilot.phase).toBe('pilot');expect(pilot.pilot).toBeLessThan(1);expect(pilot.starter).toBe(0);
  expect(ream.phase).toBe('ream');expect(ream.starter).toBeLessThan(1);
  const midpoint=raiseFrame(active(st,70),mine.simulation.raiseDuration);
  expect(midpoint.phase).toBe('ream');
});
