import * as T from 'three';
import { sequence } from './s01Rock';
import { onReplayTextureReady, replayTextures } from './blastReplayTexture';
import { cellPose, dustEnvelope, eased, faceDepth, headingAdvance, pileGrowth, pileSurface } from './blastReplayModel';
import type { ReplayCell, ReplaySection, SectionPoint } from './blastReplayModel';

type V = [number, number, number];
interface Triangles { xyz: number[]; rgb: number[]; uv: number[]; normals: number[] }

function triangles(): Triangles { return { xyz: [], rgb: [], uv: [], normals: [] }; }
type Finish = (p:V) => { color:T.Color; normal:T.Vector3 };
function tri(batch: Triangles, a: V, b: V, c: V, tint: T.Color, uvAxis = 'xy', uvOrigin: V = [0,0,0], finish?:Finish) {
  const flat=new T.Triangle(new T.Vector3(...a),new T.Vector3(...b),new T.Vector3(...c)).getNormal(new T.Vector3());
  for (const p of [a, b, c]) {
    const skin=finish?.(p), shade=skin?.color??tint, norm=skin?.normal??flat;
    batch.xyz.push(...p);
    batch.rgb.push(shade.r,shade.g,shade.b);batch.normals.push(norm.x,norm.y,norm.z);
    const x = p[0] + uvOrigin[0], y = p[1] + uvOrigin[1], z = p[2] + uvOrigin[2];
    batch.uv.push((uvAxis === 'zy' ? z : x) * .431, (uvAxis === 'xz' ? z : y) * .431);
  }
}

function geometry(batch: Triangles) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(batch.xyz, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(batch.rgb, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(batch.uv, 2));
  g.setAttribute('normal',new T.Float32BufferAttribute(batch.normals,3));
  return g;
}

const mixed = (a: number, b: number, t: number) => new T.Color(a).lerp(new T.Color(b), t);

function panelRock(s: ReplaySection, x: number, y: number, isOre: boolean) {
  const band = y * .69 - x * .98 + .32 * Math.sin(x * 2.41 + y * .25) + .16 * Math.sin(y * 3.7 + s.seed * .07);
  const ripple = .5 + .5 * Math.sin(band * 1.75 + s.seed * .083);
  const ore = new T.Color(s.oreColor).lerp(new T.Color(0x81847f), .48);
  const host = new T.Color(s.wallColor).lerp(new T.Color(0x767c7a), .38);
  const level = .91 + .15 * (.5 + .5 * Math.sin(x * 1.85 - y * .63 + s.seed * .13));
  return host.lerp(ore, (isOre ? .30 : .03) + (isOre ? .53 : .16) * ripple ** 2)
    .multiplyScalar(level);
}

function shard(s: ReplaySection, c: ReplayCell) {
  const batch = triangles();
  const origin: V = [c.x,c.y,c.z];
  const depth = .18 + .56 * c.tint;
  const front = c.polygon.map<V>(([x,y]) => [x-c.x,y-c.y,faceDepth(x,y,s.seed)-c.z]);
  const side = front.map<V>(([x,y,z]) => [x*.80,y*.80,z-depth]);
  const nose: V = [0,0,.07 + .09*c.tint], back: V = [0,0,-depth*1.15];
  for (let i=0; i<front.length; i++) {
    const j=(i+1)%front.length;
    const mx = c.x + (front[i][0]+front[j][0])/3;
    const my = c.y + (front[i][1]+front[j][1])/3;
    const skin = panelRock(s,mx,my,s.kind !== 'heading').multiplyScalar(1.13);
    tri(batch,nose,front[i],front[j],skin,'xy',origin,p=>{
      const x=c.x+p[0],y=c.y+p[1], e=.024;
      const dx=(faceDepth(x+e,y,s.seed)-faceDepth(x-e,y,s.seed))/(2*e);
      const dy=(faceDepth(x,y+e,s.seed)-faceDepth(x,y-e,s.seed))/(2*e);
      return {color:panelRock(s,x,y,s.kind!=='heading'),normal:new T.Vector3(-dx,-dy,1).normalize()};
    });
    const cleft = skin.clone().lerp(new T.Color(0x514e49), .34);
    const uvSide=Math.abs(front[i][0]-front[j][0])>Math.abs(front[i][1]-front[j][1])?'xz':'zy';
    tri(batch,front[j],front[i],side[i],cleft,uvSide,origin);
    tri(batch,front[j],side[i],side[j],cleft.clone().multiplyScalar(.91),uvSide,origin);
    tri(batch,back,side[j],side[i],skin.clone().multiplyScalar(.76),'xy',origin);
  }
  const g=geometry(batch);
  const rotation=new T.Euler(...c.rotation), p=g.getAttribute('position'), v=new T.Vector3();
  let low=0;
  for (let i=0;i<p.count;i++) low=Math.min(low,v.fromBufferAttribute(p,i).applyEuler(rotation).y);
  return { g, offset: -low*.66 };
}

