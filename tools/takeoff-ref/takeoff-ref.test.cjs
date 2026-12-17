'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const corePath='cdu-standalone-v6/engine/cdu-engine.js';
const pagePath='cdu-standalone-v6/data/page-definitions.js';
const takeoffPath='cdu-standalone-v6/engine/takeoff-ref-flaps-v1.js';
const stage='panel-mosaic-lab/cockpit/cdu-stage.html';
const sandbox={};sandbox.window=sandbox;vm.createContext(sandbox);
const run=(source)=>vm.runInContext(source,sandbox);
if(process.env.PINNED_CORE){
 const bytes=new Map([[corePath,fs.readFileSync(process.env.PINNED_CORE)],
  [stage,Buffer.from('<script src="data/page-definitions.js?v=PINNED"></script>')]]);
 require('./overlay.cjs').install({bytes,root});
 assert.match(String(bytes.get(stage)),/takeoff-ref-flaps-v1\.js/);
 run(String(bytes.get(corePath)));
}else run(read(corePath));
run(process.env.PINNED_DATA?fs.readFileSync(process.env.PINNED_DATA,'utf8'):read(pagePath));
run(read(takeoffPath));
const pages=sandbox.CDU_PAGES,core=sandbox.CDU_ENGINE;
const cdu=core.makeState('TAKEOFF');
assert.equal(core.inspect(cdu,pages,'L1').field,'FLAPS');
assert.equal(core.inspect(cdu,pages,'R6').field,'OAT');
assert.equal(core.inspect(cdu,pages,'R1').field,'V1');
assert.equal(cdu.active.FLAPS,'5');
const entry=(value,key)=>{cdu.scratch=value;core.press(cdu,pages,'CDU_CAPT_LSK_'+key);};
entry('10','L1');assert.equal(cdu.active.FLAPS,'5');assert.equal(cdu.message,'INVALID ENTRY');
entry('15','L1');assert.equal(cdu.active.FLAPS,'15');assert.equal(cdu.pending.FLAPS,undefined);
entry('128','R1');assert.equal(cdu.active.V1,'128');assert.equal(cdu.pending.V1,undefined);
entry('137','R2');assert.equal(cdu.active.VR,'137');

const sys=require('../../engine/efis/classic-speed-tape-engine-v1.js');
const tape=require('../../panel-mosaic-lab/cockpit/eadi-speed-tape-v1.js');
const session=require('../../panel-mosaic-lab/cockpit/cdu-session.js').create();
let foState=core.makeState('TAKEOFF');
const capt=session.attach('CAPT',{read:()=>cdu,write:()=>{},refresh(){}});
session.attach('FO',{read:()=>foState,write(v){foState={...foState,...v};},refresh(){}});
let paint=0;
const listeners={};
let fmcSignal=null;
tape.bind({document:{addEventListener(){}},
 B737ClassicSpeedTapeEngineV1:sys,B737UnifiedEADIStage1:{registerLayer:()=>()=>{},requestPaint(){paint++;}},
 B737UnifiedFmc:session,B737UnifiedAvionicsNetworkV1:{getSignal:topic=>topic==='fmc.computed'?fmcSignal:null},addEventListener(name,fn){listeners[name]=fn;}});
