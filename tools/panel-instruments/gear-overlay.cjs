'use strict';
const fs=require('node:fs'),path=require('node:path');
const file='panel-mosaic-lab/cockpit/landing-gear-unified-v1.js';
function apply(source,delta){
 const hunks=delta.split(/^@@[^\n]*@@[^\n]*\n/m).slice(1);
 if(!hunks.length)throw Error('Missing conventional gear patch hunks');
 for(const hunk of hunks){
  const lines=hunk.match(/^[ +\-].*$/gm)||[];
  const from=lines.filter(x=>x[0]!=='+').map(x=>x.slice(1)).join('\n')+'\n';
  const to=lines.filter(x=>x[0]!=='-').map(x=>x.slice(1)).join('\n')+'\n';
  if(!from.trim()||source.split(from).length!==2)throw Error('Wrong underlying gear release: '+from.slice(0,100));
  source=source.replace(from,()=>to);
 }
 new Function(source);
 return source;
}
function install(bytes,root){
 const delta=fs.readFileSync(path.join(root,'tools/panel-instruments/conventional-gear.patch'),'utf8');
 bytes.set(file,Buffer.from(apply(bytes.get(file).toString(),delta)));
}
module.exports={install,apply};
