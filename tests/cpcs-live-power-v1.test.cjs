'use strict';
const A=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const C=require('../engine/systems/cpcs-v5'),E=require('../engine/systems/electrical-v7');
const B=require('../engine/systems/classic-bus-consumer-engine-v1');
const G=require('../engine/cb/unified-circuit-gates-v1'),K=require('../engine/cb/cb-kernel');
const P=require('../engine/config/aircraft-profile-v1'),Plant=require('../engine/systems/cabin-pressure-plant-v1'),D=require('../engine/systems/dcpcs-v4');
const OH=require('../panel-mosaic-lab/cockpit/pressurization-oh22-model');
const Six=require('../panel-mosaic-lab/cockpit/sixpack-live-integration-v1');
const ctx={window:{}};vm.runInNewContext(fs.readFileSync('cb-panel-lab/catalog.js','utf8'),ctx);
const cb=G.create(ctx.window.CB_CATALOG,K,{variant:'CPCS'});
const start=()=>P.createPressurizationSession({...P.DEFAULTS,pressurization:'CPCS'},
 {B737CPCSV5:C,B737DCPCSV4:D,B737CabinPressurePlantV1:Plant},{livePower:true,fieldElevationFt:3305});
const ctrl=(s,key,value)=>E.apply(s,{type:'CONTROL',key,value});
const select=(s,side,source)=>E.apply(s,{type:'SELECT_SOURCE',side,source});
const cold=()=>E.initialState({coldDark:true});
const battery=()=>ctrl(cold(),'batterySwitch',true);
const gpu=()=>select(ctrl(battery(),'groundPowerAttached',true),1,'EXT');
const apu=()=>select(select(ctrl(battery(),'apuRunning',true),1,'APU'),2,'APU');
const gens=()=>select(select(ctrl(ctrl(battery(),'engine1Running',true),'engine2Running',true),1,'GEN1'),2,'GEN2');
const snap=(e,pressurization='CPCS')=>({pressurization,buses:B.defineBuses(E.evaluate(e),{electricalState:e})});
const sample=(s,source,network=cb)=>s.dispatch({type:'POWER_SAMPLE',feeds:C.samplePower(source,network)});
const lamps=(s,expected)=>{const d=s.read();A.equal(d.lamps.autoFail,expected);A.equal(OH.lamps('CPCS',d)['auto-fail'],expected);
 A.equal(Six.pressurization({system:'CPCS',lamps:d.lamps})['FO.AIR COND'].includes('PRESS:CPCS:AUTO_FAIL'),expected);};
