'use strict';
// Preserve all locked overhead images and the stage renderer. Install only
// the editable OH22 live control layer and the two input exemptions it needs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const cockpit='panel-mosaic-lab/cockpit/';
const atlas=cockpit+'assets/oh22-cpcs/knob-source-atlas.webp';
function install({bytes,root}){
 for(const f of ['pressurization-oh22-model.js','pressurization-oh22.js','pressurization-oh22.css']){
  const target=cockpit+f;
  if(!bytes.has(target))throw Error('Missing pinned OH22 owner: '+target);
  const local=fs.readFileSync(path.join(root,target));
  if(f.endsWith('.js'))new (require('node:vm').Script)(local.toString(),{filename:f});
  bytes.set(target,local);
 }
 const art=fs.readFileSync(path.join(root,atlas));
 if(crypto.createHash('sha256').update(art).digest('hex')!==ATLAS_SHA)throw Error('OH22 database knob atlas digest mismatch');
 bytes.set(atlas,art);
 const bridge=cockpit+'desktop-bundle-90bf28e49f7aba34.js';
 const source=bytes.get(bridge)?.toString();
 const selector='.oh22-dcpcs-altitude-knob';
 if(!source||source.split(selector).length!==3)throw Error('OH22 overhead wheel and drag input seam changed');
 bytes.set(bridge,Buffer.from(source.replaceAll(selector,'.oh22-cpcs-database-knob,'+selector)));
}
const ATLAS_SHA='23b29e12332231573246e355e5aa3fc66038daa245fabd61d810d0698795489b';
module.exports={install,ATLAS_SHA,atlas};