function material(kind:'rock'|'road'='rock') {
  const map=replayTextures()[kind];
  return new T.MeshStandardMaterial({ map, bumpMap:map, bumpScale:kind==='road'?.019:.039,roughness:.94,
    vertexColors:true, side:T.DoubleSide, metalness:.015 });
}

function surface(batch: Triangles, cols: number, rows: number, point: (u:number,v:number)=>V,
  color: (x:number,y:number,z:number)=>T.Color, axes='xy',unwrap?:(u:number,v:number,p:V)=>SectionPoint) {
  const vertices: V[][] = [];
  for(let row=0;row<=rows;row++){
    const strip:V[]=[];
    for(let col=0;col<=cols;col++) strip.push(point(col/cols,row/rows));
    vertices.push(strip);
  }
  const attributes=new Map<V,{color:T.Color;normal:T.Vector3}>();
  const mappedUv=new Map<V,SectionPoint>();
  for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++){
    const p=vertices[row][col], l=vertices[row][Math.max(0,col-1)],r=vertices[row][Math.min(cols,col+1)];
    const d=vertices[Math.max(0,row-1)][col],t=vertices[Math.min(rows,row+1)][col];
    const du=new T.Vector3(...r).sub(new T.Vector3(...l)),dv=new T.Vector3(...t).sub(new T.Vector3(...d));
    attributes.set(p,{color:color(...p),normal:du.cross(dv).normalize()});
    if(unwrap)mappedUv.set(p,unwrap(col/cols,row/rows,p));
  }
  for(let row=0;row<rows;row++) for(let col=0;col<cols;col++) {
    const a=vertices[row][col], b=vertices[row][col+1], c=vertices[row+1][col+1], d=vertices[row+1][col];
    function facet(p:V,q:V,r:V){
      tri(batch,p,q,r,attributes.get(p)!.color,axes,[0,0,0],v=>attributes.get(v)!);
      if(unwrap) batch.uv.splice(-6,6,...mappedUv.get(p)!,...mappedUv.get(q)!,...mappedUv.get(r)!);
    }
    if((row+col)%2){facet(a,b,d);facet(b,c,d);}
    else {facet(a,b,c);facet(a,c,d);}
  }
}

function irregular(x:number,y:number,z:number,s:number) {
  return .12*Math.sin(x*2.43+y*2.1+z*1.12+s*.1) + .08*Math.cos(x*1.53-y*2.2+z*3.42)
    +.15*Math.sin(x*.55+y*.65+z*.37+s*.041);
}

