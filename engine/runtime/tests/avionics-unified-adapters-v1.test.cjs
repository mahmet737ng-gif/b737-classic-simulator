'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const Net=require('../avionics-data-network-v1.js'),Fmc=require('../../integration/avionics-fmc-computer-v1.js'),
 Sensor=require('../../integration/avionics-sensor-ingress-v2.js');
function mount(extra={}){
 const events=new Map(),root={
  B737AvionicsDataNetworkV1:Net,B737AvionicsFmcComputerV1:Fmc,B737AvionicsSensorIngressV2:Sensor,
  console:{warn(){},error(x){throw Error(x)}},
  document:{readyState:'complete',addEventListener(){}},
  addEventListener(type,cb){if(!events.has(type))events.set(type,[]);events.get(type).push(cb);},
  dispatchEvent(e){for(const cb of events.get(e.type)||[])cb(e);},
  setInterval(cb,ms){this.tick=cb;this.intervalMs=ms;},
  B737ISNCockpitV1:{
   getState:()=>({state:{electrical:{schema:'B737_ELECTRICAL_V7_RESULT',revision:10,bus:{dc1:true}},
    pumps:{'fuel.main1FwdPump':{run:true,lowPressure:false}}}}),
   getStartState:()=>({bleed:{apuBleedValveOpen:false}}),
   getECUState:()=>({aircraft:{pressureAltitudeFt:3500,oatC:24,iasKt:180,massKg:58000,onGround:true},
    fuel:{tanksKg:{main1:2000,main2:2300,center:900}},
    apu:{phase:'OFF',rpmPct:0,egtC:22,generator:{ready:false}},
    hydraulics:{systemA:{pressurePsi:0},systemB:{pressurePsi:0}},
    engines:{engine1:{n1Percent:22,n2Percent:60,egtC:410,fuelFlowKgHr:700,oil:{pressurePsi:15}},
     engine2:{n1Percent:0,n2Percent:0,egtC:20,fuelFlowKgHr:0,oil:{pressurePsi:0}}}})},
  B737IRSTrainerUnified:{getState:()=>({units:{
   L:{mode:'NAV',phase:'NAV_READY',powered:true,positionValid:true,position:{lat:35.6,lon:51.3},gsKt:50,trueTrackDeg:123,trueHeadingDeg:123},
   R:{mode:'ALIGN',phase:'ALIGNING',powered:true,positionValid:false,position:null}},
   motionSource:'BENCH_SIM',trainerOnly:true})},
  B737McpAFDSBridgeV1:{getOutput:()=>({schema:'B737_MCP_AFDS_OUTPUT_V1',power:null,powerEvidence:'UNVERIFIED',
   controls:{atArm:false,fd:{left:false,right:false}},values:{altitude:31000,speed:250,heading:123,verticalSpeed:0},
   modes:{lateral:null,vertical:null,thrust:null,autopilot:null}})},
  B737FmcSystemsBridgeV1:{getState:()=>({power:{FMC1:{feed:'UNKNOWN'},FMC2:{feed:'UNKNOWN'},
    CDU_CAPT:{feed:'UNKNOWN'},CDU_FO:{feed:'UNKNOWN'}},
    route:{origin:'OIII',dest:'OIMM',active:true,legsVerified:false,discontinuitiesUnknown:true}})},
  B737AircraftProfileStore:{get:()=>({aircraftFamily:'B737-300-500',pressurization:'CPCS',engineInstruments:'EIS'})}
 };
 class CustomEvent{constructor(type,{detail}={}){this.type=type;this.detail=detail;}}
 Object.assign(root,extra);
 const src=fs.readFileSync(path.join(__dirname,'../../../panel-mosaic-lab/cockpit/avionics-network-runtime-v1.js'),'utf8');
 vm.runInNewContext(src,{window:root,CustomEvent},{timeout:2000});
 return root;
}
test('Unified publishes known live/training models and leaves actual ADC and GPS unconnected',()=>{
 const w=mount(),n=w.B737UnifiedAvionicsNetworkV1;
 for(const topic of ['electrical.buses','irs.left','irs.right','mcp.state','afds.state',
   'autothrottle.state','crew.flightplan','fuel.quantity','fuel.pumps','flightcontext.state',
   'propulsion.engine1','hydraulics.state','apu.state','pneumatics.state','aircraft.airground','fmc.computed'])
  assert.equal(n.getSignal(topic).quality,'VALID',topic);
 for(const topic of ['airdata.adc1','navigation.gps1','navigation.dme1','navigation.database','performance.database'])
  assert.equal(n.getSignal(topic).quality,'UNKNOWN',topic);
 assert.equal(n.getSignal('fuel.quantity').value.totalKg,5200);
 assert.equal(n.getSignal('fuel.quantity').origin,'TRAINING_SCENARIO');
 assert.equal(n.getFmcInputs().trainingFlightContext.oatC,24);
 assert.equal(n.getFmcInputs().airData.quality,'UNKNOWN');
 assert.equal(n.getFmcInputs().guidance.canCommandAircraft,false);
 assert.equal(w.intervalMs,250);
 assert.equal(n.getDiagnostics().adapterErrors.length,0);
});
test('external ADC publishes independently and cannot overwrite the IRS or FMC owner',()=>{
 const n=mount().B737UnifiedAvionicsNetworkV1;const a=n.connectExternal('ADC');
 assert.throws(()=>n.connectExternal('ADC'),/OWNER_ALREADY_CONNECTED/);
 assert.throws(()=>a.publish('irs.left',{lat:35,lon:51}),/TOPIC_NOT_OWNED/);
 assert.throws(()=>a.publish('airdata.adc1',{pressureAltitudeFt:90000}),/SIGNAL_RANGE/);
 a.publish('airdata.adc1',{pressureAltitudeFt:4500,casKt:210},{origin:'SIMULATOR_TELEMETRY'});
 assert.equal(n.getFmcInputs().airData.source,'airdata.adc1');
 assert.equal(n.getFmcInputs().airData.casKt,210);
});

