import type {State} from './engine';
import {BREAKER,TIP} from './s01Layout';

export const BOULDER={x:BREAKER.boulderX,z:BREAKER.boulderZ,height:1.06};
export const arm={pinY:1.46,boomLength:2.25,stickLength:1.79,toolLength:1.26};
const {pedestalX,pedestalZ}=BREAKER;
const parked={x:-1.87,y:1.54,z:2.70};
const ease=(u:number)=>{const t=Math.max(0,Math.min(1,u));return t*t*(3-2*t);};
const lerp=(a:number,b:number,p:number)=>a+(b-a)*p;

/** The station frame has z=0 at the sill. The vertical breaker steel is kept
 * normal to the screen while two rigid links reach the working point. */
export function breakerPose(phase:State['grizzly']['phase'],progress:number){
  const {pinY,boomLength,stickLength,toolLength}=arm;
  const extension=phase==='positioning'?ease(progress):phase==='breaking'?1:
    phase==='retracting'?1-ease(progress):0;
  const lift=.55*Math.sin(extension*Math.PI);
  const rebound=phase==='breaking'?.047*Math.sin(5*Math.PI*progress)**2:0;
  const top=TIP.grizzlyY+BOULDER.height;
  const x=lerp(parked.x,BOULDER.x,extension);
  const z=lerp(parked.z,BOULDER.z,extension);
  const y=lerp(parked.y,top,extension)+lift+rebound;
  const radius=Math.hypot(x-pedestalX,z-pedestalZ),dy=y+toolLength-pinY,d=Math.hypot(radius,dy);
  const baseAngle=Math.atan2(dy,radius);
  const shoulderAngle=baseAngle+Math.acos(Math.min(1,Math.max(-1,(d*d+boomLength**2-stickLength**2)/(2*d*boomLength))));
  const elbowAngle=Math.atan2(dy-boomLength*Math.sin(shoulderAngle),radius-boomLength*Math.cos(shoulderAngle));
  const yaw=Math.atan2(pedestalZ-z,x-pedestalX);
  return {yaw,shoulderAngle,elbowAngle,x,y,z,wristY:y+toolLength,pinY,
    elbowZ:pedestalZ-Math.sin(yaw)*boomLength*Math.cos(shoulderAngle),elbowY:pinY+boomLength*Math.sin(shoulderAngle)};
}
