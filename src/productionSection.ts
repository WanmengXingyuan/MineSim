import * as T from 'three';
import {actionLabels,developmentPhase,developmentPhaseProgress,productionProgress,type State,type Stope} from './engine';
import {S01_LAYOUT as L} from './s01Layout';
import {sectionAt,sequence} from './s01Rock';
import {panelBounds} from './productionBody';
import {kit} from './productionEquipment';
import {batchGalleryFixtures} from './s01RenderBudget';

// Exposed far half of the upper along-strike access. On the near side the cut
// plane reveals both the machinery and the connection back to the transverse drive.
export function upperDriftSection(map:T.Texture,k:ReturnType<typeof kit>){
  const group=new T.Group(),halfWidth=2.42,spring=2.4,crown=1.66;
  const sections:Array<[number,number]>=[[-halfWidth,0],[-halfWidth,spring]];
  for(let j=1;j<=18;j++){const a=Math.PI-j*Math.PI/36;sections.push([halfWidth*Math.cos(a),spring+crown*Math.sin(a)]);}
  const p:number[]=[],uv:number[]=[],color:number[]=[];
  const rnd=sequence(12933);
  const length=20.1,intervals=27,step=length/intervals;
  for(let i=0;i<intervals;i++)for(let j=0;j<sections.length-1;j++){
    const x=-9.2+step*i;
    const a=sections[j],b=sections[j+1];
    for(const [xx,[zz,yy]] of [[x,a],[x+step,a],[x,b],[x+step,a],[x+step,b],[x,b]] as Array<[number,[number,number]]>){
      p.push(xx,L.upperY+yy,L.upperOreZ+zz);uv.push(xx*.48,(zz+yy)*.48);
      const n=.41+.105*rnd();color.push(n,n*.97,n*.90);
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setAttribute('color',new T.Float32BufferAttribute(color,3));geo.computeVertexNormals();
  const rock=new T.Mesh(geo,new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,roughness:.97}));group.add(rock);
  // The near side is the broken edge of the exposed bedrock, tied back into the
  // intact ore beneath the heading. The retreat plane removes the mined portion.
  const bed:number[]=[],bedUv:number[]=[],shade:number[]=[];
  type Sample=[number,number,number];
  const edge=Array.from({length:intervals+1},(_,i)=>{
    const x=-9.2+i*step;
    return [[x,L.upperY+.058,L.upperOreZ-2.49],[x,L.upperY+.058,L.upperOreZ+.99+.14*rnd()],
      [x,L.upperY-.53-.37*rnd(),L.upperOreZ-.04],[x,L.upperY-.75,L.upperOreZ-2.49]] as Sample[];
  });
  for(let i=0;i<intervals;i++)for(let j=0;j<3;j++){
    const a=edge[i],b=edge[i+1];
    for(const v of [a[j],b[j+1],b[j],a[j],a[j+1],b[j+1]]){
      bed.push(...v);bedUv.push(v[0]*.38,(v[2]+v[1]*.65)*.38);
      const a=(j===0?.56:.39)+.05*Math.sin(v[0]*2.4);shade.push(a,a*.99,a*.90);
    }
  }
  const base=new T.BufferGeometry();base.setAttribute('position',new T.Float32BufferAttribute(bed,3));
  base.setAttribute('uv',new T.Float32BufferAttribute(bedUv,2));base.setAttribute('color',new T.Float32BufferAttribute(shade,3));base.computeVertexNormals();
  const bedrock=new T.Mesh(base,new T.MeshStandardMaterial({map,vertexColors:true,roughness:1,side:T.DoubleSide}));
  bedrock.receiveShadow=true;group.add(bedrock);
  for(let x=-7.6;x<9;x+=3.3){
    k.box(group,k.steel,[x,L.upperY+2.85,L.upperOreZ-halfWidth+.08],[.25,.23,.12]);
    k.box(group,k.emissive,[x,L.upperY+3.23,L.upperOreZ-1.90],[.43,.07,.13]);
  }
  k.cylinder(group,k.steel,[-9,L.upperY+2.24,L.upperOreZ-2.17],[10.4,L.upperY+2.24,L.upperOreZ-2.17],.059);
  batchGalleryFixtures(group);
  const retreat=new T.Plane(new T.Vector3(1,0,0),20);
  const owned=new Map<T.Material,T.Material>();
  group.traverse(obj=>{
    if(!(obj instanceof T.Mesh)||Array.isArray(obj.material))return;
    let m=owned.get(obj.material);
    if(!m){m=obj.material.clone();m!.clippingPlanes=[retreat];m!.clipShadows=true;owned.set(obj.material,m!);}
    obj.material=m;
  });
  return {group,update(prep:number,start:number){
    group.scale.x=T.MathUtils.smoothstep(prep,.56,1);retreat.constant=-start;
  }};
}

export function createReleaseTrace(seed:number,oreColor:number){
  const rnd=sequence(seed),count=70;
  const ore=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.87}),count);
  ore.name='崩落矿石下移';ore.castShadow=false;ore.receiveShadow=true;ore.frustumCulled=false;
  ore.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const stone=Array.from({length:count},(_,i)=>{
    const shade=new T.Color(oreColor).lerp(new T.Color(0x76776d),rnd()*.8);ore.setColorAt(i,shade);
    return {across:rnd(),z:rnd(),y:2.8+rnd()*21,delay:rnd()*.4,angle:rnd()*6.28,r:.12+rnd()**1.1*.42};
  });
  const pose=new T.Object3D();
  let cachedState:State|undefined,age=Infinity;
  function update(st:Stope,state:State,t:number,developmentProgress=developmentPhaseProgress(st)){
    const development=developmentPhase(st)==='blast';
    if(cachedState!==state){
      cachedState=state;
      const entry=st.stage==='ventilating'&&st.broken>0?state.logs.find(row=>
        row.text.startsWith(`${st.id} · 第 ${productionProgress(st).released} 分区回采`)||
        row.text===st.id+' · '+actionLabels.blast||row.text===st.id+' · 回采本分区'):null;
      age=entry?state.time-entry.time:Infinity;
    }
    const elapsed=development?developmentProgress*2.55:age+t-state.time;ore.visible=elapsed<2.75&&elapsed>=0;
    if(!ore.visible)return;
    const panel=productionProgress(st).released;
    if(!development&&panel<1){ore.visible=false;return;}
    const index=development?0:panel;
    const low=panelBounds[index],high=panelBounds[index+1];ore.count=0;
    for(const chip of stone){
      const s=sectionAt(chip.y),startX=s.rx*T.MathUtils.lerp(low+.035,high-.035,chip.across)*.88;
      const heading=development&&st.job?.kind==='prepare';
      const falling=Math.max(0,elapsed-chip.delay),y=(heading?1.3+chip.y*.13:chip.y)-7.4*falling*falling;
      if(y<=(heading?.18:1.4)) continue;
      const bottom=sectionAt(y),taper=bottom.rx/s.rx;
      if(heading)pose.position.set((chip.across-.5)*4.2,y,11+3.5*chip.z);
      else pose.position.set(startX*taper,y,bottom.z+(chip.z-.55)*bottom.rz*.58);
      pose.rotation.set(chip.angle+.61*falling,chip.angle*2+.67*falling,chip.angle);
      pose.scale.set(chip.r,chip.r*.79,chip.r*.88);pose.updateMatrix();ore.setMatrixAt(ore.count++,pose.matrix);
    }
    ore.instanceMatrix.needsUpdate=true;
  }
  return {ore,update};
}
