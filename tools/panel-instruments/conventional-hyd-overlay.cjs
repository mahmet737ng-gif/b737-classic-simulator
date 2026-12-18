'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/';
const name='conventional-hydraulic-pressure-v2.js';
function inject(html){
 if(!html.includes('</head>')||html.includes(name))throw Error('Unexpected Conventional HYD registration');
 return html.replace('</head>','<style id="conventional-hydraulic-pressure-scope">html[data-engine-indication=CONVENTIONAL] [data-brake-gauge-main]{display:none!important}</style><script src="./'+name+'?v=1" defer></script></head>');
}
function install(bytes,root){
 const entry=prefix+'index.html';
 bytes.set(entry,Buffer.from(inject(bytes.get(entry).toString())));
 bytes.set(prefix+name,fs.readFileSync(path.join(root,prefix+name)));
}
module.exports={install,inject};
