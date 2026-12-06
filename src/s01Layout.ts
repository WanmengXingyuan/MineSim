/** Local metres. The origin is the lower drawpoint at mine elevation −240 m. */
export const S01_LAYOUT = {
  drawZ: 0,
  transferZ: 24,
  floorY: 0,
  upperY: 25,
  upperOreZ: 5.5,
  crosscutWidth: 6.4,
  crosscutHeight: 5.2,
  haulWidth: 7.6,
  haulHeight: 6.2,
} as const;

/** Local geometry of the S-01 teaching tip. Wheels stop on the sill approach.
 * The transverse receiving grizzly is below road level in a separate side chamber. */
export const TIP = {
  x: -31.7, stopZ: 36.62, edgeZ: 39.56, farZ: 43.0, halfWidth: 2.15,
  grizzlyY: -.60, turnX: -39.5, radius: 7.8, haulWest: -46.5,
  barPitch: .50, barWidth: .10, firstBarX: -2.0,
} as const;

/** Offsets from the tipping sill, in metres. Shared by the plan and the 3D plant. */
export const BREAKER = {
  pedestalX:-3.23, pedestalZ:1.65, boulderX:.13, boulderZ:1.28,
} as const;
