const clamp01=(value:number)=>Math.max(0,Math.min(1,value));

// Progress is normalized within each part of the compressed teaching cycle.
// Ore clears the sill first and crosses the grate after a finite fall.
export const FIRST_SPILL=.125, SPILL_INTERVAL=.5, TO_GRATE=.1875;
export const LOW_TIP_ANGLE=.55, FULL_TIP_ANGLE=.81;
const ease=(p:number)=>{const t=clamp01(p);return t*t*(3-2*t);};
export function sillFraction(p:number) {return ease((p-FIRST_SPILL)/SPILL_INTERVAL);}
/** Each visual parcel represents an equal share of the same smooth discharge curve. */
export function parcelRelease(share:number) {
  const time=.5-Math.sin(Math.asin(1-2*clamp01(share))/3);
  return FIRST_SPILL+time*SPILL_INTERVAL;
}
export function throughGrateFraction(p:number) {return sillFraction(p-TO_GRATE);}
export function truckBedAngle(phase:'raise'|'pour'|'lower',progress:number) {
  switch(phase) {
    case 'raise':return LOW_TIP_ANGLE*ease(progress);
    case 'pour':return LOW_TIP_ANGLE+(FULL_TIP_ANGLE-LOW_TIP_ANGLE)*ease(progress);
    case 'lower':return FULL_TIP_ANGLE*(1-ease(progress));
  }
}
