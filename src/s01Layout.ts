/** Local metres. The origin is the lower drawpoint at mine elevation −240 m. */
export const S01_LAYOUT = {
  drawZ: 0,
  transferZ: 24,
  passX: -44, // Discharge position of the truck centre.
  grateOffsetX: 2.6, // The receiving grate sits beneath the rear sill.
  floorY: 0,
  upperY: 25,
  upperOreZ: 5.5,
  crosscutWidth: 6.4,
  crosscutHeight: 5.2,
  haulWidth: 7.6,
  haulHeight: 6.2,
} as const;
