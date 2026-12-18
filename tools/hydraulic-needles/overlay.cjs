'use strict';
// Patch only the single pointer owner in the pinned Pages entry.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const C='panel-mosaic-lab/cockpit/', OWNER='engine/fmc/desktop-bundle-5633b67f183051c5.js';
const SOURCE='hydraulic-needle-source-v1.js', GAUGE='isn-engine-gauges.js';
function replaceOwner(s,file,source){
 const marker='/* ./'+file+'?';
 const index=s.indexOf(marker);
 if(index<0||s.indexOf(marker,index+marker.length)>=0)throw Error('Missing/duplicate '+file+' owner');
 const head=' */\ntry{\n', tail='\n}catch(error){queueMicrotask(()=>{throw error});}';
 const start=s.indexOf(head,index);
 const end=s.indexOf(tail,start+head.length);
 if(start<0||end<0)throw Error('Invalid '+file+' owner boundaries');
 return s.slice(0,start+head.length)+source.trimEnd()+'\n'+s.slice(end);
}
function inject(html){
 if(html.includes(SOURCE)||html.split('</head>').length!==2)throw Error('Unexpected hydraulics entry marker');
 return html.replace('</head>','<script src="./'+SOURCE+'?v=ATA29-NEEDLES-1" defer></script></head>');
}
function install({bytes,root}){
 const browser=file=>{const s=fs.readFileSync(path.join(root,C,file),'utf8');new vm.Script(s,{filename:file});return s;};
 if(!bytes.has(OWNER)||!bytes.has(C+'index.html'))throw Error('Absent Unified hydraulic render targets');
 bytes.set(OWNER,Buffer.from(replaceOwner(bytes.get(OWNER).toString('utf8'),GAUGE,browser(GAUGE))));
 bytes.set(C+SOURCE,Buffer.from(browser(SOURCE)));
 bytes.set(C+'index.html',Buffer.from(inject(bytes.get(C+'index.html').toString('utf8'))));
 if(bytes.has(C+GAUGE))bytes.set(C+GAUGE,Buffer.from(browser(GAUGE)));
}
module.exports={install,inject,replaceOwner,OWNER};