const normal=s=>{const out=s.read();lamps(s,false);A.equal(out.selectedMode,'AUTO');A.equal(out.operatingMode,'AUTO');A.equal(out.lamps.standby,false);A.equal(out.controller.lifecycle,'NORMAL');A.equal(out.controller.autoHealthy,true);A.equal(out.controller.autoFailureLatched,false);A.equal(out.outflow.actuationAvailable,true);};
function test(name,fn){fn();console.log('PASS',name);}
test('Initial power unknown; ADVANCE/plant cannot arm or trip',()=>{const s=start();for(let i=0;i<5;i++)s.stepPhysics(1000,{packsAvailable:false});lamps(s,false);A.equal(s.read().controller.lifecycle,'INITIALIZING');A.equal(s.snapshot().autoCbEverAvailable,false);});
test('Cold & Dark and battery-only stay unpowered without latch; then GPU',()=>{const s=start();for(const e of [cold(),battery()]){sample(s,snap(e));lamps(s,false);A.equal(s.read().operatingMode,'AUTO');A.equal(s.snapshot().autoCbEverAvailable,false);}sample(s,snap(gpu()));normal(s);});
for(const [name,source] of [['Ground Power',gpu],['APU Generator',apu],['Engine Generators',gens]])test(name+' / powered preset and new session (refresh)',()=>{for(let i=0;i<2;i++){const s=start();sample(s,snap(source()));normal(s);}});
test('Ready for Start electrical preset battery + GPU / Ready for Takeoff both generators',()=>{const s=start();sample(s,snap(gpu()));normal(s);sample(s,snap(gens()));normal(s);});
test('Delayed electrical and CB initialization / wrong variant',()=>{const s=start();sample(s,null);sample(s,snap(gpu()),null);sample(s,snap(gpu(),'DCPCS'));lamps(s,false);A.equal(s.snapshot().autoCbEverAvailable,false);cb.setVariant('DCPCS');sample(s,snap(gpu()));lamps(s,false);cb.setVariant('CPCS');sample(s,snap(gpu()));normal(s);});
test('real AUTO AC breaker loss selects independent STBY (FCOM 2.40.8)',()=>{const s=start();const breaker='P6-4|CPCS|F1';sample(s,snap(gens()));A.ok(cb.network.action(breaker,'PULL').ok);sample(s,snap(gens()));lamps(s,true);A.equal(s.read().operatingMode,'STBY');A.equal(s.read().outflow.actuationAvailable,true);A.ok(cb.network.action(breaker,'PUSH').ok);sample(s,snap(gens()));lamps(s,true);A.deepEqual(s.read().controller.firstTrip.causes,['autoAcPowerLoss']);s.dispatch({type:'MODE',value:'STBY'});lamps(s,false);A.equal(s.read().controller.firstTrip,null);s.dispatch({type:'MODE',value:'AUTO'});normal(s);});
test('AUTO DC breaker loss removes actuation but does not impersonate AUTO AC loss',()=>{const s=start();const breaker='P6-4|CPCS|F2';sample(s,snap(gens()));try{A.ok(cb.network.action(breaker,'PULL').ok);sample(s,snap(gens()));lamps(s,false);A.equal(s.read().controller.power.autoDC,false);A.equal(s.read().controller.power.autoAC,true);A.equal(s.read().outflow.actuationAvailable,false);}finally{cb.network.action(breaker,'PUSH');}sample(s,snap(gens()));normal(s);});
test('real upstream power loss, restoration does not silently clear latch',()=>{const s=start();sample(s,snap(gpu()));sample(s,snap(cold()));lamps(s,true);sample(s,snap(gpu()));lamps(s,true);s.dispatch({type:'MODE',value:'STBY'});s.dispatch({type:'MODE',value:'AUTO'});normal(s);});
test('unknown after ready cannot trigger, real fault is still latched',()=>{const s=start();sample(s,snap(gens()));sample(s,null);lamps(s,false);sample(s,snap(gens()));normal(s);s.dispatch({type:'FAULT',id:'autoControllerFailed',active:true,instructor:true});lamps(s,true);s.dispatch({type:'MODE',value:'STBY'});s.dispatch({type:'MODE',value:'AUTO'});lamps(s,true);s.dispatch({type:'FAULT',id:'autoControllerFailed',active:false,instructor:true});lamps(s,true);s.dispatch({type:'MODE',value:'STBY'});s.dispatch({type:'MODE',value:'AUTO'});normal(s);});
test('variant deactivate and restore does not latch inactive loss; DCPCS state independent',()=>{const s=start();sample(s,snap(gens()));s.dispatch({type:'POWER_DETACH'});sample(s,snap(cold()));lamps(s,false);sample(s,snap(apu()));normal(s);const d=P.createPressurizationSession(P.DEFAULTS,{B737DCPCSV4:D});A.equal(d.system,'DCPCS');A.equal(d.snapshot().schema,D.initial().schema);});
test('live mode cannot inject fake AC/DC from OH22 sensor',()=>{const s=start();A.throws(()=>s.dispatch({type:'INPUT',key:'acPowerAvailable',value:true}),/electrical\/CB owner/);});

