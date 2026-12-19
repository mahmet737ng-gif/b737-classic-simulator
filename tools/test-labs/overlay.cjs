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
 const labs=/((?:^|\n) const LABS=\[\n)([\s\S]*?)(\n \];)/;
 const checked=source.match(labs)?.[2];
 if(!checked||!labs.test(old))throw Error('Missing canonical or pinned Test Labs list');
 // The source is the one menu inventory. Otherwise a pinned copy continues
 // linking to retired labs even after the canonical source is updated.
 const updated=old.replace(anchor,anchor+helper).replaceAll(oldBase,'cockpitLabBase(doc.baseURI)')
  .replace(labs,(_,head,oldRows,foot)=>head+checked+foot);
 const out=bundle.replace(old,()=>updated);new Function(out);return out;
}
function install({bytes,root}){
 const source=fs.readFileSync(path.join(root,canonical),'utf8');
 // The pinned artifact also retains historical workspace copies; patch the
 // exact bundle referenced by the public cockpit entry, not dormant copies.
 const file='panel-mosaic-lab/cockpit/desktop-bundle-c0721da98ea446b1.js';
 const current=bytes.get(file);
 if(!current?.includes('UNIFIED WORKSPACE V1:'))throw Error('Missing published cockpit Test Labs owner: '+file);
 bytes.set(file,Buffer.from(transform(String(current),source)));
 if(bytes.has(canonical))bytes.set(canonical,Buffer.from(source));
}
module.exports={install,transform};
