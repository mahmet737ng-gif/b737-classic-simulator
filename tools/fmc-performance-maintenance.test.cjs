'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../engine/fmc/trajectory-performance-v2.js');
const key='737-300/22000', config={model:'737-300',rating:22000,weightKg:54000,engines:2};
test('maintenance factors are retained for only the matching model/engine and do not change source data',()=>{
 const old=api.make(config),lrc=old.lrc(27000,54000);
 api.maintenance.set(key,{dragPct:4,flowPct:5});
 try{
  const fresh=api.make(config),other=api.make({...config,rating:20000});
  assert.equal(fresh.climbAirNm(27000),old.climbAirNm(27000)*1.04);
  const fuel=p=>p.fuelFlow('CRUISE',27000,lrc.iasKt,lrc.mach,54000);
  assert.equal(fuel(fresh).kgHr,fuel(old).kgHr*1.05);
  assert.match(fuel(fresh).source,/TRAINER_MAINTENANCE_FLOW/);
  assert.deepEqual(fresh.lrc(27000,54000),lrc);
  assert.deepEqual(other.provenance.maintenanceFactors,{dragPct:0,flowPct:0});
  assert.deepEqual(api.make({...config,engines:1}).provenance.maintenanceFactors,{dragPct:0,flowPct:0});
 }finally{api.maintenance.set(key,{dragPct:0,flowPct:0});}
});
test('storage validates bounds, persists both zero and nonzero input, and is revision-aware',()=>{
 let data=null;
 const storage={getItem:()=>data,setItem:(_,v)=>{data=v;}};
 const settings=api.createMaintenance(storage);
 settings.set(key,{dragPct:1,flowPct:-2});
 assert.equal(settings.revision(),1);
 assert.deepEqual(api.createMaintenance(storage).get(key),{dragPct:1,flowPct:-2});
 assert.throws(()=>settings.set(key,{dragPct:11,flowPct:0}));
 assert.throws(()=>settings.set(key,{dragPct:null,flowPct:0}));
 assert.equal(settings.revision(),1);
 settings.set(key,{dragPct:0,flowPct:0});
 assert.deepEqual(api.createMaintenance(storage).get(key),{dragPct:0,flowPct:0});
});
test('FMC route cache keys include maintenance changes',()=>{
 const src=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../engine/afds/fmc-training-guidance-v1.js'),'utf8');
 assert.match(src,/conditions\.variation,frame\.airborne,globalThis\.B737TrajectoryPerformanceV2\?\.maintenance\?\.revision/);
});
