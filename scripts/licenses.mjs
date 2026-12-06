import {readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
const visited=new Set();const records=[];
async function packageAt(dir){
  let pkg;try{pkg=JSON.parse(await readFile(path.join(dir,'package.json'),'utf8'));}catch{return;}
  const key=`${pkg.name}@${pkg.version}`;if(visited.has(key))return;visited.add(key);
  const entries=await readdir(dir);const licenseFiles=entries.filter(x=>/^(licen[sc]e|copying|notice)(\.|$|-)/i.test(x));
  const texts=[];for(const f of licenseFiles){try{texts.push(`${f}\n${await readFile(path.join(dir,f),'utf8')}`);}catch{/* directories are not license text */}}
  records.push({key,license:pkg.license??'SEE PACKAGE',text:texts.join('\n\n')||'No root license file: see package metadata and source.'});
  await scan(path.join(dir,'node_modules'));
}
async function scan(dir){let entries;try{entries=await readdir(dir,{withFileTypes:true});}catch{return;}for(const e of entries){if(!e.isDirectory()||e.name.startsWith('.'))continue;const p=path.join(dir,e.name);if(e.name.startsWith('@')){for(const x of await readdir(p))await packageAt(path.join(p,x));}else await packageAt(p);}}
await scan('node_modules');records.sort((a,b)=>a.key.localeCompare(b.key));
const project=JSON.parse(await readFile('package.json','utf8'));
const text='MineSim '+project.version+' — Third-party notices\n\nRuntime dependencies: React, React DOM, Three.js, Zod (MIT).\nThe list below also includes build/test dependencies; inclusion does not mean each package is shipped in the HTML.\nMine geometry and UI were created for MineSim. The offline replay uses an original AI-generated rock and roadway texture atlas (src/assets/mine-rock-and-road.webp). Source mine footage and research photographs are credited through links in the observation panel.\n\n'+records.map(r=>`${'='.repeat(72)}\n${r.key} | ${r.license}\n${r.text}`).join('\n\n');
await mkdir('release',{recursive:true});await writeFile('release/THIRD_PARTY_LICENSES.txt',text);console.log(`Recorded ${records.length} dependency notices.`);
