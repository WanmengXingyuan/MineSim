import {S01_LAYOUT as gallery, TIP} from './s01Layout';
import {LOADER_ROUTE} from './s01Route';

const quarterTurn=Math.PI/2, haulZ=gallery.transferZ, bayR=7;
const curve=TIP.radius*quarterTurn, bendZ=haulZ+TIP.radius;
const backStraight=TIP.stopZ-bendZ, inboundStraight=LOADER_ROUTE.truckLoadX-TIP.turnX;
const intoTip=curve+backStraight, tipWheelPosition=-inboundStraight+intoTip;
const eastExit=TIP.x+TIP.radius, eastStraight=-bayR-eastExit;
const toBay=backStraight+curve+eastStraight+bayR*quarterTurn;
const backAround=bayR*quarterTurn, parkedStraight=bayR-LOADER_ROUTE.truckLoadX;
export const wheelTravelPerCycle=tipWheelPosition-toBay+backAround-parkedStraight;

type Travel='forward'|'reverse'|'stop';
function pose(x:number,z:number,heading:number,rollingDistance:number,travel:Travel) {
  return {x,z,heading,rollingDistance,travel};
}

// Accelerate and brake only at the two ends of a manoeuvre. Arc/straight joins
// are tangent and use the same speed while the truck remains in gear.
function travelFraction(t:number) {
  t=Math.min(1,Math.max(0,t));
  const ramp=.16;
  if(t<ramp)return t*t/(2*ramp*(1-ramp));
  if(t>1-ramp)return 1-(1-t)*(1-t)/(2*ramp*(1-ramp));
  return (t-ramp/2)/(1-ramp);
}

/** The engine publishes travel progress in [0,1]. A loaded outbound trip runs
 * forwards in that parameter, the empty return runs backwards. Three.js local
 * +X points through the windscreen. Positive wheel travel denotes reverse. */
export function truckRoutePose(position:number,returning=false) {
  const p=Math.min(1,Math.max(0,position));
  if(!returning) {
    if(p<.47) {
      const d=inboundStraight*travelFraction(p/.47);
      return pose(LOADER_ROUTE.truckLoadX-d,haulZ,Math.PI,-d,p===0?'stop':'forward');
    }
    if(p<=.525)return pose(TIP.turnX,haulZ,Math.PI,-inboundStraight,'stop');
    const d=intoTip*travelFraction((p-.525)/.475);
    const a=Math.min(quarterTurn,d/TIP.radius);
    return pose(TIP.turnX+TIP.radius*Math.sin(a),
      haulZ+TIP.radius*(1-Math.cos(a))+Math.max(0,d-curve),
      Math.PI-a,-inboundStraight+d,p===1?'stop':'reverse');
  }
  const t=1-p;
  if(t<.625) {
    const distance=toBay*travelFraction(t/.625),wheels=tipWheelPosition-distance;
    const moving=t===0?'stop':'forward';
    if(distance<=backStraight)return pose(TIP.x,TIP.stopZ-distance,quarterTurn,wheels,moving);
    const around=distance-backStraight;
    if(around<curve){
      const a=around/TIP.radius;
      return pose(TIP.x+TIP.radius*(1-Math.cos(a)),bendZ-TIP.radius*Math.sin(a),quarterTurn-a,wheels,moving);
    }
    const east=around-curve;
    if(east<eastStraight)return pose(eastExit+east,haulZ,0,wheels,moving);
    const a=Math.min(quarterTurn,(east-eastStraight)/bayR);
    return pose(-bayR+bayR*Math.sin(a),haulZ-bayR*(1-Math.cos(a)),a,wheels,moving);
  }
  const firstStop=tipWheelPosition-toBay;
  if(t<=.66)return pose(0,haulZ-bayR,quarterTurn,firstStop,'stop');
  if(t<.825) {
    const a=quarterTurn*travelFraction((t-.66)/.165);
    return pose(bayR*(1-Math.cos(a)),haulZ-bayR+bayR*Math.sin(a),quarterTurn+a,firstStop+bayR*a,'reverse');
  }
  const secondStop=firstStop+backAround;
  if(t<=.86)return pose(bayR,haulZ,Math.PI,secondStop,'stop');
  const d=parkedStraight*travelFraction((t-.86)/.14);
  return pose(bayR-d,haulZ,Math.PI,secondStop-d,t===1?'stop':'forward');
}
