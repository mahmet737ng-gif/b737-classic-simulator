'use strict';
const fs=require('node:fs'),path=require('node:path');
function install({bytes,root}){
 const owners=[...bytes].filter(([name,data])=>
  /desktop-bundle-[a-f0-9]+\.js$/.test(name)&&/\/\* [^\n]*\/cabin-dual-needles-unified\.js[^\n]* \*\//.test(String(data)));
 if(owners.length!==1)throw Error('Missing or duplicated OH19 dual gauge in the pinned Pages bundle');
 const [file,body]=owners[0],source='panel-mosaic-lab/cockpit/cabin-needle-motion-v1.js';
 bytes.set(file,Buffer.from('/* ./cabin-needle-motion-v1.js */\ntry{\n'+
  fs.readFileSync(path.join(root,source),'utf8').trim()+
  '\n}catch(error){queueMicrotask(()=>{throw error});}\n;\n'+String(body)));
 // The pinned instructor includes rapid-decompression behavior not present
 // in the source lab. Preserve its body and swap only the gauge output port.
 const old='const angle=clamp(Math.round(p.cabinRateFtMin/40),-145,145);\n  root.B737UnifiedCabinRateNeedle?.setOffset?.(angle);';
 const newer='root.B737UnifiedCabinRateNeedle?.setMeasuredRate?.(p.cabinRateFtMin);';
 const owner=source=>/\/\* [^\n]*\/instructor-nonnormal-v1\.js[^\n]* \*\//.test(source);
 const instructors=[...bytes].filter(([name,data])=>
  /desktop-bundle-[a-f0-9]+\.js$/.test(name)&&owner(String(data)));
 if(instructors.length!==1||String(instructors[0][1]).split(old).length!==2||
   !fs.readFileSync(path.join(root,'panel-mosaic-lab/cockpit/instructor-nonnormal-v1.js'),'utf8').includes(newer))
  throw Error('Missing canonical OH19 instructor rate output port');
 const [instructorFile,instructorBody]=instructors[0];
 bytes.set(instructorFile,Buffer.from(String(instructorBody).replace(old,newer)));
}
module.exports={install};
