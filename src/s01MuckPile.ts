import * as T from 'three';
import {rockNoise,sequence} from './s01Rock';
import type {Exposure} from './productionBody';
import {panelBounds} from './panelLayout';
import {S01_LAYOUT as L} from './s01Layout';

const noseZ=1.0;
const centreZ=-2.05;
const radiusX=5.65, radiusZ=noseZ-centreZ;

function pileHeight(x:number,z:number){
  const radial=Math.hypot(x/radiusX,(z-centreZ)/radiusZ);
  if(radial>=1)return 0;
  const ridge=1.0-radial;
  const ledge=rockNoise(x*1.11+.7,z*.95,3)*.32+rockNoise(x*.56,z*.65,2)*.25;
  return ridge*(4.4+ledge)+.29*Math.sin(2.1*x+z)*ridge*Math.min(1,radial*3);
}

function bedGeometry(){
  const rings=15,angles=70,positions:number[]=[],uv:number[]=[],colors:number[]=[],idx:number[]=[];
  const iron=new T.Color('#85694f'),shadow=new T.Color('#626263');
  function addVertex(x:number,z:number){
    const y=pileHeight(x,z), t=rockNoise(x*1.15,z*1.18,5);
    const c=shadow.clone().lerp(iron,.26+.61*t);
    positions.push(x,y,z-noseZ);uv.push(x*.79,z*.82+y*.2);colors.push(c.r,c.g,c.b);
  }
  addVertex(0,centreZ);
  for(let j=1;j<=rings;j++)for(let i=0;i<angles;i++){
    const a=i*Math.PI*2/angles,r=j/rings;
    addVertex(Math.cos(a)*r*radiusX,centreZ+Math.sin(a)*r*radiusZ);
    const k=1+(j-1)*angles+i,n=1+(j-1)*angles+(i+1)%angles;
    if(j===1)idx.push(0,n,k);
    else idx.push(k-angles,n,k,k-angles,n-angles,n);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(idx);g.computeVertexNormals();
  return g;
}

// Seven nonuniform, fractured solids share one draw per shape. Each node at a given
// position gets the same displacement so the triangulated rock is watertight.
function fragmentGeometry(seed:number){
  const rand=sequence(seed),geometry=new T.IcosahedronGeometry(1,1);
  const pos=geometry.attributes.position, uv=geometry.attributes.uv;
  const direction=new T.Vector3(rand()-.5,rand()*.58+.2,rand()-.5).normalize();
  const cutA=.57+.28*rand(),cutB=.67+.23*rand();
  const node=new T.Vector3();
  for(let i=0;i<pos.count;i++){
    node.fromBufferAttribute(pos,i);
    const texture=rockNoise(node.x*3+.04*seed,node.y*3+8,node.z*2.6+2.5);
    node.multiplyScalar(.85+.33*texture);
    const d=node.dot(direction);
    if(d>cutA)node.addScaledVector(direction,cutA-d);
    if(d< -cutB)node.addScaledVector(direction,-cutB-d);
    pos.setXYZ(i,node.x,node.y,node.z);
    uv.setXY(i,node.x*.51+node.z*.23,node.y*.51+node.z*.16);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Intersect the actual heap with the active specimen plane. A rock-textured
// face closes the exposed bed under its irregular surface down to the floor.
function heapSection(bed:T.BufferGeometry,plane:T.Plane,longitudinal:boolean,map:T.Texture) {
  const geo=new T.BufferGeometry();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({map,color:0x956f4c,side:T.DoubleSide,roughness:.98}));
  mesh.name='碎矿堆剖切面';mesh.receiveShadow=true;
  const point=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
  function update(world:T.Matrix4){
    const pos=bed.getAttribute('position'),idx=bed.index!,positions:number[]=[],uv:number[]=[];
    function vertex(v:T.Vector3,floor=false){
      const y=floor?0:v.y,z=floor&&longitudinal?.095:v.z;
      positions.push(v.x,y,z);uv.push((longitudinal?v.x:z)*.77,y*.77);
    }
    for(let i=0;i<idx.count;i+=3){
      const hit:T.Vector3[]=[];
      for(let side=0;side<3;side++){
        a.fromBufferAttribute(pos,idx.getX(i+side)).applyMatrix4(world);
        b.fromBufferAttribute(pos,idx.getX(i+(side+1)%3)).applyMatrix4(world);
        const da=plane.distanceToPoint(a),db=plane.distanceToPoint(b);
        if((da>=0)===(db>=0))continue;
        hit.push(point.copy(a).lerp(b,da/(da-db)).clone());
      }
      if(hit.length!==2)continue;
      const [p,q]=hit;
      vertex(p);vertex(q);vertex(p,true);vertex(q);vertex(q,true);vertex(p,true);
    }
    const next=new T.BufferGeometry();
    next.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    next.setAttribute('uv',new T.Float32BufferAttribute(uv,2));next.computeVertexNormals();
    mesh.geometry.dispose();mesh.geometry=next;
  }
  return {mesh,update};
}

export function brokenOrePile(map:T.Texture,exposure:Exposure) {
  const group=new T.Group(),stock=new T.Group();
  group.name='底部出矿堆';stock.name='出矿点碎矿';
  group.add(stock);stock.matrixAutoUpdate=false;
  const bed=new T.Mesh(bedGeometry(),new T.MeshStandardMaterial({map,vertexColors:true,roughness:.99}));
  bed.castShadow=bed.receiveShadow=true;stock.add(bed);
  const stone=new T.MeshStandardMaterial({map,roughness:.90,metalness:.075,flatShading:true});
  let section:ReturnType<typeof heapSection>|undefined;
  if(exposure!=='interior'){
    const longitudinal=exposure==='longitudinal';
    const plane=longitudinal?new T.Plane(new T.Vector3(0,L.upperOreZ/L.upperY,-1),.095).normalize():
      new T.Plane(new T.Vector3(-1,0,0),0);
    stone.clippingPlanes=bed.material.clippingPlanes=[plane];
    stone.clipShadows=bed.material.clipShadows=true;
    section=heapSection(bed.geometry,plane,longitudinal,map);group.add(section.mesh);
  }
  const rand=sequence(7711),pose=new T.Object3D(),v=new T.Vector3(),tint=new T.Color();
  for(let k=0;k<7;k++){
    const geometry=fragmentGeometry(121+k*251);
    const blocks=new T.InstancedMesh(geometry,stone,104);
    const pos=geometry.attributes.position;
    for(let i=0;i<blocks.count;i++){
      const r=Math.sqrt(rand())*.985,a=2*Math.PI*rand();
      const x=radiusX*r*Math.cos(a),z=centreZ+radiusZ*r*Math.sin(a);
      // A broad distribution of coarse fragments and smaller gravel forms an interlocking surface.
      const size=.068+.49*rand()**2;
      pose.scale.set(size*(.87+.58*rand()),size*(.51+.54*rand()),size*(.76+.42*rand()));
      pose.rotation.set(rand()*1.3,rand()*Math.PI*2,rand()*1.2);
      pose.position.set(0,0,0);pose.updateMatrix();
      let bottom=Infinity;
      for(let vi=0;vi<pos.count;vi++)bottom=Math.min(bottom,v.fromBufferAttribute(pos,vi).applyMatrix4(pose.matrix).y);
      const embed=Math.min(-bottom*.75,size*.44);
      pose.position.set(x,Math.max(0,pileHeight(x,z)-bottom-embed),z-noseZ);pose.updateMatrix();
      blocks.setMatrixAt(i,pose.matrix);
      const grade=rand();
      tint.set(grade<.14?0x8e7860:grade<.23?0x96855e:grade<.64?0x78736c:0x656a6b);
      tint.multiplyScalar(.83+.29*rand());blocks.setColorAt(i,tint);
    }
    blocks.castShadow=blocks.receiveShadow=true;stock.add(blocks);
  }
  let last=-1,lastPanel=-1;
  return {group,update(amount:number,panel:number,legacy:boolean){
    const source=legacy?0:panel;
    if(amount===last&&source===lastPanel)return;
    last=amount;lastPanel=source;
    group.visible=amount>0;
    if(!group.visible)return;
    const q=Math.cbrt(amount/200),base=Math.min(1,q);
    const centre=source?(panelBounds[source]+panelBounds[source+1])*.5:0;
    // The lip of the shared drawpoint stays within the scoop envelope. Higher
    // fragments lean back toward the panel that actually supplied this load.
    stock.matrix.set(.355*base,1.08*centre*base,0,0,
      0,.70*q,0,0, 0,0,.36*base,.65, 0,0,0,1);
    stock.matrixWorldNeedsUpdate=true;
    section?.update(stock.matrix);
  }};
}