function surround(s:ReplaySection) {
  const g=triangles();
  const host=(x:number,y:number) => panelRock(s,x,y,false);
  const floor=(x:number,_y:number,z:number) => mixed(0x5c5851,0x8a8273,.45+.24*Math.sin(x*3.2 + z*1.35));
  const undulate=(x:number,y:number,z:number) => irregular(x,y,z,s.seed);
  surface(g,49,17,(u,v)=>{
    const x=(u-.5)*56, z=-9+v*25;
    return [x,-.07+.035*Math.sin(x*4+z*1.53),z];
  },floor,'xz');
  const floorCount=g.xyz.length/3;

  if(s.kind==='heading'){
    // The tunnel collar continues both toward the observer and past the original face.
    const arch:SectionPoint[]=[[-3.18,-.06],[-3.24,1.3],[-3.15,2.89],[-2.78,3.82],[-1.88,4.70],
      [-.75,5.06],[.6,5.08],[1.87,4.72],[2.8,3.88],[3.17,2.9],[3.26,1.38],[3.19,-.06]];
    const curve=new T.CatmullRomCurve3(arch.map(([x,y])=>new T.Vector3(x,y,0)));
    const curveLength=curve.getLength();
    surface(g,39,32,(u,v)=>{
        const z=-4.65+u*19;
        let {x,y}=curve.getPointAt(v);
        const relief=undulate(x,y,z)*Math.min(1,Math.abs(z)*1.8);
        x+=(x/3)*relief; y+=Math.max(0,(y-2)/3)*relief;
        return [x,y,z];
    },(x,y,z)=>host(x+z*.56,y).multiplyScalar(.86+.09*Math.sin(z*.7)),'zy',(_u,v,p)=>[p[2]*.43,v*curveLength*.43]);
    surface(g,16,13,(u,v)=>{
      const x=(u-.5)*6.8,y=v*5.6;
      return [x,y,s.back+undulate(x,y,s.back)*1.8];
    },(x,y)=>host(x+3.1,y+.7).multiplyScalar(.93));
  } else {
    // Continuous far wall and footwall across both the released section and older void.
    surface(g,68,24,(u,v)=>{
      const x=(u-.5)*57,y=-.1+v*14.2;
      return [x,y,s.back+undulate(x,y,-2)*1.65 + .08*y];
    },(x,y)=>host(x+1.9,y).multiplyScalar(.65));
    const left=s.outline[0][0], right=s.outline[1][0];
    const lean=.85;
    function wallStrip(x0:number,x1:number,drift:number,ore:boolean) {
      surface(g,Math.max(10,Math.ceil((x1-x0)/.68)),17,(u,v)=>{
        const x=x0+(x1-x0)*u + lean*v, y=v*s.height;
        return [x,y,drift+faceDepth(x,y,s.seed)];
      },(x,y)=>panelRock(s,x,y,ore));
    }
    const prior=s.previousOpeningWidth;
    wallStrip(-29,left-prior,0,s.kind==='production');
    wallStrip(right,29,0,true);
    if(prior>0){
      surface(g,6,16,(u,v)=>{
        const x=left-prior+lean*v,y=v*s.height;
        return [x,y,s.back+(0-s.back)*u+faceDepth(x,y,s.seed)*u];
      },(x,y,z)=>host(x+z,y).multiplyScalar(.82),'zy');
    }
    // A stope slice exposes the thickness of the wall in the opening.
    for(const side of (prior ? [right] : [left,right])){
      surface(g,7,16,(u,v)=>{
        const x=side+lean*v,y=v*s.height;
        return [x,y,s.back+(0-s.back)*u+faceDepth(x,y,s.seed)*u];
      },(x,y,z)=>host(x+z*.65,y).multiplyScalar(.92),'zy');
    }
    surface(g,67,8,(u,v)=>{
      const x=(u-.5)*58,y=s.height+v*8;
      return [x,y,faceDepth(x,y,s.seed)+.12];
    },host);
    surface(g,65,5,(u,v)=>{
      const x=(u-.5)*58,z=s.back+v*3.42;
      return [x,s.height+.08+.1*Math.sin(x+z),z];
    },host,'xz');
  }
  const result=geometry(g);result.addGroup(0,floorCount,1);result.addGroup(floorCount,g.xyz.length/3-floorCount,0);
  return result;
}

function pile(s:ReplaySection) {
  const data=triangles(), rings=8, wedges=46;
  const radius=(a:number) => 1+.027*Math.sin(a*7+s.seed)+.044*Math.cos(a*5-s.seed*.13);
  const p=(w:number,r:number):V=>{
    const a=w/wedges*Math.PI*2, k=r/rings*radius(a);
    const x=s.centerX+Math.cos(a)*k*s.heapWidth,z=.24+Math.sin(a)*k*s.heapDepth;
    return [x,Math.max(-.035,pileSurface(s,x,z)-.02),z];
  };
  const rubble=(a:V,b:V,c:V)=>{
    const mx=(a[0]+b[0]+c[0])/3, mz=(a[2]+b[2]+c[2])/3;
    tri(data,a,b,c,panelRock(s,mx,mz,true).multiplyScalar(.83+.12*Math.sin(mx*5.3+mz*6.62)),'xz');
  };
  for(let r=0;r<rings;r++) for(let w=0;w<wedges;w++){
    const a=p(w,r),b=p(w+1,r),c=p(w+1,r+1),d=p(w,r+1);
    if(r)rubble(a,b,c);
    rubble(a,c,d);
  }
  return geometry(data);
}

