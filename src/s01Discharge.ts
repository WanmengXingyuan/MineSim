import { smoothStep } from './s01Route';

// Normalized tip time. All parcels finish falling before the ledger hands
// this bucket to the truck, including after pause, seeking or fast playback.
const firstRelease = .31;
const releaseSpan = .40;
export function releaseTime(fraction: number) {
  return firstRelease + releaseSpan * fraction;
}
export function dumpAngle(progress: number) {
  return .32 + (-.83 - .32) * smoothStep(progress / .63);
}
