'use strict';
// Patch only the registered throttle owner and its two-image welcome gate.
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/';
const bundle='desktop-bundle-f1289c3f47af2175.js',cssName='unified-css-safe-02-v1.css';
const welcome='unified-welcome-v1.js',marker='/* THR-REVERSE-IDLE:';
function single(s,a,b){
 if(s.split(a).length!==2)throw Error('Throttle release marker changed: '+a);
 return s.replace(a,()=>b);
}
function install({bytes,root}){
 const source=file=>fs.readFileSync(path.join(root,prefix,file),'utf8');
 const get=file=>{
  const result=bytes.get(prefix+file);
  if(!result)throw Error('Throttle release input missing: '+file);
  return result.toString('utf8');
 };
 const put=(file,data)=>bytes.set(prefix+file,Buffer.from(data));
 let js=get(bundle);
 const owner=/\/\* Thrust quadrant, registered in pixels of the installed 800 × 1000 photo\. \*\/[\s\S]*?\}\)\(window\);/g;
 const matches=[...js.matchAll(owner)];
 if(matches.length!==1||!matches[0][0].includes('win.B737ThrottlePositions=Object.freeze'))throw Error('Throttle JS owner changed');
 js=single(js,matches[0][0],source('throttle-levers.js').trim());
 put(bundle,js);
 const css=source('throttle-levers.css');
 const end='/* END throttle-levers.css */';
 if(!css.includes(marker))throw Error('Missing reverse layer style');
 put(cssName,single(get(cssName),end,css.slice(css.indexOf(marker)).trim()+'\n'+end));
 put(welcome,single(get(welcome),"'.throttle-state-sprite', 10","'.throttle-state-sprite', 2"));
 for(const engine of [1,2]){
  const asset='panel-mosaic-lab/assets/throttle-levers/engine-'+engine+'-idle.png';
  bytes.set(asset,fs.readFileSync(path.join(root,asset)));
 }
}
module.exports={install,bundle,cssName,welcome};
