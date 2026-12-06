import { smoothStep } from './s01Route';

// Normalized tip time. All parcels finish falling before the ledger hands
// this bucket to the truck, including after pause, seeking or fast playback.
const firstRelease = .31;
const releaseSpan = .40;
export const FALL_TIME = .25;
export function releaseTime(fraction: number) {
  return firstRelease + releaseSpan * fraction;
}
export function dumpAngle(progress: number) {
  return .32 + (-.83 - .32) * smoothStep(progress / .63);
}
export function dischargeFractions(progress: number) {
  const fraction = (t: number) => Math.max(0,Math.min(1,(t-firstRelease)/releaseSpan));
  const released = fraction(progress), deposited = fraction(progress-FALL_TIME);
  return {bucket:1-released, airborne:released-deposited, bed:deposited};
}
