import * as T from 'three';
import {S01_LAYOUT as L} from './s01Layout';
import {brokenOrePile} from './s01MuckPile';
import {productionProgress,type Stope} from './engine';
import {stopeGeology} from './geology';
import {faceHeight,faceZ,headingPlug,panelBounds,productionBody,upperOpening,type Exposure} from './productionBody';
import {sectionAt} from './s01Rock';

type Profile=ReturnType<typeof stopeGeology>;

function topSurface(profile:Profile,exposure:Exposure,lo:number,hi:number,material:T.Material){
  const count=36,geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array((count+1)*2*3),3);
  const uv=new T.BufferAttribute(new Float32Array((count+1)*2*2),2);
  const indices=[];
  for(let i=0;i<count;i++){const v=i*2;indices.push(v,v+1,v+2,v+1,v+3,v+2);}
  geo.setAttribute('position',pos);geo.setAttribute('uv',uv);geo.setIndex(indices);
  const mesh=new T.Mesh(geo,material);mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;
  const width=Math.min(.987,Math.max(.83,.93*profile.widthFactor));
  function update(y:number){
    const s=sectionAt(y),stop=exposure==='transverse'?Math.min(.014,hi):hi;
    for(let i=0;i<=count;i++){
      const t=T.MathUtils.lerp(lo,stop,i/count),x=s.rx*t*width,rz=s.rz*Math.sqrt(Math.max(0,1-t*t))*.957;
      const front=exposure==='longitudinal'?.095:rz;
      for(const k of [0,1]){
        const z=s.z+(k===0?-rz:front);
        pos.setXYZ(i*2+k,x,y,z);uv.setXY(i*2+k,x*.4,z*.4);
      }
    }
    pos.needsUpdate=true;uv.needsUpdate=true;geo.computeVertexNormals();
  }
  update(0);return {mesh,update};
}

export function createContents(map:T.Texture,exposure:Exposure,profile:Profile) {
  const group=new T.Group();
  const oreMat=new T.MeshStandardMaterial({map,vertexColors:true,metalness:.22,roughness:.79,side:T.DoubleSide});
  const driveCompletion={value:0};
  upperOpening(oreMat,driveCompletion);
  const slotClip=new T.Plane(new T.Vector3(0,1,0),1),fillClip=new T.Plane(new T.Vector3(0,-1,0),0);
  const starter=oreMat.clone();upperOpening(starter,driveCompletion);starter.clippingPlanes=[slotClip];starter.clipShadows=true;
  const panels=panelBounds.slice(0,-1).map((from,i)=>{
    const geo=productionBody(profile,exposure,from,panelBounds[i+1]);
    const ore=new T.Mesh(geo,i===0?starter:oreMat);ore.name=i===0?'切割空间内原岩':`第${i}回采单元`;
    ore.castShadow=ore.receiveShadow=true;group.add(ore);return ore;
  });
  const rawFace=new T.MeshStandardMaterial({map,color:profile.oreColor,roughness:.86,side:T.DoubleSide});
  const slotCrown=topSurface(profile,exposure,panelBounds[0],panelBounds[1],rawFace);
  group.add(slotCrown.mesh);
  const paste=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.98,side:T.DoubleSide,
    clippingPlanes:[fillClip],clipShadows:true});
  const fill=new T.Mesh(productionBody(profile,exposure,-1,1,0,faceHeight,true),paste);
  fill.name='嗣后充填体';fill.castShadow=fill.receiveShadow=true;group.add(fill);
  const topMat=new T.MeshStandardMaterial({map,color:0x9ca8a5,roughness:.86,side:T.DoubleSide});
  const fillTop=topSurface(profile,exposure,-1,1,topMat);group.add(fillTop.mesh);
  const plugMat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.97,side:T.DoubleSide});
  const plugs=exposure==='longitudinal'?[]:[false,true].map(upper=>{
    const y=upper?L.upperY:0,z=faceZ(1,upper);
    const g=headingPlug(exposure==='transverse',upper?5.94:6.56,upper?4.95:5.32,profile.seed%73);
    const mesh=new T.Mesh(g,plugMat);mesh.position.set(0,y,z);group.add(mesh);
    mesh.name=upper?'上分段采准掌子面':'底部穿脉掌子面';mesh.castShadow=mesh.receiveShadow=true;
    return {mesh,upper};
  });
  const pile=brokenOrePile(map);group.add(pile.group);
  let lastCut=-1,lastFill=-1;
  function update(st:Stope){
    const p=productionProgress(st);driveCompletion.value=p.prep;
    for(const {mesh,upper} of plugs){
      mesh.visible=p.prep<1;mesh.scale.z=Math.max(.002,faceZ(p.prep,upper)-faceZ(1,upper));
    }
    panels.forEach((mesh,index)=>{mesh.visible=mesh.geometry.hasAttribute('position')&&(index===0?p.cut<1:index>p.released);});
    if(p.cut!==lastCut){
      lastCut=p.cut;slotClip.constant=-p.cut*faceHeight;
      slotCrown.mesh.visible=p.cut>0&&p.cut<1;
      if(slotCrown.mesh.visible)slotCrown.update(p.cut*faceHeight);
    }
    pile.update(st.broken);
    fill.visible=fillTop.mesh.visible=p.fill>0;
    if(p.fill!==lastFill){
      lastFill=p.fill;fillClip.constant=faceHeight*p.fill;
      if(p.fill>0)fillTop.update(faceHeight*p.fill);
    }
    paste.color.setRGB(.67+.31*p.cure,.79+.19*p.cure,.83+.12*p.cure);
    topMat.color.setRGB(.38+.25*p.cure,.49+.20*p.cure,.47+.20*p.cure);
  }
  return {group,update};
}
