import type { Stope } from './engine';
import { S01_LAYOUT as gallery } from './s01Layout';

/** Hinge-centre coordinates in the S-01 exhibit, metres. */
export const LOADER_ROUTE = {
  faceZ: gallery.drawZ + 5.55,
  parkingOffset: .65,
  turnStartZ: gallery.transferZ - 8,
  turnRadiusX: 6.8,
  truckLoadX: -4.6,
  tipX: -4.6 + 5.62,
} as const;

const route = LOADER_ROUTE;
const quarterTurn = Math.PI / 2;
const turnRadiusZ = gallery.transferZ - route.turnStartZ;
const straightDistance = route.turnStartZ - route.faceZ;
// Average-radius approximation for wheel rotation through the elliptical turn.
const curveDistance = (route.turnRadiusX + turnRadiusZ) * Math.PI / 4;

export function smoothStep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t*t*(3 - 2*t);
}

/** heading is Three.js yaw about +Y. articulation bends the front chassis about its joint.
 * Positive rollingDistance denotes reversing out of the drawpoint. */
export function loaderPose(phase: Stope['loader']['phase'], progress: number) {
  const p = Math.max(0, Math.min(1, progress));
  if (phase === 'scoop') {
    const offset = route.parkingOffset * (1 - smoothStep(p / .70));
    return {x: 0, z: route.faceZ + offset, heading: quarterTurn, articulation: 0, rollingDistance: offset};
  }

  const t = phase === 'tip' ? 1 : phase === 'return' ? 1 - p : p;
  if (t < .56) {
    let distance = straightDistance * smoothStep(t / .56);
    if (phase === 'return') distance += route.parkingOffset * smoothStep((p - .82) / .18);
    return {x: 0, z: route.faceZ + distance, heading: quarterTurn, articulation: 0, rollingDistance: distance};
  }
  if (t < .84) {
    const u = smoothStep((t - .56) / .28);
    const angle = u * quarterTurn;
    return {
      x: route.turnRadiusX * (1 - Math.cos(angle)),
      z: route.turnStartZ + turnRadiusZ * Math.sin(angle),
      heading: quarterTurn + angle,
      articulation: -.23 * Math.sin(Math.PI * u),
      rollingDistance: straightDistance + curveDistance * u,
    };
  }

  // Short forward movement brings the raised bucket over the rear of the parked truck.
  const approach = (route.turnRadiusX - route.tipX) * smoothStep((t - .84) / .16);
  return {
    x: route.turnRadiusX - approach, z: gallery.transferZ, heading: Math.PI,
    articulation: 0, rollingDistance: straightDistance + curveDistance - approach,
  };
}
