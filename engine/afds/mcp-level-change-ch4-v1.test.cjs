'use strict';
const assert=require('node:assert/strict');
require('./mcp-fcom-ch4-numeric-v1.js');
const Core=require('./mcp-mode-core-v1.js');
const Fma=require('./fma-mode-engine-v1.js');
function ready(alt){
 const s=Core.initialState();s.electrical.mcpPower=true;
 s.fd.left=true;s.autoThrottleArm=true;s.values.altitude=alt;
 return s;
}
const fly=(s,alt,flags={})=>Core.transition(s,{type:'FLIGHT_OBSERVATION',
 sample:{schema:'B737_AFDS_FLIGHT_OBSERVATION_V1',confirmed:true,
 source:'SIMULATED_FCC',altitudeFt:alt,radioAltitudeFt:3500,
 establishedEnroute:true,thrustIdleConfirmed:false,...flags}});
let s=ready(29000);s=fly(s,25000);
s=Core.transition(s,{type:'BUTTON',id:'LVL_CHG'});
assert.equal(s.modes.vertical,'LVL_CHG');assert.equal(s.lvlChgPhase,'CLIMB');
assert.equal(s.modes.thrust,'N1');
assert.equal(Fma.fromMcp(Core.output(s),'CAPT').pitch.active,'MCP SPD');
assert.equal(Fma.fromMcp(Core.output(s),'CAPT').at.active,'N1');
s=fly(s,33000);
assert.equal(s.lvlChgPhase,'DESCENT');
assert.equal(s.modes.thrust,'RETARD');
assert.equal(Fma.fromMcp(Core.output(s),'CAPT').at.active,'RETARD');
s=fly(s,32500,{thrustIdleConfirmed:true});
assert.equal(s.modes.thrust,'ARM');
assert.equal(Fma.fromMcp(Core.output(s),'CAPT').at.active,'ARM');
s=Core.transition(s,{type:'VALUE',id:'altitude',value:39000});
assert.equal(s.lvlChgPhase,'CLIMB');
assert.equal(s.modes.thrust,'N1');
let early=ready(20000);
early=fly(early,17000,{establishedEnroute:false,secondsSinceLiftoff:90});
early=Core.transition(early,{type:'BUTTON',id:'LVL_CHG'});
assert.equal(early.modes.thrust,null,'No automatic climb N1 reduction before 150 s');
early=fly(early,17400,{establishedEnroute:false,secondsSinceLiftoff:151});
assert.equal(early.modes.thrust,'N1');
let unknown=ready(21000);
unknown=Core.transition(unknown,{type:'BUTTON',id:'LVL_CHG'});
assert.equal(unknown.lvlChgPhase,'UNKNOWN');
assert.equal(unknown.modes.thrust,null,'No synthetic climb without altitude evidence');
// FCOM SHI 4.20.2 — A/P engagement must not follow the F/D switch
// when a confirmed flight-control inhibit is present.
let guarded=ready(20000);
guarded=fly(guarded,15000,{controlWheelForceApplied:true});
guarded=Core.transition(guarded,{type:'BUTTON',id:'CMD_A'});
assert.equal(guarded.modes.autopilot,null);
assert.equal(guarded.lastRejection,'AP_ENGAGEMENT_INHIBITED_WHEEL_FORCE');
guarded=fly(guarded,15000,{controlWheelForceApplied:false,stabTrimAutopilotNormal:false});
guarded=Core.transition(guarded,{type:'BUTTON',id:'CMD_A'});
assert.equal(guarded.lastRejection,'AP_ENGAGEMENT_INHIBITED_STAB_TRIM_CUTOUT');
guarded=fly(guarded,15000,{stabTrimAutopilotNormal:true,apDisengageBarUp:false});
guarded=Core.transition(guarded,{type:'BUTTON',id:'CMD_A'});
assert.equal(guarded.lastRejection,'AP_ENGAGEMENT_INHIBITED_DISENGAGE_BAR');
guarded=fly(guarded,15000,{apDisengageBarUp:true});
guarded=Core.transition(guarded,{type:'BUTTON',id:'CMD_A'});
assert.equal(guarded.modes.autopilot,'CMD_A');
// Ground TO/GA blanks MCP speed even with one operating engine;
// airborne single-engine GA retains the target display per Chapter 4.
for(const singleEngine of [false,true]){
 let toga=Core.transition(ready(10000),{type:'TOGA_ENGAGED',confirmed:true,
  source:'SIMULATED_FCC',singleEngine,ground:true});
 assert.equal(Core.output(toga).togaActive,true);
 assert.equal(Core.output(toga).displayBlank.speed,true,
  'Ground TO/GA must blank the MCP speed window, including single-engine state');
 const released=Core.transition(toga,{type:'BUTTON',id:'VS'});
 assert.equal(Core.output(released).displayBlank.speed,false,
  'selecting a new pitch mode releases TO/GA speed blanking');
}
const airborneSingle=Core.transition(ready(10000),{type:'TOGA_ENGAGED',confirmed:true,
 source:'SIMULATED_FCC',singleEngine:true,ground:false});
assert.equal(Core.output(airborneSingle).displayBlank.speed,false,
 'Airborne single-engine GA retains the MCP speed target display');
console.log('PASS Chapter 4 LVL CHG: climb N1, descent RETARD/ARM, selected altitude transition, early climb inhibition, no evidence guard');
