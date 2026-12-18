'use strict';
const fs=require('node:fs'),path=require('node:path');
const canonical='panel-mosaic-lab/cockpit/unified-workspace-v1.js';
const workspace=/\/\* UNIFIED WORKSPACE V1:[\s\S]*?\n\}\)\(window,document\);?/;
const oldBase="new URL('/panel-mosaic-lab/cockpit/index.html',doc.baseURI)";
const anchor=' const $=id=>doc.getElementById(id);';
function transform(bundle,source){
 const helper=source.match(/\n function cockpitLabBase\(base\)\{[\s\S]*?\n \}/)?.[0];
 if(!helper)throw Error('Missing canonical Test Labs URL resolver');
 const old=bundle.match(workspace)?.[0];
 if(!old||old.split(oldBase).length!==3||old.split(anchor).length!==2)throw Error('Pinned Test Labs workspace owner drift');
 const updated=old.replace(anchor,anchor+helper).replaceAll(oldBase,'cockpitLabBase(doc.baseURI)');
 const out=bundle.replace(old,()=>updated);new Function(out);return out;
}
function install({bytes,root}){
 const source=fs.readFileSync(path.join(root,canonical),'utf8');
 const file=[...bytes].filter(([name,b])=>/desktop-bundle-[a-f0-9]+\.js$/.test(name)&&b.includes('UNIFIED WORKSPACE V1:'));
 if(file.length!==1)throw Error('Expected exactly one pinned Unified workspace owner');
 bytes.set(file[0][0],Buffer.from(transform(String(file[0][1]),source)));
 if(bytes.has(canonical))bytes.set(canonical,Buffer.from(source));
}
module.exports={install,transform};
