'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {initialPhase,advancePhase}=require('../avionics-fmc-computer-v1');
test('FCOM phase sequence and go-around, without arbitrary phase jumps',()=>{
 let s=initialPhase();const step=(phase,e)=>{s=advancePhase(s,{power:true,...e});assert.equal(s.phase,phase);};
 step('PREFLIGHT',{onGround:true});step('PREFLIGHT',{onGround:false,topOfClimb:true});
 step('TAKEOFF',{onGround:true,togaTakeoff:true});step('CLIMB',{onGround:false,climbThrustSelected:true});
 step('CRUISE',{onGround:false,topOfClimb:true});step('CRUISE',{onGround:false,climbThrustSelected:true});
 step('DESCENT',{onGround:false,descentStarted:true});step('APPROACH',{onGround:false,approachEntry:true});
 step('CLIMB',{onGround:false,goAround:true});step('FLIGHT_COMPLETE',{onGround:true,landed:true});
 step('PREFLIGHT',{onGround:true,newFlight:true});
 assert.equal(advancePhase(s,{power:false,onGround:true}).phase,null);
 assert.equal(advancePhase(initialPhase(),{power:true,onGround:false}).phase,null);
});
