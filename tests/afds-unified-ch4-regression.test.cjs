'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Speed=require('../engine/afds/mcp-fcom-ch4-numeric-v1.js');
const Core=require('../engine/afds/mcp-mode-core-v1.js');
const FCC=require('../engine/afds/fcc-flight-guidance-v1.js');
const FMA=require('../engine/afds/fma-mode-engine-v1.js');
const T=require('../engine/afds/classic-toga-ch4-v1.js');
const Servo=require('../engine/afds/autothrottle-speed-servo-v1.js');
const release=require('../tools/verify-afds-release.cjs');
const ready=(altitude=30000)=>{const s=Core.initialState();s.electrical.mcpPower=true;s.fd.left=true;s.autoThrottleArm=true;s.values.altitude=altitude;return s;};
const button=(s,id)=>Core.transition(s,{type:'BUTTON',id});
const flight=(s,f)=>Core.transition(s,{type:'FLIGHT_OBSERVATION',sample:{schema:'B737_AFDS_FLIGHT_OBSERVATION_V1',source:'SIMULATED_FCC',confirmed:true,establishedEnroute:true,radioAltitudeFt:3000,...f}});
const obs=(s,type,fields={})=>Core.transition(s,{type,source:'SIMULATED_FCC',confirmed:true,...fields});
test('4.10.9 LVL CHG existing IAS latch and active A/T target retention',()=>{
 let s=flight(ready(),{iasKt:243,altitudeFt:22000});s=button(s,'LVL_CHG');
 assert.equal(s.values.speed,243);assert.equal(s.modes.thrust,'N1');
 const t=flight(ready(),{iasKt:210,altitudeFt:22000});t.modes.thrust='SPEED';t.values.speed=250;
 assert.equal(button(t,'LVL_CHG').values.speed,250);
 assert.equal(button(s,'SPEED').lastRejection,'AT_SPEED_INCOMPATIBLE_WITH_LVL_CHG');
});
test('4.10.3 IAS/MACH conversion and FL260 crossover preserve selected equivalent speed within rounding',()=>{
 const k=Speed.machToCas(.74,33000);
 assert.ok(k>230&&k<280);assert.ok(Math.abs(Speed.casToMach(k,33000)-.74)<1e-10);
 let s=flight(ready(),{iasKt:285,altitudeFt:25900});s.values.speed=285;
 s=flight(s,{altitudeFt:26100,iasKt:285});assert.equal(s.speedDisplayMode,'MACH');
 assert.ok(Math.abs(Speed.machToCas(s.values.machHundredths/100,26100)-285)<4);
 s=Core.transition(s,{type:'SPEED_MODE',mode:'IAS'});assert.ok(Math.abs(s.values.speed-285)<4);
 s=flight(s,{altitudeFt:26200,iasKt:285});assert.equal(s.speedDisplayMode,'IAS','manual change not instantly reversed');
});
test('LVL CHG descent RETARD then ARM; ALT ACQ explicitly hands A/T to SPEED',()=>{
 let s=flight(ready(10000),{iasKt:240,altitudeFt:15000});
 s=button(s,'LVL_CHG');assert.equal(s.modes.thrust,'RETARD');
 s=flight(s,{altitudeFt:14900,thrustIdleConfirmed:true});assert.equal(s.modes.thrust,'ARM');
 s=button(s,'CMD_A');s=obs(s,'FCC_ALTITUDE_CAPTURE',{stage:'ACQUIRE'});
 assert.equal(s.capture.pitch,'ALT_ACQ');assert.equal(s.modes.thrust,'SPEED');
 s=flight(s,{altitudeFt:10100});assert.equal(s.modes.thrust,'SPEED');
 s=obs(s,'FCC_ALTITUDE_CAPTURE',{stage:'HOLD'});assert.equal(s.modes.vertical,'ALT_HLD');
 assert.equal(FMA.fromMcp(Core.output(s),'CAPT').at.active,'MCP SPD');
});
const frame={schema:'B737_FLIGHT_SCENARIO_STATE_V1',altitudeFt:33000,elapsedSec:20,radioAltitudeFt:33000,iasKt:250,tasKt:420,vsFpm:500,trueHeadingDeg:90,airborne:true,propulsion:{thrustN:65000,dragN:52000,massKg:60000,accelerationKtSec:0}};
function command(f,target=.74,climb=true){
 const m={power:true,speedDisplayMode:'MACH',values:{machHundredths:Math.round(target*100),altitude:climb?37000:28000},
 modes:{autopilot:'CMD_A',vertical:'LVL_CHG',thrust:climb?'N1':'RETARD'},axisControl:{pitch:'CMD',roll:'CWS'},controls:{atArm:true,fd:{left:true,right:true}}};
 return FCC.evaluate(FCC.createState(),m,f);
}
test('Mach LVL CHG tracks equivalent CAS and available excess power, not a fixed climb rate',()=>{
 const a=command(frame);assert.ok(a.pitchValid);assert.ok(Math.abs(a.actions.find(x=>x.type==='SPEED').value-Speed.machToCas(.74,33000))<1e-8);
 const hi=command({...frame,propulsion:{...frame.propulsion,thrustN:95000}});
 const lo=command({...frame,propulsion:{...frame.propulsion,thrustN:55000}});
 const vs=x=>x.actions.find(x=>x.type==='VS').value;
 assert.ok(vs(hi)>vs(lo));assert.ok(vs(lo)>=0);
 assert.ok(vs(command(frame,.70))>=vs(command(frame,.78)));
 const desc=command({...frame,propulsion:{...frame.propulsion,thrustN:20000}},.74,false);assert.ok(vs(desc)<0);
});
test('A/T SPEED handles Mach and N1 ceiling; no speed servo while LVL CHG or TOGA owns thrust',()=>{
 const m={power:true,speedDisplayMode:'MACH',values:{machHundredths:74},displayBlank:{speed:false},controls:{atArm:true},modes:{thrust:'SPEED',vertical:'ALT_HLD'}};
 const input={dtSec:.2,mcp:m,flight:{...frame,iasKt:220},n1LimitPct:82,engines:{engine1:{running:true,n1Percent:70,throttle:.4},engine2:{running:false,n1Percent:0,throttle:0}}};
 let o=Servo.step(Servo.initial(),input);assert.equal(o.active,true);assert.ok(o.demandN1<=82);assert.equal(o.commands.length,1);
 for(const patch of [{togaActive:true},{modes:{thrust:'SPEED',vertical:'LVL_CHG'}}]){
  o=Servo.step(o,{...input,mcp:{...m,...patch}});assert.equal(o.active,false);assert.deepEqual(o.commands,[]);
 }
 const acq=Servo.step(Servo.initial(),{...input,mcp:{...m,modes:{thrust:'SPEED',vertical:'LVL_CHG'},capture:{pitch:'ALT_ACQ'}}});assert.equal(acq.active,true);
});
test('N1 automatic reference ignores MANUAL bug; no certified chart means labeled estimate',()=>{
 const mock={B737ManualN1LiveV1:{getState:()=>({1:{targetPct:55,automaticPct:88,automaticSource:'FMC',pulled:true}})}};
 assert.deepEqual(Servo.resolveN1Limit(mock,'CLB','engine1'),{pct:88,source:'FMC'});
 assert.equal(Servo.resolveN1Limit({},'TO','engine1').source,'TRAINING_ESTIMATE');
 assert.ok(Servo.n1Feedback({n1Percent:70,throttle:.5},88)>.5);
});
const ctx={groundReady:true,airborne:false,fdLeft:true,atArmed:true,engine1Running:true,engine2Running:true,iasKt:0,radioAltitudeFt:0,selectedSpeedKt:145};
test('TOGA phase and thrust state are shared: TO speed visible, GA blank, OEI GA visible',()=>{
 let s=obs(ready(),'TOGA_ENGAGED',{phase:'TO',singleEngine:false});
 s=obs(s,'TOGA_STATUS',{phase:'TO',atMode:'N1',targetSpeedKt:165});
 assert.equal(Core.output(s).displayBlank.speed,false);assert.equal(s.modes.thrust,'N1');
 s=obs(s,'TOGA_STATUS',{phase:'TO',atMode:'THR HLD'});assert.equal(s.modes.thrust,'THR_HLD');
 assert.equal(FMA.fromMcp(Core.output(s),'CAPT').at.active,'THR HLD');
 s=obs(s,'TOGA_ENGAGED',{phase:'GA',singleEngine:false});
 s=obs(s,'TOGA_STATUS',{phase:'GA',atMode:'GA'});assert.equal(Core.output(s).displayBlank.speed,true);
 s=obs(s,'TOGA_ENGINE_STATUS',{singleEngine:true});assert.equal(Core.output(s).displayBlank.speed,false);
 s=obs(s,'TOGA_RELEASE');assert.equal(s.togaActive,false);assert.equal(s.modes.thrust,null);
});
test('4.20.15 THR HLD needs BOTH 400 RA and 18 s, then explicit climb N1',()=>{
 let s=T.press(T.initial(),ctx);
 s=T.advance(s,{...ctx,iasKt:84},1);assert.equal(s.atMode,'THR HLD');
 const air={...ctx,airborne:true,iasKt:160,radioAltitudeFt:410,vsFpm:1500};
 s=T.advance(s,air,1);s=T.advance(s,air,10);s=T.advance(s,air,7.99);assert.equal(s.atMode,'THR HLD');
 s=T.advance(s,air,.02);assert.equal(s.atMode,'ARM');
 s=T.selectN1(s,air);assert.equal(s.thrustDemand,'CLIMB_LIMIT');
});
test('early climb inhibition remains after TOGA exit; 150 seconds enables N1',()=>{
 let s=flight(ready(),{altitudeFt:3000,iasKt:175,secondsSinceLiftoff:100});
 s=button(s,'LVL_CHG');assert.equal(s.modes.thrust,null);
 s=flight(s,{altitudeFt:3100,secondsSinceLiftoff:151});assert.equal(s.modes.thrust,'N1');
});
test('GA transfers 15 degree cue to speed control after climb qualification; second press gated',()=>{
 let s=T.press(T.initial(),{...ctx,airborne:true,radioAltitudeFt:700,iasKt:140,selectedSpeedKt:140});
 assert.equal(s.fdPitchDeg,15);assert.equal(T.press(s,{...ctx,airborne:true}).presses,1);
 s=T.advance(s,{...ctx,airborne:true,radioAltitudeFt:720,iasKt:142,vsFpm:1400,maneuverSpeedKt:155,reducedGaN1Reached:true},1);
 assert.equal(s.speedGuidanceActive,true);assert.equal(s.targetSpeedKt,155);assert.equal(T.press(s,{...ctx,airborne:true}).thrustDemand,'GA_FULL');
});
test('Gateway release verifies canonical module bytes, rejects stale embedded source and missing copies',()=>{
 const root=path.resolve(__dirname,'..'),files=new Map(release.modules.map(p=>[p,fs.readFileSync(path.join(root,p))]));
 const sample=release.modules[1],code=String(files.get(sample));
 files.delete(sample);files.set('panel-mosaic-lab/cockpit/desktop-bundle-0000000000000000.js','/* ../../'+sample+'?v=1 */\ntry{\n'+code+'\n}catch(error){}');
 assert.equal(Object.keys(release.verify(root,files)).length,release.modules.length);
 files.set(sample,'old source');assert.throws(()=>release.verify(root,files),/DRIFT/);
 files.delete(sample);files.delete('panel-mosaic-lab/cockpit/desktop-bundle-0000000000000000.js');
 assert.throws(()=>release.verify(root,files),/missing canonical/);
});
test('Pinned Pages installer replaces old AFDS owners, preserves unrelated engine code and enforces proof',()=>{
 const root=path.resolve(__dirname,'..'),files=new Map(release.modules.map(p=>[p,fs.readFileSync(path.join(root,p))]));
 const core=release.modules[1],engine='panel-mosaic-lab/cockpit/isn-cockpit.js';
 const base=String(files.get(engine)),unique='/* PINNED_UNRELATED_ENGINE_FEATURE */\n';
 files.set(engine,unique+base.replace("reason:'TOGA_A_T_NOT_ENGAGED'","reason:'OLD_TOGA_GATE'"));
 files.delete(core);
 const bundle='panel-mosaic-lab/cockpit/desktop-bundle-0000000000000000.js';
 files.set(bundle,'/* ../../'+core+'?v=old */\ntry{\n/* old core */\n}catch(error){}\n/* other module untouched */');
 const proof=release.install(root,files);
 assert.equal(proof[engine].scope,'AFDS throttle ports');
 assert.ok(String(files.get(engine)).startsWith(unique));
 assert.ok(!String(files.get(engine)).includes('OLD_TOGA_GATE'));
 assert.ok(String(files.get(bundle)).includes('other module untouched'));
 assert.ok(String(files.get(bundle)).includes('TOGA_STATUS'));
 assert.equal(Object.keys(proof).length,release.modules.length);
});
test('Qualified FMC guidance retained at the Pages/Source boundary and VNAV to LVL CHG speed handoff',()=>{
 let s=ready();s=flight(s,{altitudeFt:25000,iasKt:240});
 s=obs(s,'FMC_GUIDANCE',{sample:{source:'SIMULATED_FCC',confirmed:true,lateral:true,vertical:true,lnavEngage:true,vnavEngage:true,mode:'VNAV PTH',targetKt:270,thrust:'FMC SPD'}});
 s=button(s,'VNAV');assert.equal(s.modes.thrust,'FMC_SPD');assert.equal(FMA.fromMcp(Core.output(s),'CAPT').pitch.active,'VNAV PTH');
 s=button(s,'LVL_CHG');assert.equal(s.values.speed,270);
});
