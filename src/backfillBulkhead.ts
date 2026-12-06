import * as T from 'three';
import {S01_LAYOUT as L} from './s01Layout';

const spring = L.crosscutHeight * .58;
const crown = L.crosscutHeight - spring;
export const bulkheadZ = L.drawZ + 6.65;
export const bulkheadFront = bulkheadZ + .42;
export function passageHalfWidth(height: number) {
  const arc = T.MathUtils.clamp((height - spring) / crown, 0, 1);
  return L.crosscutWidth / 2 * Math.sqrt(1 - arc * arc);
}

// Both solids terminate at the same face. Cap the exposed surface at its
// current elevation, preserving the full drift width below the spring line.
function passageSolid(zBack: number, zFront: number, material: T.Material) {
  const bands = 16;
  const geometry = new T.BufferGeometry();
  const positions = new T.Float32BufferAttribute(new Float32Array((bands * 4 + 2) * 18), 3);
  positions.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = mesh.castShadow = true;
  let last = -1;
  const update = (height: number) => {
    height = T.MathUtils.clamp(height, 0, L.crosscutHeight);
    if (height === last) return;
    last = height;
    mesh.visible = height > 0;
    if (!mesh.visible) return;
    let count = 0;
    type Point = [number, number, number];
    const quad = (a: Point,b: Point,c: Point,d: Point) => {
      for (const v of [a,b,c,a,c,d]) positions.setXYZ(count++, ...v);
    };
    const rim = (y: number): Point[] => {
      const x = passageHalfWidth(y);
      return [[-x,y,zBack],[-x,y,zFront],[x,y,zFront],[x,y,zBack]];
    };
    let lower = rim(0);
    quad(lower[3],lower[2],lower[1],lower[0]);
    for (let i = 1; i <= bands; i++) {
      const upper = rim(height * i / bands);
      for (let j = 0; j < 4; j++) {
        const k = (j+1) % 4;
        quad(lower[j],lower[k],upper[k],upper[j]);
      }
      lower = upper;
    }
    quad(lower[0],lower[1],lower[2],lower[3]);
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  };
  update(0);
  return {mesh,update};
}

export function createBackfillBulkhead() {
  const group = new T.Group();
  const concrete = new T.MeshStandardMaterial({color:0xa5aaa0,roughness:.96,side:T.DoubleSide});
  // Keep marks attached to the wall as its exposed height changes. Filter
  // the fine aggregate out in distant views to avoid shimmering on projectors.
  concrete.onBeforeCompile = shader => {
    shader.vertexShader='varying vec3 wallPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nwallPoint=position;');
    shader.fragmentShader=`
      varying vec3 wallPoint;
      float wallHash(vec2 p) {
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float concreteNoise(vec2 p) {
        vec2 cell=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(wallHash(cell),wallHash(cell+vec2(1.,0.)),f.x),
                   mix(wallHash(cell+vec2(0.,1.)),wallHash(cell+1.),f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 plane=wallPoint.xy+wallPoint.z*vec2(.34,.16);
      float speckle=1.-smoothstep(.30,1.30,length(fwidth(plane*48.)));
      float grain=mix(.50,concreteNoise(plane*48.),speckle);
      float mottling=concreteNoise(plane*1.35)+.5*concreteNoise(plane*5.);
      float course=wallPoint.y/.94;
      float joint=min(fract(course),1.-fract(course));
      float mark=1.-smoothstep(.006,.018+fwidth(course),joint);
      diffuseColor.rgb*=.66+.26*mottling+.25*grain-.11*mark;
    `);
  };
  const paste = new T.MeshStandardMaterial({color:0x82958c,roughness:.92,side:T.DoubleSide});
  const wall = passageSolid(bulkheadZ, bulkheadFront, concrete);
  const approach = passageSolid(L.drawZ, bulkheadZ, paste);
  wall.mesh.name = '下部穿脉巷充填隔挡';
  approach.mesh.name = '隔挡内侧的充填料';
  group.add(wall.mesh, approach.mesh);
  let sign: T.Mesh | undefined;
  if(typeof document!=='undefined'){
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=132;
    const ctx=canvas.getContext('2d');
    if(ctx){
      ctx.fillStyle='#d9bc7b';ctx.fillRect(0,0,384,132);
      ctx.fillStyle='#303b36';ctx.fillRect(4,4,376,124);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f0e7ce';
      ctx.font='bold 46px "Microsoft YaHei",sans-serif';ctx.fillText('充填隔挡',192,49);
      ctx.font='26px "Microsoft YaHei",sans-serif';ctx.fillText('封闭区　禁止通行',192,101);
      const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
      sign=new T.Mesh(new T.PlaneGeometry(1.26,.43),
        new T.MeshStandardMaterial({map:texture,roughness:.72,metalness:.04}));
      sign.name='隔挡干侧标识';sign.position.set(.34,2.02,bulkheadFront+.015);
      group.add(sign);
    }
  }
  const update = (closure: number, fillHeight: number) => {
    wall.update(closure * L.crosscutHeight);
    approach.update(fillHeight);
    if(sign)sign.visible=closure>=1;
  };
  update(0,0);
  return {group, update};
}