test('Unified sensor ingest accepts installed device channel and propagates to FMC independently',()=>{
 const n=mount().B737UnifiedAvionicsNetworkV1;
 n.configureSensorIngress({sourceId:'XPLANE_115',equipment:{adc:[1,2],gps:[1],vor:[],dme:[1]}});
 assert.equal(n.getSensorIngressDiagnostics().configured,true);
 const report=n.ingestSensorFrame({schema:'B737_SENSOR_FRAME_V2',sourceId:'XPLANE_115',
  sourceTimestampMs:Date.now(),sequence:1,sensors:{
   adc1:{valid:true,pressureAltitudeFt:4500,casKt:215,mach:0.59},
   gps1:{valid:true,fixValid:true,lat:35.63,lon:51.33},
   dme1:{valid:true,stationIdent:'THR',distanceNm:12.8}
  }});
 assert.equal(report.accepted,true);
 assert.equal(n.getSignal('airdata.adc1').value.casKt,215);
 assert.equal(n.getFmcInputs().position.source,'navigation.gps1');
 assert.equal(n.getFmcInputs().radioUpdate.fixComputed,false);
 assert.throws(()=>n.connectExternal('ADC'),/OWNER_ALREADY_CONNECTED/);
});

test('Unified samples the ECU once per health tick and reports diagnostics on demand',()=>{
 const w=mount(),n=w.B737UnifiedAvionicsNetworkV1;
 let samples=0;
 const original=w.B737ISNCockpitV1.getECUState;
 w.B737ISNCockpitV1.getECUState=()=>{
  samples++;
  const state=original();
  state.aircraft.iasKt=200+samples;
  state.fuel.tanksKg.main1+=samples;
  return state;
 };
 assert.equal(w.tick(),undefined);
 assert.equal(samples,1);
 assert.equal(n.getSignal('flightcontext.state').value.iasKt,201);
 assert.equal(n.getSignal('fuel.quantity').value.totalKg,5201);
 const diagnostics=n.refresh();
 assert.equal(samples,2);
 assert.equal(diagnostics.schema,'B737_AVIONICS_NETWORK_V1');
 assert.equal(diagnostics.stale,0);
});

test('existing anti-ice controls, TAT source and CB observations reach the FMC without inventing valve feedback',()=>{
 const w=mount({
  document:{readyState:'complete',addEventListener(){},getElementById(id){return id==='overheadFrame'?{contentWindow:{B737OverheadToggles:{getState:()=>({'engine-anti-ice-1':'ON','engine-anti-ice-2':'OFF','wing-anti-ice':'ON'})}}}:null;}},
  B737TATProbeUnifiedV1:{getOutput:()=>({heaterPower:true})},
  B737UnifiedCB:{report:()=>({revision:2,variant:'CPCS',total:100,mappedBreakers:10,open:[{id:'P18'}],unmapped:[],model:'TRAINER'})},
  B737UnifiedDuctPressureNeedles:{getState:()=>({lastLive:{L:24,R:32}})}
 });
 const n=w.B737UnifiedAvionicsNetworkV1;
 assert.deepEqual(n.getSignal('antiice.state').value.switches,{engine1:true,engine2:false,wing:true});
 assert.equal(n.getSignal('antiice.state').value.feedbackVerified,false);
 assert.equal(n.getSignal('cb.observations').quality,'VALID');
 assert.deepEqual(n.getSignal('pneumatics.state').value.ductPressurePsi,{L:24,R:32});
 const adc=n.connectExternal('ADC');
 adc.publish('airdata.adc1',{casKt:200,tatC:-12});
 n.refresh();
 assert.equal(n.getSignal('environment.tat').value.tatC,-12);
 assert.equal(n.getFmcInputs().systems['environment.tat'].quality,'VALID');
});
test('database adapters report actual bank and partial performance evidence, not fabricated coverage',()=>{
 const w=mount({
  B737CDUAiracStatusBridgeV1:{status:()=>({ACTIVE:null,INACTIVE:null,currentCalendarCycle:'2612',importRequired:true})},
  B737AircraftProfileStore:{get:()=>({aircraftModel:'737-300'})},
  B737TrajectoryPerformanceV2:{make:()=>({model:'737-300',rating:20000,source:'TRAINING_PROXY',native:false})}
 });
 const n=w.B737UnifiedAvionicsNetworkV1;
 assert.equal(n.getSignal('navigation.database').quality,'UNKNOWN');
 assert.equal(n.getSignal('navigation.database').value.currentCycle,'2612');
 assert.equal(n.getSignal('performance.database').quality,'UNKNOWN');
 assert.equal(n.getSignal('performance.database').value.complete,false);
});
