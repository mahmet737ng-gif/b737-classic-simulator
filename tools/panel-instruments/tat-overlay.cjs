'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix='panel-mosaic-lab/cockpit/';
const entry=prefix+'index.html';
const js=prefix+'tat-flight-display-v2.js',css=prefix+'tat-flight-display-v2.css';
function exciseOldTat(s){
 // On Pages the pinned mixed bundle owns the visible TMD and the legacy TAT.
 // Change only that module; never suppress the actual TMD/AT-LIM updates.
 const marker='/* ./thrust-mode-annunciator-v1.js?v=FCOM-TMD-0001 */';
 const first=s.indexOf(marker), end=s.indexOf('\n});',first);
 if(first<0||end<0)throw Error('Missing pinned TMD/TAT module');
 const common=s.slice(first,end);
 let a=common.replace('let face=null,tat=null,mode=null,','let face=null,mode=null,')
   .replace(/    tat\?\.remove\(\);[\s\S]*?piece\.appendChild\(tat\);\n/,'')
   .replace(/   const flight=win\.B737UnifiedFlightScenarioV1\?\.getState\?\.\(\);\n[\s\S]*?   tat\.title=[^\n]*\n/,'');
 if(a===common||a.includes('unified-tat-eis')||a.includes('tat.hidden')||a.includes('tat=null'))throw Error('Could not disarm legacy TAT output');
 return s.slice(0,first)+a+s.slice(end);
}
function exciseStandaloneTat(s){
 const a=s.indexOf('  function watchTatHost(){'),b=s.indexOf('  function present(){',a);
 if(a<0||b<0)throw Error('Missing standalone TAT watcher');
 s=s.slice(0,a)+s.slice(b);
 s=s.replace('let face=null,tat=null,mode=null,revision=0,fmcPacket=null,tatHostObserver=null','let face=null,mode=null,revision=0,fmcPacket=null');
 const first=s.indexOf('   if(!tat){'),last=s.indexOf('   const bus=',first);
 if(first<0||last<0)throw Error('Missing standalone TAT mount');
 s=s.slice(0,first)+"   const eis=doc.documentElement.dataset.engineIndication!=='CONVENTIONAL';\n"+s.slice(last);
 s=s.replace(/   const tmdVisible=eis&&!dark,tatVisible=[^\n]+\n[\s\S]*?   tat\.title=[^\n]*\n/,'   const visible=eis&&!dark;\n')
    .replaceAll('tmdVisible','visible');
 if(s.includes('tat.hidden')||s.includes('unified-tat-eis')||s.includes('tatHostObserver'))throw Error('Standalone TAT not replaced');
 return s;
}
function inject(html){
 if(!html.includes('</head>')||html.includes('tat-flight-display-v2.js'))throw Error('Unexpected cockpit entry');
 return html.replace('</head>',`<link rel="stylesheet" href="./tat-flight-display-v2.css?v=1"><script src="./tat-flight-display-v2.js?v=1" defer></script></head>`);
}
function install(bytes,root){
 const bundle=prefix+'desktop-bundle-b64986c0c0babb42.js';
 const old=bytes.get(bundle)?.toString();
 if(!old)throw Error('Missing pinned TAT bundle');
 bytes.set(bundle,Buffer.from(exciseOldTat(old)));
 bytes.set(entry,Buffer.from(inject(bytes.get(entry).toString())));
 for(const name of [js,css])bytes.set(name,fs.readFileSync(path.join(root,name)));
}
module.exports={install,inject,exciseOldTat,exciseStandaloneTat};