function dustMap(seed:number) {
  const n=96, rgba=new Uint8Array(n*n*4), rng=sequence(seed);
  const phases=Array.from({length:7},()=>rng()*Math.PI*2);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5)/n*2-1,y=(j+.5)/n*2-1, angle=Math.atan2(y,x);
    let edge=.82+.10*Math.sin(3*angle+phases[0])+.07*Math.cos(5*angle+phases[1]);
    edge+=.04*Math.sin(8*angle+phases[2]);
    const r=Math.sqrt(x*x+y*y)/edge;
    const lace=.59+.18*Math.sin(7*x+5*y+phases[3])+.12*Math.cos(12*y-8*x+phases[4])+.07*Math.cos(22*y+9*x+phases[5]);
    const a=Math.max(0,1-r*r);
    const k=(j*n+i)*4,shade=.82+.17*lace+.06*y;
    rgba[k]=Math.round(244*shade);rgba[k+1]=Math.round(237*shade);rgba[k+2]=Math.round(224*shade);
    rgba[k+3]=Math.round(255*a*a*lace);
  }
  const map=new T.DataTexture(rgba,n,n,T.RGBAFormat);
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearFilter;map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  return map;
}

function utilities(scene:T.Scene,s:ReplaySection) {
  if(s.kind!=='heading') return;
  const cable = new T.MeshStandardMaterial({color:0x363d3a, roughness:.79});
  const frame = new T.MeshStandardMaterial({color:0x424846, roughness:.70});
  const diffuser = new T.MeshBasicMaterial({color:0xffe1a7});
  const cablePoints=(h:number)=>Array.from({length:36},(_,i)=>{
    const z=-.16+i*.39;
    return new T.Vector3(-3.04+Math.sin(z*.76)*.04,h+.045*Math.cos(z*1.9),z);
  });
  for(const h of [2.47,2.57]){
    const curve=new T.CatmullRomCurve3(cablePoints(h));
    scene.add(new T.Mesh(new T.TubeGeometry(curve,48,.022,5,false),cable));
  }
  for(const z of [1.7,6.6,11.3]){
    const housing=new T.Mesh(new T.BoxGeometry(.19,.13,.64),frame);
    housing.position.set(-2.98,2.73,z);scene.add(housing);
    const bulb=new T.Mesh(new T.BoxGeometry(.14,.062,.48),diffuser);
    bulb.position.set(-2.88,2.73,z);scene.add(bulb);
  }
}

