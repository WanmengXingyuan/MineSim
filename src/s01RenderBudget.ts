import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Fixed structures share draws within each part of a gallery. Rigid mesh
 * transforms are baked once, but the adjacent level and far end can still be culled. */
export function batchGalleryFixtures(root:T.Group) {
  root.updateMatrixWorld(true);
  const inverse=new T.Matrix4().copy(root.matrixWorld).invert();
  const transform=new T.Matrix4(), origin=new T.Vector3();
  const batches=new Map<string,T.Mesh<T.BufferGeometry,T.Material>[]>();
  root.traverse(node=>{
    if(!(node instanceof T.Mesh) || node instanceof T.InstancedMesh ||
      Array.isArray(node.material) || node.material.transparent) return;
    origin.setFromMatrixPosition(node.matrixWorld).applyMatrix4(inverse);
    const cell=[Math.floor((origin.x+5)/16),Math.floor(origin.y/14),Math.floor(origin.z/14)];
    const key=[...cell,node.material.uuid,Number(node.castShadow),Number(node.receiveShadow)].join('/');
    const list=batches.get(key)??[];
    list.push(node);
    batches.set(key,list);
  });
  for(const items of batches.values()){
    if(items.length<2)continue;
    const geometries=items.map(mesh=>{
      const g=mesh.geometry.index?mesh.geometry.clone():mesh.geometry.clone().setIndex(
        Array.from({length:mesh.geometry.attributes.position.count},(_,i)=>i));
      transform.multiplyMatrices(inverse,mesh.matrixWorld);
      return g.applyMatrix4(transform);
    });
    const merged=mergeGeometries(geometries);
    geometries.forEach(g=>g.dispose());
    if(!merged)continue;
    const first=items[0], mesh=new T.Mesh(merged,first.material);
    mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
    items.forEach(m=>{m.removeFromParent();m.geometry.dispose();});
    root.add(mesh);
  }
}

/** Active fixture count stays fixed while walking. Distant emissive housings
 * stay in the scene; the nearest illumination volumes follow the viewpoint. */
export function manageGalleryLights(root:T.Group) {
  const points:T.PointLight[]=[],spots:T.SpotLight[]=[];
  root.traverse(o=>{
    if(o instanceof T.PointLight)points.push(o);
    if(o instanceof T.SpotLight)spots.push(o);
  });
  const focus=new T.Vector3(), previous=new T.Vector3(Infinity,0,0);
  let lastMode='';
  function nearest(list:(T.SpotLight|T.PointLight)[],budget:number){
    list.sort((a,b)=>a.position.distanceToSquared(focus)-b.position.distanceToSquared(focus));
    list.forEach((light,i)=>{light.visible=i<budget;});
  }
  return (camera:T.PerspectiveCamera,indoor:boolean,economy:boolean)=>{
    if(indoor)camera.getWorldDirection(focus).multiplyScalar(5).add(camera.position);
    else focus.set(-7,6,17);
    const mode=[indoor,economy].join('/');
    if(lastMode===mode && previous.distanceToSquared(focus)<1)return;
    previous.copy(focus);lastMode=mode;
    nearest(points,economy?1:indoor?3:2);
    nearest(spots,indoor||!economy?1:0);
  };
}

/** Samples only consecutive animated frames. Idle gaps, resize and initial
 * shader compilation must never tell the controller to permanently blur a paused scene. */
export function frameBudget(renderer:T.WebGLRenderer) {
  let width=1,height=1,ceiling=1,ratio=1,windowStart=0,frames=0,last=0,fastWindows=0;
  let economy=false;
  function apply(){
    const manualRatio=Math.min(ceiling,.72,Math.sqrt(320000/(width*height)));
    renderer.setPixelRatio(economy?manualRatio:ratio);
  }
  function setEconomy(next:boolean){
    if(economy===next)return;
    economy=next;apply();restart();
  }
  function resize(w:number,h:number){
    width=w;height=h;
    ceiling=Math.min(devicePixelRatio||1,1.5,Math.sqrt(1150000/(w*h)));
    ratio=Math.min(ratio,ceiling);
    apply();renderer.setSize(w,h,false);
    restart();
  }
  function restart(){windowStart=0;frames=0;last=0;fastWindows=0;}
  function sample(now:number){
    if(economy)return;
    if(!last||now-last>1800){windowStart=now;last=now;frames=0;return;}
    last=now;frames++;
    if(now-windowStart<700 || frames<2)return;
    const cost=(now-windowStart)/frames;
    windowStart=now;frames=0;
    fastWindows=cost<18?fastWindows+1:0;
    const floor=Math.min(1,ceiling,Math.max(.50,Math.sqrt(170000/(width*height))));
    const next=cost>30?Math.max(floor,ratio*.80):
      fastWindows>=4?Math.min(ceiling,ratio*1.12):ratio;
    if(Math.abs(next-ratio)<.035)return;
    ratio=next;fastWindows=0;
    renderer.setPixelRatio(ratio);
  }
  return {resize,restart,sample,setEconomy};
}
