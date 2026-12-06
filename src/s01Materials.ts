import * as T from 'three';

const size = 512;
const wrap = (n:number, period:number) => (n % period + period) % period;
const lerp = T.MathUtils.lerp;
function hash(x:number,y:number,seed:number) {
  let n=Math.imul(x+37,1103515245) ^ Math.imul(y+79,1597334677) ^ Math.imul(seed,374761393);
  n=Math.imul(n ^ (n>>>16),2246822507);
  return ((n ^ (n>>>13))>>>0)/4294967296;
}
function tiled(u:number,v:number,frequency:number,seed:number) {
  const x=u*frequency,y=v*frequency,ix=Math.floor(x),iy=Math.floor(y);
  const sx=x-ix,sy=y-iy;
  const a=wrap(ix,frequency),b=wrap(iy,frequency);
  const c=(a+1)%frequency,d=(b+1)%frequency;
  return lerp(lerp(hash(a,b,seed),hash(c,b,seed),sx*sx*(3-2*sx)),
    lerp(hash(a,d,seed),hash(c,d,seed),sx*sx*(3-2*sx)),sy*sy*(3-2*sy));
}

// All four channels tile at the same border. Alpha stores lithological relief in linear space.
export function fracturedStoneTexture() {
  const pixels=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=i/size,v=j/size;
    const warp=tiled(u,v,5,13)-.5;
    const warpedU=u+.035*warp, warpedV=v+.026*(tiled(v,u,6,32)-.5);
    const cloud=tiled(warpedU,warpedV,8,24),chip=tiled(warpedU,warpedV,31,11);
    const grain=tiled(u,v,120,92),dust=hash(i,j,37);
    // Two broken families of joints have different strikes and finite lengths.
    const lineA=wrap((warpedV*4-warpedU*2+warp*.55),1);
    const lineB=wrap((warpedU*3+warpedV*2+chip*.072),1);
    const taper=T.MathUtils.smoothstep(cloud,.22,.72);
    const jointA=Math.exp(-Math.min(lineA,1-lineA)*85)*taper;
    const jointB=Math.exp(-Math.min(lineB,1-lineB)*155)*T.MathUtils.smoothstep(chip,.43,.68);
    const fracture=Math.max(jointA,jointB);
    const quartz=T.MathUtils.smoothstep(grain+.28*chip,.97,1.16)*.7;
    const ferric=T.MathUtils.smoothstep(cloud,.68,.90)*(1-fracture);
    const slab=6*(lineA-.5)*taper;
    const value=153+36*cloud+25*chip+24*grain+21*dust+slab+16*quartz-49*fracture;
    const offset=(j*size+i)*4;
    pixels[offset]=Math.min(255,value+13*ferric);
    pixels[offset+1]=Math.min(255,value+1-1.5*ferric);
    pixels[offset+2]=Math.min(255,value+4-13*ferric);
    pixels[offset+3]=T.MathUtils.clamp(105+53*chip+39*grain+14*dust+24*quartz-72*fracture+lineA*16*taper,0,255);
  }
  return texture(pixels);
}

function texture(pixels:Uint8Array) {
  const map=new T.DataTexture(pixels,size,size,T.RGBAFormat);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
  return map;
}

// The same world-space texture passes continuously around arched surfaces. Its fourth
// channel perturbs the surface normal, letting the fissures respond to actual mine lights.
export function rockSurface(map:T.Texture) {
  const material=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.91,metalness:.025});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 stonePoint;\nvarying vec3 stoneNormal;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nstonePoint = position; stoneNormal = normal;');
    shader.fragmentShader='varying vec3 stonePoint;\nvarying vec3 stoneNormal;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 blend = pow(abs(normalize(stoneNormal)),vec3(5.0));
      blend /= max(0.0001,blend.x+blend.y+blend.z);
      vec3 p = stonePoint * 0.44;
      vec4 stoneTex = texture2D(map,p.zy)*blend.x
        + texture2D(map,p.xz+vec2(0.37,0.21))*blend.y
        + texture2D(map,p.xy+vec2(0.61,0.13))*blend.z;
      diffuseColor.rgb *= stoneTex.rgb;
      float relief = 0.047 * stoneTex.a;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 tx = dFdx(-vViewPosition), ty = dFdy(-vViewPosition);
      vec3 sx = cross(ty,normal), sy = cross(normal,tx);
      float area = dot(tx,sx);
      normal = normalize(abs(area)*normal - sign(area)*(dFdx(relief)*sx+dFdy(relief)*sy) + normal*1e-9);
    `);
  };
  return material;
}

// Packed rock dust and coarse crushed aggregate. The hard chips and softer fines carry
// independent luminance and height, so the floor has a much finer scale than the walls.
export function haulRoadMaterial() {
  const pixels=new Uint8Array(size*size*4);
  const height=new Uint8Array(size*size*4);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=i/size,v=j/size;
    const aggregate=tiled(u,v,91,58),fines=tiled(u,v,28,7),dust=hash(i,j,90);
    const chip=T.MathUtils.smoothstep(aggregate,.62,.92);
    const fleck=T.MathUtils.smoothstep(dust,.91,.98);
    const level=140+32*fines+27*aggregate+24*dust+20*chip+8*fleck;
    const relief=50+75*aggregate+40*chip+26*dust;
    const k=(j*size+i)*4;
    pixels[k]=level+4;pixels[k+1]=level;pixels[k+2]=level-5;pixels[k+3]=255;
    height[k]=height[k+1]=height[k+2]=relief;height[k+3]=255;
  }
  const map=texture(pixels),bump=texture(height);
  bump.colorSpace=T.NoColorSpace;
  return new T.MeshStandardMaterial({map,bumpMap:bump,bumpScale:.12,roughness:.96,vertexColors:true});
}
