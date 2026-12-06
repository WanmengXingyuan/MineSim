import * as T from 'three';
import {S01_LAYOUT as L} from './s01Layout';
import {rockNoise,sectionAt} from './s01Rock';
import {brokenOrePile} from './s01MuckPile';
import type {Stope} from './engine';

function solidGeometry(cut:boolean,fill:boolean,height=30.35){
  const positions:number[]=[],colors:number[]=[],uvs:number[]=[];
  const rows=Math.max(3,Math.ceil(height*1.35)),columns=cut?22:38;
  const dark=new T.Color(fill?'#697a7e':'#565c5e');
  const medium=new T.Color(fill?'#a8aba1':'#9c8e78');
  const rich=new T.Color(fill?'#b4b6a8':'#b6935e');
  function color(x:number,y:number,z:number){
    const host=rockNoise(x*.5,y*.42,z*.44);
    const pocket=rockNoise(x*.52,z*.78-y*.19+host*.6,y*.23);
    return dark.clone().lerp(medium,fill?.46+.13*host:.2+.63*host)
      .lerp(rich,fill?0:Math.min(.68,Math.max(0,pocket-.46)*1.8));
  }
  function append(a:T.Vector3,b:T.Vector3,c:T.Vector3){
    for(const v of [a,b,c]){
      const rgb=color(v.x,v.y,v.z);colors.push(rgb.r,rgb.g,rgb.b);
      positions.push(v.x,v.y,v.z);uvs.push((v.z+v.x*.52)*.43,v.y*.43);
    }
  }
  function ring(y:number){
    const s=sectionAt(y);
    return Array.from({length:columns+1},(_,i)=>{
      const angle=cut?Math.PI*.5+Math.PI*i/columns:Math.PI*2*i/columns;
      return new T.Vector3((cut?.16:0)+s.rx*.965*Math.cos(angle),y,s.z+s.rz*.965*Math.sin(angle));
    });
  }
  let low=ring(0);
  for(let j=1;j<=rows;j++){
    const high=ring(j/rows*height);
    for(let i=0;i<columns;i++){append(low[i],high[i],low[i+1]);append(low[i+1],high[i],high[i+1]);}
    if(cut){
      for(let i=0;i<12;i++){
        const a=low[0].clone().lerp(low[columns],i/12),b=low[0].clone().lerp(low[columns],(i+1)/12);
        const c=high[0].clone().lerp(high[columns],i/12),d=high[0].clone().lerp(high[columns],(i+1)/12);
        append(a,b,c);append(b,d,c);
      }
    }
    if(j===rows){const centre=new T.Vector3(cut?.16:0,height,L.drawZ+(L.upperOreZ/L.upperY)*height);
      for(let i=0;i<columns;i++)append(centre,high[i+1],high[i]);
    }
    low=high;
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}

export function createContents(map:T.Texture,cut:boolean) {
  const group=new T.Group();
  const oreMat=new T.MeshStandardMaterial({map,vertexColors:true,metalness:.27,roughness:.7,side:T.DoubleSide});
  const ore=new T.Mesh(solidGeometry(cut,false),oreMat);
  ore.castShadow=true;ore.receiveShadow=true;group.add(ore);
  // Show the existing upper opening through the ore, independently of camera mode.
  oreMat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 bodyPoint;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbodyPoint=position;');
    shader.fragmentShader='varying vec3 bodyPoint;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
       float y=bodyPoint.y-${L.upperY.toFixed(1)};
       if (y>=0.0 && bodyPoint.z>${(L.upperOreZ-4).toFixed(1)} &&
       pow(bodyPoint.x/2.75,2.0)+pow(max(0.0,y-2.75)/1.9,2.0)<1.0) discard;`.replace('pow(bodyPoint.x/2.75,2.0)','(bodyPoint.x/2.75)*(bodyPoint.x/2.75)'));
  };
  const fill=new T.Mesh(solidGeometry(cut,true,1),new T.MeshStandardMaterial({map,vertexColors:true,roughness:.95,side:T.DoubleSide}));
  fill.castShadow=true;fill.receiveShadow=true;group.add(fill);
  const pile=brokenOrePile(map); group.add(pile.group);
  let lastHeight=-1;
  function update(st:Stope){
    ore.visible=st.solid>0;
    pile.update(st.broken);
    const f=st.job?.kind==='fill'?st.job.progress/100:['curing','review','complete'].includes(st.stage)?1:0;
    fill.visible=f>.001;
    if(fill.visible && Math.abs(lastHeight-f)>.002){
      fill.geometry.dispose();fill.geometry=solidGeometry(cut,true,30.35*f);lastHeight=f;
    }
    fill.material.color.setRGB(.68+.29*st.cure/100,.81+.17*st.cure/100,.82+.13*st.cure/100);
  }
  return {group,update};
}
