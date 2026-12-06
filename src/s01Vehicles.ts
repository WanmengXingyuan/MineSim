import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Stope } from './engine';
import mine from './data/mine.json';
import { S01_LAYOUT } from './s01Layout';
import { loaderPose, smoothStep as smooth } from './s01Route';

// Coordinates within a vehicle: the nose points along +X, the axle along Z.
// The loader and truck use the actual cargo on the respective carrier in the engine.
type Group = THREE.Group;
type Material = THREE.MeshStandardMaterial;
type V3 = [number, number, number];
type SidePoint = [number, number];
type BedSection = [number, number, number]; // local x, y, half-width

const layout = S01_LAYOUT;
const { truckCapacity, loaderCapacity: bucketCapacity } = mine.simulation;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
function coat(color: number, roughness = .76, metalness = .15) {
  return new THREE.MeshStandardMaterial({color, roughness, metalness, flatShading: true});
}
function part(parent: Group, geometry: THREE.BufferGeometry, material: Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function box(parent: Group, dimensions: V3, at: V3, material: Material) {
  return part(parent, new THREE.BoxGeometry(...dimensions), material, ...at);
}
function group(parent: Group, at: V3 = [0, 0, 0]) {
  const child = new THREE.Group();
  child.position.set(...at);
  parent.add(child);
  return child;
}
function rod(parent: Group, from: V3, to: V3, radius: number, material: Material) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const direction = b.clone().sub(a);
  const shaft = part(parent, new THREE.CylinderGeometry(radius, radius, direction.length(), 7), material);
  shaft.position.lerpVectors(a, b, .5);
  shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), direction.normalize());
  return shaft;
}

// Extruded x/y silhouette, centered on the longitudinal plane.
function chassis(parent: Group, outline: SidePoint[], width: number, material: Material, at: V3 = [0,0,0]) {
  const shape = new THREE.Shape();
  outline.forEach(([x,y], i) => { if (i === 0) shape.moveTo(x,y); else shape.lineTo(x,y); });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {depth:width, bevelEnabled:false, curveSegments:1});
  geo.translate(0,0,-width/2);
  return part(parent,geo,material,...at);
}

// Open vessel with steel shell and side cheeks. Looking down into an empty bed reveals its floor.
function vessel(parent: Group, sections: BedSection[], rim: SidePoint[], steel: Material, paint: Material) {
  const points: number[] = [];
  function vertex(i: number, side: number): V3 {
    const [x,y,w] = sections[i];
    return [x,y,side*w];
  }
  function triangle(a: V3, b: V3, c: V3) { points.push(...a,...b,...c); }
  for (let i=1; i<sections.length; i++) {
    const a=vertex(i-1,-1), b=vertex(i-1,1), c=vertex(i,1), d=vertex(i,-1);
    triangle(a,b,c); triangle(a,c,d);
  }
  const floor = new THREE.BufferGeometry();
  floor.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  floor.computeVertexNormals();
  part(parent,floor,steel);
  for (const sign of [-1,1]) {
    const cheek=sections.map(([x,y]):SidePoint=>[x,y]);
    cheek.push(...rim);
    const w=Math.max(...sections.map(row=>row[2]));
    chassis(parent,cheek,.075,paint,[0,0,sign*w]);
  }
}

function oreHeap(parent: Group, length: number, width: number, height: number, material: Material, at: V3) {
  const heap = group(parent,at);
  // Ellipsoidal rows interlock, including along the lip. Scaling height visualises the actual load.
  for (let ix=0; ix<6; ix++) {
    for (let iz=0; iz<4; iz++) {
      const seed = ix*17+iz*7;
      const u = (ix+.5)/6-.5, v=(iz+.5)/4-.5;
      const dome = Math.max(.14,1-2.8*u*u-2.4*v*v);
      const stone=part(heap,new THREE.DodecahedronGeometry(1),material,
        u*length,height*dome*.46,v*width);
      stone.scale.set(length/9.2,height*(.3+.28*dome),width/6.4);
      stone.rotation.set(.21*Math.sin(seed),seed*.91,.17*Math.cos(seed));
    }
  }
  return heap;
}

