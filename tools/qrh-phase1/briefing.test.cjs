'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const b=require('./briefing.js'),c=require('./catalog.json');
test('briefing has a flight context, QRH reference, exercise tasks and an observable objective for all cases',()=>{
 for(const item of c.cases){const x=b.build(item);assert.ok(x.phase);assert.ok(x.reference.includes(item.section));assert.ok(x.narrative.includes(item.state.callsign));assert.ok(x.tasks.length>=2);assert.ok(x.outcome);assert.ok(x.event);}
});
test('briefing preserves the exact selected private RPL route and does not invent an approach',()=>{
 const item=c.cases.find(x=>x.id==='qrh06-bleed-trip-off');
 const x=b.build({...item,rpl:{row:{route:'ABC W1 BCD/N0450F320',sid:'ABC1A',star:'BCD2A'}}});
 assert.equal(x.route,'ABC W1 BCD/N0450F320');assert.equal(x.filedSid,'ABC1A');assert.equal(x.filedStar,'BCD2A');assert.equal(x.approach,undefined);
 assert.ok(x.tasks[0].includes('bleed/pack'));
});
test('fictional flights never reuse the airline code of a real imported RPL row',()=>{
 const {trainingIdentity}=require('./runtime.js');
 const item=c.cases.find(x=>x.id==='qrh06-bleed-trip-off');
 assert.equal(trainingIdentity(item).state.callsign,'SIM4366');
 assert.doesNotMatch(trainingIdentity(item).briefingFa,/SHI 4366/);
 const filed={...item,rpl:{row:{callsign:'SHI4338'}},state:{...item.state,callsign:'SHI4338'}};
 assert.equal(trainingIdentity(filed),filed);
});
