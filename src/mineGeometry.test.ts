import {expect,it} from 'vitest';
import {Vector3} from 'three';
import {mine} from './engine';
import {rubbleGeometry,stopeGeometry} from './mineStopeGeometry';
import {drawbellRoof,panelWindow,stockpileProfile} from './panelLayout';

it('confines the first panel pile to the excavation and its toe to the common drawpoint',()=>{
  for(const st of mine.stopes) {
    const rock=rubbleGeometry(st,1,200,false);
    const vertices=rock.getAttribute('position');
    const bound=panelWindow(1).end;
    let crest=0,toe=0;
    for(let i=0;i<vertices.count;i++){
      const h=(vertices.getY(i)-(st.level+2))/25;
      const width=3+Math.min(1,h/.23)*20;
      const u=.5+(vertices.getX(i)-st.x)/(2*width);
      if(u>bound+.00001) expect(h).toBeLessThanOrEqual(drawbellRoof(u)+.00001);
      if(Math.abs(u-.5)<.02)toe=Math.max(toe,h);
      if(u<bound)crest=Math.max(crest,h);
    }
    expect(crest).toBeGreaterThan(.25);expect(toe).toBeGreaterThan(.035);
    rock.dispose();
  }
  expect(stockpileProfile(2,200,600,false).height(.5)).toBeGreaterThan(stockpileProfile(1,200,600,false).height(.5));
  expect(stockpileProfile(3,600,600,true).height(.5)).toBeGreaterThan(.3);
});

it('keeps the ore faces facing the viewer and opens the lower connection only after development',()=>{
  const st=mine.stopes[0],mid=panelWindow(2);
  function floor(open:boolean) {
    const geom=stopeGeometry(st,1,mid.start,mid.end,open);
    const p=geom.getAttribute('position'),n=geom.getAttribute('normal');
    let lowest=Infinity,frontFacing=false;
    for(let i=0;i<p.count;i++){
      lowest=Math.min(lowest,p.getY(i));
      if(p.getZ(i)>st.z+7 && new Vector3().fromBufferAttribute(n,i).z>.8)frontFacing=true;
    }
    expect(frontFacing).toBe(true);
    geom.dispose();return lowest;
  }
  expect(floor(false)).toBeCloseTo(st.level+2);expect(floor(true)).toBeGreaterThan(st.level+3);
});
