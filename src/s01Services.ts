import * as T from 'three';
import {S01_LAYOUT as L} from './s01Layout';
import {rockNoise,sequence} from './s01Rock';
import {haulRoadMaterial} from './s01Materials';

function enamelSign(text:string,sub:string){
  const c=document.createElement('canvas');c.width=512;c.height=192;
  const ctx=c.getContext('2d')!;
  ctx.fillStyle='#d9be89';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#293032';ctx.fillRect(8,8,496,176);
  ctx.fillStyle='#e0b765';ctx.fillRect(17,16,9,159);
  ctx.font='bold 74px "Segoe UI",sans-serif';ctx.fillStyle='#f1ede0';ctx.fillText(text,43,93);
  ctx.font='33px "Microsoft YaHei",sans-serif';ctx.fillStyle='#c6cbc3';ctx.fillText(sub,45,149);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;return texture;
}
export function addServices(parent:T.Group,rock:T.Texture){
  const mat=(hex:number,r=.78,m=.1)=>new T.MeshStandardMaterial({color:hex,roughness:r,metalness:m});
  const steel=mat(0x526169,.62,.55), cable=mat(0x292c30), duct=mat(0x65777d,.68,.42);
  const curb=mat(0x7b796a),warning=mat(0xdfad55),rims=mat(0x394750);
  const lit=new T.MeshStandardMaterial({color:0xe2dab9,emissive:0xf0cb91,emissiveIntensity:.79,roughness:.48});
  function block(w:number,h:number,d:number,x:number,y:number,z:number,material:T.Material){
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
  }
  function pipe(a:[number,number,number],b:[number,number,number],r:number,m:T.Material){
    const start=new T.Vector3(...a),end=new T.Vector3(...b),delta=end.clone().sub(start);
    const mesh=new T.Mesh(new T.CylinderGeometry(r,r,delta.length(),10),m);mesh.position.copy(start).lerp(end,.5);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());parent.add(mesh);
  }
  const road=haulRoadMaterial(), dust=new T.Color('#a29c8c'),wheelPath=new T.Color('#746f60');
  function lane(x:number,z:number,alongZ:boolean) {
    const t=alongZ?z:x,across=alongZ?x:z-L.transferZ;
    const run=alongZ?z<L.transferZ&&z>1:x<L.transferZ;
    if(!run)return 0;
    const wander=.28*(rockNoise(t*.21,0,9)-.5)+.32*Math.sin(t*.19);
    const width=alongZ?.92:1.12;
    const distance=Math.abs(Math.abs(across-wander)-width);
    return Math.exp(-distance*distance/(alongZ?.16:.23));
  }
  function gravel(w:number,d:number,x:number,y:number,z:number){
    const geo=new T.PlaneGeometry(w,d,Math.max(1,Math.ceil(w/.46)),Math.max(1,Math.ceil(d/.46)));
    geo.rotateX(-Math.PI/2);
    const uv=geo.attributes.uv,pos=geo.attributes.position,tints:number[]=[];
    for(let i=0;i<uv.count;i++){
      const xx=pos.getX(i)+x,zz=pos.getZ(i)+z;
      uv.setXY(i,xx*.62,zz*.62);
      const contact=y<L.upperY?Math.max(lane(xx,zz,true),lane(xx,zz,false)):0;
      const mix=.12+.72*contact;
      const shade=dust.clone().lerp(wheelPath,mix);
      shade.multiplyScalar(.80+.22*rockNoise(xx*.9,0,zz*.8)+.13*rockNoise(xx*.21,0,zz*.18));
      tints.push(shade.r,shade.g,shade.b);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
    const m=new T.Mesh(geo,road);m.position.set(x,y,z);m.receiveShadow=true;parent.add(m);
  }
  // Slight lift avoids coplanar floor flicker. Dressed running surface follows the transport centre lines.
  gravel(6.2,26.1,0,.032,12.7);
  const throatX=L.passX+L.grateOffsetX, throatHalfX=2.15,throatHalfZ=2.35;
  const lo=throatX-throatHalfX,hi=throatX+throatHalfX;
  const west=L.passX-4.8,east=14.5;
  gravel(lo-west,7.35,(lo+west)/2,.036,L.transferZ);
  gravel(east-hi,7.35,(hi+east)/2,.036,L.transferZ);
  const sideWidth=7.35/2-throatHalfZ;
  for(const side of [-1,1])gravel(hi-lo,sideWidth,throatX,.036,L.transferZ+side*(throatHalfZ+sideWidth/2));
  gravel(10,6,4.7,.042,20.7);
  gravel(5.54,25.7,0,L.upperY+.08,12.1);
  const rnd=sequence(30811);
  const scars=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial({color:0x49483e,roughness:.97,transparent:true,opacity:.25,depthWrite:false}),700);
  const pose=new T.Object3D();let used=0;
  for(const longitudinal of [true,false]){
    const start=longitudinal?L.passX:3,end=longitudinal?13:L.transferZ;
    for(let t=start;t<end;t+=.44)for(const side of [-1,1]){
      const pos=side*(longitudinal?1.12:.92)+Math.sin(t*.19)*.32;
      if(rnd()<.31)continue;
      if(longitudinal&&Math.abs(t-throatX)<throatHalfX+.3)continue;
      pose.position.set(longitudinal?t:pos,.064,longitudinal?L.transferZ+pos:t);
      pose.rotation.set(-Math.PI/2,0,(longitudinal?0:Math.PI*.5)+side*.34);
      pose.scale.set(.21+rnd()*.09,.05+rnd()*.06,1);
      pose.updateMatrix();scars.setMatrixAt(used++,pose.matrix);
    }
  }
  scars.count=used;parent.add(scars);
  // Service lines sit on one side of the crosscut to keep sight lines open through the junction.
  pipe([-1.64,4.36,6.5],[-1.64,4.36,19.5],.35,duct);
  for(let z=6.7;z<19.6;z+=1.65){
    pipe([-1.64,4.36,z-.042],[-1.64,4.36,z+.042],.374,rims);
    pipe([-1.64,4.58,z],[-1.64,5.17,z],.042,steel);
  }
  for(const y of [2.64,2.86,3.08])pipe([-2.98,y,6.5],[-2.98,y,19.5],.055,cable);
  for(let z=6.7;z<19.6;z+=3.15){
    block(.54,.75,.22,-3.09,2.86,z,steel);
    block(.42,.15,.66,-2.88,1.04,z,curb);
  }
  for(let x=L.passX+1;x<=-4;x+=5.8){
    block(.32,.73,.22,x,2.8,L.transferZ-3.55,steel);
    block(.6,.7,.13,x,1.1,L.transferZ-3.62,warning);
    block(.58,.18,.18,x,1.19,L.transferZ-3.54,rims);
  }
  pipe([L.passX,3.1,L.transferZ-3.3],[-4.3,3.1,L.transferZ-3.3],.085,cable);
  pipe([L.passX,3.42,L.transferZ-3.21],[-4.3,3.42,L.transferZ-3.21],.078,steel);
  // The truck tips through the traffic-bearing grizzly. The rock shell and road
  // have matching openings so the grate retains real depth in either camera.
  const liner=mat(0x283037,.86,.37);
  block(4.05,.15,4.46,throatX,-1.83,L.transferZ,liner);
  for(const side of [-1,1]){
    block(.13,1.85,4.63,throatX+side*2.03,-.91,L.transferZ,liner);
    block(4.16,1.85,.13,throatX,-.91,L.transferZ+side*2.23,liner);
    block(.17,.14,4.85,throatX+side*2.12,.007,L.transferZ,steel);
    block(4.32,.14,.17,throatX,.007,L.transferZ+side*2.31,steel);
    block(4.1,.22,.14,throatX,-.23,L.transferZ+side*1.17,rims);
  }
  for(let x=-1.9;x<=2;x+=.39)block(.105,.17,4.54,throatX+x,-.018,L.transferZ,steel);
  // Deck plates span the opening under both 0.54 m tyres. The centre remains an open grizzly.
  const wheelDeck=mat(0x737878,.58,.54);
  for(const side of [-1,1])block(4.38,.142,.63,throatX,.003,L.transferZ+side*1.06,wheelDeck);
  function lamp(x:number,y:number,z:number,angle=0){
    const fixture=new T.Group();fixture.position.set(x,y,z);fixture.rotation.y=angle;parent.add(fixture);
    function part(w:number,h:number,d:number,px:number,py:number,pz:number,material:T.Material) {
      const item=new T.Mesh(new T.BoxGeometry(w,h,d),material);
      item.position.set(px,py,pz);fixture.add(item);
    }
    part(1.0,.17,.40,0,0,0,steel);
    part(.83,.06,.30,0,-.108,0,lit);
    for(const side of [-1,1])part(.98,.048,.035,0,-.142,side*.176,rims);
    for(const edge of [-.41,.0,.41])part(.035,.03,.38,edge,-.147,0,rims);
  }
  const lights:Array<[number,number,number,number,number]>=[
    [-2.4,3.53,7.1,135,0xffc388],[-2.4,3.53,13.5,122,0xffc793],
    [-5.7,4.75,22.2,190,0xffca91],[-20.5,4.75,22.2,165,0xffd3a1],[-40,4.75,22.2,162,0xffc58e],
    [-2,L.upperY+3.4,8.3,105,0xffdfae]];
  lights.forEach(([x,y,z,intensity,color],i)=>{
    if(i<2||i===5)pipe([x,y,z],[x-.88,y+.16,z],.06,steel);
    else pipe([x,y,z],[x,y+.43,z-1.07],.065,steel);
    lamp(x,y,z,i<2?Math.PI/2:0);
    const softened=new T.Color(color).lerp(new T.Color(0xd2dde1),.50);
    const point=new T.PointLight(softened,intensity*.36,20,2);point.position.set(x,y-.38,z+.15);parent.add(point);
    // The diffuser is visible from the camera; a separate low-glare wash reaches the floor and plant.
    if(i===0 || i===2 || i===4){
      const wash=new T.SpotLight(softened,i===0?50:104,17,.92,.83,2);
      wash.position.set(x,y-.25,z);
      wash.target.position.set(i===4?throatX:i===2?.3:.1,.68,i===4?L.transferZ:i===2?23.6:5.0);
      parent.add(wash,wash.target);
    }
  });
  const frost=new T.PointLight(0xadc8db,69,23,2);frost.position.set(1,3.4,21.5);parent.add(frost);
  function sign(text:string,sub:string,x:number,y:number,z:number,yaw:number,width:number){
    const m=new T.Mesh(new T.PlaneGeometry(width,width*.375),new T.MeshStandardMaterial({map:enamelSign(text,sub),roughness:.64,metalness:.24,side:T.DoubleSide}));
    m.position.set(x,y,z);m.rotation.y=yaw;parent.add(m);
  }
  sign('S-01','出矿点',-2.87,2.05,5.3,Math.PI/2,1.8);
  sign('−240','运输中段',-11.2,2.3,L.transferZ-3.53,0,2.65);
  sign('ORE PASS','溜井 · 至井底矿仓',throatX,2.16,L.transferZ-3.53,0,2.68);
  // The blast-rock toe is modelled separately in createContents. These smaller chips
  // collect on road shoulders and sit partially embedded in the dressed surface.
  const shoulderMaterial=new T.MeshStandardMaterial({map:rock,roughness:.96});
  const chips=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),shoulderMaterial,330);
  const chipShade=new T.Color();
  for(let i=0;i<chips.count;i++){
    const cross=i<130,side=rnd()>.5?1:-1;
    const size=.028+rnd()**2*.15;
    const xx=cross?side*(2.49+rnd()*.57):L.passX+rnd()*58;
    const zz=cross?2+rnd()*17:L.transferZ+side*(2.95+rnd()*.61);
    const radiusY=size*(.34+.27*rnd());
    pose.position.set(xx,.042+radiusY*.48,zz);pose.scale.set(size*(.9+.8*rnd()),radiusY,size*(.7+.55*rnd()));
    pose.rotation.set(0,rnd()*Math.PI,0);pose.updateMatrix();chips.setMatrixAt(i,pose.matrix);
    chipShade.setHSL(.09+rnd()*.05,.075+rnd()*.13,.24+rnd()*.15);chips.setColorAt(i,chipShade);
  }
  chips.receiveShadow=true;parent.add(chips);
}
