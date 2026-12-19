'use strict';
// Hash only browser content already present in the pruned public Pages site.
// The Android client checks this manifest only after an explicit user action.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const OUT='android-update-v1.json';
const EXT=/\.(?:html?|js|mjs|css|json(?:\.gz)?|b64|webmanifest|wasm|svg|png|jpe?g|webp|gif|ico|avif|bmp|mp3|ogg|wav|m4a|mp4|webm|ttf|otf|woff2?|txt|csv|pdf)$/i;
const EXCLUDED=/^(?:android-app|desktop|unity|gateway|sync-server|docs|tools|tests)\//i;
const REQUIRED=['panel-mosaic-lab/cockpit/index.html','panel-mosaic-lab/cockpit/assembly.json','engine/fmc/navrte-2611-v1.json','panel-mosaic-lab/calculator/performance.json.gz','panel-mosaic-lab/calculator/lookup-anchors.json.gz','panel-mosaic-lab/cockpit/assets/mcp-switches/owner13-photo-part0.b64'];
function eligible(p){
 return p!==OUT&&EXT.test(p)&&!EXCLUDED.test(p)&&!p.split('/').some(s=>!s||s.startsWith('.'))&&
  !/(?:^|\/)(?:__tests__|node_modules)\/|\.(?:test|spec)\.(?:js|mjs)$/i.test(p)&&!/['\x00-\x1f\x7f\\?#]/.test(p);
}
function make(root,revision){
 if(!/^[a-f0-9]{40}$/.test(revision))throw Error('Missing published checkout revision');
 const files=[];let total=0;
 function walk(abs,rel=''){
  for(const entry of fs.readdirSync(abs,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   const child=rel+entry.name,source=path.join(abs,entry.name);
   if(entry.isDirectory()&&!entry.name.startsWith('.')&&!EXCLUDED.test(child+'/')&& !/^(?:node_modules|__tests__)$/.test(entry.name))walk(source,child+'/');
   if(!entry.isFile()||!eligible(child))continue;
   const body=fs.readFileSync(source);total+=body.length;
   files.push({path:child,size:body.length,sha256:crypto.createHash('sha256').update(body).digest('hex')});
  }
 }
 walk(root);
 if(!REQUIRED.every(p=>files.some(x=>x.path===p)))throw Error('Offline bundle missing required cockpit or AIRAC content');
 if(files.length>50000||total>2*1024**3)throw Error('Offline manifest exceeds native import limits');
 const raw=JSON.stringify({schema:1,revision,files})+'\n';
 if(Buffer.byteLength(raw)>12*1024**2)throw Error('Offline manifest exceeds native input limit');
 fs.writeFileSync(path.join(root,OUT),raw);
 console.log('Android offline content: '+files.length+' public runtime files; '+total+' bytes uncompressed.');
 return {raw,files,total};
}
module.exports={make,eligible,OUT,REQUIRED};
