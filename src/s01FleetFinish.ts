import * as T from 'three';

type Point = [number, number, number];
const metal = (color: number, roughness: number, metalness = .2) =>
  new T.MeshStandardMaterial({color, roughness, metalness});

function attach(parent: T.Group, g: T.BufferGeometry, material: T.Material, at: Point) {
  const mesh = new T.Mesh(g,material);
  mesh.position.set(...at);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function plate(parent: T.Group, size: Point, at: Point, mat: T.Material) {
  return attach(parent,new T.BoxGeometry(...size),mat,at);
}
function tube(parent: T.Group, a: Point, b: Point, radius: number, mat: T.Material) {
  const from=new T.Vector3(...a), to=new T.Vector3(...b);
  const axis=to.clone().sub(from);
  const rod=attach(parent,new T.CylinderGeometry(radius,radius,axis.length(),8),mat,a);
  rod.position.lerp(to,.5);
  rod.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
  return rod;
}

/** Rounded shoulder, recessed side wall and continuous running band on the same axle as the lugs. */
export function tireCasing(radius: number, width: number) {
  const profile = [[.44,-.48],[.72,-.51],[.84,-.49],[.94,-.40],[.966,-.28],
    [.966,.28],[.94,.40],[.84,.49],[.72,.51],[.44,.48],[.44,-.48]];
  return new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r*radius,z*width)),36);
}

/** The barrel pivots on the chassis. The moving pin is fixed to the boom in its local space. */
export function createLiftCylinders(front:T.Group,boom:T.Group) {
  const barrelMat=metal(0x65706e,.62,.47), chrome=metal(0xbec7c6,.27,.66), seal=metal(0x303435,.85,.14);
  const up=new T.Vector3(0,1,0), pin=new T.Vector3(), delta=new T.Vector3();
  const barrelLength=1.34;
  const rams=[-1,1].map(sign=>{
    const arm=new T.Group(), anchor=new T.Vector3(1.25,.94,sign*.64);
    arm.position.copy(anchor); front.add(arm);
    attach(arm,new T.CylinderGeometry(.094,.105,barrelLength,14),barrelMat,[0,barrelLength/2,0]);
    attach(arm,new T.CylinderGeometry(.118,.118,.10,14),seal,[0,barrelLength-.02,0]);
    const rod=attach(arm,new T.CylinderGeometry(.059,.059,1,14),chrome,[0,0,0]);
    const movingPin=new T.Vector3(2.20,.05,sign*.64);
    const boss=attach(boom,new T.CylinderGeometry(.113,.113,.15,14),barrelMat,[2.20,.05,sign*.64]);
    boss.rotation.x=Math.PI/2;
    return {arm,anchor,rod,movingPin};
  });
  return () => {
    boom.updateMatrix();
    for(const {arm,anchor,rod,movingPin} of rams){
      pin.copy(movingPin).applyMatrix4(boom.matrix);
      delta.subVectors(pin,anchor);
      const exposed=delta.length()-barrelLength;
      arm.quaternion.setFromUnitVectors(up,delta.normalize());
      rod.position.y=barrelLength+exposed*.5;
      rod.scale.y=exposed;
    }
  };
}

