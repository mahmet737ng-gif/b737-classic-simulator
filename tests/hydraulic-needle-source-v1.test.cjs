'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../engine/systems/hydraulic-test-lab-core-v1.js'),cal=require('../engine/instruments/hydraulic-gauge-calibration-v2.js');
const source=require('../panel-mosaic-lab/cockpit/hydraulic-needle-source-v1.js');
const all={'hyd-eng-1':'ON','hyd-eng-2':'ON','hyd-elec-1':'ON','hyd-elec-2':'ON'};
const physical={switches:all,edp:{A:0,B:0},fire:{A:false,B:false},pumps:{'hyd-elec-1':false,'hyd-elec-2':false}};
function settle(p,x,secs=30){let y;for(let i=0;i<secs*4;i++)y=p.step(x,.25);return y;}
test('system channels do not equate no data, no power, and positive pressure; wrong bank cannot charge accumulator',()=>{
 const p=source.create(core);
 assert.deepEqual(p.step({},.25),{A:null,B:null,BRAKE:null});
 assert.deepEqual(settle(p,physical),{A:0,B:0,BRAKE:null});
 let x=settle(p,{...physical,pumps:{'hyd-elec-1':false,'hyd-elec-2':true}});
 assert(x.A>2950);assert.equal(x.B,0);assert.equal(x.BRAKE,null);
 x=settle(p,{...physical,pumps:{'hyd-elec-1':true,'hyd-elec-2':false}});
 assert.equal(x.A,0);assert(x.B>2950&&x.BRAKE>2950);
 x=settle(p,physical);
 assert.equal(x.B,0);assert(x.BRAKE>2400);
 assert(p.applyBrake(1)<x.BRAKE);
});
test('pump switch, operating feedback, fault and independently calibrated detents are respected',()=>{
 const p=source.create(core);
 let x=settle(p,{...physical,switches:{...all,'hyd-eng-1':'OFF'},edp:{A:3000,B:3000}});
 assert.equal(x.A,0);assert(x.B>2950);
 assert.equal(cal.angle('A',3000),319);assert.equal(cal.angle('B',3000),318);assert.equal(cal.angle('BRAKE',3000),358);
 x=settle(p,{...physical,edp:{A:3000,B:3000},labFaults:['B_PRESS_SENSOR_OPEN','BRAKE_INDICATOR_FAIL']});
 assert(x.A>2950);assert.equal(x.B,null);assert.equal(x.BRAKE,null);
});
test('mounted bridge publishes only changed A/B/accumulator states, including brake use',()=>{
 const events=[],ids=new Map(),lab={open:false};
 let now=0,electricB=true;
 const win={
  CustomEvent:class{constructor(type,options){Object.assign(this,{type,...options});}},
  performance:{now:()=>now},document:{getElementById:id=>ids.get(id)},
  setInterval(){},addEventListener(){},dispatchEvent:event=>events.push(event),
  B737ClassicHydraulicLabCoreV1:core,
  B737UnifiedFireLights:{getState:()=>({handles:{ENG1:{pulled:false},ENG2:{pulled:false}}})},
  B737ISNCockpitV1:{getState:()=>({state:{pumps:{'hyd.electricPumpA':{operating:false},'hyd.electricPumpB':{operating:electricB}}}}),
    getECUState:()=>({engines:{engine1:{hydraulic:{engineDrivenPressurePsi:0}},engine2:{hydraulic:{engineDrivenPressurePsi:0}}}})}
 };
 ids.set('overheadFrame',{contentWindow:{B737OverheadToggles:{getState:()=>all}}});
 ids.set('hydraulicLiveLabV1',lab);
 const api=source.mount(win);
 const tick=()=>{now+=250;api.update();};
 for(let i=0;i<120;i++)tick();
 assert(api.get().BRAKE>2950);
 electricB=false;
 for(let i=0;i<180;i++)tick();
 const before=api.get(),count=events.length;
 api.update();api.update();
 assert.equal(events.length,count);
 assert(api.applyBrake(1)<before.BRAKE);
 assert.equal(events.length,count+1);
 assert.equal(events.at(-1).type,'b737:hydraulic-needle-projection');
 assert.deepEqual(events.at(-1).detail,api.get());
});
