'use strict';
// Sepehran FCOM D6-27370-300/400/500-SHI 4.10.26–27 (PDF 1069–1070).
// The FSB/FSF panel is a bank of fixed legends, not an EIS text window.
const base='panel-mosaic-lab/cockpit/';
const bundle=base+'desktop-bundle-b64986c0c0babb42.js';
const css=base+'thrust-mode-annunciator-v1.css';
const lamp=base+'conventional-lamp-registration-v1.js';
const layout=Object.freeze({
 reducedTo:['R-',12,13],takeoff:['TO',24,13],reducedClimb:['R-',64,13],climb:['CLB',81,13],
 cruise:['CRZ',29,50],goAround:['G/A',50,50],continuous:['CON',73,50],unavailable:['----',50,65]
});
const active=Object.freeze({TO:['takeoff'],'R-TO':['reducedTo','takeoff'],CLB:['climb'],'R-CLB':['reducedClimb','climb'],CRZ:['cruise'],'G/A':['goAround'],CON:['continuous'],'----':['unavailable']});
const style=`
/* Photo glass 430/192/174/74 in the 1463×1075 Conventional panorama.
   A/T LIM remains a separate white indication in the existing lower socket. */
#region-main .conventional-engine-photo-wrap-v1 .unified-tmd-fcom[data-face="CONVENTIONAL"][data-layout="fixed-fsb-v2"]{
 position:absolute;box-sizing:border-box;left:29.39166%;top:17.86047%;width:11.89337%;height:6.88372%;
 display:block;margin:0;padding:0;pointer-events:none;overflow:hidden;background:transparent;
 font:600 6.7px/1 "Lucida Console",Consolas,monospace;letter-spacing:0;color:#e8efe7;
 text-shadow:none;z-index:5;white-space:nowrap;
}
#region-main .unified-tmd-fcom[data-layout="fixed-fsb-v2"] .unified-tmd-fixed-legend{
 position:absolute;left:var(--tmd-fix-x);top:var(--tmd-fix-y);transform:translate(-50%,-50%);opacity:.19;
}
#region-main .unified-tmd-fcom[data-layout="fixed-fsb-v2"] .unified-tmd-fixed-legend[data-lit="true"]{
 opacity:1;text-shadow:0 0 1px #e6f4cd;
}
#region-main .unified-tmd-fcom[data-layout="fixed-fsb-v2"] [data-slot="unavailable"]:not([data-lit="true"]){visibility:hidden}
#region-main .unified-tmd-fcom[data-layout="fixed-fsb-v2"][hidden]{display:none!important}
`;
const helpers=`  const fixedSlots=${JSON.stringify(layout)},fixedActive=${JSON.stringify(active)};
  function conventionalFace(next){
   if(face.dataset.layout!=='fixed-fsb-v2'){
    face.replaceChildren();
    for(const [slot,[text,x,y]] of Object.entries(fixedSlots)){
     const legend=doc.createElement('span');legend.className='unified-tmd-fixed-legend';
     legend.dataset.slot=slot;legend.textContent=text;legend.setAttribute('aria-hidden','true');
     legend.style.setProperty('--tmd-fix-x',x+'%');
     legend.style.setProperty('--tmd-fix-y',y+'%');
     face.append(legend);
    }
    face.dataset.layout='fixed-fsb-v2';
   }
   face.setAttribute('aria-label','Thrust Mode Annunciator Panel: '+next.mode);
   for(const lamp of face.children)lamp.dataset.lit=String(fixedActive[next.mode].includes(lamp.dataset.slot));
  }
`;
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('Missing or ambiguous Non-EIS TMD anchor: '+a);
 return s.replace(a,b);
}
function display(s){
 s=once(s,'  function present(){\n   const piece=doc.querySelector(\'#region-main .texture-piece[data-piece="engine"]\');',helpers+'  function present(){\n   const piece=doc.querySelector(\'#region-main .texture-piece[data-piece="engine"]\');');
 s=once(s,"   face.dataset.face=conventional?'CONVENTIONAL':'EIS';",`   const variant=conventional?'CONVENTIONAL':'EIS';
   const faceChanged=face.dataset.face!==variant;
   face.dataset.face=variant;`);
 s=once(s,'   const next=resolve(observation());',`   const observed=observation();
   // This panel annunciates a computed limit, not a phase guess or the A/T FMA.
   const next=conventional
    ?(observed.fmcConfirmed&&observed.fmcMode!=='----'?info(observed.fmcMode,'FMC_CONFIRMED'):info('----','NO_COMPUTED_N1_LIMIT'))
    :resolve(observed);`);
 s=once(s,'   const changed=mode?.mode','   const changed=faceChanged||mode?.mode');
 s=once(s,'    if(face.textContent!==next.mode)face.textContent=next.mode;',`    if(conventional)conventionalFace(next);
    else{
     if(face.dataset.layout==='fixed-fsb-v2'){
      delete face.dataset.layout;
      face.setAttribute('aria-label','Thrust Mode Display, FMC N1 limit');
     }
     if(face.textContent!==next.mode)face.textContent=next.mode;
    }`);
 return s;
}
function install(bytes){
 const t=bytes.get(bundle),c=bytes.get(css),l=bytes.get(lamp);
 if(!t||!c||!l)throw Error('Missing pinned Non-EIS TMD release resources');
 const out=display(t.toString());new Function(out);
 // Keep the existing degraded-N1 dim/white lamp asset and signal. Limit only its
 // opaque faceplate to the true bottom region so it cannot mask the dash row.
 bytes.set(lamp,Buffer.from(once(l.toString(),"'main-at-lim':[476,241,82,23]","'main-at-lim':[476,246,82,20]")));
 bytes.set(bundle,Buffer.from(out));bytes.set(css,Buffer.from(c.toString()+'\n'+style));
}
module.exports={install,display,style,layout,active,bundle,css,lamp};