export function createFleetTrim() {
  const graphite=metal(0x384047,.63,.32), seat=metal(0x343d40,.96,.01);
  const trim=metal(0x9aa3a0,.58,.48), paint=metal(0xb69045,.74,.18);
  const gauge=metal(0x758883,.47,.22), orange=metal(0xd47830,.63);
  const window=new T.MeshStandardMaterial({color:0x8da6a4,transparent:true,opacity:.22,
    roughness:.30,metalness:.06,side:T.DoubleSide,depthWrite:false});

  function cab(parent: T.Group, x:number, y:number, z:number, width:number, length:number, height:number) {
    const body=new T.Group();
    body.position.set(x,y,z); parent.add(body);
    const halfL=length*.45, halfW=width*.46;
    plate(body,[length,.20,width],[0,.10,0],paint);
    plate(body,[length*.93,.055,width*.92],[0,.21,0],graphite);
    // Side door with a lower kick panel and an open upper sliding window.
    for(const side of [-1,1]){
      plate(body,[length*.93,.29,.065],[0,.35,side*halfW],paint);
      tube(body,[-halfL,.49,side*halfW],[halfL,.49,side*halfW],.025,trim);
      tube(body,[-halfL,.21,side*halfW],[-halfL*.84,height,side*halfW],.048,graphite);
      tube(body,[halfL,.21,side*halfW],[halfL*.80,height,side*halfW],.047,graphite);
      const pane=attach(body,new T.PlaneGeometry(length*.33,height-.55),window,[-length*.20,(height+.49)/2,side*halfW]);
      pane.rotation.y=side>0?0:Math.PI;
      tube(body,[-length*.025,.5,side*halfW],[-length*.025,height,side*halfW],.019,graphite);
      plate(body,[.16,.038,.042],[-length*.26,.41,side*(halfW+.04)],trim);
    }
    plate(body,[length+.14,.10,width+.12],[0,height+.025,0],paint);
    const windshield=attach(body,new T.PlaneGeometry(width*.84,height-.43),window,
      [halfL*.91,(height+.42)/2,0]);
    windshield.rotation.y=Math.PI/2;
    tube(body,[halfL*.94,.44,-halfW*.76],[halfL*.82,height*.86,halfW*.21],.013,graphite);
    // Seat, wheel and instrument console are visible through the side opening.
    plate(body,[.48,.13,.50],[-length*.12,.46,0],seat);
    const back=plate(body,[.10,.46,.47],[-length*.31,.64,0],seat);
    back.rotation.z=-.10;
    plate(body,[.11,.14,.31],[-length*.31,.93,0],seat);
    plate(body,[.22,.13,width*.68],[halfL*.64,.63,0],graphite);
    tube(body,[halfL*.67,.45,0],[halfL*.30,.73,0],.035,trim);
    const wheel=attach(body,new T.TorusGeometry(.135,.019,7,18),graphite,[halfL*.32,.73,0]);
    wheel.rotation.y=Math.PI/2; wheel.rotation.x=-.45;
    for(const zz of [-.13,.10]) plate(body,[.025,.065,.10],[halfL*.38,.70,zz],gauge);
    tube(body,[-.02,.40,halfW*.63],[.06,.61,halfW*.63],.016,trim);
    plate(body,[.055,.055,.055],[.06,.62,halfW*.63],orange);
    plate(body,[length*.50,.06,.18],[-length*.12,-.08,halfW+.08],graphite);
    for(let i=0;i<7;i++) plate(body,[.024,.018,.16],
      [-length*.33+i*length*.068,-.043,halfW+.08],trim);
  }

  function panels(loader:T.Group, truck:T.Group) {
    for(const side of [-1,1]){
      // Recessed engine cover with louvres, panel fasteners and service handle.
      plate(loader,[1.13,.37,.023],[-2.48,1.74,side*.796],graphite);
      for(let i=0;i<11;i++) {
        const slat=plate(loader,[.052,.29,.027],[-2.97+i*.098,1.75,side*.816],paint);
        slat.rotation.z=-.16;
      }
      for(const xx of [-3.15,-1.78])for(const yy of [1.24,1.48]) {
        const bolt=attach(loader,new T.CylinderGeometry(.030,.030,.025,6),trim,[xx,yy,side*.858]);
        bolt.rotation.x=Math.PI/2;
      }
      plate(truck,[.68,.25,.018],[2.92,1.45,side*.979],graphite);
      for(let i=0;i<7;i++)plate(truck,[.050,.20,.022],[2.64+i*.09,1.45,side*.994],trim);
    }
    // Rear radiator and two restrained reflective strips on the counterweight.
    plate(loader,[.032,.48,1.23],[-3.52,1.14,0],graphite);
    for(let i=0;i<6;i++)plate(loader,[.045,.033,1.15],[-3.543,.94+i*.078,0],trim);
    for(const side of [-1,1])plate(loader,[.032,.092,.22],[-3.525,1.31,side*.79],orange);
  }
  return {cab,panels};
}

/** Tileable coating used across the individual body panels. Fine scratches expose a cooler grey primer. */
function coatingTexture() {
  const size=256, data=new Uint8Array(size*size*4);
  let seed=0x741b98;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for (let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=(y*size+x)*4;
    const n=random()*8+3*Math.cos((x*2+y)*Math.PI/64)+3*Math.sin(y*Math.PI/128);
    data.set([242+n,240+n,235+n,255],i);
  }
  for(let k=0;k<130;k++) {
    const x=Math.floor(random()*size), y=Math.floor(random()*size);
    const dx=.35+random()*.62, dy=(random()-.50)*1.25;
    const length=2+Math.floor(random()**3*42);
    for(let s=0;s<length;s++){
      if(random()<.2)continue;
      const xx=(size+Math.floor(x+s*dx))%size, yy=(size+Math.floor(y+s*dy))%size;
      const intensity=Math.floor(151+random()*52);
      data.set([intensity,intensity+5,intensity+11,255],(yy*size+xx)*4);
    }
  }
  const texture=new T.DataTexture(data,size,size,T.RGBAFormat);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.colorSpace=T.SRGBColorSpace;
  texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
  texture.anisotropy=4;texture.needsUpdate=true;
  return texture;
}

/** Object-space dust is baked once so moving joints carry their finish. */
export function finishFleetPaint(root:T.Group, materials:T.MeshStandardMaterial[]) {
  const paints=new Set<T.Material>(materials);
  const grime = new T.Color('#8e8270');
  const tint=[grime.r,grime.g,grime.b];
  const texture=coatingTexture();
  for(const mat of materials) { mat.vertexColors=true; mat.map=texture; }
  root.traverse(node=>{
    if(!(node instanceof T.Mesh) || !paints.has(node.material)) return;
    const geo=node.geometry as T.BufferGeometry;
    const pos=geo.getAttribute('position'), normal=geo.getAttribute('normal');
    const colors=new Float32Array(pos.count*3);
    const uv=new Float32Array(pos.count*2);
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
      const nx=Math.abs(normal.getX(i)),ny=Math.abs(normal.getY(i)),nz=Math.abs(normal.getZ(i));
      uv[i*2]=(.69)*(nx>ny && nx>nz?z:x);
      uv[i*2+1]=(.69)*(ny>nx && ny>nz?z:y);
      const mottle=(Math.sin(x*7.4+z*4+y*1.9)+Math.sin(y*11.7-x*3.7+z)*.48)/1.48;
      const exposure=Math.min(1,Math.max(0,(1.35-y)*.58))*(.7+.25*mottle);
      const lay=Math.max(0,normal.getY(i))*.12;
      const dust=Math.min(.67,exposure*.65+lay);
      for(let j=0;j<3;j++){
        const target=tint[j];
        colors[i*3+j]=(1-dust+target*dust)*(.94+.045*mottle);
      }
    }
    geo.setAttribute('color',new T.BufferAttribute(colors,3));
    geo.setAttribute('uv',new T.BufferAttribute(uv,2));
  });
}
