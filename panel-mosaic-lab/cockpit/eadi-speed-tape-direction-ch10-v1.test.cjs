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
assert.ok(at280[300]<at280[260], 'High IAS number must be ABOVE low IAS');
assert.ok(at300[320]<at300[280], '320 kt must be above 280 kt on speed tape');
assert.ok(at300[320]>at280[320], 'Scale scrolls downward as IAS increases');
assert.equal(Tape.TAPE.pxPerKt,5.2);
const y=Tape.TAPE.centerY;
function magnified(ias,reference,seat='CAPT'){
 const calls=[],rects=[],fills=[],stack=[];
 let current=[],clip=null;
 const ctx=new Proxy({},{
  get:(obj,k)=>{
   if(k==='save')return ()=>stack.push(clip);
   if(k==='restore')return ()=>{clip=stack.pop();};
   if(k==='beginPath')return ()=>{current=[];};
   if(k==='rect')return (...r)=>{current.push(r);};
   if(k==='clip')return ()=>{clip=current;rects.push(current);};
   if(k==='fill')return ()=>fills.push(obj.fillStyle);
   if(k==='fillText')return (value,x,y)=>calls.push({value:String(value),x,y,size:Number(obj.font?.match(/(\d+)px/)?.[1]),align:obj.textAlign,clip});
   return ()=>{};
  },set:(obj,k,v)=>{obj[k]=v;return true;}
 });
 let state=Model.initialState(seat);
 state=Model.transition(state,{type:'ADC',valid:true,casKt:ias,timeMs:1000,pressureAltitudeFt:2000});
 const glyph={canvas:(_ctx,value,x,y,size,color,align)=>calls.push({value:String(value),x,y,size,align,clip})};
 Tape.draw(ctx,Model.view(state),reference?{reference:true,glyph}:{});
 return {digits:calls.filter(c=>c.size===37),scale:calls.filter(c=>c.size===(reference?40:30)),rects,fills,calls};
}
for(const seat of ['CAPT','FO'])for(const reference of [true,false]){
 const digits=ias=>magnified(ias,reference,seat).digits;
 for(const [ias,expected] of [[174,'174'],[179,'179'],[180,'180'],[193,'193'],[199,'199'],[200,'200'],[209,'209'],[210,'210'],[100,'100'],[99,'099']]){
  const frame=magnified(ias,reference,seat);
  assert.equal(frame.digits.map(x=>x.value).join(''),expected);
  assert.equal(frame.digits.length,3,'no adjacent numerals at whole knots');
  assert.ok(frame.digits.every(d=>d.y===y&&d.align==='center'));
  assert.ok(frame.fills.includes(Tape.COLOR.black),'opaque mask');
  for(const d of frame.digits){
   assert.equal(d.clip.length,1);
   const [[x,top,w,h]]=d.clip;
   assert.equal(h,36);assert.equal(top,y-18);
   assert.ok(d.x-x>=w/2-.001&&x+w-d.x>=w/2-.001);
   // Both the reference stroke and the standard font fit the centered column.
   assert.ok(w>=24,'individual drum cannot crop a centered digit');
  }
  const half=reference?36:33.5;
  if(ias%20===0)assert.ok(frame.scale.some(d=>d.y===y),'center label remains submitted to the clip');
  for(const d of frame.scale){
   assert.equal(d.clip.length,2,'scale clips outside both exact sides of window');
   assert.equal(d.clip[0][1]+d.clip[0][3],y-half);
   assert.equal(d.clip[1][1],y+half);
  }
 }
 assert.deepEqual(digits(193.5).map(d=>[d.value,d.y-y]),[['1',0],['9',0],['3',17],['4',-17]]);
 assert.deepEqual(digits(179.5).map(d=>[d.value,d.y-y]),[['1',0],['7',17],['8',-17],['9',17],['0',-17]]);
 assert.deepEqual(digits(199.5).map(d=>[d.value,d.y-y]),[['1',17],['2',-17],['9',17],['0',-17],['9',17],['0',-17]]);
 for(const [before,after] of [[179.2,179.8],[199.2,199.8],[99.2,99.8]]){
  const first=digits(before),last=digits(after);
  for(let i=0;i<first.length;i++){
   assert.equal(first[i].value,last[i].value);
   assert.ok(last[i].y>=first[i].y,'acceleration scrolls down');
   assert.ok(first[i].y<=last[i].y,'deceleration reverses the same wheel');
  }
 }
 const low=magnified(0,reference,seat);
 assert.ok(low.calls.some(d=>d.value==='45'&&d.size===41));
 assert.equal(low.digits.length,0);
}
assert.deepEqual(Tape.drumFrames(193.8).slice(0,2).map(x=>x.phase),[0,0]);
assert.deepEqual(Tape.drumFrames(198.99).slice(0,2).map(x=>x.phase),[0,0]);
console.log('PASS magnified IAS: rolling, independent carry, opaque mask, clipping, both seats and styles');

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
