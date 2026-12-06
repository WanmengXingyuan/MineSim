import mine from './data/mine.json';

// One continuous dipping deposit. The six production stopes occupy two levels
// along the same three strike sectors. The upper access level has no reserve.
const sectorProfiles = [
  { sector: '西段', oreColor: 0xb48452, wallColor: 0x726c60, widthFactor: .92 },
  { sector: '中段', oreColor: 0xbc915b, wallColor: 0x676c66, widthFactor: 1.08 },
  { sector: '东段', oreColor: 0xa38a65, wallColor: 0x64696c, widthFactor: .98 },
];
const strikePositions = [...new Set(mine.stopes.map(s => s.x))].sort((a,b) => a-b);
const profiles = Object.fromEntries(mine.stopes.map((st,i) => {
  const sector = sectorProfiles[strikePositions.indexOf(st.x)];
  return [st.id, { ...sector, veinName: 'Ⅰ号矿体', level: st.level,
    upperLevel: st.level+25, seed: 9871+1013*i, widthFactor: sector.widthFactor*(st.level===-360?.95:1) }];
}));
export function stopeGeology(id:string) {
  const profile=profiles[id];
  if (!profile) throw new Error('未知采场 '+id);
  return profile;
}

// Coordinates are relative to the lower drawpoint on the first producing level.
// Undulation is bounded so all six local panels stay inside both contacts.
export const dipOffset=26/120;
export function oreContacts(x:number,y:number) {
  const ripple=2.2*Math.sin((x+50)*.026+(y+240)*.008)+1.1*Math.cos(x*.052-y*.012);
  const axis=(y+240)*dipOffset+ripple;
  const taper=Math.sqrt(Math.max(.02,1-((x-20)/138)**2));
  const thickness=(21.8+2*Math.cos(x*.039+y*.018))*taper;
  return {hanging:axis-thickness,foot:axis+thickness};
}
