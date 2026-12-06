import { stopeGeology } from './geology';
import { sequence } from './s01Rock';
import { panelBounds, starterOpeningEnd } from './panelLayout';

export type ReplayKind = 'heading' | 'slot' | 'production';
export type SectionPoint = [number, number];
export type SectionVertex = [number, number, number];

export interface ReplayCell {
  polygon: SectionPoint[];
  x: number;
  y: number;
  z: number;
  landingX: number;
  landingZ: number;
  rotation: SectionVertex;
  onset: number;
  duration: number;
  tint: number;
}

export interface ReplaySection {
  kind: ReplayKind;
  seed: number;
  outline: SectionPoint[];
  width: number;
  height: number;
  centerX: number;
  back: number;
  heapWidth: number;
  heapDepth: number;
  heapHeight: number;
  oreColor: number;
  wallColor: number;
  panel: number;
  previousOpeningWidth: number;
  cells: ReplayCell[];
}

export const unit = (n: number) => Math.max(0, Math.min(1, n));
export function eased(from: number, to: number, n: number) {
  const t = unit((n - from) / (to - from));
  return t * t * (3 - 2 * t);
}

// A display-space recess in the heading. It evolves from a local indentation
// into a complete profile. Its coordinates do not represent a blast design.
export function headingAdvance(profile:number, progress:number) {
  const local=unit(1-Math.abs(profile-.53)/.365);
  const irregular=local*(.88+.12*Math.sin(profile*13.4+.2));
  const recess=eased(.24,.40,progress)*irregular*.82;
  const broad=eased(.405,.73,progress);
  return recess+( .94+.035*Math.sin(profile*8.4)+.018*Math.sin(profile*20)-recess)*broad;
}
export const slotGuideFraction=starterOpeningEnd/((panelBounds[1]+1)*.5);

