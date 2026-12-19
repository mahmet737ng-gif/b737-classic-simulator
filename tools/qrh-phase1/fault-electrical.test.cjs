'use strict';
const test=require('node:test'),a=require('node:assert/strict'),adapter=require('./fault-electrical.js'),core=require('../../engine/systems/electrical-v7.js');
function make(){
 let s=core.initialState();
 const owner={getElectricalState:()=>s,instructor:({action})=>{s=core.apply(s,action);}};
 for(const [key,value] of Object.entries({onGround:false,engine1Running:true,engine2Running:true,busTransferAuto:true,batterySwitch:true,standbySelector:'AUTO'}))s=core.apply(s,{type:'CONTROL',key,value});
 for(const side of [1,2])s=core.apply(s,{type:'SELECT_SOURCE',side,source:'GEN'+side});
 return {B737ISNCockpitV1:owner,B737ElectricalV7:core};
}
test('real generator source loss opens main feed while live transfer picks alternate',()=>{
 const w=make(),c=adapter.capability(w,'qrh06-bus-off');a.equal(c.get(),false);a.equal(c.set().accepted,true);a.equal(c.get(),true);
 const s=w.B737ISNCockpitV1.getElectricalState(),o=core.evaluate(s);
 a.equal(s.config.engine1Running,true);a.equal(o.bus.main1,false);a.equal(o.bus.transfer1,true);a.equal(o.feed.transferSource[1],'GENERATOR_BUS_2');
});
test('both generator failures preserve engine-running and trigger battery standby route',()=>{
 const w=make(),c=adapter.capability(w,'qrh06-loss-of-both-engine-driven-generators');a.equal(c.get(),false);a.equal(c.set().accepted,true);a.equal(c.get(),true);
 const s=w.B737ISNCockpitV1.getElectricalState(),o=core.evaluate(s);
 a.equal(s.config.engine1Running&&s.config.engine2Running,true);a.equal(o.bus.transfer1,false);a.equal(o.bus.transfer2,false);a.equal(o.feed.standbyFeed,'BATTERY_AUTO_AIR');a.equal(o.bus.acStandby,true);
});
test('does not make the scenario equivalent to an arbitrary relay fault',()=>{
 a.equal(adapter.capability(make(),'qrh06-transfer-bus-off'),null);
});
