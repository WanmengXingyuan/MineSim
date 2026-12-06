/** Strike coordinate across the stope. The first interval is the starter slot. */
export const panelBounds=[-1,-.72,-.1467,.4267,1] as const;
export const MIDDLE_PANEL=2;
// Normalized strike position separating the existing starter opening from
// the surrounding slot rock. It is part of development, outside panel reserves.
export const starterOpeningEnd = (panelBounds[1] + 1) / 2 * .30;

/** Boundaries in the left-to-right coordinate used by the mine overview and sections. */
export function panelWindow(panel:number) {
  return {start:(panelBounds[panel]+1)/2,end:(panelBounds[panel+1]+1)/2};
}

/** The access throat is opened as the lower crosscut reaches the stope. */
export function drawbellRoof(u:number) {
  return .12*Math.sqrt(Math.max(0,1-((u-.5)/.38)**2));
}

/** Schematic height along strike, including the toe reaching the common drawpoint. */
export function stockpileProfile(released:number,tonnes:number,reserve:number,legacy:boolean) {
  const {start,end}=legacy || released===0?{start:0,end:1}:panelWindow(released);
  const mid=(start+end)/2;
  const peak=.38*Math.cbrt(tonnes/(legacy?reserve:reserve/3));
  return {low:Math.min(start,.45),high:Math.max(end,.55),height(u:number){
    const crest=Math.max(0,1-Math.abs(u-mid)/((end-start)/2))*peak;
    const toe=.065*Math.max(0,1-Math.abs(u-.5)/Math.max(.055,Math.abs(mid-.5)+.055));
    const height=Math.max(crest,toe*Math.min(1,tonnes/30));
    return u>end&&!legacy?Math.min(height,.86*drawbellRoof(u)):height;
  }};
}
