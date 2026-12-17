import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {brakeInputs,driftRange,rawWithPartial} from '../qrh-completion.mjs';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
const base=read('performance'),drift=read('drift089'),cruise=read('oei-cruise103');
const tables={...base.tables,...drift.tables,...cruise.tables};
const core=createPerformance({...base,tables});
test('QRH brake-on speed correction uses the stated 0.5 and 1.5 factors',()=>{
 const x={speed_source:'indicated',brake_speed_kt:85,alt_ft:4000,oat_c:15,mass_kg:55000};
 assert.equal(brakeInputs({...x,headwind_kt:5}).tableInput.corrected_kias,82.5);
 assert.equal(brakeInputs({...x,headwind_kt:-5}).tableInput.corrected_kias,92.5);
 const res=brakeInputs({...x,speed_source:'ground',brake_speed_kt:80,headwind_kt:40});
 assert.deepEqual(res.tableInput,{mass_kg:55000,corrected_kias:80,alt_ft:0,oat_c:15});
 assert.throws(()=>brakeInputs({...x,brake_speed_kt:0,headwind_kt:-5}),/INVALID/);
});
test('driftdown range replays ground-to-air and printed fuel and time across seven variants',()=>{
 const variants=new Set(read('landing090').rows.map(t=>t.variant));
 assert.equal(variants.size,7);
 for(const variant of variants){
  const a=driftRange(core,variant,{distance_source:'ground',start_kg:55000,ground_nm:400,headwind_kt:0});
  const b=driftRange(core,variant,{distance_source:'air',start_kg:55000,air_nm:400});
  assert.equal(a.air_nm,400);assert.equal(a.fuel_kg,b.fuel_kg);assert.equal(a.time_min,b.time_min);
  assert.equal(a.proof_tables.length,3);assert.equal(b.proof_tables.length,2);
  assert.throws(()=>driftRange(core,variant,{distance_source:'air',start_kg:55000,air_nm:1800}),/OUT_OF_RANGE/);
 }
});
test('preserve printed siblings without deriving the blank or damaged field',()=>{
 const h=tables['737-300@20000/oei_holding_flaps_up'];
 const c=tables['737-300@22000/gear_cruise'];
 assert.deepEqual(rawWithPartial(core,h,{mass_kg:60000,alt_ft:15000}).values,{n1_pct:88.8,kias:241,ff_kg_h_eng:2420});
 assert.deepEqual(rawWithPartial(core,h,{mass_kg:60000,alt_ft:15000}).quality,['owner_confirmed_source_correction_109']);
 assert.deepEqual(rawWithPartial(core,c,{mass_kg:52000,alt_ft:27000}).values,{kias:220,ff_kg_h_eng:1651,mach:.557});
 assert.throws(()=>rawWithPartial(core,c,{mass_kg:52000,alt_ft:26500}),/WITHHELD/);
 const m=tables['737-300@22000/n1_MCT_INITIAL'];
 assert.throws(()=>rawWithPartial(core,m,{alt_ft:33000,tat_c:15}),/WITHHELD/);
});
import {extendCooling,readCoolingBTI,sourceHash} from '../brake-cooling.mjs';
test('BTI times remain printed-only; only 300/20K applies a simulator tie-break at 6.3',()=>{
 const {tables,zones}=extendCooling(read('batch10'),sourceHash);
 for(const variant of new Set(read('landing090').rows.map(t=>t.variant))){
  const exact=readCoolingBTI(tables,zones,variant,3.2);
  assert.equal(exact.status,'PRINTED_CELL'); assert.equal(exact.ground_min,32);
  assert.equal(exact.inflight_gear_down_min,3);
  assert.equal(readCoolingBTI(tables,zones,variant,4.0).ground_min,undefined);
  const boundary=readCoolingBTI(tables,zones,variant,6.3),is20K=variant==='737-300@20000';
  assert.equal(boundary.status,is20K?'CAUTION':'AMBIGUOUS_PRINTED_BTI_BOUNDARY');
  assert.equal(boundary.decision_basis,is20K?'SIMULATOR_CAUTION_AT_BTI_BOUNDARY':undefined);
  assert.equal(boundary.inflight_gear_down_min,undefined);
  assert.equal(boundary.ground_min,undefined);
  assert.equal(readCoolingBTI(tables,zones,variant,6.2).status,'CAUTION');
  assert.equal(readCoolingBTI(tables,zones,variant,6.4).status,'FUSE_PLUG_MELT_ZONE');
  assert.equal(readCoolingBTI(tables,zones,variant,2.1).status,'NO_SPECIAL_PROCEDURE_TABLE');
 }
});
import {oeiLrcCapability,oeiLrcControl} from '../lrc-conditions.mjs';
test('apply variant-specific anti-ice penalties and the printed 90 kg/h APU allowance',()=>{
 const variants=new Set(read('landing090').rows.map(t=>t.variant));
 for(const variant of variants){
  const r=oeiLrcCapability(core,variant,{mass_kg:44000,isa_delta_c:0,anti_ice:'engine_wing'});
  assert.equal(r.values.capability_ft,r.values.base_capability_ft-r.values.anti_ice_penalty_ft);
  assert.ok(r.values.anti_ice_penalty_ft>0);
  const x={mass_kg:44000,alt_ft:18000};
  const a=oeiLrcControl(core,variant,{...x,apu_allowance:true});
  const b=oeiLrcControl(core,variant,{...x,apu_allowance:false});
  assert.equal(a.values.cruise_fuel_flow_kg_h-b.values.cruise_fuel_flow_kg_h,90);
 }
 assert.throws(()=>oeiLrcCapability(core,'737-300@20000',{mass_kg:64000,isa_delta_c:20,anti_ice:'off'}),/OUT_OF_RANGE/);
});
