'use strict';
const assert=require('node:assert/strict');
const Model=require('../../engine/efis/classic-speed-tape-engine-v1.js');
const Tape=require('./eadi-speed-tape-v1.js');
const ys=new Map();
const canvas=new Proxy({},{get:(t,k)=>{
 if(k==='fillText')return (string,x,y)=>{const v=String(string);if(/^(240|260|280|300|320|340)$/.test(v)&&x<210)ys.set(v,y);};
 if(k==='measureText')return () =>({width:30});
 if(k==='createLinearGradient')return()=>({addColorStop(){}});
 if(k==='canvas')return{width:900,height:720};
 return (...args)=>{};
},set:(t,k,v)=>{t[k]=v;return true;}});
function paint(ias,time){
 let s=Model.initialState('CAPT');
 s=Model.transition(s,{type:'ADC',valid:true,casKt:ias,timeMs:time,pressureAltitudeFt:2000});
 ys.clear();Tape.draw(canvas,Model.view(s));
 return Object.fromEntries(ys);
}
const at280=paint(280,1000);
const at300=paint(300,2000);
assert.ok(at280[300]<at280[280], 'High IAS number must be ABOVE low IAS, not below');
assert.ok(at300[320]<at300[280], '320 kt must be above 280 kt on speed tape');
assert.ok(at300[300]>at280[300],
 'As actual IAS increases, existing 300-kt tick scrolls DOWN toward the current-speed index');
assert.equal(Tape.TAPE.pxPerKt,5.2);
// The magnified CAS window must display exactly one current integer.
// The white scale still scrolls continuously, as checked above.
function magnified(ias,reference,seat='CAPT'){
 const calls=[];
 const ctx=new Proxy({},{
  get:(obj,k)=>k==='fillText'?(value,x,y)=>calls.push({value:String(value),x,y,size:Number(obj.font?.match(/(\d+)px/)?.[1])}):()=>{},
  set:(obj,k,v)=>{obj[k]=v;return true;}
 });
 let s=Model.initialState(seat);
 s=Model.transition(s,{type:'ADC',valid:true,casKt:ias,timeMs:1000,pressureAltitudeFt:2000});
 const glyph={canvas:(_ctx,value,x,y,size)=>calls.push({value:String(value),x,y,size})};
 Tape.draw(ctx,Model.view(s),reference?{reference:true,glyph}:{});
 const digits=calls.filter(c=>c.size===37);
 assert.ok(digits.every(c=>c.y===Tape.TAPE.centerY),'no adjacent or vertically drifting numerals');
 return digits.sort((a,b)=>a.x-b.x).map(c=>c.value).join('');
}
for(const seat of ['CAPT','FO'])for(const reference of [true,false]){
 for(const [ias,expected] of [
  [193,'193'],[193.8,'193'],[198.99,'198'],[199,'199'],[199.999,'199'],
  [200,'200'],[200.8,'200'],[199.99,'199'],[199,'199'],
  [209.99,'209'],[210,'210'],[209.99,'209'],[99.99,'099'],[100,'100'],[99.99,'099']
 ])assert.equal(magnified(ias,reference,seat),expected,`${seat} ${reference?'reference':'standard'} at ${ias}`);
}
console.log('PASS magnified IAS: exactly one integer, correct tens/hundreds carry in both directions and both seats');
 
console.log('PASS EADI IAS scale: high speeds above lower speeds and correct downward tape scroll on acceleration');


 // At 0 kt the network refreshes an unchanged ADC fingerprint without a
 // second data-change event. The EADI must respect the fresh heartbeat.
 const timers=new Map();
 let sequence=0;
 let latest=null;
 const host={
  B737ClassicSpeedTapeEngineV1:Model,
  B737UnifiedEADIStage1:{registerLayer(){return()=>{}},requestPaint(){}},
  B737UnifiedAvionicsNetworkV1:{getSignal(topic){return topic==='airdata.adc1'?latest:null}},
  addEventListener(){},setTimeout(fn){const id=++sequence;timers.set(id,fn);return id;},
  clearTimeout(id){timers.delete(id);}
 };
 globalThis.B737ClassicSpeedTapeEngineV1=Model;
 assert.equal(Tape.bind(host),true);
 latest={quality:'VALID',origin:'SIMULATOR_TELEMETRY',
  value:{casKt:0,mach:0,pressureAltitudeFt:3260},
  receivedAtMs:Date.now()-1000};
 assert.equal(Tape.observeAdc('CAPT',latest),true);
 assert.equal(Tape.getView('CAPT').casKt,0);
 assert.equal(Tape.getView('CAPT').lowSpeedDefault,true);
 assert.equal(Tape.getView('CAPT').tapeCenterKt,45);
 const first=timers.get(sequence);
 latest={...latest,receivedAtMs:Date.now()};
 first();
 assert.equal(Tape.getView('CAPT').casKt,0,'unchanged 0 kt heartbeat must not expire');
 assert.equal(Tape.getView('CAPT').lowSpeedDefault,true,'low-speed 45-kt display persists');
 assert.equal(Tape.getView('CAPT').quality,'VALID','fresh heartbeat retains valid ADC source');
 assert.ok(timers.has(sequence),'refresh schedules next single expiry check');
