'use strict';

const vm=require('node:vm');
const cockpit='panel-mosaic-lab/cockpit/';
function exact(s,a,b){
 if(s.split(a).length!==2)throw Error('Mobile motion hook drift: '+a.slice(0,100));
 return s.replace(a,()=>b);
}
function range(s,a,b,replacement){
 const i=s.indexOf(a),j=s.indexOf(b,i+a.length);
 if(i<0||j<0)throw Error('Missing mobile motion boundary: '+a);
 return s.slice(0,i)+replacement+s.slice(j);
}
function patchScenario(s){
 s=exact(s,'const dt=lastTick?Math.min(.3,Math.max(0,(now-lastTick)/1000)):0;',
 'const dt=lastTick?Math.min((doc.hidden||labClock().effective>1) ? .3 : .8,Math.max(0,(now-lastTick)/1000)):0;');
 // Use the existing .25s integration and V1 checks; never emit frames or
 // change the propulsion observations between integration substeps.
 s=exact(s,' const api=Object.freeze({version:VERSION,getState:snapshot,',
 ` // The render loop needs only immutable scalar observations, not the
 // full aircraft / prediction / guidance snapshot on every frame.
 let displayOwner=null, displayState=null;
 function getDisplayState(){
  if(!active||!state)return null;
  if(displayOwner===state&&displayState?.paused===pause)return displayState;
  displayOwner=state;
  const v=state,a=v.aeroEnvelope;
  return displayState=Object.freeze({
   schema:v.schema,revision:v.revision,elapsedSec:v.elapsedSec,icao:v.icao,runway:v.runway,
   phase:v.phase,preset:v.preset,paused:pause,airborne:v.airborne,lat:v.lat,lon:v.lon,
   pitchDeg:v.pitchDeg,bankDeg:v.bankDeg,iasKt:v.iasKt,gsKt:v.gsKt,vsFpm:v.vsFpm,
   altitudeFt:v.altitudeFt,radioAltitudeFt:v.radioAltitudeFt,
   trueHeadingDeg:v.trueHeadingDeg,headingMagDeg:v.headingMagDeg,trueTrackDeg:v.trueTrackDeg,
   headingDeg:v.headingDeg,windFromDeg:v.windFromDeg,windKt:v.windKt,oatC:v.oatC,
   aeroEnvelope:a?Object.freeze({source:a.source,stallKt:a.stallKt,stickShakerKt:a.stickShakerKt,
    minimumManeuverKt:a.minimumManeuverKt,belowShaker:a.belowShaker}):null
  });
 }
 // Preserve the background simulation policy, but never claim hidden time
 // as foreground catch-up when Android resumes this page.
 doc.addEventListener('visibilitychange',()=>{lastTick=performance.now();});
 const api=Object.freeze({version:VERSION,getState:snapshot,getDisplayState,`);
 return s;
}
function patchNetwork(s){
 return exact(s,'  function snapshot(){return Object.fromEntries(Object.keys(CATALOG).map(topic=>[topic,read(topic)]));}',
 `  function snapshot(){return Object.fromEntries(Object.keys(CATALOG).map(topic=>[topic,read(topic)]));}
  // A separate immutable view for graphics: reuse payloads while the topic
  // revision is unchanged, and evaluate TTL afresh on every view request.
  const displayRecords=new Map();
  function freezeView(value){
   if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))freezeView(child);
    Object.freeze(value);
   }
   return value;
  }
  function displaySnapshot(){
   const stamp=now(),out={};
   for(const topic of Object.keys(CATALOG)){
    const row=state.get(topic);
    const quality=row?(expired(topic,row,stamp)?'STALE':row.quality):'UNKNOWN';
    const old=displayRecords.get(topic);
    if(old&&old.revision===(row?.revision??0)&&old.receivedAtMs===(row?.receivedAtMs??null)&&old.quality===quality){
     out[topic]=old;continue;
    }
    const same=!!row&&old?.revision===row.revision;
    const value=same?old?.value:freezeView(copy(row?.value??null));
    out[topic]=Object.freeze({topic,owner:row?.owner??CATALOG[topic].owner,quality,origin:row?.origin??'UNVERIFIED',
     value,revision:row?.revision??0,receivedAtMs:row?.receivedAtMs??null,
     reason:!row?'NO_SOURCE_CONNECTED':quality==='STALE'?'TIME_TO_LIVE_EXCEEDED':freezeView(copy(row.reason))});
    displayRecords.set(topic,out[topic]);
   }
   return Object.freeze(out);
  }`).replace('producer,read,subscribe,snapshot,audit,','producer,read,subscribe,snapshot,displaySnapshot,audit,');
}
function patchRuntime(s){
 return exact(s,'  getDiagnostics:()=>{flushRefresh();return {...network.audit(),adapterErrors:clone(faults)}},',
 '  getDisplaySnapshot:()=>{flushRefresh();return network.displaySnapshot()},\n  getDiagnostics:()=>{flushRefresh();return {...network.audit(),adapterErrors:clone(faults)}},');
}
function patchMotion(s){
 s=exact(s,'  if(owner?.getDiagnostics?.()?.active!==true)return null;',
 '  if(owner?.getDisplayState)return owner.getDisplayState();\n  if(owner?.getDiagnostics?.()?.active!==true)return null;');
 s=exact(s,'if(win.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.paused===true){',
 'if(raw.paused===true||(!win.B737UnifiedFlightScenarioV1?.getDisplayState&&win.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.paused===true)){');
 return range(s,'  const dt=lastTime===null?','  schedule();',`  const interval=1000/(win.document?.hidden?8:30);
  // Integrate and emit together. The old 33.333ms threshold frequently
  // missed every other frame on a 60Hz display and cloned state twice.
  if(lastTime===null||now-lastPaint>=interval-.6){
   const dt=lastTime===null?0:Math.min(1.5,Math.max(0,(now-lastTime)/1000));
   lastTime=now;active=true;
   frame=Model.stepFrame(frame,raw,dt);
   lastPaint=now;paints++;
   win.dispatchEvent(new CustomEvent('b737:flight-presentation-frame',{
    detail:{schema:'B737_FLIGHT_PRESENTATION_FRAME_V1',source:VERSION,
     originalRevision:raw.revision,frame}}));
  }
`);
}
function patchEfis(s){
 s=exact(s,'snapshot=win.B737UnifiedAvionicsNetworkV1?.getSnapshot?.())',
 'snapshot=(win.B737UnifiedAvionicsNetworkV1?.getDisplaySnapshot?.()??win.B737UnifiedAvionicsNetworkV1?.getSnapshot?.()))');
 return exact(s,"const state=scenario?.getDiagnostics?.()?.active===true?\n    scenario.getState?.():null;",
 "const state=scenario?.getDisplayState?scenario.getDisplayState():\n    scenario?.getDiagnostics?.()?.active===true?scenario.getState?.():null;");
}
function patchEadi(s){
 return exact(s,"const activeScene=root.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.active===true?\n   root.B737UnifiedFlightScenarioV1.getState?.():null;",
 "const flight=root.B737UnifiedFlightScenarioV1;\n  const activeScene=flight?.getDisplayState?flight.getDisplayState():flight?.getDiagnostics?.()?.active===true?flight.getState?.():null;");
}
function patchPhoto(s){
 s=exact(s,"const snapshot=window.B737UnifiedAvionicsNetworkV1?.getSnapshot?.();",
 "const bus=window.B737UnifiedAvionicsNetworkV1;\n      const snapshot=bus?.getDisplaySnapshot?.()??bus?.getSnapshot?.();\n      const navs=Object.fromEntries(stations.map(station=>[station,window.B737UnifiedEfisSources?.project(station==='captain'?'CAPT':'FO',snapshot)]));");
 s=exact(s,"const nav=window.B737UnifiedEfisSources?.project(station==='captain'?'CAPT':'FO',snapshot);","const nav=navs[station];");
 return exact(s,"const peer=window.B737UnifiedEfisSources?.project(isCapt?'FO':'CAPT',snapshot);","const peer=navs[isCapt?'firstOfficer':'captain'];");
}
function patchIvsi(s){
 s=exact(s,"const adc=window.B737UnifiedAvionicsNetworkV1?.getSnapshot?.()?.['airdata.adc'+side];",
 "const network=window.B737UnifiedAvionicsNetworkV1;\n  const adc=network?.getSignal?.('airdata.adc'+side)??network?.getSnapshot?.()?.['airdata.adc'+side];");
 return exact(s,"const own=window.B737UnifiedFlightScenarioV1?.getState?.()||{};",
 "const flight=window.B737UnifiedFlightScenarioV1;\n  const own=(flight?.getDisplayState?flight.getDisplayState():flight?.getState?.())||{};");
}
function patchEcu(s){
 s=exact(s,' function render(live=null){',` let rendering=false, deferRender=false;
 function render(live=null){
  // Some observation listeners apply a changed warning/electrical input
  // synchronously. Do not start a full cockpit repaint inside that repaint.
  if(rendering){
   if(!deferRender){
    deferRender=true;
    const queue=document.hidden?fn=>setTimeout(fn,120):requestAnimationFrame;
    queue(()=>{deferRender=false;render();});
   }
   return;
  }
  rendering=true;
  try {return renderNow(live);}finally {rendering=false;}
 }
 function renderNow(live=null){`);
 s=exact(s,'   getElectricalState:()=>JSON.parse(JSON.stringify({',
 '   getLiveElectrical:()=>session.getLive().electrical,\n   getElectricalState:()=>JSON.parse(JSON.stringify({');
 return exact(s,'   advanceLiveBattery:(dt,inputs)=>{const b=session.advanceBattery(dt,inputs);chain.syncPower();ecu.core.refreshFuelDelivery();render();return b;},',
 '   advanceLiveBattery:(dt,inputs)=>{const b=session.advanceBattery(dt,inputs);chain.syncPower();ecu.core.refreshFuelDelivery();presentActiveTick();return b;},');
}
function patchBattery(s){
 s=exact(s,'const p=owner(),raw=p.getElectricalState(),electrical=p.getState().state.electrical,',
 'const p=owner(),raw=p.getElectricalState(),electrical=p.getLiveElectrical?.()??p.getState().state.electrical,');
 s=exact(s,'const p=owner(),b=p.getState().state.electrical.bus,',
 'const p=owner(),b=(p.getLiveElectrical?.()??p.getState().state.electrical).bus,');
 s=exact(s,"  const electrical=owner()?.getState?.()?.state?.electrical;",
 "  const electrical=owner()?.getLiveElectrical?.()??owner()?.getState?.()?.state?.electrical;");
 return exact(s,'  if(!attached||Date.now()-lastAt>=400)tick();',
 '  // Integrate on the battery timer or direct control actions, not inside ECU paint.\n  if(!attached)tick();');
}
function install(bytes){
 const modules=[
  ['flight-scenario-panel-v1.js',patchScenario,null],
  ['flight-display-motion-unified-v1.js',patchMotion,null],
  ['avionics-data-network-v1.js',patchNetwork,null],
  ['avionics-network-runtime-v1.js',patchRuntime,null],
  ['unified-efis-sources-v1.js',patchEfis,null],
  ['eadi-lab-unified-v2.js',patchEadi,null],
  ['instrument-lab/unified.js',patchPhoto,null],
  ['battery-panel-live-v1.js',patchBattery,null],
  ['isn-cockpit.js',patchEcu,cockpit+'isn-cockpit.js'],
  ['tcas-photo/ivsi.js',patchIvsi,cockpit+'tcas-photo/ivsi.js']
 ];
 for(const [name,edit,regular] of modules){
  let count=0;
  if(regular&&bytes.has(regular)){
   const next=edit(bytes.get(regular).toString());new vm.Script(next,{filename:name});bytes.set(regular,Buffer.from(next));count++;
  }
  for(const [file,b] of bytes){
   if(!/desktop-bundle-[a-f0-9]+\.js$/.test(file))continue;
   const s=b.toString(),pattern='/'+name+'?', i=s.indexOf(pattern);
   if(i<0||!s.slice(s.lastIndexOf('\n',i)+1,i).startsWith('/* '))continue;
   if(s.indexOf(pattern,i+1)>=0)throw Error('Duplicate mobile motion module: '+name);
   const from=s.indexOf(' */\ntry{\n',i)+9,to=s.indexOf('\n}catch(error){queueMicrotask(()=>{throw error});}',from);
   if(from<10||to<0)throw Error('Missing mobile motion module wrapper: '+name);
   const next=edit(s.slice(from,to));new vm.Script(next,{filename:name});
   bytes.set(file,Buffer.from(s.slice(0,from)+next+s.slice(to)));count++;
  }
  if(!count)throw Error('Unable to install mobile motion module '+name);
 }
 require('../irs-transfer-v1/overlay.cjs').install(bytes);
}
module.exports={install,patchNetwork,patchScenario};