function clipped(poly: SectionPoint[], dx: number, dy: number, halfway: number) {
  const next: SectionPoint[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a[0] * dx + a[1] * dy - halfway, db = b[0] * dx + b[1] * dy - halfway;
    if (da <= 0) next.push(a);
    if ((da < 0) !== (db < 0)) {
      const f = da / (da - db);
      next.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
  }
  return next;
}

export function faceDepth(x: number, y: number, seed: number) {
  return .14 * Math.sin(x * 2.1 + y * .43 + seed * .17) + .16 * Math.sin(y * 2.62 - x * .47 + seed * .07)
    + .08 * Math.cos(x * 4.2 + y * 3.3) + .08 * Math.sin(x * .53 + y * .7);
}

export function makeReplaySection(kind: ReplayKind, stopeId: string, panel: number): ReplaySection {
  const profile = stopeGeology(stopeId);
  const seed = profile.seed + (kind === 'heading' ? 13 : kind === 'slot' ? 211 : 313 + panel * 79);
  const random = sequence(seed);
  const heading = kind === 'heading';
  const width = heading ? 6.3 : (kind === 'slot' ? 2.48 : 4.95) * profile.widthFactor;
  const height = heading ? 5.05 : 8.0;
  const centerX = heading ? 0 : kind === 'slot' ? -.58 : -.10;
  const half = width / 2;
  const guideWidth=kind==='slot'?width*slotGuideFraction:0;
  const outline: SectionPoint[] = heading
    ? [[-half, .07], [half, .07], [half, 2.84], [half * .88, 3.82], [half * .59, 4.70],
       [half * .20, height], [-half * .27, height * .98], [-half * .74, 4.34], [-half, 3.05]]
    : [[centerX - half - .37+guideWidth, .09], [centerX + half - .43, .09], [centerX + half + .46, height - .12],
       [centerX - half + .43+guideWidth, height]];
  const rows = heading ? 8 : 11, cols = kind === 'slot' ? 4 : 8;
  const sites: SectionPoint[] = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const u = (col + .12 + random() * .76) / cols, v = (row + .14 + random() * .72) / rows;
    const x=centerX + (u - .5) * width + (heading ? 0 : (v - .5) * .86);
    sites.push([x,v*height]);
    if(random()<.29)sites.push([x+(.10+random()*.34)*width/cols,(v+.13/rows)*height]);
  }
  const heapWidth = heading ? 3.22 : kind === 'slot' ? 2.38 : 3.82;
  const heapDepth = heading ? 3.4 : kind === 'slot' ? 2.45 : 3.58;
  const heapHeight = heading ? 1.52 : kind === 'slot' ? 1.64 : 2.32;
  const section: ReplaySection = { kind, seed, outline, width, height, centerX, panel, heapWidth, heapDepth,
    heapHeight, back: heading ? -3.85 : -3.20, oreColor: profile.oreColor, wallColor: profile.wallColor,
    previousOpeningWidth:kind==='production'?Math.min(5.3,1.5+Math.max(0,panel-1)*1.55):guideWidth,cells:[] };
  for (let i = 0; i < sites.length; i++) {
    const a = sites[i];
    let polygon = outline;
    for (const b of sites) {
      if (!polygon.length || b === a) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      polygon = clipped(polygon, dx, dy, (a[0] * dx + a[1] * dy + b[0] * dx + b[1] * dy) / 2);
    }
    if (polygon.length < 3) continue;
    const x = polygon.reduce((n, p) => n + p[0], 0) / polygon.length;
    const y = polygon.reduce((n, p) => n + p[1], 0) / polygon.length;
    const ux = ((x - centerX) / half) * .72 + (random() - .5) * .47;
    const uz = Math.min(.96, .14 + (1 - y / height) * .63 + random() * .29);
    const landingX = centerX + ux * heapWidth, landingZ = Math.sqrt(Math.max(.04, 1 - ux * ux)) * uz * heapDepth + .36;
    const appearance=heading? .205*unit(Math.hypot((x+.18)/(half*.91),(y/height-.48)/.44))**1.4
      :kind==='slot'? .12*unit((x-outline[0][0])/(width-guideWidth)):0;
    section.cells.push({ polygon, x, y, z: faceDepth(x, y, seed), landingX, landingZ,
      rotation: [-(.66 + random() * 1.24), (random() - .5) * 1.68, (random() - .5) * 1.45],
      onset: .235 + appearance + random() * .037, duration: .24 + .06*(y/height) + .08*random(), tint: random() });
  }
  return section;
}

export function pileSurface(s: ReplaySection, x: number, z: number) {
  const u = (x - s.centerX) / s.heapWidth, v = (z - .24) / s.heapDepth;
  const r = Math.sqrt(u * u + v * v);
  const rough = .92 + .055 * Math.sin(x * 4 + z * 2.3) + .03 * Math.sin(x * 7.2 - z * 2.9);
  return Math.max(0, (1 - r) * s.heapHeight * rough);
}

export function cellPose(s: ReplaySection, cell: ReplayCell, progress: number, floorOffset = .18) {
  const t = unit((progress - cell.onset) / cell.duration);
  const glide = 1 - Math.pow(1 - t, 2), turn = eased(0, 1, t);
  const floor = pileSurface(s, cell.landingX, cell.landingZ) + floorOffset;
  // These curves interpolate two authored model states for display. They use no physical time or charge data.
  const fall = t * t * (2.25 - 1.25 * t);
  const y = cell.y + (floor - cell.y) * fall + .18 * Math.sin(Math.PI * t * 2) * (1 - t);
  return { x: cell.x + (cell.landingX - cell.x) * glide, y,
    z: cell.z + (cell.landingZ - cell.z) * glide, rotation: cell.rotation.map(v => v * turn) as SectionVertex };
}

export function dustEnvelope(progress: number) {
  return eased(.238, .415, progress) * (1 - eased(.48, .98, progress));
}

export function pileGrowth(progress: number) {
  return eased(.36, .72, progress);
}
