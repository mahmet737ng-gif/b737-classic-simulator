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
for(const [x,mode] of [[{},'DME/DME'],[{'navigation.dme1':null,'navigation.dme2':null},'VOR/VOR']]){
 const out=go(x);assert.equal(out.method,mode);assert.ok(geo.ground(out.fix,scene).distanceNm<.001);console.log(mode,out.fix);
}
const isolated=(slant)=>{
 const a=stations[0],h=(scene.altitudeFt-(a.dmeElevationFt??a.elevationFt))/6076.11549;
 const course=75,r=Math.sqrt(slant**2-h**2)/3440.065,l=a.lat*Math.PI/180,L=a.lon*Math.PI/180,b=course*Math.PI/180;
 const y=Math.asin(Math.sin(l)*Math.cos(r)+Math.cos(l)*Math.sin(r)*Math.cos(b));
 const x=L+Math.atan2(Math.sin(b)*Math.sin(r)*Math.cos(l),Math.cos(r)-Math.sin(l)*Math.sin(y));
 const fix={lat:y*180/Math.PI,lon:x*180/Math.PI};
 const d=records['navigation.dme1'],v=records['navigation.vor1'];
 const out=go({'navigation.dme2':null,'navigation.vor2':null,'navigation.dme1':{...d,value:{...d.value,distanceNm:slant}},
  'navigation.vor1':{...v,value:{...v.value,radialTrueDeg:course}}},{anchor:fix});
 if(out.fixComputed)assert.ok(geo.ground(out.fix,fix).distanceNm<.001);
 return out;
};
assert.equal(isolated(16).method,'VOR/DME');
assert.equal(isolated(25).method,'VOR/DME');
assert.equal(isolated(25.01).fixComputed,false);
assert.equal(isolated(45).fixComputed,false);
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
const modeled={...feed,value:{FMC1:{feed:'UNKNOWN'},FMC2:{feed:'UNKNOWN'},modeledSupply:true}};
const explicitAbsent={...modeled,value:{...modeled.value,FMC1:{feed:'ABSENT'},FMC2:{feed:'ABSENT'},trainingEfisSupply:true}};
const injected=packet=>staged({...nav,'electrical.fmcFeeds':packet});
assert.equal(injected(modeled).position.method,'DME/DME');
assert.equal(injected(modeled).fmcFeeds.FMC1,'UNKNOWN');
assert.equal(injected({...modeled,value:{...modeled.value,modeledSupply:false,trainingEfisSupply:true}}).position.method,'DME/DME');
assert.equal(injected({...modeled,value:{...modeled.value,failed:true}}).radioUpdate.positionApplied,false);
assert.equal(injected(explicitAbsent).radioUpdate.positionApplied,false);
const bridge=read('panel-mosaic-lab/cockpit/iran-radio-nav-unified-v1.js');
function simulate({app=false,manual=false,feedValid=true,packet=feed}={}){
 const sends=[],packets=[],listeners={},ctl=[{mode:manual?'manual':'auto',activeFrequencyKhz:110300},{mode:'auto',activeFrequencyKhz:110300}];
 const context={Date:fixedClock,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},document:{readyState:'complete'},
  B737IranRadioNavaidsV1:geo,B737TrainingRadioPositionV1:api,
  B737UnifiedFlightScenarioV1:{getDiagnostics:()=>({active:true}),getState:()=>scene},
  B737UnifiedVHFNavControlsV1:{getState:s=>ctl[s==='CAPT'?0:1]},B737UnifiedAvionicsNetworkV1:{
   getSnapshot:()=>({'electrical.fmcFeeds':feedValid?packet:null,'mcp.state':{quality:'VALID',value:{powered:true,pending:{approach:app}}}}),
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
assert.equal(simulate({packet:modeled}).sends.length,2);
assert.equal(simulate({packet:explicitAbsent}).sends.length,0);
assert.equal(simulate({packet:{...modeled,value:{...modeled.value,failed:true}}}).sends.length,0);
console.log('PASS model observation bridge, MAN/APP/power gates, FMC GPS priority and training-only radio fallback');

// Independent 8 NM observed front beam; the IRS intentionally carries a different
// along-course position and cross error. LOC may correct only the latter.
const imsd=geo.byIdent('IMSD'),antenna={lat:36.250167,lon:59.623250};
function move(p,course,nm){
 const r=nm/3440.065,k=course*Math.PI/180,a=p.lat*Math.PI/180,b=p.lon*Math.PI/180;
 const y=Math.asin(Math.sin(a)*Math.cos(r)+Math.cos(a)*Math.sin(r)*Math.cos(k));
 const x=b+Math.atan2(Math.sin(k)*Math.sin(r)*Math.cos(a),Math.cos(r)-Math.sin(a)*Math.sin(y));
 return {lat:y*180/Math.PI,lon:x*180/Math.PI,altitudeFt:5500};
}
const locSample=api.locObservation(move(antenna,133,8),imsd);
assert.equal(locSample.ident,'IMSD');
assert.ok(Math.abs(locSample.crossNm)<1e-8);
assert.equal(api.locObservation(move(antenna,313,8),imsd),null);
assert.equal(api.locObservation(move(antenna,139,8),imsd),null);
assert.equal(api.locObservation(move(antenna,133,19),imsd),null);
assert.equal(api.locObservation(move(antenna,133,8),geo.byIdent('ITHL')),null);
const locCtl=[{mode:'manual',activeFrequencyKhz:109900},controls[1]];
const ira=move(antenna,135,10);
const locRec={'aircraft.airground':{quality:'VALID',value:{onGround:false}},
 'mcp.state':{quality:'VALID',value:{powered:true,courseL:309,capture:{roll:'VOR_LOC'},armed:{pitch:'G/S'}}},
 'navigation.ils1':{quality:'VALID',origin:'TRAINING_SCENARIO',value:{trainingOnly:true,radioSampleMs:now,qualifiedTrainingLocalizer:locSample}}};
const setLoc=(vals={},opts={})=>api.locCorrection({records:{...locRec,...vals},controls:locCtl,anchor:ira,now,...opts});
const lc=setLoc();assert.ok(lc);
assert.equal(lc.alongTrackAdjusted,false);
assert.ok(Math.abs(geo.ground(antenna,lc.position).bearingTrue-133)<.00001);
assert.ok(Math.abs(geo.ground(antenna,lc.position).distanceNm-10) < .02);
assert.ok(Math.abs(geo.ground(antenna,lc.position).distanceNm-8) > 1.98);
assert.equal(setLoc({'aircraft.airground':{quality:'VALID',value:{onGround:true}}}),null);
for(const value of [
 {...locRec['mcp.state'].value,courseL:308},
 {...locRec['mcp.state'].value,powered:false},
 {...locRec['mcp.state'].value,capture:{},lateralMode:'HDG_SEL'},
 {...locRec['mcp.state'].value,armed:{},pending:{},verticalMode:'ALT_HOLD'}
])assert.equal(setLoc({'mcp.state':{quality:'VALID',value}}),null);
assert.equal(setLoc({}, {now:12000}),null);
assert.equal(setLoc({}, {controls:[{...locCtl[0],mode:'auto'},controls[1]]}),null);
assert.equal(setLoc({}, {controls:[{...locCtl[0],activeFrequencyKhz:110300},controls[1]]}),null);
m.B737UnifiedVHFNavControlsV1={getState:s=>locCtl[s==='CAPT'?0:1]};
const nearIrs={...inertial,value:{...inertial.value,...ira}};
const locFeeds={...nav,...locRec,'irs.left':nearIrs};
const fLoc=staged(locFeeds);
assert.equal(fLoc.position.method,'LOC_CROSS_COURSE');
assert.equal(fLoc.radioUpdate.fixComputed,false);
assert.equal(fLoc.radioUpdate.positionApplied,true);
assert.equal(fLoc.radioUpdate.left.usedForPosition,true);
assert.equal(staged({...locFeeds,'navigation.gps1':gnss}).position.method,'GPS_UPDATE');
console.log('PASS OIMM IMSD, signed cross-course only and preserve IRS along-course, actual FMC projection, manual/course/APP/airborne/fresh gates');
