'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const api=require('../../engine/flight/training-radio-position-v1.js');
const geo=require('../../engine/flight/iran-radio-navaids-v1.js');
let scene,stations;
for(let lat=34;lat<=36;lat+=.2)for(let lon=50.4;lon<=52.3;lon+=.2){
 const point={lat,lon,altitudeFt:18000}; const picks=api.select(point,geo.STATIONS,geo); if(picks.length===2&&!scene){scene=point;stations=picks;}
}
assert.ok(scene);console.log(scene,stations.map(s=>s.ident));
const now=6000,controls=stations.map(s=>({mode:'auto',activeFrequencyKhz:s.freqKhz}));const records={};
for(const [i,s] of stations.entries()){
 const b={stationIdent:s.ident,stationLat:s.lat,stationLon:s.lon,tunedFrequencyMHz:s.freqKhz/1000,radioSampleMs:now,trainingOnly:true};
 records['navigation.dme'+(i+1)]={quality:'VALID',origin:'TRAINING_SCENARIO',value:{...b,slantRange:true,distanceNm:geo.dmeSlantNm(scene,s)}};
 records['navigation.vor'+(i+1)]={quality:'VALID',origin:'TRAINING_SCENARIO',value:{...b,radialTrueDeg:geo.ground(s,scene).bearingTrue}};
}
const full={records,controls,stations:geo.STATIONS,anchor:{lat:scene.lat+.008,lon:scene.lon-.015},altitudeFt:scene.altitudeFt,now};
const go=(x,changes={})=>api.solve({...full,records:{...records,...x},...changes});
for(const [x,mode] of [[{},'DME/DME'],[{'navigation.dme2':null,'navigation.vor2':null},'VOR/DME'],[{'navigation.dme1':null,'navigation.dme2':null},'VOR/VOR']]){
 const out=go(x);assert.equal(out.method,mode);assert.ok(geo.ground(out.fix,scene).distanceNm<.001);console.log(mode,out.fix);
}
assert.equal(go({}, {now:12000}).fixComputed,false);
assert.equal(go({}, {controls:controls.map(c=>({...c,mode:'manual'}))}).fixComputed,false);
assert.equal(go({}, {anchor:{lat:26,lon:65}}).fixComputed,false);
assert.equal(go({}, {stations:geo.STATIONS.filter(s=>s.type==='ILS_DME')}).fixComputed,false);
console.log('PASS distinct radio geometry, exact spherical fix, manual/stale/unqualified fail closed');
const dirs=path.resolve(__dirname,'../..');
const read=f=>fs.readFileSync(path.join(dirs,f),'utf8');
// Same observations through the patched FMC projection. No ANP invented.
const FMC=read('engine/integration/avionics-fmc-computer-v1.js');
const feed={topic:'electrical.fmcFeeds',quality:'VALID',origin:'TRAINING_SCENARIO',value:{FMC1:{feed:'PRESENT'}}};
const inertial={topic:'irs.left',quality:'VALID',origin:'TRAINING_SCENARIO',value:{...full.anchor,positionValid:true,powered:true,mode:'NAV',phase:'NAV_READY'}};
const ADC={topic:'airdata.adc1',quality:'VALID',origin:'TRAINING_SCENARIO',value:{pressureAltitudeFt:scene.altitudeFt}};
const nav={...records,'irs.left':inertial,'electrical.fmcFeeds':feed,'airdata.adc1':ADC};
const fixedClock=class extends Date{static now(){return now;}};
const m={module:{exports:{}},Date:fixedClock,B737TrainingRadioPositionV1:api,B737IranRadioNavaidsV1:geo,
 B737UnifiedVHFNavControlsV1:{getState:seat=>controls[seat==='CAPT'?0:1]}};
vm.runInNewContext(FMC,m);
const staged=(n)=>m.module.exports.project({read:k=>n[k]??{topic:k,quality:'UNKNOWN',value:null}});
const out=staged(nav);
assert.equal(out.radioUpdate.positionApplied,true);assert.equal(out.position.method,'DME/DME');
assert.equal(out.radioUpdate.left.usedForPosition,true);assert.equal(out.radioUpdate.right.usedForPosition,true);
assert.equal(out.navigationAccuracy.anpNm,null);
const gnss={topic:'navigation.gps1',quality:'VALID',origin:'TRAINING_SCENARIO',value:{...full.anchor,fixValid:true}};
const primary=staged({...nav,'navigation.gps1':gnss});
assert.equal(primary.position.method,'GPS_UPDATE');assert.equal(primary.radioUpdate.positionApplied,false);
assert.equal(primary.radioUpdate.left.usedForPosition,false);
assert.equal(staged({...nav,'electrical.fmcFeeds':null}).position.method,'IRS_REFERENCE');
const bridge=read('panel-mosaic-lab/cockpit/iran-radio-nav-unified-v1.js');
function simulate({app=false,manual=false,feedValid=true}={}){
 const sends=[],packets=[],listeners={},ctl=[{mode:manual?'manual':'auto',activeFrequencyKhz:110300},{mode:'auto',activeFrequencyKhz:110300}];
 const context={Date:fixedClock,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},document:{readyState:'complete'},
  B737IranRadioNavaidsV1:geo,B737TrainingRadioPositionV1:api,
  B737UnifiedFlightScenarioV1:{getDiagnostics:()=>({active:true}),getState:()=>scene},
  B737UnifiedVHFNavControlsV1:{getState:s=>ctl[s==='CAPT'?0:1]},B737UnifiedAvionicsNetworkV1:{
   getSnapshot:()=>({'electrical.fmcFeeds':feedValid?feed:null,'mcp.state':{quality:'VALID',value:{powered:true,pending:{approach:app}}}}),
   connectExternal:()=>({publish:(t,v,m)=>packets.push([t,v,m])}),batchRadioObservations(fn){fn();}
  },
  addEventListener:(t,cb)=>(listeners[t]??=[]).push(cb),
  dispatchEvent(e){sends.push(e);if(e.type==='b737:nav-auto-frequency')ctl[e.detail.seat==='CAPT'?0:1].activeFrequencyKhz=e.detail.frequencyKhz;for(const cb of listeners[e.type]??[])cb(e);}
 };
 context.window=context;vm.runInNewContext(bridge,context);
 return {sends,packets};
}
const both=simulate();
assert.deepEqual(both.sends.map(e=>e.detail.ident),stations.map(s=>s.ident));
assert.ok(both.packets.some(([t,v])=>t==='navigation.vor1'&&Number.isFinite(v?.radialTrueDeg)));
assert.ok(both.packets.some(([t,v])=>t==='navigation.dme2'&&v?.radioSampleMs===now));
assert.equal(simulate({app:true}).sends.length,0);
assert.deepEqual(simulate({manual:true}).sends.map(e=>e.detail.seat),['FO']);
assert.equal(simulate({feedValid:false}).sends.length,0);
console.log('PASS model observation bridge, MAN/APP/power gates, FMC GPS priority and training-only radio fallback');
