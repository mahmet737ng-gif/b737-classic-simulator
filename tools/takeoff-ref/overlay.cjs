'use strict';
// The live Pages build carries the newer pinned CDU engine. Retain its
// performance/route contracts and add only the takeoff reference entry.
const fs=require('node:fs'),path=require('node:path');
function install({bytes,root}){
 const cdu='cdu-standalone-v6/';
 const newModule=cdu+'engine/takeoff-ref-flaps-v1.js';
 bytes.set(newModule,fs.readFileSync(path.join(root,newModule)));
 const core=cdu+'engine/cdu-engine.js';
 let s=String(bytes.get(core));
 const once=(a,b)=>{if(s.split(a).length!==2)throw Error('Takeoff REF pinned owner changed: '+a);s=s.replace(a,b);};
 once("CI:'',FLAPS:''","CI:'',FLAPS:'5'");
 once('if(item.field){field(st,item);return;}','if(item.field){if(!globalThis.CDU_TAKEOFF_REF_V1?.enter(st,item,addMessage,validate))field(st,item);return;}');
 new Function(s);bytes.set(core,Buffer.from(s));
 const app=cdu+'app.js';let renderer=String(bytes.get(app));
 const marker="   if(n1&&state.page==='TAKEOFF'&&row===3){";
 if(renderer.split(marker).length!==2)throw Error('Takeoff advisory renderer marker changed');
 renderer=renderer.replace(marker,"   if(state.page==='TAKEOFF'&&[2,3].includes(row)){const key=row===2?'VR':'V2',estimate=window.CDU_TAKEOFF_REF_V1?.estimate(state,key);if(!state.active[key]&&Number.isFinite(estimate)){labelR=key+' EST';valueR=String(estimate);}}\n"+marker);
 new Function(renderer);bytes.set(app,Buffer.from(renderer));
 const stage='panel-mosaic-lab/cockpit/cdu-stage.html';
 const html=String(bytes.get(stage));
 const re=/<script src="data\/page-definitions\.js[^"]*"[^>]*><\/script>/g;
 if(Array.from(html.matchAll(re)).length!==1)throw Error('Takeoff REF CDU stage marker changed');
 bytes.set(stage,Buffer.from(html.replace(re,m=>m+'<script src="engine/takeoff-ref-flaps-v1.js?v=TAKEOFF-REF-0001"></script>')));
}
module.exports={install};