test('actual OIII-to-OIMM startup altitude mismatch is initialized before power; no synthetic cabin rate',()=>{
 const s=P.createPressurizationSession({...P.DEFAULTS,pressurization:'CPCS'},
  {B737CPCSV5:C,B737CabinPressurePlantV1:Plant},{livePower:true,fieldElevationFt:3963});
 // Reproduce the old failure: a 700 ft ambient jump produces a spurious >1890 fpm.
 const old=Plant.step(Plant.initial({aircraftAltitudeFt:3963}),{ms:1000,aircraftAltitudeFt:3263,onGround:true,packsAvailable:false,bleedAirAvailable:false,outflowCommand:'NO_ACTUATION_AVAILABLE'});
 A.ok(Math.abs(Plant.observe(old).cabinRateFtMin)>C.LIMITS.autoFailRateFtMin);
 s.initializeCpcsGround(3263);
 for(let i=0;i<5;i++){s.stepPhysics(1000,{aircraftAltitudeFt:3263,onGround:true,packsAvailable:true,bleedAirAvailable:true});lamps(s,false);}
 sample(s,snap(apu()));normal(s);
 for(const packs of [false,true])for(let i=0;i<8;i++){s.stepPhysics(1000,{aircraftAltitudeFt:3263,onGround:true,packsAvailable:packs,bleedAirAvailable:packs});normal(s);}
 s.dispatch({type:'INPUT',key:'cabinRateFtMin',value:2000});lamps(s,true);
 A.throws(()=>s.initializeCpcsGround(3963),/unarmed/);
});
test('ground initialization preserves explicitly injected AUTO fault/latch',()=>{
 const s=start();s.dispatch({type:'FAULT',id:'autoControllerFailed',instructor:true,active:true});
 s.initializeCpcsGround(3263);lamps(s,true);sample(s,snap(apu()));lamps(s,true);
});

for(const elevation of [66,3263,3963,5581])for(const prepress of [false,true])test(`Normal CPCS liftoff at ${elevation} ft, prepress ${prepress}`,()=>{
 const s=P.createPressurizationSession({...P.DEFAULTS,pressurization:'CPCS'},
  {B737CPCSV5:C,B737CabinPressurePlantV1:Plant},{livePower:true,fieldElevationFt:elevation});
 const climbFpm=2280;
 sample(s,snap(gens()));
 if(prepress)s.dispatch({type:'FLIGHT_GROUND',value:'FLT'});
 for(let t=0;t<6;t++){s.stepPhysics(1000,{aircraftAltitudeFt:elevation,onGround:true,packsAvailable:true,bleedAirAvailable:true});normal(s);}
 if(!prepress)s.dispatch({type:'FLIGHT_GROUND',value:'FLT'});
 for(let t=1;t<=90;t++){
  const d=s.stepPhysics(1000,{aircraftAltitudeFt:elevation+t*climbFpm/60,onGround:false,packsAvailable:true,bleedAirAvailable:true});
  normal(s);A.equal(d.flightGroundEffective,'FLT');A.equal(d.controller.firstTrip,null);
  A.ok(Math.abs(d.physical.cabinPressureRateSlFtMin)<C.LIMITS.autoFailRateFtMin);
 }
});
test('real modeled pressure excursion remains detectable with a jammed valve',()=>{
 // An actual pressure transient is still allowed to trip with a jammed/failed
 // valve. This is a deliberately excessive pack-flow stress input, not a
 // normal PACK or a flight-phase inhibit.
 const jam=start();sample(jam,snap(gens()));
 jam.dispatch({type:'FLIGHT_GROUND',value:'FLT'});
 for(let t=1;t<=90;t++)jam.stepPhysics(1000,{aircraftAltitudeFt:3305+t*38,onGround:false,packsAvailable:true});
 jam.dispatch({type:'FAULT',id:'valveMechanismFailed',active:true,instructor:true});
 jam.stepPhysics(1000,{aircraftAltitudeFt:3305+91*38,onGround:false,packsAvailable:true,packMassFlowKgS:2});
 A.ok(jam.read().controller.autoFailure.excessiveCabinRate);
 lamps(jam,true);
});
test('FCOM pressure rate uses a coherent sea-level-equivalent sample, not the gauge rate',()=>{
 const s=start();sample(s,snap(gens()));
 const sensor=(alt,rate,sl)=>s.dispatch({type:'CPCS_PRESSURE_SAMPLE',cabinAltitudeFt:alt,cabinRateFtMin:rate,cabinPressureRateSlFtMin:sl,differentialPsid:2});
 sensor(5500,2400,1889);lamps(s,false);
 sensor(5500,-2500,-1900);lamps(s,true);A.deepEqual(s.read().controller.firstTrip.causes,['excessiveCabinRate']);
 sensor(5500,0,0);lamps(s,true);A.equal(s.read().controller.firstTrip.cabinPressureRateSlFtMin,-1900);
 s.dispatch({type:'MODE',value:'STBY'});s.dispatch({type:'MODE',value:'AUTO'});normal(s);
 sensor(13876,0,0);lamps(s,true);A.deepEqual(s.read().controller.firstTrip.causes,['highCabinAltitude']);
});
