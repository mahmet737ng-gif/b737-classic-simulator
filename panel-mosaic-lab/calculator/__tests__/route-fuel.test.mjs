import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {routeFuel} from '../route-fuel.mjs';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
const base=read('performance'),route=read('route103'),core=createPerformance({...base,tables:{...base.tables,...route.tables}});
test('seven variants have printed fuel/time, wind and adjustment tables for both routes',()=>{
 const variants=new Set(read('landing090').rows.map(r=>r.variant));
 assert.equal(variants.size,7);
 for(const variant of variants)for(const mode of ['diversion','gear']){
  const r=routeFuel(core,variant,mode,{ground_nm:1000,headwind_kt:0,alt_ft:14000,mass_kg:45000});
  assert.equal(r.air_nm,1000);assert.ok(r.time_min>0&&r.fuel_kg>0,variant);
  assert.equal(r.proof_tables.length,3);
  assert.throws(()=>routeFuel(core,variant,mode,{ground_nm:100,headwind_kt:0,alt_ft:14000,mass_kg:45000}),/OUT_OF_RANGE/);
 }
});
test('read exact scan values and preserve differences between winglet editions',()=>{
 const a=core.lookup('737-300W@20000','diversion_reference',{air_nm:1200,alt_ft:10000});
 const b=core.lookup('737-300W@22000','diversion_reference',{air_nm:1200,alt_ft:10000});
 assert.deepEqual([a.values.fuel_kg,b.values.fuel_kg],[8100,8200]);
 assert.deepEqual(core.lookup('737-300@22000','gear_descent',{alt_ft:10000}).values,{distance_nm:26,time_min:8});
 assert.deepEqual(core.lookup('737-300W@22000','gear_descent',{alt_ft:33000}).values,{distance_nm:69,time_min:16});
 assert.throws(()=>core.lookup('737-300@22000','diversion_reference',{air_nm:1800,alt_ft:10000}),/OUT_OF_RANGE/);
});
test('missing adjustment returns clearly separated reference fuel and time, never an adjusted number',()=>{
 const r=routeFuel(core,'737-300W@20000','gear',{ground_nm:1800,headwind_kt:0,alt_ft:10000,mass_kg:50000});
 assert.equal(r.reference_fuel_kg,20100);assert.equal(r.time_min,426);assert.equal(r.fuel_kg,undefined);
 assert.equal(r.status,'WEIGHT_ADJUSTMENT_OUTSIDE_PRINTED_TABLE');
});