assert.equal(foState.active.V1,'128','selected CDU speeds are shared');
for(const seat of ['CAPT','FO'])assert.equal(tape.getView(seat).marks.v1Kt,128);
const paintTest=(seat,cas,value)=>{
 tape.observe(seat,{type:'ADC',valid:true,casKt:cas,timeMs:1,mach:null,pressureAltitudeFt:0});
 const text=[];
 const ctx=new Proxy({},{
  get(obj,k){if(k==='fillText')return (value,x,y)=>text.push([String(value),x,y,obj.fillStyle]);
   return typeof obj[k]!=='undefined'?obj[k]:()=>{};},
 });
 tape.draw(ctx,tape.getView(seat));
 const green=text.filter(row=>row[3]===tape.COLOR.green);
 assert.deepEqual(green.map(row=>row[0]),value);
 if(value.length===2){assert.equal(green[0][1],green[1][1]);assert(green[0][2]<green[1][2]);}
};
paintTest('CAPT',45,['V1','128']);
paintTest('FO',120,['1']);
cdu.pending.V1='134';capt.publish();
assert.equal(tape.getView('CAPT').marks.v1Kt,128,'pending speed never displays');
delete cdu.pending.V1;entry('1','L1');capt.publish();
assert.equal(cdu.active.FLAPS,'1');
assert.equal(cdu.message,'TAKEOFF SPEEDS DELETED');
assert.equal(foState.active.V1,undefined);
for(const seat of ['CAPT','FO'])assert.equal(tape.getView(seat).marks.v1Kt,null);
entry('124','R1');capt.publish();
assert.equal(tape.getView('FO').marks.v1Kt,124);
fmcSignal={quality:'VALID',value:{failed:true,operational:false}};
listeners['b737:avionics-data']({detail:{topic:'fmc.computed'}});
assert.equal(tape.getView('FO').marks.v1Kt,null,'failed FMC inhibits both V1 cues');
fmcSignal={quality:'VALID',value:{failed:false,operational:true}};
listeners['b737:avionics-data']({detail:{topic:'fmc.computed'}});
assert.equal(tape.getView('CAPT').marks.v1Kt,124);

tape.observe('FO',{type:'FAILURES',v1:true});assert.equal(tape.getView('FO').marks.v1Kt,null);
entry('DELETE','R1');capt.publish();
assert.equal(tape.getView('CAPT').marks.v1Kt,null);
assert(paint>0);
console.log('PASS TAKEOFF REF selected/cleared, shared V1, FCOM green on/off-scale marks');

tape.observe('FO',{type:'FAILURES',v1:false});
entry('138','R1');capt.publish();
let ms=2;
function cuesAt(seat,cas){
 tape.observe(seat,{type:'ADC',valid:true,casKt:cas,timeMs:ms++,pressureAltitudeFt:0});
 const green=[];
 const ctx=new Proxy({},{
  get(o,k){if(k==='fillText')return v=>{if(o.fillStyle===tape.COLOR.green)green.push(String(v));};return o[k]??(()=>{});}
 });
 tape.draw(ctx,tape.getView(seat));
 return green;
}
for(const seat of ['CAPT','FO']){
 assert.deepEqual(cuesAt(seat,137.9),['1']);
 assert.deepEqual(cuesAt(seat,138),['1'],'V1 remains exactly at the selected speed');
 assert.deepEqual(cuesAt(seat,138.01),[],'V1 disappears just after measured IAS passes it');
 assert.deepEqual(cuesAt(seat,215),[],'no numeric V1 after falling off the bottom of the scale');
 assert.deepEqual(cuesAt(seat,125),[],'V1 remains hidden if IAS falls later');
 tape.observe(seat,{type:'ADC',valid:false});
 assert.deepEqual(cuesAt(seat,130),[],'invalid samples do not rearm the cue');
 assert.equal(tape.getState(seat).committedTakeoffV1Kt,138,'display does not erase the CDU value');
}
listeners['b737:flight-scenario-state']({detail:{airborne:false,phase:'LANDING_ROLL'}});
for(const seat of ['CAPT','FO'])assert.deepEqual(cuesAt(seat,30),[],'landing roll does not rearm the takeoff cue');
listeners['b737:flight-scenario-state']({detail:{airborne:false,phase:'GROUND_READY'}});
for(const seat of ['CAPT','FO'])assert.deepEqual(cuesAt(seat,30),['V1','138'],'new ground-ready run rearms same selected V1');
assert.equal(cdu.active.V1,'138');
console.log('PASS both tapes remove V1 past crossing and rearm only for a new selection or ground-ready run');
