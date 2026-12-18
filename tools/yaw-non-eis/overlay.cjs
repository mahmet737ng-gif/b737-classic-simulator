'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const C='panel-mosaic-lab/cockpit/',JS='conventional-yaw-damper-v1.js',TAG='<script src="./'+JS+'?v=YAW-DAMPER-FACE-1" defer></script>';
function insert(html){
 if(html.split('</head>').length!==2||html.includes(JS))throw Error('Non-EIS yaw damper release marker');
 return html.replace('</head>',TAG+'</head>');
}
function install({bytes,root}){
 const s=fs.readFileSync(path.join(root,C,JS),'utf8');new vm.Script(s);
 const entry=C+'index.html';if(!bytes.has(entry))throw Error('Unified cockpit entry absent');
 bytes.set(entry,Buffer.from(insert(bytes.get(entry).toString('utf8'))));bytes.set(C+JS,Buffer.from(s));
}
module.exports={install,insert};
