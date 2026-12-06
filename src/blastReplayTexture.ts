import * as T from 'three';
import atlasUrl from './assets/mine-rock-and-road.webp';

const resolution=640;
const listeners=new Set<()=>void>();
let maps:{rock:T.DataTexture;road:T.DataTexture}|undefined;

function map() {
  // WebGL allocates fixed-size texture storage on first use. The decoded tile
  // must fit that same allocation, including when the first view is paused.
  const pixels=new Uint8Array(resolution*resolution*4).fill(162);
  for(let alpha=3;alpha<pixels.length;alpha+=4)pixels[alpha]=255;
  const texture=new T.DataTexture(pixels,resolution,resolution);
  texture.colorSpace=T.SRGBColorSpace;texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.anisotropy=4;texture.needsUpdate=true;
  return texture;
}

export function replayTextures() {
  if(maps)return maps;
  const rock=map(),road=map();
  maps={rock,road};
  const atlas=new Image();
  atlas.onload=()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=resolution;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)return;
    const tileWidth=atlas.naturalWidth/2, tileHeight=atlas.naturalHeight;
    for(const [i,texture] of [rock,road].entries()){
      ctx.drawImage(atlas,tileWidth*i+1,1,tileWidth-2,tileHeight-2,0,0,resolution,resolution);
      const pixels=ctx.getImageData(0,0,resolution,resolution).data;
      let mean=0;
      for(let p=0;p<pixels.length;p+=4)mean+=(pixels[p]+pixels[p+1]+pixels[p+2])/3;
      mean/=resolution*resolution;
      const normalized=new Uint8Array(pixels.length);
      for(let p=0;p<pixels.length;p+=4){
        for(let k=0;k<3;k++)normalized[p+k]=Math.max(22,Math.min(248,166+(pixels[p+k]-mean)*1.29));
        normalized[p+3]=255;
      }
      texture.image={data:normalized,width:resolution,height:resolution};texture.needsUpdate=true;
    }
    for(const redraw of listeners)redraw();
  };
  atlas.src=atlasUrl;
  return maps;
}

export function onReplayTextureReady(redraw:()=>void) {
  listeners.add(redraw);
  return ()=>{
    listeners.delete(redraw);
    if(!listeners.size){maps?.rock.dispose();maps?.road.dispose();}
  };
}
