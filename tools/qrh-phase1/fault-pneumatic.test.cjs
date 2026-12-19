'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const P=require('../../gateway/runtime/fast-unified/engine/systems/pneumatics-v6.js'),A=require('./fault-pneumatic.js');
function fixture(family='B737-300-500',{fakeLamp=false,isolated=true}={}){
 let s=P.replay([{type:'CONTROL',key:'aircraftFamily',value:family},{type:'CONTROL',key:'isolation',value:isolated?'AUTO':'OPEN'},{type:'SENSOR',key:'onGround',value:false},{type:'SENSOR',key:'flapsUp',value:true}]);let writes=0,spoof=false;
 const real=()=>P.derive(s);
 return {real,writes:()=>writes,w:{B737ISNCockpitV1:{getPneumaticState:()=>spoof?{...s,inputs:{...s.inputs,bleed1Overlimit:true}}:s,getPneumaticOutput:()=>spoof?{...real(),lamps:{...real().lamps,bleedTrip1:true}}:real(),getPressurizationAir:()=>real().toPressurization,sendPneumatic:a=>{writes++;if(fakeLamp)spoof=true;else s=P.apply(s,a);return real();}}}};
}
for(const [id,family,expected] of [
 ['bleed-trip-off','B737-300-500',[false,'OFF','HIGH','TEMP_SELECTOR',false]],
 ['pack-trip-off-300-500','B737-300-500',[true,'OFF','HIGH','FULL_COLD',false]],
 ['pack-737-400','B737-400',[true,'OFF','HIGH','FULL_COLD',false]],
 ['duct-overheat','B737-300-500',[true,'NORMAL','NORMAL','FULL_COLD',false]],
 ['zone-temp-737-400','B737-400',[true,'NORMAL','NORMAL','TEMP_SELECTOR',true]]]){
 test(id+' uses real pneumatic owner and checks downstream paths',()=>{
  const f=fixture(family),c=A.capability(f.w,'qrh06-'+id);assert.equal(c.get(),false);c.set();assert.equal(c.get(),true);assert.equal(f.writes(),1);
  const o=f.real();assert.deepEqual([o.bleed.engine1ValveOpen,o.pack.L.flow,o.pack.R.flow,o.pack.L.mixValveCommand,o.zoneTemp400.FWD.trimValveClosed],expected);
  assert.equal(o.toPressurization.packConditionedAirAvailable,true);
 });
}
test('no alarm-only success, no injection into a disproven baseline, no fabricated leak',()=>{
 const f=fixture('B737-300-500',{fakeLamp:true}),id='qrh06-bleed-trip-off',c=A.capability(f.w,id);assert.equal(c.get(),false);c.set();assert.equal(c.get(),undefined);
 const g=fixture('B737-300-500',{isolated:false}),alt=A.capability(g.w,id);assert.equal(alt.get(),undefined);assert.equal(alt.set().accepted,false);assert.equal(g.writes(),0);
 assert.equal(A.capability(g.w,'qrh06-wing-body-overheat-300-500').kind,'INSTRUCTOR_ONLY');
});
