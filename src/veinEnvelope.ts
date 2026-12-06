import * as T from 'three';
import {oreContacts} from './geology';

/** The contact surface is continuous between the surveyed teaching levels.
 * The outline is geological context; production tonnage is held by the stopes. */
export function createVeinEnvelope() {
  const group=new T.Group();
  const rows=12, columns=26, sideCount=(rows+1)*(columns+1);
  const positions:number[]=[], colors:number[]=[], triangles:number[]=[], contours:number[]=[];
  const shades=[new T.Color(0xa67f52),new T.Color(0xd5a270)];
  const point=new T.Color();
  const at=(side:number,r:number,c:number)=>side*sideCount+r*(columns+1)+c;
  function segment(a:number,b:number) {
    contours.push(...positions.slice(a*3,a*3+3),...positions.slice(b*3,b*3+3));
  }
  for(let side=0;side<2;side++) for(let r=0;r<=rows;r++) for(let c=0;c<=columns;c++){
    const x=-113+266*c/columns,u=c/columns;
    const crown=-160-28*(2*u-1)**2+5*Math.sin(u*10);
    const base=-386+20*(2*u-1)**2+4*Math.sin(u*9+.6);
    const y=T.MathUtils.lerp(base,crown,r/rows);
    const contact=oreContacts(x,y);
    positions.push(x,y,side?contact.foot:contact.hanging);
    point.copy(shades[0]).lerp(shades[1],.45+.35*Math.sin(.038*x-.031*y));
    colors.push(point.r,point.g,point.b);
  }
  function quad(a:number,b:number,c:number,d:number) {triangles.push(a,b,c,a,c,d);}
  for(let side=0;side<2;side++) for(let r=0;r<rows;r++) for(let c=0;c<columns;c++){
    const a=at(side,r,c),b=a+1,d=a+columns+1,e=d+1;
    if(side) quad(a,b,e,d); else quad(d,e,b,a);
    if(side && (r===0 || r===rows-1 || r%4===0)) segment(r===rows-1?d:a,r===rows-1?e:b);
  }
  for(let c=0;c<columns;c++){
    for(const r of [0,rows]){
      const a=at(0,r,c),b=at(1,r,c);
      quad(a,b,b+1,a+1);
    }
  }
  for(let r=0;r<rows;r++) for(const c of [0,columns]){
    const a=at(0,r,c),b=at(1,r,c),d=at(0,r+1,c),e=at(1,r+1,c);
    quad(a,d,e,b);segment(b,e);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(triangles);geo.computeVertexNormals();
  group.add(new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.13,
    side:T.DoubleSide,depthWrite:false,forceSinglePass:true})));
  const outlines=new T.BufferGeometry();outlines.setAttribute('position',new T.Float32BufferAttribute(contours,3));
  group.add(new T.LineSegments(outlines,new T.LineBasicMaterial({color:0xc1a484,transparent:true,opacity:.34})));
  return group;
}
