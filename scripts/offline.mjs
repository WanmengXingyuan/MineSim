import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
// A classic IIFE plus embedded CSS avoids file:// ES-module CORS restrictions.
const bundle=await build({entryPoints:['src/main.tsx'],bundle:true,minify:true,format:'iife',platform:'browser',target:'es2022',loader:{'.webp':'dataurl'},write:false,outdir:'offline',define:{'process.env.NODE_ENV':'"production"'},legalComments:'inline'});
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text.replace(/<\/script/gi,'<\\/script');
const css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).text.replace(/<\/style/gi,'<\\/style');
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0a141c"><title>MineSim · 地下金属矿山模拟系统</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`;
await mkdir('release',{recursive:true});await writeFile('release/MineSim.html',html);
await writeFile('release/使用说明.txt',await readFile('docs/USER_GUIDE.md','utf8'));
console.log(`Offline release: release/MineSim.html (${Math.round(Buffer.byteLength(html)/1024)} KiB). No CDN or local server required.`);
