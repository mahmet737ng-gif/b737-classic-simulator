'use strict';
// Hand the standalone trainer an isolated instance of the *same* patched
// terminal/enroute route store. Never run the containing cockpit bundle.
const fs=require('node:fs'),path=require('node:path');
const prefix='cdu-standalone-v6/',su='engine/fmc/desktop-bundle-5633b67f183051c5.js';
const moduleRx=/\/\* \.\/cdu-sg-route-state-v1\.js\?[^\n]*\*\/\ntry\{\n([\s\S]*?)(?=\n\}catch\(error\))/g;
const marker=' if(!root||!root.parent||root.parent===root)return;';
function install({bytes,root}){
 const selector=prefix+'cdu-sg-selector-v1.js';
 const matches=[...String(bytes.get(su)).matchAll(moduleRx)];
 if(matches.length!==1||!matches[0][1].includes('stageDirectTo'))throw Error('Published standalone AIRAC route owner missing');
 const actor=matches[0][1],source=String(bytes.get(selector));
 if(source.split(marker).length!==2)throw Error('Published CDU stand-alone selector owner drift');
 const patch=source.replace(marker, " if(root?.parent===root&&root.document.getElementById('standalone-flight-controls'))root.B737StandaloneSgFactoryV1=factory;\n"+marker);
 new Function(actor);new Function(patch);
 bytes.set(selector,Buffer.from(patch));
 bytes.set(prefix+'standalone-sg-route-state-v1.js',Buffer.from(actor));
 for(const name of ['standalone-nav-v1.js','standalone-flight-controls-v1.js','standalone-flight-controls-v1.css','standalone-layout-v1.js','standalone-layout-v1.css']){
  bytes.set(prefix+name,fs.readFileSync(path.join(root,prefix+name)));
 }
 for(const file of ['sg-source-geometry-v1.js','sg-procedure-trajectory-v1.js']){
  const name='engine/fmc/'+file;
  if(!bytes.has(name))bytes.set(name,fs.readFileSync(path.join(root,name)));
 }
}
module.exports={install};
