import * as T from 'three';
import {rockNoise,sequence} from './s01Rock';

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

export function brokenOrePile(map:T.Texture) {
  const group=new T.Group(),stock=new T.Group();
  // The drawpoint toe remains accessible as the pile recedes; its back and crest contract.
  group.position.z=noseZ;group.add(stock);
  const bed=new T.Mesh(bedGeometry(),new T.MeshStandardMaterial({map,vertexColors:true,roughness:.99}));
  bed.castShadow=bed.receiveShadow=true;stock.add(bed);
  const stone=new T.MeshStandardMaterial({map,roughness:.90,metalness:.075,flatShading:true});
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
  let last=-1;
  return {group,update(amount:number){
    if(amount===last)return;
    last=amount;
    group.visible=amount>0;
    stock.scale.setScalar(Math.cbrt(Math.max(0,amount)/600));
  }};
}
