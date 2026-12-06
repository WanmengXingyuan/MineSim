import * as T from 'three';
import {sequence} from './s01Rock';

/** A single, closed stock surface with fractured clasts bedded into its crest.
 * Dimensions are the full-load envelope used by both vehicle clearance and animation. */
export function vehicleOreHeap(parent:T.Group,length:number,width:number,height:number,
  material:T.MeshStandardMaterial,at:[number,number,number]){
  const heap=new T.Group();heap.position.set(...at);parent.add(heap);
  const bucket=length<width,random=sequence(bucket?11473:38711);
  const rx=length*.47,rz=width*.465;
  const positions:number[]=[],colors:number[]=[];
  const palette=[0x666968,0x77716a,0x726e62,0x79766c,0x62696a,0x8a7a63];
  const fine=new T.Color('#746e65'),vein=new T.Color('#8b7f6e'),tint=new T.Color();

  function grade(x:number,z:number){
    const u=x/rx,v=z/rz;
    // Raised centre with a slight fore/aft asymmetry as ore arrives from the rear.
    const r=Math.hypot(u,v);
    const shoulder=Math.max(0,1-r**1.7);
    return height*(.034+.846*shoulder+shoulder*(
      .018*Math.sin(6.9*u+3*v)+.021*Math.cos(5.6*v-2.8*u)-.035*u));
  }
  function triangle(a:T.Vector3,b:T.Vector3,c:T.Vector3,color:T.Color){
    for(const p of [a,b,c]){positions.push(p.x,p.y,p.z);colors.push(color.r,color.g,color.b);}
  }
  const seg=bucket?28:43,rings=bucket?7:10;
  const crown=new T.Vector3(0,grade(0,0),0);
  let previous:T.Vector3[]=[];
  for(let j=1;j<=rings;j++){
    const row:T.Vector3[]=[];
    for(let i=0;i<seg;i++){
      const angle=(i+(random()-.5)*.36)*2*Math.PI/seg;
      const radial=j===rings?.995-.025*random():(j+(random()-.5)*.45)/rings;
      const x=rx*radial*Math.cos(angle),z=rz*radial*Math.sin(angle);
      row.push(new T.Vector3(x,grade(x,z),z));
    }
    for(let i=0;i<seg;i++){
      const n=(i+1)%seg;
      tint.copy(fine).lerp(vein,.18+.38*random()).multiplyScalar(.83+.23*random());
      if(j===1)triangle(crown,row[n],row[i],tint);
      else{
        triangle(previous[i],previous[n],row[i],tint);
        triangle(previous[n],row[n],row[i],tint);
      }
      if(j===rings){
        const a=row[i].clone();a.y=0;const b=row[n].clone();b.y=0;
        triangle(row[i],row[n],a,tint);triangle(row[n],b,a,tint);
        triangle(new T.Vector3(),a,b,tint);
      }
    }
    previous=row;
  }

  const fragments=bucket?75:205;
  for(let i=0;i<fragments;i++){
    const theta=2*Math.PI*random(),radial=Math.sqrt(random())*.94;
    const x=rx*radial*Math.cos(theta),z=rz*radial*Math.sin(theta);
    const size=Math.min(length,width)*(.015+.063*random()**1.7);
    const sides=random()>.45?5:4,rotation=random()*2*Math.PI;
    const stretch=.63+.55*random();
    const shade=new T.Color(palette[Math.floor(random()*palette.length)]).multiplyScalar(.84+.29*random());
    const base:T.Vector3[]=[],top:T.Vector3[]=[];
    for(let k=0;k<sides;k++){
      const t=rotation+2*Math.PI*(k+(random()-.5)*.35)/sides;
      const radius=size*(.67+.33*random());
      let xx=x+radius*Math.cos(t),zz=z+radius*stretch*Math.sin(t);
      const r=Math.hypot(xx/rx,zz/rz);
      if(r>.983){xx*=.983/r;zz*=.983/r;}
      const y=grade(xx,zz);
      const foot=new T.Vector3(xx,Math.max(.004,y-.53*size),zz);
      const cap=new T.Vector3(x+(xx-x)*(.6+.26*random()),
        Math.min(height*.97,y+size*(.18+.53*random())),z+(zz-z)*(.58+.3*random()));
      base.push(foot);top.push(cap);
    }
    // Broken faces meet a broad asymmetric top facet; the visible fragments never form rows.
    for(let k=0;k<sides;k++){
      const n=(k+1)%sides;
      tint.copy(shade).multiplyScalar(.9+.14*random());
      triangle(base[k],top[k],base[n],tint);triangle(top[k],top[n],base[n],tint);
      if(k>=1&&k<sides-1)triangle(top[0],top[k+1],top[k],shade);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const ore=material.clone();ore.color.setHex(0xffffff);ore.vertexColors=true;ore.flatShading=true;
  const mesh=new T.Mesh(geometry,ore);mesh.castShadow=mesh.receiveShadow=true;heap.add(mesh);
  return heap;
}
