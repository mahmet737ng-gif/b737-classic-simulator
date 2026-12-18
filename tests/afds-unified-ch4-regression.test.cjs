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
 assert.deepEqual(Servo.resolveN1Limit(mock,'CLB','engine1'),{pct:88,source:'FMC',degraded:false,reason:null});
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
 s=obs(s,'TOGA_RELEASE');assert.equal(s.togaActive,false);assert.equal(s.modes.thrust,'ARM');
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


// Stage 3/4: actual MCP owner transitions, not only FMA text.
const ga=(s,ra=500,extra={})=>{
 s=flight(s,{altitudeFt:1000,radioAltitudeFt:ra,iasKt:145,verticalSpeedFpm:1200});
 return obs(s,'TOGA_ENGAGED',{phase:'GA',singleEngine:false,atMode:'GA',targetSpeedKt:155,...extra});
};
test('4.20.24–26 protected GA: all pitch and roll requests blocked below 400 RA; existing AP can disconnect',()=>{
 let s=ga(ready(),399);
 for(const id of ['HDG_SEL','VOR_LOC','LNAV','APP','LVL_CHG','VNAV','ALT_HLD','VS','CMD_A','CWS_A']){
  const t=button(s,id);assert.ok(t.lastRejection,id);assert.deepEqual(t.modes,s.modes);assert.equal(t.togaActive,true);
 }
 s.modes.autopilot='CMD_A';s.flight.apDisengageBarUp=false;
 const t=button(s,'CMD_A');assert.equal(t.modes.autopilot,null);assert.equal(t.lastRejection,null);
});
test('4.20.26 F/D GA roll-first preserves pitch and GA thrust; pitch-first selects HDG SEL and relinquishes GA thrust',()=>{
 let s=ga(ready(),450);
 s=button(s,'HDG_SEL');assert.equal(s.togaActive,true);assert.equal(s.modes.thrust,'GA');
 assert.equal(FMA.fromMcp(Core.output(s),'CAPT').pitch.active,'TO/GA');
 assert.equal(FMA.fromMcp(Core.output(s),'CAPT').roll.active,'HDG SEL');
 s=button(s,'LVL_CHG');assert.equal(s.togaActive,false);assert.equal(s.modes.vertical,'LVL_CHG');assert.equal(s.values.speed,155);
 assert.notEqual(s.modes.thrust,'GA');assert.equal(s.modes.lateral,'HDG_SEL');
 let p=ga(ready(),450);p=button(p,'VS');assert.equal(p.modes.lateral,'HDG_SEL');assert.equal(p.modes.thrust,'SPEED');assert.equal(p.values.verticalSpeed,1200);
 const old=obs(p,'TOGA_RELEASE');assert.equal(old.modes.thrust,'SPEED','delayed TOGA release must not clear replacement A/T owner');
});
test('4.20.26 CMD during F/D GA makes one atomic LVL CHG / HDG SEL transition',()=>{
 let s=ga(ready(),500);s=button(s,'CMD_A');
 assert.equal(s.modes.autopilot,'CMD_A');assert.equal(s.modes.vertical,'LVL_CHG');
 assert.equal(s.modes.lateral,'HDG_SEL');assert.equal(s.togaActive,false);
 assert.equal(s.values.speed,155);assert.notEqual(s.modes.thrust,'GA');
});
test('4.20.16 CMD after takeoff keeps TOGA speed reference or selected lateral mode',()=>{
 let s=flight(ready(),{radioAltitudeFt:500,altitudeFt:1500,iasKt:155,secondsSinceLiftoff:25});
 s=obs(s,'TOGA_ENGAGED',{phase:'TO',atMode:'ARM',targetSpeedKt:160,rollMode:'HDG SEL'});
 s=button(s,'CMD_A');assert.equal(s.modes.vertical,'LVL_CHG');assert.equal(s.values.speed,160);
 assert.equal(s.modes.lateral,'HDG_SEL');assert.equal(s.togaActive,false);
});
test('4.20.24–25 dual GA roll-first leaves second AP in pitch; pitch exit requires trim readiness',()=>{
 let s=ready();s.modes.autopilot='CMD_A';s.dualApproach.second='CMD_B';s.dualApproach.coupled=true;
 s=ga(s,500,{dualApGA:true});
 assert.equal(s.togaDual,true);s=button(s,'HDG_SEL');assert.equal(s.dualApproach.second,'CMD_B');
 let r=button(s,'LVL_CHG');assert.equal(r.lastRejection,'DUAL_GA_SINGLE_CHANNEL_TRIM_NOT_CONFIRMED');
 s=flight(s,{radioAltitudeFt:550,gaSingleChannelTrimReady:true});
 s=button(s,'LVL_CHG');assert.equal(s.togaDual,false);assert.equal(s.dualApproach.second,null);assert.equal(s.modes.autopilot,'CMD_A');
});
test('dual GA pitch-first exits to CWS R; qualified ALT ACQ ends GA thrust',()=>{
 let s=ready();s.modes.autopilot='CMD_A';s.dualApproach.second='CMD_B';s.dualApproach.coupled=true;
 s=ga(s,500,{dualApGA:true});s=flight(s,{radioAltitudeFt:550,gaSingleChannelTrimReady:true});
 const p=button(s,'VS');assert.equal(Core.output(p).axisControl.roll,'CWS');assert.equal(p.dualApproach.second,null);
 const q=obs(s,'FCC_ALTITUDE_CAPTURE',{stage:'ACQUIRE'});assert.equal(q.capture.pitch,'ALT_ACQ');assert.equal(q.togaActive,false);assert.equal(q.modes.thrust,'SPEED');
});
test('4.10.3 blank speed window is a hardware interlock, not only a rendering condition',()=>{
 let s=ga(ready(),500);
 const a=Core.transition(s,{type:'VALUE',id:'speed',value:201});assert.equal(a.lastRejection,'IAS_MACH_DISPLAY_BLANK');assert.equal(a.values.speed,s.values.speed);
 s=obs(s,'TOGA_ENGINE_STATUS',{singleEngine:true});s=obs(s,'TOGA_STATUS',{phase:'GA',atMode:'GA',targetSpeedKt:170});assert.equal(s.values.speed,170);
 s=Core.transition(s,{type:'VALUE',id:'speed',value:180});assert.equal(s.values.speed,180);
});
test('4.20.11 A/T is independent of FD switches and FMA follows actual A/T owner',()=>{
 let s=ready();s=button(s,'SPEED');s=Core.transition(s,{type:'FD',side:'left',on:false});
 assert.equal(s.modes.thrust,'SPEED');assert.equal(FMA.fromMcp(Core.output(s),'CAPT').at.active,'MCP SPD');
 s=button(s,'SPEED');assert.equal(s.modes.thrust,'ARM');assert.equal(FMA.fromMcp(Core.output(s),'CAPT').at.active,'ARM');
 s=Core.transition(s,{type:'AT_ARM',armed:false});assert.equal(FMA.fromMcp(Core.output(s),'CAPT').at.active,'');
});
test('manual N1 deselection during LVL CHG is not undone by every FCC frame',()=>{
 let s=flight(ready(),{altitudeFt:10000,iasKt:220});s=button(s,'LVL_CHG');assert.equal(s.modes.thrust,'N1');
 s=button(s,'N1');assert.equal(s.modes.thrust,'ARM');
 s=flight(s,{altitudeFt:11000,iasKt:220});assert.equal(s.modes.thrust,'ARM');
 s=button(s,'N1');assert.equal(s.modes.thrust,'N1');
});
test('4.10.10–11 ALT HOLD at MCP altitude inhibits climb modes; new altitude arms V/S and wheel engages',()=>{
 let s=flight(ready(10000),{altitudeFt:10000,iasKt:240,verticalSpeedFpm:0});s=button(s,'ALT_HLD');
 for(const id of ['LVL_CHG','VS'])assert.equal(button(s,id).lastRejection,'ALT_HOLD_AT_SELECTED_ALTITUDE');
 s=Core.transition(s,{type:'VALUE',id:'altitude',value:10400});assert.equal(s.armed.pitch,'V/S');
 s=Core.transition(s,{type:'VALUE',id:'verticalSpeed',value:1200});assert.equal(s.modes.vertical,'VS');assert.equal(s.values.verticalSpeed,1200);
});
test('4.10.11 altitude acquisition captures original target: 100-foot detent retained, >100 cancels into observed VS',()=>{
 let s=flight(ready(10000),{altitudeFt:9700,iasKt:230,verticalSpeedFpm:650});s=button(s,'CMD_A');s=button(s,'LVL_CHG');s=obs(s,'FCC_ALTITUDE_CAPTURE',{stage:'ACQUIRE'});
 s=Core.transition(s,{type:'VALUE',id:'altitude',value:10100});assert.equal(s.capture.pitch,'ALT_ACQ');
 s=Core.transition(s,{type:'VALUE',id:'altitude',value:10200});assert.equal(s.capture.pitch,null);assert.equal(s.modes.vertical,'VS');assert.equal(s.values.verticalSpeed,650);
});
test('4.20.11–12 GA arming requires descent below 2000 RA; automatic A/T disengage 2 s after manual touchdown',()=>{
 let s=flight(ready(),{radioAltitudeFt:1900,onGround:false,verticalSpeedFpm:500,flightElapsedSec:10});assert.equal(s.landing.gaArmed,false);
 s=flight(s,{radioAltitudeFt:1900,onGround:false,verticalSpeedFpm:-500,flightElapsedSec:20});assert.equal(s.landing.gaArmed,true);
 s=flight(s,{radioAltitudeFt:0,onGround:true,flightElapsedSec:30});assert.equal(s.autoThrottleArm,true);
 s=flight(s,{radioAltitudeFt:0,onGround:true,flightElapsedSec:31.99});assert.equal(s.autoThrottleArm,true);
 s=flight(s,{radioAltitudeFt:0,onGround:true,flightElapsedSec:32});assert.equal(s.autoThrottleArm,false);assert.equal(s.modes.thrust,null);
 assert.equal(obs(s,'FLIGHT_RESET').landing.touchdownSec,null);
});
test('GA second push cannot re-engage after A/T off; no stale GA N1 after rearm',()=>{
 const c={...ctx,airborne:true,radioAltitudeFt:500,iasKt:145,atGaArmed:true};
 let s=T.press(T.initial(),c);s=T.advance(s,{...c,reducedGaN1Reached:true},1);
 s=T.advance(s,{...c,atArmed:false},0);assert.equal(s.atMode,'');assert.equal(s.thrustDemand,'NONE');
 s=T.advance(s,c,0);assert.equal(s.atMode,'ARM');assert.notEqual(T.press(s,c).thrustDemand,'GA_FULL');
 const unarmed=T.press(T.initial(),{...c,atGaArmed:false});assert.equal(unarmed.thrustDemand,'NONE');
 const late=T.press(T.initial(),{...c,airborne:false,touchedDown:true,sinceTouchdownSec:2});assert.equal(late.thrustDemand,'NONE');
});
test('FMA rejects stale independent TOGA packets after pitch handoff and ignores old APP capture during GA',()=>{
 const old={schema:'B737_FMA_FCC_OBSERVATION_V1',confirmed:true,seat:'CAPT',evidence:{togaModeConfirmed:true},fields:{at:{active:'GA'},pitch:{active:'TO/GA'}}};
 let s=ga(ready(),500);
 s=button(s,'VS');const a=FMA.project(Core.output(s),'CAPT',old);
 assert.equal(a.pitch.active,'V/S');assert.equal(a.at.active,'MCP SPD');
});
test('live TOGA bridge consumes committed MCP transition synchronously and never resurrects GA thrust',()=>{
 const vm=require('node:vm');let clock=1000,loop,engineCommands=0,modeEvents=0;
 let s=flight(ready(),{radioAltitudeFt:800,altitudeFt:1800,iasKt:145,verticalSpeedFpm:-700,onGround:false,flightElapsedSec:1});
 let f={phase:'AIRBORNE',airborne:true,radioAltitudeFt:800,altitudeFt:1800,iasKt:145,vsFpm:-700,elapsedSec:1,trueTrackDeg:90,flapLever:30};
 const listeners={};
 class E{constructor(type,options={}){this.type=type;this.detail=options.detail;}}
 const win={B737ClassicTogaCH4V1:T,B737AutothrottleSpeedServoV1:Servo,document:{getElementById:()=>null,dispatchEvent(){}},
  B737UnifiedFlightScenarioV1:{getState:()=>f,getDiagnostics:()=>({active:true})},
  B737ISNCockpitV1:{getStartState:()=>({phase:{engine1:'RUNNING',engine2:'RUNNING'}}),
   getPropulsionSnapshot:()=>({engines:{engine1:{running:true,n1Percent:82,throttle:.85},engine2:{running:true,n1Percent:82,throttle:.85}}}),
   togaThrottleCommand:()=>{engineCommands++;return {accepted:true};}},
  addEventListener:(name,fn)=>(listeners[name]??=[]).push(fn),dispatchEvent:e=>{if(e.type==='b737:fma-fcc-observation')modeEvents++;for(const fn of listeners[e.type]??[])fn(e);},
  setInterval:fn=>{loop=fn;},console};
 const send=a=>{s=Core.transition(s,a);const out=Core.output(s);win.dispatchEvent(new E('b737:mcp-afds-state',{detail:out}));return out;};
 const qualified=(type,fields)=>send({type,source:'SIMULATED_FCC',confirmed:true,...fields});
 win.B737McpAFDSBridgeV1={getOutput:()=>Core.output(s),
  beginToga:(dualApGA,singleEngine,phase,initial)=>qualified('TOGA_ENGAGED',{dualApGA,singleEngine,phase,...initial}),
  updateTogaStatus:sample=>qualified('TOGA_STATUS',sample),releaseToga:()=>qualified('TOGA_RELEASE')};
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../panel-mosaic-lab/cockpit/toga-unified-ch4-v1.js'),'utf8'),
  {window:win,CustomEvent:E,performance:{now:()=>clock},console});
 const api=win.B737UnifiedTOGACh4V1;
 assert.equal(api.press().phase,'GA');assert.ok(engineCommands>0);assert.equal(modeEvents,0,'No independent FMA writer');
 send({type:'AT_ARM',armed:false});assert.equal(api.getState().atMode,'');
 const count=engineCommands;clock+=150;loop();assert.equal(engineCommands,count);
 send({type:'AT_ARM',armed:true});assert.equal(api.getState().atMode,'ARM');
 clock+=150;loop();assert.equal(engineCommands,count);
 send({type:'BUTTON',id:'VS'});assert.equal(api.getState().phase,'OFF');
 assert.equal(s.modes.thrust,'SPEED');clock+=150;loop();assert.equal(engineCommands,count);
});
test('4.20.15 early takeoff VS transition does not reduce thrust until 150 seconds; ALT ACQ remains higher priority',()=>{
 let s=flight(ready(),{radioAltitudeFt:500,altitudeFt:1000,iasKt:150,secondsSinceLiftoff:25,verticalSpeedFpm:1200});
 s=obs(s,'TOGA_ENGAGED',{phase:'TO',atMode:'ARM',targetSpeedKt:160});
 s=button(s,'VS');assert.equal(s.earlyTakeoffThrustInhibit,true);assert.equal(s.modes.thrust,'ARM');
 s=flight(s,{radioAltitudeFt:1500,secondsSinceLiftoff:149});assert.equal(s.modes.thrust,'ARM');
 s=flight(s,{radioAltitudeFt:1500,secondsSinceLiftoff:150});assert.equal(s.earlyTakeoffThrustInhibit,false);assert.equal(s.modes.thrust,'SPEED');
});