// Batch rigid geometry per material, keeping wheels, articulation joint, boom and bed as separate nodes.
function batchRigid(parent: Group) {
  const buckets=new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const obj of [...parent.children]) {
    if (obj instanceof THREE.Group) { batchRigid(obj); continue; }
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) continue;
    obj.updateMatrix();
    const source = obj.geometry as THREE.BufferGeometry;
    const geo = source.index ? source.toNonIndexed() : source.clone();
    geo.deleteAttribute('uv');
    geo.applyMatrix4(obj.matrix);
    const list=buckets.get(obj.material) ?? [];
    list.push(geo);
    buckets.set(obj.material,list);
    source.dispose();
    parent.remove(obj);
  }
  for(const [material,geometries] of buckets) {
    const merged=mergeGeometries(geometries);
    geometries.forEach(g=>g.dispose());
    const mesh = new THREE.Mesh(merged,material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

export function createS01Vehicles() {
  const root = new THREE.Group();
  root.name = 'S-01 · 出矿设备';
  const yellow=coat(0xe4a83c), ochre=coat(0xa96c26), dark=coat(0x233036),
    steel=coat(0x747e82,.6,.52), rubber=coat(0x272c30,.97,.03),
    tread=coat(0x383c3e,.97,.03), glass=coat(0x45707b,.29,.36),
    rock=coat(0xaa774e,.97,.06), rail=coat(0xdfb54e,.64,.22);
  const lining=coat(0x6b7072,.8,.36);
  lining.side=THREE.DoubleSide;
  const lamp=coat(0xffeab3,.35);
  lamp.emissive.setHex(0xffdb90); lamp.emissiveIntensity=1.5;
  const red=coat(0xbf4c32,.45);
  red.emissive.setHex(0x9b2f17); red.emissiveIntensity=.6;

  function wheels(parent: Group, center: number, radius: number, track: number, thickness: number) {
    const pair: Group[]=[];
    for (const sign of [-1,1]) {
      const wheel=group(parent,[center,radius,sign*track/2]); pair.push(wheel);
      const tire=part(wheel,new THREE.CylinderGeometry(radius*.96,radius*.96,thickness,18),rubber);
      tire.rotation.x=Math.PI/2;
      const hub=part(wheel,new THREE.CylinderGeometry(radius*.49,radius*.49,thickness+.045,12),ochre);
      hub.rotation.x=Math.PI/2;
      for (let i=0;i<12;i++) {
        const angle=i*Math.PI/6;
        for(const stripe of [-1,1]){
          const lug=box(wheel,[radius*.37,radius*.11,thickness*.55],
            [Math.sin(angle)*radius*.944,Math.cos(angle)*radius*.944,stripe*thickness*.215],tread);
          lug.rotation.z=-angle;lug.rotateY(stripe*.24);
        }
      }
      for(let i=0;i<6;i++){
        const angle=i*Math.PI/3;
        const bolt=part(wheel,new THREE.CylinderGeometry(.043,.043,.032,6),steel,
          Math.cos(angle)*radius*.29,Math.sin(angle)*radius*.29,sign*(thickness/2+.028));
        bolt.rotation.x=Math.PI/2;
      }
    }
    return pair;
  }

  function cab(parent: Group, x: number, y: number, z: number, width: number, length: number, height: number) {
    const cabin=group(parent,[x,y,z]);
    box(cabin,[length,.29,width],[0,.14,0],ochre);
    box(cabin,[length*.92,height-.28,width*.88],[0,height/2,0],glass);
    for(const sx of [-1,1]) for (const sz of [-1,1]) {
      rod(cabin,[sx*length*.44,.25,sz*width*.44],[sx*length*.44,height,sz*width*.44],.065,dark);
    }
    box(cabin,[length+.15,.12,width+.12],[0,height+.025,0],yellow);
    // ROPS side post, window divider, handle, and the entrance step.
    box(cabin,[.055,height-.25,.07],[-length*.12,height*.57,width*.47],dark);
    box(cabin,[.22,.05,.05],[-length*.22,.37,width*.51],rail);
    box(cabin,[length*.54,.09,.27],[-length*.1,-.12,width*.59],steel);
  }

  const loader=group(root), front=group(loader);
  loader.name='铲运机'; front.name='铰接前车架';
  chassis(loader,[[-3.45,.81],[-2.88,.58],[-.25,.74],[.14,1.22],[-.24,1.53],[-2.88,1.61],[-3.45,1.41]],1.68,yellow);
  chassis(loader,[[-3.3,1.50],[-3.06,1.97],[-1.85,2.01],[-1.66,1.54]],1.57,ochre);
  box(loader,[.15,.65,1.84],[-3.43,1.1,0],dark);
  for(let i=0;i<7;i++) box(loader,[.065,.25,.035],[-3.12+i*.16,1.72,.796],dark);
  cab(loader,-.96,1.41,.33,1.10,1.15,1.12);
  box(loader,[.07,.47,.78],[-1.59,2.12,-.32],dark);
  for(const side of [-1,1]){
    rod(loader,[-2.9,1.61,side*.88],[-2.9,1.98,side*.88],.035,rail);
    rod(loader,[-2.9,1.98,side*.88],[-1.86,1.98,side*.88],.035,rail);
    box(loader,[.07,.13,.25],[-3.53,1.46,side*.58],red);
  }
  chassis(front,[[-.2,.78],[.52,.63],[1.82,.7],[2.02,1.23],[1.56,1.57],[.28,1.58]],1.38,yellow);
  for (const side of [-1,1]){
    box(front,[1.76,.12,.42],[1.19,1.71,side*.87],ochre);
    box(front,[.13,.17,.27],[1.98,1.73,side*.83],lamp);
  }
  part(front,new THREE.CylinderGeometry(.19,.19,.75,12),steel,.02,1.18,0);
  const loaderWheels=[...wheels(loader,-2.32,.70,1.85,.48),...wheels(front,1.34,.70,1.85,.48)];
  const boom=group(front,[.70,1.32,0]);
  const boomLength=2.78;
  for(const side of [-1,1]){
    chassis(boom,[[-.15,-.12],[.1,.22],[1.44,.2],[boomLength,.08],[boomLength,-.11],[1.32,-.08]],.14,yellow,[0,0,side*.54]);
    rod(boom,[.12,.13,side*.42],[1.93,.36,side*.42],.075,steel);
  }
  box(boom,[.2,.15,1.23],[1.13,.10,0],dark);
  const bucket=group(boom,[boomLength,0,0]);
  vessel(bucket,[[-.27,.71,1.10],[-.33,.12,1.10],[.12,-.19,1.10],[1.25,-.18,1.10]],[[.64,.2],[-.15,.69]],lining,ochre);
  for (let i=0;i<6;i++){
    chassis(bucket,[[1.05,-.18],[1.06,-.06],[1.47,-.16],[1.49,-.2]],.15,steel,[0,0,-.91+i*.362]);
  }
  const bucketOre=oreHeap(bucket,1.10,1.88,.53,rock,[.31,.03,0]);

  const truck=group(root);
  truck.name='地下运矿车';
  // Origin at bedside center; vehicle faces world -X. The intake can meet it from the rear.
  chassis(truck,[[-2.97,.86],[-2.62,.72],[3.22,.77],[3.45,1.28],[3.1,1.56],[-2.86,1.59]],1.67,dark);
  chassis(truck,[[1.35,1.22],[1.67,1.83],[3.55,1.65],[3.80,1.09],[3.2,.83]],1.95,yellow);
  cab(truck,2.36,1.54,.41,1.24,1.38,1.22);
  box(truck,[.16,.33,2.30],[3.65,1.03,0],steel);
  for(const side of [-1,1]) {
    box(truck,[2.15,.12,.50],[2.16,1.77,side*.98],ochre);
    box(truck,[.09,.16,.32],[3.66,1.51,side*.71],lamp);
    box(truck,[.10,.13,.30],[-2.93,1.20,side*.81],red);
  }
  const truckWheels=[...wheels(truck,-1.83,.83,2.12,.54),...wheels(truck,2.29,.83,2.12,.54)];
  // Pivot at the rear sill. Bed and its payload rotate together at the ore pass.
  const bed=group(truck,[-2.56,1.53,0]);
  vessel(bed,[[0,.42,1.12],[.62,.03,1.12],[3.71,.03,1.12],[4.28,1.14,1.12]],[[3.76,1.33],[.23,1.06]],lining,yellow);
  for(const side of [-1,1]) {
    for(let i=0;i<4;i++) {
      rod(bed,[.65+i*.83,.16,side*1.17],[.44+i*.83,1.04,side*1.17],.06,ochre);
    }
    rod(bed,[.23,1.07,side*1.16],[3.78,1.34,side*1.16],.07,yellow);
  }
  const truckOre=oreHeap(bed,3.35,1.92,1.74,rock,[2.08,.15,0]);
  truck.rotation.y=Math.PI;
  batchRigid(root);

  function contactShadow(parent: Group, centerX: number, length: number, width: number, axles: number[], gauge: number) {
    const size = 64;
    const bytes = new Uint8Array(size*size*4);
    for (let i=0; i<size*size; i++) {
      const x = centerX + ((i%size + .5)/size - .5) * length;
      const z = ((Math.floor(i/size) + .5)/size - .5) * width;
      const body = Math.exp(-(((x-centerX)/(length*.34))**4 + (z/(width*.31))**4));
      let tires = 0;
      for (const axle of axles) {
        const dx = (x-axle)/.50;
        const dz = (Math.abs(z)-gauge/2)/.28;
        tires = Math.max(tires, Math.exp(-dx*dx-dz*dz));
      }
      bytes.set([17,20,20,Math.round(255*(.28*body + .45*tires))],i*4);
    }
    const alpha=new THREE.DataTexture(bytes,size,size);
    alpha.magFilter=THREE.LinearFilter;
    alpha.needsUpdate=true;
    const shade=new THREE.MeshBasicMaterial({
      map:alpha, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1,
    });
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(length,width),shade);
    shadow.rotation.x=-Math.PI/2;
    shadow.position.set(centerX,.02,0); parent.add(shadow);
  }
  contactShadow(truck,.28,8.0,3.3,[-1.83,2.29],2.12);
  contactShadow(loader,-1.70,4.5,2.96,[-2.32],1.85);
  contactShadow(front,1.04,3.15,2.96,[1.34],1.85);

  // Fleet markings are painted onto the two outer panels, not camera-facing sprites.
  function fleetPlate(parent: Group, text: string, width: number, center: V3) {
    if (typeof document === 'undefined') return;
    const canvas=document.createElement('canvas');
    canvas.width=160; canvas.height=54;
    const ctx=canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle='#344046'; ctx.fillRect(0,0,160,54);
    ctx.fillStyle='#d7bd82'; ctx.fillRect(0,0,7,54);
    ctx.font='bold 33px Arial,sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillStyle='#eee5c9'; ctx.fillText(text,84,28);
    const texture=new THREE.CanvasTexture(canvas);
    texture.colorSpace=THREE.SRGBColorSpace;
    const ink=new THREE.MeshStandardMaterial({map:texture,roughness:.8,metalness:.08});
    for(const sign of [-1,1]){
      const plate=new THREE.Mesh(new THREE.PlaneGeometry(width,width*54/160),ink);
      plate.position.set(center[0],center[1],center[2]*sign);
      plate.rotation.y=sign>0?0:Math.PI;
      parent.add(plate);
    }
  }
  fleetPlate(loader,'LD-01',1.05,[-2.53,1.20,.85]);
  fleetPlate(bed,'TR-01',1.12,[2.24,.72,1.24]);

  // Soft work-light footprint on the roadway. A local, generated texture avoids
  // extra shadow-casting spotlights in the already lit underground gallery.
  const lightSize=48;
  const pixels=new Uint8Array(lightSize*lightSize*4);
  for (let i=0;i<lightSize*lightSize;i++){
    const x=(i%lightSize+.5)/lightSize, z=(Math.floor(i/lightSize)+.5)/lightSize-.5;
    const distance=((x-.5)/.5)**2+(z/(.15+.34*x))**2;
    pixels[i*4]=255;pixels[i*4+1]=232;pixels[i*4+2]=172;
    pixels[i*4+3]=Math.round(115*Math.max(0,1-distance)**1.4);
  }
  const texture=new THREE.DataTexture(pixels,lightSize,lightSize);
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  const roadGlow=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,opacity:.54,blending:THREE.AdditiveBlending});
  for(const [vehicle,nose] of [[front,1.98],[truck,3.65]] as const){
    const pool=new THREE.Mesh(new THREE.PlaneGeometry(5.2,3.8),roadGlow);
    pool.rotation.x=-Math.PI/2;pool.position.set(nose+2.65,.035,0);
    vehicle.add(pool);
  }

  function update(st: Stope) {
    const cycle=st.loader;
    const t=clamp(cycle.progress,0,1);
    const show=st.stage==='ready' || st.truck.cargo>0 || cycle.cargo>0 ||
      (st.stage==='ventilating' && st.removed>0);
    root.visible=show;
    if(!show) return;

    // Curls and lift are angles about local Z. Subtract boom pitch to control
    // the bucket's absolute orientation and keep ore cradled through the approach.
    const pose = loaderPose(cycle.phase, t);
    loader.position.set(pose.x, layout.floorY, pose.z);
    loader.rotation.y = pose.heading;
    front.rotation.y = pose.articulation;
    let lift=-.40, curl=.12;
    switch(cycle.phase) {
      case 'scoop':
        lift=lerp(-.40,-.25,smooth((t-.52)/.48));
        curl=lerp(-.05,.32,smooth((t-.28)/.72));
        break;
      case 'carry':
        lift=lerp(-.25,.93,smooth((t-.45)/.50));
        curl=.32;
        break;
      case 'tip':
        lift=.93;
        curl=lerp(.32,-1.28,smooth(t));
        break;
      case 'return':
        lift=lerp(.93,-.40,smooth(t/.65));
        curl=lerp(-1.28,-.05,smooth(t/.48));
        break;
    }
    boom.rotation.z=lift;
    bucket.rotation.z=curl-lift;
    bucketOre.visible=cycle.cargo>0;
    bucketOre.scale.y=clamp(cycle.cargo/bucketCapacity,.04,1);
    for(const wheel of loaderWheels) wheel.rotation.z=pose.rollingDistance/.70;

    truck.position.set(lerp(0,layout.passX,st.truck.position),layout.floorY,layout.transferZ);
    truckOre.visible=st.truck.cargo>0;
    const payload=clamp(st.truck.cargo/truckCapacity,0,1);
    // A part-load starts in the middle; both the base and the crest grow as
    // buckets accumulate. The three scale factors multiply to the load fraction.
    const spread=payload**.275;
    truckOre.scale.set(spread,payload**.45,spread);
    // The engine books unloading on arrival. Keep the bed low along the haul;
    // at a full bin the truck holds its ore rather than pouring an unbooked load.
    bed.rotation.z=st.truck.cargo===0 ? .63*smooth((st.truck.position-.90)/.10) : 0;
    for(const wheel of truckWheels) wheel.rotation.z=-Math.abs(layout.passX)*st.truck.position/.83;
  }
  return {group:root,update};
}
