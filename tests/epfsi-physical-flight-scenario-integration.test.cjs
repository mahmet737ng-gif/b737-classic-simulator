'use strict';
const assert=require('node:assert/strict');
const Core=require('../engine/flight/flight-scenario-core-v1.js');
const engines=[{running:true,n1Percent:92},{running:true,n1Percent:92}];
const make=(gear='UP')=>Core.newScenario({airport:'OIMM',runway:'31R',preset:'MANUAL',
 airborne:true,altitudeFt:10000,speedKt:180,massKg:54000,gear});
const one=(gear='UP',pair=engines)=>Core.step(make(gear),1,{valid:true,engines:pair});
const twoUp=one('UP'),twoDown=one('DOWN');
assert.ok(twoUp.flightPerformance,'physical performance output must be published');
assert.ok(twoUp.maxClimbFpm>0,'two-engine positive excess power should allow climb');
assert.ok(twoUp.maxClimbFpm>twoDown.maxClimbFpm,'gear retraction must improve available climb');
const oneUp=one('UP',[engines[0],{running:false,n1Percent:0}]);
assert.ok(oneUp.maxClimbFpm<twoUp.maxClimbFpm,'OEI climb capability must come from reduced thrust');
assert.equal(oneUp.flightPerformance.propulsion.enginesRunning,1);
const a=make(),b=make();
assert.ok(b.scenarioGeneration>a.scenarioGeneration,'scenario loads must receive a fresh generation');
const gearCommand=Core.command(a,{type:'AERO_CONFIG',flapLever:0,flapActual:0,slatsFull:false,gearPosition:'DOWN'});
assert.equal(gearCommand.gearPosition,'DOWN');
console.log('EP-FSI scenario integration tests passed');
