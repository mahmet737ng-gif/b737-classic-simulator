'use strict';
// The public Pages assembler uses an older pinned runtime. Preserve that
// runtime's electrical/engine owners; update only the existing warning ports.
const fs=require('node:fs'),path=require('node:path');
const cockpit='panel-mosaic-lab/cockpit/';
function install({bytes,root}){
 const read=name=>fs.readFileSync(path.join(root,name),'utf8');
 const update=(name,patch)=>{const file=bytes.get(name);if(!file)throw Error('Missing horn release owner: '+name);
  bytes.set(name,Buffer.from(patch(file.toString('utf8'))));};
 const once=(source,from,to)=>{if(source.split(from).length!==2)throw Error('Horn release marker mismatch: '+from.trim().slice(0,100));return source.replace(from,to);};
 const span=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  if(a<0||b<0)throw Error('Missing source warning implementation: '+start.trim());return source.slice(a,b);};
 const oldStart="      } else if (command.type === 'WARNING_SENSOR') {";
 const newStart="      } else if (command.type === 'WARNING_SENSOR' || command.type === 'WARNING_SENSORS') {";
 const end="      } else if (command.type === 'CUTOUT_CABIN') {";
 const canonical=read('engine/integration/isn-electrical-pack-v1.js');
 const batch=span(canonical,newStart,end);
 const tableStart='  const SENSOR_FIELDS = Object.freeze(',tableEnd='\n  class Session {';
 const fields=span(canonical,tableStart,tableEnd);
 update('engine/systems/desktop-bundle-4bb33cfc18fe750e.js',s=>
  once(once(s,span(s,tableStart,tableEnd),fields),span(s,oldStart,end),batch));
 const owner=cockpit+'isn-cockpit.js';
 const snapshot=span(read(owner),'   getWarningSnapshot:','   getStartState:');
 update(owner,s=>once(s,'getState:()=>bridge.get(),getStartState:',`getState:()=>bridge.get(),\n${snapshot}   getStartState:`));
 const clip='audio/owner-intermittent-horn-clip-v1.js',player=cockpit+'intermittent-horn-audio-unified-v1.js';
 for(const source of [clip,player])bytes.set(source,Buffer.from(read(source)));
 update(cockpit+'index.html',s=>once(s,'</head>',
  '<script src="../../'+clip+'?v=HORN-PAGES-0001" defer></script>'+
  '<script src="./intermittent-horn-audio-unified-v1.js?v=HORN-PAGES-0001" defer></script></head>'));
 console.log('Pages takeoff/cabin horn: canonical clip, installed browser player and live warning owner ports.');
}
module.exports={install};
