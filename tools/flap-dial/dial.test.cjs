'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {controller,wedges,canTap}=require('../../panel-mosaic-lab/cockpit/flap-dial-select-v1.js');
const {gatedTarget,DETENTS}=require('../../panel-mosaic-lab/cockpit/flap-lever-model.js');
const {stops}=require('../../panel-mosaic-lab/cockpit/flap-needles-model.js');
function rig(position){
 const cmds=[],defer=[],timers=new Map();
 let ctl,now=0;
 const model={position,positions:DETENTS,ready:()=>true,request(value){c.onCommand();cmds.push(value);return ctl!==false;}};
 const c=controller({lever:()=>model,gatedTarget,defer:fn=>defer.push(fn),timer:fn=>{timers.set(++now,fn);return now;},clear:id=>timers.delete(id)});
 const settle=(detent,requested=detent,crewReplay=false)=>{
  model.position=detent;c.onSettled({detent,requested,crewReplay});
  defer.splice(0).forEach(fn=>fn());
 };
 return {c,model,cmds,timers,settle,blocked:()=>{ctl=false;}};
}
test('all calibrated numbers get one sector and no hot zone over the hub',()=>{
 const w=wedges(stops);assert.deepEqual(w.map(x=>x.value),DETENTS);
 for(const [i,d] of w.entries()){
  assert.ok(d.a<d.angle&&d.angle<d.b);assert.ok(d.path.includes('A 91 91'));
  if(i)assert.equal(w[i-1].b,d.a);
 }
});
test('single choice sends normal separated lever requests through gates in either direction',()=>{
 const r=rig(0);assert(r.c.select(40));assert(!r.c.select(5));assert.deepEqual(r.cmds,[1]);
 r.settle(1);r.settle(15);r.settle(40);assert.deepEqual(r.cmds,[1,15,40]);assert.equal(r.c.getState().target,null);
 assert(r.c.select(0));r.settle(15);r.settle(1);r.settle(0);
 assert.deepEqual(r.cmds,[1,15,40,15,1,0]);
 assert(!r.c.select(0));assert(!r.c.select(4));
});
test('independent lever request, replay, rejection or unexpected detent stops the shortcut',()=>{
 const r=rig(0);r.c.select(30);r.c.onCommand();r.settle(1);assert.deepEqual(r.cmds,[1]);
 const x=rig(0);x.c.select(30);x.settle(1,1,true);assert.deepEqual(x.cmds,[1]);
 const y=rig(0);y.c.select(30);y.settle(0,1);assert.deepEqual(y.cmds,[1]);
 const z=rig(0);z.blocked();assert.equal(z.c.select(30),false);assert.equal(z.timers.size,0);
});
test('drag and changed touch contacts cannot become detent taps',()=>{
 const button={};const p={button,x:20,y:20,cancelled:false};
 assert(canTap(p,button,24,24));assert(!canTap(p,button,40,20));assert(!canTap({...p,cancelled:true},button,20,20));assert(!canTap(p,{},20,20));
});
