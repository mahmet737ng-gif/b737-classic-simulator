'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const Core=require('../engine/afds/mcp-mode-core-v1.js');
const FCC=require('../engine/afds/fcc-flight-guidance-v1.js');
const FMA=require('../engine/afds/fma-mode-engine-v1.js');
const testSource=process.env.FCC_RUNTIME_CANDIDATE??path.resolve(__dirname,'../panel-mosaic-lab/cockpit/fcc-flight-runtime-v1.js');
function fixture(){
 let time=0,published=[],navCalls=0,reason=null;
 const listeners={};
 const computed={operational:true,failed:false,position:{quality:'VALID',latitudeDeg:36.4,longitudeDeg:55.1,source:'navigation.gps1'},
  airData:{quality:'VALID',pressureAltitudeFt:24000,casKt:260},motion:{gsKt:320},flightPhase:{phase:'CRUISE'}};
 const frames=new Map([
  ['fmc.computed',{quality:'VALID',value:computed}],['electrical.fmcFeeds',{quality:'VALID',value:{FMC1:{feed:'PRESENT'},FMC2:{feed:'PRESENT'}}}],
  ['aircraft.airground',{quality:'VALID',value:{onGround:false}}],['airdata.radioAltitude1',{quality:'VALID',value:{heightFt:5000}}],
  ['airdata.adc1',{quality:'VALID',value:{casKt:260,pressureAltitudeFt:24000}}],
  ['navigation.gps1',{quality:'VALID',value:{fixValid:true,lat:36.4,lon:55.1}}],
  ['propulsion.engine1',{quality:'VALID',value:{running:true}}],['propulsion.engine2',{quality:'VALID',value:{running:true}}]
 ]);
 const f={schema:'B737_FLIGHT_SCENARIO_STATE_V1',altitudeFt:24000,iasKt:260,gsKt:320,tasKt:340,radioAltitudeFt:5000,
  airborne:true,lat:36.4,lon:55.1,trueHeadingDeg:250,trueTrackDeg:250,pitchDeg:3.5,bankDeg:0,vsFpm:0,elapsedSec:20};
 const session={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII'}};
 const source={connected:true,activeRevision:1,activeContext:{origin:'OIMM',destination:'OIII'}};
 const nav={fmcTrackValid:true,fmcVerticalValid:true,lnavEngage:true,vnavEngage:true,trackDeg:260,steeringHeadingDeg:260,
  vnavMode:'VNAV PTH',targetKt:270,vsFpm:900,thrust:'FMC SPD',targetAltitudeFt:24000,
  sequence:{activeIdent:'TEST',planKey:'1',routeRevision:1}};
 let state=Core.initialState();state.electrical.mcpPower=true;state.modes={...state.modes,autopilot:'CMD_A',lateral:'LNAV',vertical:'VNAV'};
 const chip={getOutput:()=>Core.output(state),observeFmcGuidance:sample=>{
  state=Core.transition(state,{type:'FMC_GUIDANCE',sample});return Core.output(state);
 }};
 const win={console,setInterval:()=>1,document:{getElementById:()=>null},performance:{now:()=>time},
  addEventListener:(name,fn)=>{listeners[name]=fn;},dispatchEvent:()=>true,
  B737FccFlightGuidanceV1:FCC,B737FcomCh4APProtectionV1:{initial:()=>({})},
  B737FmcTrainingGuidanceV1:{create:()=>({evaluate(_s,_r,_f,_m,c){
   navCalls++;if(!c.power||!c.positionValid)return {...nav,sequence:null,fmcTrackValid:false,fmcVerticalValid:false,lnavEngage:false,vnavEngage:false,reason:'FMC_OR_IRS_UNAVAILABLE'};
   if(reason)return {...nav,sequence:{blocked:reason==='ROUTE_DISCONTINUITY',ended:reason==='END_OF_ROUTE'},fmcTrackValid:false,fmcVerticalValid:false,reason};
   if(!c.adcValid||c.engines!==2)return {...nav,fmcVerticalValid:false,vnavEngage:false,verticalReason:!c.adcValid?'ADC_SIGNAL_UNAVAILABLE':'ENGINE_STATE_UNAVAILABLE'};
   return nav;
  },reset(){}})},
  B737UnifiedAvionicsNetworkV1:{getSignalView:t=>frames.get(t)??{quality:'UNKNOWN'},connectExternal:()=>({publish:(t,d,e)=>published.push([t,d,e])})},
  B737AvionicsFmcComputerV1:{planKey:s=>s.routeActivated?String(s.routeRevision):null},
  B737UnifiedFmc:{snapshot:()=>session},B737CduSgRouteV1:{snapshot:()=>source},
  B737McpAFDSBridgeV1:chip,B737UnifiedFlightScenarioV1:{getDiagnostics:()=>({active:true}),getState:()=>f}
 };
 vm.runInNewContext(fs.readFileSync(testSource,'utf8'),{window:win,performance:win.performance,console,setTimeout,clearTimeout,Date});
 const runtime=win.B737UnifiedFccFlightV1;
 return {computed,frames,published,session,source,nav,f,runtime,chip,get calls(){return navCalls;},
  run(t){time=t;f.elapsedSec=20+t/1000;return runtime.follow(f);},
  stale(names){for(const k of names)frames.set(k,{...frames.get(k),quality:'STALE'});},
  good(names){for(const k of names)frames.set(k,{...frames.get(k),quality:'VALID'});},
  setReason:r=>{reason=r;},use:k=>{state.modes[k[0]]=k[1];}
 };
}
const modes=x=>x.chip.getOutput().modes;
const loss=x=>x.chip.getOutput().lastFmcModeDisengagement;
test('stale combined FMC DTO neither cancels selected modes nor reuses stale commands; recovery is direct',()=>{
 const x=fixture();x.run(0);assert.equal(x.calls,1);
 x.stale(['fmc.computed','navigation.gps1','airdata.adc1','airdata.radioAltitude1','propulsion.engine1','propulsion.engine2']);
 const c=x.run(40);
 assert.equal(x.calls,1,'no stale inputs may reach route sequencer');
 assert.equal(modes(x).lateral,'LNAV');assert.equal(modes(x).vertical,'VNAV');assert.equal(modes(x).autopilot,'CMD_A');
 assert.equal(FMA.fromMcp(x.chip.getOutput(),'CAPT').pitch.active,'VNAV PTH');
 assert.ok(c.actions.every(a=>a.type==='HEADING'&&a.value===250||a.type==='PITCH'&&a.value===3.5));
 assert.equal(x.chip.getOutput().fmcGuidance.targetKt,null,'no A/T stale speed authority');
 assert.equal(x.runtime.getFmcGuidance(),null);
 assert.equal(x.published.at(-1)[1],null);assert.equal(x.published.at(-1)[2].quality,'UNKNOWN');
 x.good(['fmc.computed','navigation.gps1','airdata.adc1','airdata.radioAltitude1','propulsion.engine1','propulsion.engine2']);
 const good=x.run(410);
 assert.equal(modes(x).lateral,'LNAV');assert.equal(modes(x).vertical,'VNAV');assert.equal(loss(x),null);
 assert.ok(good.actions.some(a=>a.type==='HEADING'&&a.value===260&&a.lateralAuthority==='FMC_LNAV'));
 assert.ok(good.actions.some(a=>a.type==='SPEED'&&a.value===270));assert.equal(x.calls,2);
});
test('engine-only or ADC-only staleness suspends VNAV and leaves LNAV actively centered',()=>{
 for(const channel of ['propulsion.engine1','airdata.adc1']){
  const x=fixture();x.run(0);x.stale([channel]);
  if(channel==='airdata.adc1')x.computed.airData={quality:'UNKNOWN'};
  const c=x.run(10),status=x.runtime.getState().fmcContinuity;
  assert.equal(status.verticalPending,true);assert.equal(status.lateralPending,false);
  assert.equal(modes(x).lateral,'LNAV');assert.equal(modes(x).vertical,'VNAV');
  assert.ok(c.actions.some(a=>a.type==='HEADING'&&a.value===260&&a.lateralAuthority==='FMC_LNAV'));
  assert.ok(c.actions.some(a=>a.type==='PITCH'&&a.value===3.5));
  assert.ok(!c.actions.some(a=>a.type==='SPEED'||a.type==='VS'));
 }
});
test('continued staleness expires in wall time and never automatically reengages',()=>{
 const x=fixture();x.run(0);x.stale(['fmc.computed']);
 for(const t of [5,100,200,300,400,500,650]){x.run(t);assert.equal(modes(x).lateral,'LNAV');assert.equal(modes(x).vertical,'VNAV');}
 x.run(655);assert.equal(modes(x).lateral,null);assert.equal(modes(x).vertical,null);assert.equal(modes(x).autopilot,'CMD_A');
 assert.equal(loss(x).lateral.reason,'FMC_NAV_PACKET_EXPIRED');assert.equal(loss(x).vertical.reason,'FMC_NAV_PACKET_EXPIRED');
 x.good(['fmc.computed']);x.run(675);
 assert.equal(modes(x).lateral,null);assert.equal(modes(x).vertical,null);
 assert.equal(x.chip.getOutput().lastAutopilotDisengagement,null);
});
test('explicit fault, confirmed gap/end or new EXEC cannot enter the transport grace',()=>{
 for(const what of ['failure','GAP','END','EXEC','IRS','POWER','ENGINE']){
  const x=fixture();x.run(0);
  if(what==='failure')x.frames.set('fmc.computed',{quality:'INVALID',value:{failed:true}});
  if(what==='GAP')x.setReason('ROUTE_DISCONTINUITY');
  if(what==='END')x.setReason('END_OF_ROUTE');
  if(what==='EXEC'){x.stale(['fmc.computed']);x.session.routeRevision++;}
  if(what==='IRS'){x.stale(['navigation.gps1']);x.computed.position={quality:'UNKNOWN'};x.frames.set('irs.left',{quality:'VALID',value:{phase:'FAULT'}});}
  if(what==='POWER'){x.stale(['fmc.computed']);x.frames.set('electrical.fmcFeeds',{quality:'VALID',value:{failed:true}});}
  if(what==='ENGINE'){x.stale(['propulsion.engine1']);x.frames.set('propulsion.engine2',{quality:'VALID',value:{running:false}});}
  x.run(10);
  assert.equal(modes(x).lateral,what==='ENGINE'?'LNAV':null,what);
  assert.equal(modes(x).vertical,null,what);assert.equal(modes(x).autopilot,'CMD_A',what);
  assert.ok(loss(x).vertical.reason,what);
 }
});
test('HDG or V/S selected during suspension takes priority and is not reset when input returns',()=>{
 const x=fixture();x.run(0);x.stale(['fmc.computed']);x.run(100);
 x.use(['lateral','HDG_SEL']);x.use(['vertical','VS']);
 x.good(['fmc.computed']);x.run(150);
 assert.equal(modes(x).lateral,'HDG_SEL');assert.equal(modes(x).vertical,'VS');
});
