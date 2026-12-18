'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/',modulePath=prefix+'standby-airdata-v1.js';
const tag='<script src="./standby-airdata-v1.js?v=STBY-AIRDATA-0001" defer></script>';
function install({bytes,root}){
 const entry=prefix+'index.html',src=String(bytes.get(entry));
 if(src.split('</head>').length!==2||src.includes(tag))throw Error('Standby airdata Pages entry marker changed');
 const source=fs.readFileSync(path.join(root,modulePath));
 bytes.set(modulePath,source);
 for(const name of ["face","needle","baro-knob","alt-stripes","ias-stripes"]){
  const file=prefix+"instrument-lab/standby/"+name+".png";
  bytes.set(file,fs.readFileSync(path.join(root,file)));
 }
 bytes.set(entry,Buffer.from(src.replace('</head>',tag+'</head>')));
}
module.exports={install,tag,modulePath};
