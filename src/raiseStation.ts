import * as T from 'three';
import {cuttingHeight,raiseTools,type RaisePose} from './raiseEquipment';
import {batchGalleryFixtures} from './s01RenderBudget';

// Unfolded teaching specimen, in display coordinates. The two access galleries
// are separated vertically; only the back half of the circular bore wall is kept.
export const raiseSpan=7.6;
const radius=.70,pilotRadius=.14;

function stone(map:T.Texture,ore:number,surface:'section'|'gallery'|'bore'){
  const wall=surface!=='section';
  const m=new T.MeshStandardMaterial({map,color:surface==='gallery'?0x758185:surface==='bore'?0x64716d:0xe1cdb4,roughness:.94,side:T.DoubleSide});
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 stoneWorld;varying vec3 stoneAxis;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nstoneWorld=(modelMatrix*vec4(transformed,1.)).xyz;stoneAxis=normalize(mat3(modelMatrix)*objectNormal);');
    shader.fragmentShader='varying vec3 stoneWorld;varying vec3 stoneAxis;\n'+shader.fragmentShader;
    const c=new T.Color(ore);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 q=stoneWorld;vec3 w=pow(abs(normalize(stoneAxis)),vec3(5.)); w/=max(0.001,w.x+w.y+w.z);
      vec3 tile=texture2D(map,q.zy*.64).rgb*w.x+texture2D(map,q.xz*.64+0.41).rgb*w.y+texture2D(map,q.xy*.64+.13).rgb*w.z;
      float bed=q.y*.89-q.x*.39+.23*sin(q.x*1.2+q.y*.62)+.19*sin(q.z*2.3+q.x*.67);
      float joint=smoothstep(.040,.15,abs(sin(bed*2.7+tile.g*.37)));
      float seam=smoothstep(.78,1.,sin(bed*1.78+.62*sin(q.x*.94))) * (.36+tile.r*.9);
      diffuseColor.rgb*=tile*(.76+.24*joint)*mix(vec3(.90,.98,1.02),vec3(${(c.r+.35).toFixed(3)},${(c.g+.36).toFixed(3)},${(c.b+.31).toFixed(3)}),${wall?'.16':'.78'}*seam);
      ${wall?'diffuseColor.rgb*=mix(.42,1.04,smoothstep(-2.55,-.05,q.z));':''}
      ${surface==='bore'?'float score=sin(q.y*49.+q.x*2.+q.z*5.+tile.r*.75); diffuseColor.rgb*=.87+.13*score;':''}
    `);
  };
  m.customProgramCacheKey=()=>`raise-rock-${ore}-${surface}`;
  return m;
}

function boreWall(r:number,m:T.Material){
  const geo=new T.CylinderGeometry(r,r,1,32,1,true,Math.PI/2,Math.PI);
  geo.translate(0,.5,0);
  return new T.Mesh(geo,m);
}

export function createRaiseStation(map:T.Texture,ore:number){
  const group=new T.Group(),fixed=new T.Group();group.add(fixed);
  const cut=stone(map,ore,'section'),host=stone(map,ore,'gallery'),bore=stone(map,ore,'bore');
  const steel=new T.MeshStandardMaterial({color:0x485453,metalness:.32,roughness:.70});
  const panel=new T.MeshStandardMaterial({color:0xb9833d,roughness:.72});
  const dark=new T.MeshStandardMaterial({color:0x242d2f,roughness:.93});
  const fluorescent=new T.MeshBasicMaterial({color:0xffe0a0});
  function box(parent:T.Group,x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material){
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),m);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  const width=10.7,depth=2.35;
  for(const sign of [-1,1]){
    const w=width/2-radius;
    box(fixed,sign*(radius+w/2),raiseSpan/2,-depth/2,w,raiseSpan,depth,cut);
  }
  box(fixed,0,raiseSpan/2,-1.59,2*radius,raiseSpan,1.53,cut);
  function gallery(floor:number,roof:number,openCollar:boolean){
    box(fixed,0,(roof+floor)/2,-2.88,width,roof-floor,.52,host);
    if(!openCollar)box(fixed,0,roof+.21,-1.15,width,.42,2.95,host);
    const haunch=box(fixed,0,roof-.23,-2.55,width,.54,.71,host);haunch.rotation.x=.54;
    box(fixed,0,roof-.53,-2.48,width,.067,.067,steel);
    box(fixed,0,roof-.69,-2.49,width,.040,.048,dark);
    for(const x of [-4.35,-2.37,1.91,4.22]){
      box(fixed,x,roof-.52,-2.40,.08,.29,.18,steel);
    }
    for(const x of [-3.28,3.35]){
      box(fixed,x,roof-.13,-1.75,.72,.09,.21,steel);
      box(fixed,x,roof-.19,-1.75,.60,.044,.14,fluorescent);
    }
  }
  gallery(raiseSpan,raiseSpan+2.40,false);
  gallery(-1.63,0,true);
  box(fixed,0,-1.82,-1.15,width,.37,2.94,host);
  // Machine auxiliaries along the upper gallery wall.
  box(fixed,2.09,raiseSpan+.38,-1.78,1.22,.76,.69,panel);
  box(fixed,2.09,raiseSpan+.045,-1.74,1.42,.09,.79,steel);
  for(let j=0;j<5;j++)box(fixed,2.07,raiseSpan+.24+j*.09,-1.412,.82,.032,.023,dark);
  for(const x of [1.64,2.54])box(fixed,x,raiseSpan+.82,-1.78,.12,.11,.24,steel);
  const cable=new T.CatmullRomCurve3([new T.Vector3(2.0,raiseSpan+.12,-1.41),new T.Vector3(1.52,raiseSpan+.037,-.96),
    new T.Vector3(.85,raiseSpan+.047,-.84),new T.Vector3(.72,raiseSpan+.38,-.43)]);
  fixed.add(new T.Mesh(new T.TubeGeometry(cable,16,.047,6,false),dark));
  batchGalleryFixtures(fixed);
  const tools=raiseTools();
  tools.machine.position.y=raiseSpan;
  group.add(tools.machine,tools.pilot,tools.reamer,tools.rod);
  const full=box(group,0,0,-.40,radius*2,1,.80,cut);
  const sideWidth=radius-pilotRadius;
  const cheeks=[-1,1].map(sign=>box(group,sign*(pilotRadius+sideWidth/2),0,-.40,sideWidth,1,.8,cut));
  const pilotWall=boreWall(pilotRadius,bore),wideWall=boreWall(radius,bore);group.add(pilotWall,wideWall);
  function segment(mesh:T.Mesh,bottom:number,top:number,anchor:'centre'|'bottom'){
    const length=Math.max(0,top-bottom);mesh.visible=length>.0001;
    mesh.scale.y=Math.max(.0001,length);mesh.position.y=anchor==='centre'?(bottom+top)/2:bottom;
  }
  const collar=new T.Mesh(new T.RingGeometry(pilotRadius,radius,32,1,0,Math.PI),cut);
  collar.rotation.x=-Math.PI/2;group.add(collar);
  const handed=new T.Group();group.add(handed);
  // Removable upper collar guard after the unit has been withdrawn.
  for(const x of [-.87,.87])for(const z of [-.61,.52])box(handed,x,raiseSpan+.43,z,.055,.86,.055,panel);
  for(const x of [-.87,.87])for(const h of [.44,.86])box(handed,x,raiseSpan+h,-.045,.055,.048,1.20,panel);
  for(const h of [.44,.86])box(handed,0,raiseSpan+h,-.61,1.79,.048,.053,panel);
  batchGalleryFixtures(handed);
  function update(p:RaisePose){
    const tip=raiseSpan*(1-p.pilot),cutY=raiseSpan*p.starter;
    segment(full,0,tip,'centre');cheeks.forEach(m=>segment(m,Math.max(tip,cutY),raiseSpan,'centre'));
    segment(pilotWall,Math.max(tip,cutY),raiseSpan,'bottom');segment(wideWall,0,cutY,'bottom');
    collar.visible=p.pilot>0&&p.starter<1;
    collar.position.y=p.starter>0?cutY:raiseSpan;
    const y=raiseSpan*cuttingHeight(p),working=p.phase==='pilot'||p.phase==='ream';
    tools.machine.visible=p.phase==='pending'||working;tools.rod.visible=working;
    tools.pilot.visible=p.phase==='pilot';tools.reamer.visible=p.phase==='ream';
    tools.pilot.position.y=tools.reamer.position.y=y;
    tools.pilot.rotation.y=p.pilot*18;tools.reamer.rotation.y=p.starter*22;
    const chuck=raiseSpan+1.30;
    tools.rod.position.y=(y+chuck)/2;tools.rod.scale.y=chuck-y;
    handed.visible=p.phase==='handover'||p.phase==='complete';
  }
  return {group,update};
}
