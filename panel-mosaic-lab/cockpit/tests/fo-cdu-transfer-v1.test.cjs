'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Gate=require('../cdu-bus-failure-gate-v1.js');
const E=require('../../../engine/systems/electrical-v7.js');
test('GEN1 loss and AUTO transfer do not lose the right CDU; explicit outage still wins',()=>{
 const old=E.initialState(),s={...old,source:{1:'GEN1',2:'GEN2'},config:{...old.config,engine1Running:false,engine2Running:true,onGround:false,busTransferAuto:true}};
 const electrical=E.evaluate(s);
 assert.equal(electrical.bus.generator1,false);
 assert.equal(electrical.bus.transfer1,true);
 assert.equal(electrical.feed.transferSource[1],'GENERATOR_BUS_2');
 const q={hasObservation:true,received:'OFF',automaticTransfer:true};
 assert.equal(Gate.resolveAvailability(q).loss,false);
 for(const fault of [{automaticTransfer:false},{directCut:true},{breakerOpen:true},{received:'NOT_INSTALLED'}])
  assert.equal(Gate.resolveAvailability({...q,...fault}).loss,true);
});
test('real cockpit gate retains clickable right CDU, removes it on true cut and recovers without claiming a verified feed',()=>{
 let cut=false,breaker=true,transfer=true;
 const status={dataset:{}},station={dataset:{}},aperture={style:{removeProperty(){}}};
 const frame={closest(name){return name==='.cdu-station'?station:aperture;}};
 const pushes=[];
 const window={
  document:{readyState:'complete',getElementById:id=>({cduFrameFO:frame,cduStatus:status}[id])},
  addEventListener(){},
  B737ISNCockpitV1:{getState:()=>({state:{electrical:{bus:{generator1:false,transfer1:transfer},feed:{transferSource:{1:'GENERATOR_BUS_2'}}}}})},
  B737UnifiedBusConsumerLiveV1:{getBus:k=>({powered:k==='transfer1'?transfer:false})},
  B737UnifiedBusFailureInjectionV1:{live:{get:()=>({active:cut,offBusKeys:['electronic1@115VAC']})}},
  B737UnifiedCB:{available:()=>breaker},
  B737FmcSystemsBridgeV1:{setVerifiedFeed:(...args)=>pushes.push(args)}
 };
 vm.runInNewContext(fs.readFileSync(require.resolve('../cdu-bus-failure-gate-v1.js'),'utf8'),{window});
 const gate=window.B737UnifiedCduBusFailureGateV1;
 gate.receiveElectricalAvailability('OFF');
 assert.equal(aperture.style.pointerEvents,'');
 assert.equal(gate.getState().reason,'AUTO_TRANSFER_AVAILABLE');
 cut=true;gate.refresh();assert.equal(aperture.style.pointerEvents,'none');
 cut=false;gate.refresh();assert.equal(aperture.style.pointerEvents,'');
 breaker=false;gate.refresh();assert.equal(gate.getState().reason,'CDU_FO_BREAKER_OPEN');
 breaker=true;transfer=false;gate.refresh();assert.equal(gate.powered(),false);
 transfer=true;gate.refresh();assert.equal(gate.powered(),true);
 assert.deepEqual(pushes,[['CDU_FO','ABSENT'],['CDU_FO','UNKNOWN'],['CDU_FO','ABSENT'],['CDU_FO','UNKNOWN']]);
});