function fixedGallery(canvas:HTMLCanvasElement,s:ReplaySection) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.resetState();
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  const scene=new T.Scene();scene.background=new T.Color(0x15191b);scene.fog=new T.FogExp2(0x202426,.042);
  const camera=new T.PerspectiveCamera(57,1,.09,65),mat=material();
  const stone=triangles(), ground=triangles();
  const arch:SectionPoint[]=[[-2.25,-.08],[-2.32,.73],[-2.29,1.62],[-2.20,2.46],[-1.93,3.02],
    [-1.41,3.50],[-.65,3.82],[.17,3.87],[1.02,3.67],[1.59,3.37],[1.99,2.93],[2.26,2.35],[2.34,1.20],[2.31,-.08]];
  const axis=(z:number)=>.15*Math.sin(z*.27)+Math.max(0,-z-4)*.047;
  const rugged=(x:number,y:number,z:number)=>irregular(x,y,z,s.seed)*.53+.025*Math.sin(y*6.1+z*4.2);
  const tone=(x:number,y:number,z:number)=>panelRock(s,x+z*.71,y,false).multiplyScalar(.77+.07*Math.cos(z*.43));
  const curve=new T.CatmullRomCurve3(arch.map(([x,y])=>new T.Vector3(x,y,0)));
  const curveLength=curve.getLength();
  surface(stone,66,39,(u,v)=>{
      const z=9.2-u*27.2;
      let {x,y}=curve.getPointAt(v);
      const d=rugged(x,y,z);x+=axis(z)+x*.43*d;y+=Math.max(0,(y-1.7)*.46)*d;
      return [x,y,z];
  },tone,'zy',(_u,v,p)=>[p[2]*.43,v*curveLength*.43]);
  surface(stone,17,14,(u,v)=>{
    const x=(u-.5)*5.25+axis(-18),y=v*4.45;
    return [x,y,-18+irregular(x,y,-18,s.seed)];
  },tone);
  surface(ground,26,72,(u,v)=>{
    const z=9.2-v*27.2,x=(u-.5)*5.15+axis(z);
    const tracks=.028*Math.cos(x*3.9)+.02*Math.sin(z*.83+x*2.26);
    return [x,-.035+tracks,z];
  },(x,_y,z)=>mixed(0x655b4e,0x888779,.42+.22*Math.cos(x*3.76+Math.sin(z*.49))),'xz');
  const groundMaterial=material('road');groundMaterial.roughness=.88;groundMaterial.bumpScale=.021;
  groundMaterial.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 ruv=vMapUv/0.431;
      float meander=ruv.x+0.65+0.25*sin(ruv.y*0.71)+0.1*sin(ruv.y*2.82);
      float patches=sin(ruv.y*1.53+sin(ruv.y*.71))*.37+0.65;
      float grit=texture2D(map,vMapUv*2.1).g;
      float damp=smoothstep(0.0,0.45,0.54-abs(meander)*1.32+patches*.39+grit*.13);
      diffuseColor.rgb*=1.0-0.27*damp;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,0.24,damp*patches);
    `);
  };
  scene.add(new T.Mesh(geometry(stone),mat),new T.Mesh(geometry(ground),groundMaterial));

  const steel=new T.MeshStandardMaterial({color:0x525552,roughness:.67,metalness:.4});
  const pipe=new T.MeshStandardMaterial({color:0x79766a,roughness:.62,metalness:.28});
  const rubber=new T.MeshStandardMaterial({color:0x282e2e,roughness:.82});
  for(const [level,radius,m] of [[2.27,.075,pipe],[2.50,.042,pipe],[2.67,.022,rubber],[2.72,.016,rubber]] as const){
    const points=Array.from({length:42},(_,i)=>{
      const z=9-i*.62;return new T.Vector3(-1.95+axis(z),level+.027*Math.cos(z*1.35),z);
    });
    scene.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),72,radius,8,false),m));
  }
  for(const z of [4.7,1.2,-2.3,-5.8,-9.3,-12.8]){
    const bracket=new T.Mesh(new T.BoxGeometry(.40,.57,.046),steel);
    bracket.position.set(-2.06+axis(z),2.47,z);scene.add(bracket);
    const clamp=new T.Mesh(new T.BoxGeometry(.15,.16,.085),steel);
    clamp.position.set(-1.94+axis(z),2.27,z);scene.add(clamp);
  }
  const rng=sequence(s.seed+33);
  const glintMap=dustMap(s.seed+337);
  const bulb=new T.MeshBasicMaterial({color:0xffe6af});
  const glow=new T.SpriteMaterial({map:glintMap,color:0xffe3ab,opacity:.55,depthWrite:false,transparent:true,blending:T.AdditiveBlending});
  for(const z of [1.3,-5.7,-12.4]){
    const frame=new T.Mesh(new T.BoxGeometry(.13,.17,.54),steel);frame.position.set(-2.03+axis(z),2.83,z);scene.add(frame);
    const lamp=new T.Mesh(new T.BoxGeometry(.104,.087,.43),bulb);lamp.position.copy(frame.position);lamp.position.x+=.08;scene.add(lamp);
    const halo=new T.Sprite(glow);halo.position.copy(lamp.position);halo.position.x+=.08;halo.scale.set(.86,.37,1);scene.add(halo);
    const light=new T.PointLight(0xffdfaa,18,9.2,2);light.position.set(lamp.position.x+.24,2.70,z);scene.add(light);
  }
  scene.add(new T.HemisphereLight(0xbfcad4,0x676259,.40));
  const cold=new T.PointLight(0xc8d3db,12.5,12,2);cold.position.set(1.05,2.75,4.82);scene.add(cold);
  const far=new T.PointLight(0xffcb92,14,11,2);far.position.set(-.65,2.18,-10.8);scene.add(far);
  const aperture=new T.Sprite(new T.SpriteMaterial({map:glintMap,transparent:true,depthWrite:false,color:0xffd9ad,opacity:0}));
  aperture.position.set(axis(-11),1.70,-11.1);aperture.scale.set(3.98,3.44,1);scene.add(aperture);
  const maps=[dustMap(s.seed),dustMap(s.seed+51),dustMap(s.seed+92)];
  const dust=Array.from({length:58},(_,i)=>{
    const k=rng(),x=rng()*2-1,y=rng(),level=rng(),a=rng()*6.28;
    const shader=new T.SpriteMaterial({map:maps[i%3],color:i%4?0xa29b8f:0xb9b4a6,opacity:0,transparent:true,depthWrite:false,fog:true,rotation:a});
    const sprite=new T.Sprite(shader);scene.add(sprite);
    return {sprite,shader,k,x,y,level,a};
  });
  let progress=0;
  function draw(p=progress){
    progress=p;
    const brief=eased(.235,.273,p)*(1-eased(.277,.345,p));
    far.intensity=12+brief*91;
    aperture.material.opacity=brief*.66;
    for(const puff of dust){
      const {shader,sprite,k,x,y,level,a}=puff;
      const start=.25+k*.10, travel=eased(start,.78+k*.07,p);
      const lift=eased(start,start+.09,p),clear=1-eased(.57+k*.13,.99,p);
      sprite.visible=lift*clear>.002;
      if(!sprite.visible)continue;
      const z=-11+travel*(8.5+level*5.2);
      const spread=1.03+.49*travel;
      sprite.position.set(axis(z)+x*spread+.17*travel*Math.sin(a+travel*4),.64+y*(2.57-.27*travel),z);
      const size=(1.25+level*1.12)*(.75+travel*.80);
      sprite.scale.set(size*1.06,size*.89,1);shader.rotation=a+.22*travel;
      shader.opacity=lift*clear*(.56+.38*level);
    }
    renderer.render(scene,camera);
  }
  function resize(w:number,h:number){
    w=Math.max(1,w);h=Math.max(1,h);const aspect=w/h;
    renderer.setPixelRatio(Math.max(.5,Math.min(window.devicePixelRatio||1,1.4,Math.sqrt(980000/(w*h)))));
    renderer.setSize(w,h,false);camera.aspect=aspect;camera.fov=aspect<.88?64:56;
    camera.position.set(.78,1.48,5.42);camera.lookAt(-.39,1.66,-8.1);camera.updateProjectionMatrix();draw();
  }
  const stopListening=onReplayTextureReady(()=>draw());
  function dispose(){stopListening();freeScene(scene);for(const map of [...maps,glintMap])map.dispose();renderer.dispose();}
  return {draw,resize,dispose};
}

function freeScene(scene:T.Scene) {
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
  scene.traverse(o=>{
    if(o instanceof T.Mesh){
      geometries.add(o.geometry);
      for(const m of Array.isArray(o.material)?o.material:[o.material]) materials.add(m);
      if(o instanceof T.InstancedMesh||o instanceof T.BatchedMesh)o.dispose();
    }else if(o instanceof T.Sprite)materials.add(o.material);
  });
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
}

function headingRelief(s:ReplaySection,mat:T.Material) {
  const g=new T.PlaneGeometry(s.width+.36,s.height+.35,38,30);
  const pos=g.getAttribute('position'),uv=g.getAttribute('uv');
  const mid=[],end=[],colors=[];
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i)+s.height*.51;
    const front=faceDepth(x,y,s.seed)-.16;
    const local=1-eased(.10,1,Math.abs((x+.18)/(s.width*.40)));
    const recess=headingAdvance(1-y/s.height,.40)*local;
    const back=s.back+.16*irregular(x,y,s.back,s.seed);
    pos.setXYZ(i,x,y,front);
    mid.push(x,y,front+(back-front)*recess);end.push(x,y,back);
    uv.setXY(i,x*.431,y*.431);
    const shade=panelRock(s,x,y,true).multiplyScalar(.91);colors.push(shade.r,shade.g,shade.b);
  }
  g.computeVertexNormals();g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.morphAttributes.position=[mid,end].map(values=>new T.Float32BufferAttribute(values,3));
  g.morphAttributes.normal=g.morphAttributes.position.map(points=>{
    const shape=new T.BufferGeometry();shape.setIndex(g.index);shape.setAttribute('position',points);
    shape.computeVertexNormals();const n=shape.getAttribute('normal').clone();shape.dispose();return n;
  });
  return new T.Mesh(g,mat);
}

export function buildReplayStage(canvas:HTMLCanvasElement,s:ReplaySection,view:'section'|'camera'='section') {
  if(view==='camera')return fixedGallery(canvas,s);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.resetState();
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  const scene=new T.Scene();scene.background=new T.Color(0x242626);
  scene.fog=new T.FogExp2(0x23272a,s.kind==='heading'?.042:.024);
  const camera=new T.PerspectiveCamera(39,1,.08,80), heading=s.kind==='heading';
  const mat=material();
  const road=material('road');
  scene.add(new T.Mesh(surround(s),[mat,road]));
  const relief=heading?headingRelief(s,mat):null;
  if(relief)scene.add(relief);
  const oldRib=s.previousOpeningWidth>0?new T.Group():null;
  if(oldRib){
    const left=s.outline[0][0],data=triangles();
    surface(data,8,21,(u,v)=>{
      const x=left+.85*v,y=v*s.height;
      return [x,y,(faceDepth(x,y,s.seed)-s.back)*u];
    },(x,y,z)=>panelRock(s,x+z*.19,y,true),'zy');
    const wall=new T.Mesh(geometry(data),mat);oldRib.add(wall);oldRib.position.z=s.back;scene.add(oldRib);
  }
  const mound=new T.Mesh(pile(s),road);scene.add(mound);
  const geometryCells=s.cells.map(c=>({c,...shard(s,c)}));
  const vertexCount=geometryCells.reduce((n,{g})=>n+g.getAttribute('position').count,0);
  const blockBatch=new T.BatchedMesh(geometryCells.length,vertexCount,0,mat);
  // The camera frames the entire release region, so per-block sorting and culling add no value.
  blockBatch.perObjectFrustumCulled=false;blockBatch.sortObjects=false;blockBatch.frustumCulled=false;scene.add(blockBatch);
  const shards=geometryCells.map(({c,g,offset})=>{
    const handle=blockBatch.addInstance(blockBatch.addGeometry(g));g.dispose();return {c,handle,offset};
  });
  const moving=new T.Object3D();
  const boundaryPoints:T.Vector3[]=[];
  for(let i=0;i<s.outline.length;i++){
    const a=s.outline[i],b=s.outline[(i+1)%s.outline.length];
    for(let j=0;j<12;j++){
      const f=j/12,x=a[0]+(b[0]-a[0])*f,y=a[1]+(b[1]-a[1])*f;
      boundaryPoints.push(new T.Vector3(x,y,faceDepth(x,y,s.seed)+.13));
    }
  }
  boundaryPoints.push(boundaryPoints[0].clone());
  const boundaryMaterial=new T.LineDashedMaterial({color:0x99d4c9,dashSize:.22,gapSize:.16,transparent:true,depthWrite:false});
  const boundary=new T.Line(new T.BufferGeometry().setFromPoints(boundaryPoints),boundaryMaterial);
  boundary.computeLineDistances();scene.add(boundary);
  utilities(scene,s);
  scene.add(new T.HemisphereLight(0xb9c4d0,0x746a5d,heading?.86:1.10));
  const key=new T.DirectionalLight(0xf4d1ab,heading?1.18:1.8);key.position.set(-4.3,7.8,6.0);scene.add(key);
  const fill=new T.DirectionalLight(0xb4c9d8,heading?.33:.62);fill.position.set(4,3.2,2.5);scene.add(fill);
  const lamp=new T.PointLight(0xffddae, heading?24:57,18,2);
  lamp.position.set(heading?-2.30:-4.35,heading?2.68:5.35,heading?2.0:3.7);scene.add(lamp);
  const reflected=new T.PointLight(0xc2ced1,heading?9.8:13.5,16,2);
  reflected.position.set(heading?.75:-1.8,heading?3.2:6.4,-.49);scene.add(reflected);

  const rng=sequence(s.seed+954),maps=[dustMap(s.seed),dustMap(s.seed+47),dustMap(s.seed+28)];
  const dust=Array.from({length:34},(_,i)=>{
    const opacity=.35+.26*rng(), relX=(rng()-.5)*.97, relY=.04+rng()*.90, swirl=rng()*Math.PI*2;
    const shader=new T.SpriteMaterial({map:maps[i%maps.length],color:i%4===0?0xb2a79a:0x827c75,
      transparent:true,depthWrite:false,rotation:swirl,opacity:0});
    const sprite=new T.Sprite(shader);
    scene.add(sprite);
    return {sprite,shader,opacity,relX,relY,swirl,k:rng(),drift:rng()};
  });

  const chips:number[]=[];
  for(let i=0;i<190;i++){
    const a=rng()*Math.PI*2,r=Math.sqrt(rng())*1.02,scale=.048+Math.pow(rng(),1.8)*.20;
    const x=s.centerX+Math.cos(a)*r*s.heapWidth,z=.24+Math.sin(a)*r*s.heapDepth;
    chips.push(x,z,pileSurface(s,x,z),scale,rng()*6,rng()*6,rng()*6,.65+rng()*.65);
  }
  const chipG=new T.DodecahedronGeometry(1,0);
  const positions=chipG.getAttribute('position');
  const vertexColor=new Float32Array(positions.count*3).fill(1);
  chipG.setAttribute('color',new T.BufferAttribute(vertexColor,3));
  const chipMesh=new T.InstancedMesh(chipG,mat,chips.length/8);
  const t=new T.Object3D();
  for(let i=0;i<chipMesh.count;i++){
    const j=i*8,k=chips[j+3];
    t.position.set(chips[j],chips[j+2]+k*.18,chips[j+1]);t.scale.set(k,k*.64,k*1.27);t.rotation.set(chips[j+4],chips[j+5],chips[j+6]);
    t.updateMatrix();chipMesh.setMatrixAt(i,t.matrix);
    chipMesh.setColorAt(i,panelRock(s,chips[j],chips[j+1],s.kind!=='heading').multiplyScalar(chips[j+7]));
  }
  chipMesh.computeBoundingSphere();scene.add(chipMesh);

  let progress=0,w=1,h=1;
  function draw(p=progress){
    progress=p;
    if(relief?.morphTargetInfluences){
      const broad=eased(.405,.73,p);
      relief.visible=p>=.23;
      relief.morphTargetInfluences[0]=eased(.24,.40,p)*(1-broad);
      relief.morphTargetInfluences[1]=broad;
    }
    boundary.visible=p>=.72;boundaryMaterial.opacity=.84*eased(.72,.79,p);
    const growth=pileGrowth(p);
    if(oldRib){
      const remain=1-eased(.24,.55,p);oldRib.visible=remain>.002;oldRib.scale.z=Math.max(.001,remain);
    }
    for(const {c,handle,offset} of shards){
      const pos=cellPose(s,c,p,offset);moving.position.set(pos.x,pos.y,pos.z);moving.rotation.set(...pos.rotation);
      moving.updateMatrix();blockBatch.setMatrixAt(handle,moving.matrix);
    }
    mound.visible=chipMesh.visible=growth>.002;
    mound.scale.y=chipMesh.scale.y=Math.max(.001,growth);
    const envelope=dustEnvelope(p);
    for(const puff of dust){
      const {sprite,shader,k,relX,relY,swirl}=puff;
      sprite.visible=envelope>.003;
      if(!sprite.visible)continue;
      const advance=eased(.24,.87,p), spread=1+.52*advance;
      const x=s.centerX+relX*s.width*spread+Math.sin(swirl+advance*2)*.45*advance;
      const floorHeight=heading?.55:.82;
      const y=floorHeight+relY*s.height*(.88-.45*advance)+Math.sin(swirl)*.28;
      const z=.45+.57*k+advance*(1.9+1.2*puff.drift);
      const size=(heading?2.6:3.0)*(.73+.68*k)*(.65+advance*.77);
      sprite.position.set(x,y,z);sprite.scale.set(size*1.16,size,1);
      shader.opacity=envelope*puff.opacity;shader.rotation=swirl+advance*(.15+.20*k);
    }
    renderer.render(scene,camera);
  }
  function resize(width:number,height:number) {
    w=Math.max(1,width);h=Math.max(1,height);const aspect=w/h;
    const ratio=Math.min(window.devicePixelRatio||1,1.45,Math.sqrt(1080000/(w*h)));
    renderer.setPixelRatio(Math.max(.5,ratio));renderer.setSize(w,h,false);
    camera.aspect=aspect;
    const vertical=heading?7.9:11.65, horizontal=heading?7.5:9.1;
    const span=Math.max(vertical,horizontal/aspect);
    const distance=span/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)));
    const target=new T.Vector3(s.centerX,heading?2.07:3.33,.12);
    const offset=heading?new T.Vector3(.08,-.046,1):new T.Vector3(.28,.155,1);
    camera.position.copy(target).add(offset.normalize().multiplyScalar(distance));
    camera.lookAt(target);camera.updateProjectionMatrix();draw();
  }
  const stopListening=onReplayTextureReady(()=>draw());
  function dispose(){
    stopListening();
    freeScene(scene);boundary.geometry.dispose();boundaryMaterial.dispose();
    maps.forEach(m=>m.dispose());
    renderer.dispose();
  }
  return {draw,resize,dispose};
}
