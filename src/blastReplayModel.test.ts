import { describe, expect, it } from 'vitest';
import { cellPose, dustEnvelope, makeReplaySection, pileGrowth, pileSurface } from './blastReplayModel';
import type { ReplayKind, SectionPoint } from './blastReplayModel';

function area(p:SectionPoint[]) {
  return Math.abs(p.reduce((total,a,i)=>{
    const b=p[(i+1)%p.length];return total+a[0]*b[1]-a[1]*b[0];
  },0))*.5;
}
const kinds:ReplayKind[]=['heading','slot','production'];

describe('remote rock-mass outcome replay',()=>{
  it('starts with an unbroken, completely occupied source and ends at the floor in all six stopes',()=>{
    for(let id=1;id<=6;id++)for(const kind of kinds)for(const panel of (kind==='production'?[1,2,3]:[1])){
      const s=makeReplaySection(kind,'S-0'+id,panel);
      expect(s.cells.reduce((sum,c)=>sum+area(c.polygon),0)).toBeCloseTo(area(s.outline),7);
      for(const cell of s.cells) {
        const first=cellPose(s,cell,0), last=cellPose(s,cell,1);
        expect(first).toMatchObject({x:cell.x,y:cell.y,z:cell.z,rotation:[0,0,0].map((_,i)=>cell.rotation[i]*0)});
        expect(last.x).toBeCloseTo(cell.landingX);
        expect(last.y).toBeCloseTo(pileSurface(s,cell.landingX,cell.landingZ)+.18);
        expect(last.z).toBeCloseTo(cell.landingZ);
        expect(last.z).toBeGreaterThan(.25);
      }
    }
  });
  it('reveals a different cross section for each process and preserves deterministic seeking',()=>{
    const h=makeReplaySection('heading','S-01',1), slot=makeReplaySection('slot','S-01',1), prod=makeReplaySection('production','S-01',1);
    expect(slot.height/slot.width).toBeGreaterThan(2.7);
    expect(h.height).toBeLessThan(slot.height);
    expect(prod.width).toBeGreaterThan(slot.width*1.9);
    expect(makeReplaySection('production','S-01',1)).toEqual(prod);
    expect(makeReplaySection('production','S-01',2).cells).not.toEqual(prod.cells);
    const prior=[1,2,3].map(p=>makeReplaySection('production','S-01',p).previousOpeningWidth);
    expect(prior[0]).toBeGreaterThan(0);expect(prior[1]).toBeGreaterThan(prior[0]);expect(prior[2]).toBeGreaterThan(prior[1]);
    expect(slot.previousOpeningWidth).toBeGreaterThan(0);
    expect(slot.previousOpeningWidth).toBeLessThan(slot.width*.5);
    expect(makeReplaySection('production','S-02',1).cells).not.toEqual(prod.cells);
    const first=prod.cells.map(c=>cellPose(prod,c,.53));
    prod.cells.forEach(c=>cellPose(prod,c,1));
    expect(prod.cells.map(c=>cellPose(prod,c,.53))).toEqual(first);
  });
  it('obscures the release briefly and exposes a persistent muck pile in the final frame',()=>{
    expect(dustEnvelope(.23)).toBe(0);
    expect(dustEnvelope(.49)).toBeGreaterThan(.96);
    expect(dustEnvelope(.76)).toBeLessThan(.5);
    expect(dustEnvelope(1)).toBe(0);
    expect(pileGrowth(.23)).toBe(0);
    expect(pileGrowth(.49)).toBeGreaterThan(0);
    expect(pileGrowth(.76)).toBe(1);
    expect(pileGrowth(1)).toBe(1);
  });
});
