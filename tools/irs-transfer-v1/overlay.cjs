'use strict';
// Apply only these source changes to the pinned, already-optimized Pages
// modules. Never replace a complete cockpit bundle or a locked switch asset.
const fs=require('node:fs'),path=require('node:path');
const C='panel-mosaic-lab/cockpit/';
function exact(s,a,b){
 if(s.split(a).length!==2)throw Error('IRS transfer release marker: '+a.slice(0,100));
 return s.replace(a,()=>b);
}
function range(c,a,b){
 const start=c.indexOf(a),end=c.indexOf(b,start+1);
 if(start<0||end<=start||c.split(a).length!==2)throw Error('IRS transfer canonical marker: '+a);
 return c.slice(start,end);
}
function install(bytes,root=path.join(__dirname,'../..')){
 const source=filename=>fs.readFileSync(path.join(root,C,filename),'utf8');
 const efis=source('unified-efis-sources-v1.js');
 function patchSources(s){
  const decl=" const irsTopic=n=>n===1?'irs.left':'irs.right';\n";
  s=exact(s,decl,range(efis,decl,' function resolve('));
  s=exact(s,"const irs=selected('irs-transfer',sg)","const irs=irsSide(toggles['irs-transfer'],sg)");
  s=exact(s,"const common=selected('efi-transfer',0)!==0||selected('irs-transfer',0)!==0;","const common=abnormal(toggles,'efi-transfer')||abnormal(toggles,'irs-transfer');");
  s=exact(s,'return {display,sg,irs,vhf,bearings,sourceSeat:','return {display,sg,irs,vhf,bearings,instrumentSwitch:common,sourceSeat:');
  const first="   const changed=['efi-transfer','irs-transfer']";
  const old=range(s,first,'  function updateToggles(');
  s=exact(s,old,range(efis,"   const changed=Object.keys(SWITCHES)",'  function updateToggles('));
  s=exact(s,"   applySelection(win.B737UnifiedAvionicsNetworkV1?.getSnapshot?.());\n  });","   if(applySelection(win.B737UnifiedAvionicsNetworkV1?.getSnapshot?.()))notify();\n  });");
  s=exact(s,"   return resolve(snapshot,seat,applied,","   const selections=arguments[2]?.directInstruments===true?{...applied,'efi-transfer':'NORMAL'}:applied;\n   return resolve(snapshot,seat,selections,");
  s=exact(s,"return Object.freeze({project,route,",range(efis,"return Object.freeze({project,projectDirect:",'offsets,getPreset'));
  return s; // module exports/bind public API are unchanged except the additive ports
 }
 function patchPhoto(s){
  s=exact(s,"?.project(station==='captain'?'CAPT':'FO',snapshot)","?.projectDirect(station==='captain'?'CAPT':'FO',snapshot)");
  s=exact(s,"const nav=navs[station];","const nav=navs[station];\n        const irsRoute=window.B737UnifiedEfisSources?.getIrsRouting(snapshot);\n        const vertical=irsRoute?.[station]?.verticalSpeedFpm;");
  s=exact(s,'ivsiOff:!vsiPowered||adcInvalid,','ivsiOff:!vsiPowered||adcInvalid||!!irsRoute&&!Number.isFinite(vertical),');
  s=exact(s,'vs:live?.verticalSpeedFpm??0,','vs:irsRoute?vertical??0:live?.verticalSpeedFpm??0,');
  return exact(s,"'b737:photo-needle-update','b737:photo-airspeed-update',","'b737:photo-needle-update','b737:photo-airspeed-update','b737:efis-source-change',");
 }
 function patchIvsi(s){
  const marker="  const valid=adc?.quality==='VALID'&&!controls.failures?.['adc'+side];";
  s=exact(s,range(s,marker,'  if(!paintFace(g,state,controls,own'),range(source('tcas-photo/ivsi.js'),'  const irsRoute=','  if(!paintFace(g,state,controls,own'));
  const signal=" window.addEventListener('b737:tcas-state',e=>{state=e.detail;controls=api.getControls();queue();});";
  return exact(s,signal,signal+"\n window.addEventListener('b737:efis-source-change',queue);");
 }
 const modules=[
  ['unified-efis-sources-v1.js',patchSources,null],
  ['instrument-lab/unified.js',patchPhoto,null],
  ['tcas-photo/ivsi.js',patchIvsi,C+'tcas-photo/ivsi.js'],
  ['flight-scenario-panel-v1.js',s=>exact(s,
    'pitchDeg:state.pitchDeg,rollDeg:state.bankDeg,altitudeFt:state.altitudeFt,',
    'pitchDeg:state.pitchDeg,rollDeg:state.bankDeg,altitudeFt:state.altitudeFt,verticalSpeedFpm:state.vsFpm,'),null]
 ];
 for(const [name,edit,regular] of modules){
  let count=0;
  if(regular&&bytes.has(regular)){
   const next=edit(bytes.get(regular).toString());new Function(next);bytes.set(regular,Buffer.from(next));count++;
  }
  for(const [file,b] of bytes){
   if(!/desktop-bundle-[a-f0-9]+\.js$/.test(file))continue;
   const s=b.toString(),marker='/'+name+'?', i=s.indexOf(marker);
   if(i<0||!s.slice(s.lastIndexOf('\n',i)+1,i).startsWith('/* '))continue;
   if(s.indexOf(marker,i+1)>=0)throw Error('IRS transfer duplicate runtime owner: '+name);
   const from=s.indexOf(' */\ntry{\n',i)+9,to=s.indexOf('\n}catch(error){queueMicrotask(()=>{throw error});}',from);
   if(from<10||to<0)throw Error('IRS transfer missing runtime wrapper: '+name);
   const next=edit(s.slice(from,to));new Function(next);
   bytes.set(file,Buffer.from(s.slice(0,from)+next+s.slice(to)));count++;
  }
  if(!count)throw Error('IRS transfer missing runtime owner: '+name);
 }
}
module.exports={install};
