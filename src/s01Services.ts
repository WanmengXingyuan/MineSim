import * as T from 'three';
import {S01_LAYOUT as L} from './s01Layout';
import {sequence} from './s01Rock';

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
  const road=new T.MeshStandardMaterial({map:rock,color:0x6c7373,roughness:.97});
  function gravel(w:number,d:number,x:number,y:number,z:number){
    const geo=new T.PlaneGeometry(w,d);geo.rotateX(-Math.PI/2);
    const uv=geo.attributes.uv,pos=geo.attributes.position;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(pos.getX(i)+x)*.68,(pos.getZ(i)+z)*.68);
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
  const scars=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial({color:0x4b5254,roughness:.95,transparent:true,opacity:.57,depthWrite:false}),600);
  const pose=new T.Object3D();let used=0;
  for(const longitudinal of [true,false]){
    const start=longitudinal?L.passX:3,end=longitudinal?13:L.transferZ;
    for(let t=start;t<end;t+=.73)for(const side of [-1,1]){
      const pos=side*(longitudinal?1.12:.91)+Math.sin(t*.28)*.22;
      if(longitudinal&&Math.abs(t-throatX)<throatHalfX+.3)continue;
      pose.position.set(longitudinal?t:pos,.064,longitudinal?L.transferZ+pos:t);
      pose.rotation.set(-Math.PI/2,0,(longitudinal?0:Math.PI*.5)+side*.34);
      pose.scale.set(.28+rnd()*.22,.07+rnd()*.08,1);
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
  function lamp(x:number,y:number,z:number,angle=0){
    const frame=block(.96,.26,.34,x,y,z,steel);frame.rotation.y=angle;
    const lens=block(.79,.15,.35,x,y-.12,z,lit);lens.rotation.y=angle;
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
    const point=new T.PointLight(softened,intensity*.46,20,2);point.position.set(x,y-.42,z+.25);parent.add(point);
  });
  const frost=new T.PointLight(0xadc8db,69,23,2);frost.position.set(1,3.4,21.5);parent.add(frost);
  function sign(text:string,sub:string,x:number,y:number,z:number,yaw:number,width:number){
    const m=new T.Mesh(new T.PlaneGeometry(width,width*.375),new T.MeshStandardMaterial({map:enamelSign(text,sub),roughness:.64,metalness:.24,side:T.DoubleSide}));
    m.position.set(x,y,z);m.rotation.y=yaw;parent.add(m);
  }
  sign('S-01','出矿点',-2.87,2.05,5.3,Math.PI/2,1.8);
  sign('−240','运输中段',-11.2,2.3,L.transferZ-3.53,0,2.65);
  sign('ORE PASS','溜井 · 至井底矿仓',throatX,2.16,L.transferZ-3.53,0,2.68);
  const stone=new T.InstancedMesh(new T.IcosahedronGeometry(1),mat(0x7a7770),120);
  for(let i=0;i<120;i++){
    const cross=i<53,side=rnd()>.5?1:-1;
    pose.position.set(cross?side*(2.68+rnd()*.34):L.passX+rnd()*58,.13,cross?rnd()*20:L.transferZ+side*(3.03+rnd()*.62));
    const s=.04+rnd()*.15;pose.scale.set(s*1.4,s*.65,s);pose.rotation.set(rnd(),rnd()*3,rnd());pose.updateMatrix();stone.setMatrixAt(i,pose.matrix);
  }
  parent.add(stone);
}
