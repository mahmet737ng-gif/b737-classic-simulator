'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/';
const bundle=prefix+'desktop-bundle-b64986c0c0babb42.js';
const lamp=prefix+'conventional-lamp-registration-v1.js',css=prefix+'thrust-mode-annunciator-v1.css';
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Missing/ambiguous thrust seam: '+a.slice(0,100));
 return s.replace(a,b);
}
function display(s){
 s=once(s,`   if(!face||face.parentNode!==piece){
    face?.remove();
    face=doc.createElement('output');`,`   const conventional=doc.documentElement.dataset.engineIndication==='CONVENTIONAL';
   const host=conventional?doc.querySelector('#region-main .conventional-engine-photo-wrap-v1'):piece;
   if(!face){
    face=doc.createElement('output');`);
 s=once(s,`    piece.appendChild(face);
   }
   const eis=doc.documentElement.dataset.engineIndication!=='CONVENTIONAL';`,`   }
   if(host&&face.parentNode!==host)host.append(face);
   face.dataset.face=conventional?'CONVENTIONAL':'EIS';`);
 s=once(s,'   const visible=eis&&!dark;', '   const visible=!!host&&!dark;');
 s=once(s,'    if(face.textContent!==next.mode)face.textContent=next.mode;',`    if(face.textContent!==next.mode)face.textContent=next.mode;
    face.dataset.mode=next.mode;`);
 return s;
}
function lampWindow(s){return once(s,"'main-at-lim':[430,192,174,74]","'main-at-lim':[476,241,82,23]");}
function install(bytes,root){
 bytes.set(bundle,Buffer.from(display(bytes.get(bundle).toString())));
 bytes.set(lamp,Buffer.from(lampWindow(bytes.get(lamp).toString())));
 const extra=['thrust-mode-face-v2.css','tat-flight-display-v2.css'].map(name=>fs.readFileSync(path.join(root,prefix+name),'utf8')).join('\n');
 bytes.set(css,Buffer.from(bytes.get(css).toString()+'\n'+extra));
}
module.exports={install,display,lampWindow};
