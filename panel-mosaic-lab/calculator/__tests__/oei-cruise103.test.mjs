import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const fixture=new URL('../oei-cruise103.json.gz',import.meta.url);
const upstream=process.env.QRH_CALC_DIR??new URL('../',import.meta.url).pathname;
const {createPerformance}=await import(upstream+'/performance.mjs');
const read=f=>JSON.parse(gunzipSync(readFileSync(f)));
const db=read(fixture),base=read(upstream+'/performance.json.gz');
const engine=createPerformance({...base,tables:{...base.tables,...db.tables}});
test('manually reread tables have unique printed cells, matching variant provenance, and can be evaluated',()=>{
 let compared=0,withheld=0;
 for(const [key,t] of Object.entries(db.tables)){
  assert.equal(base.tables[key],undefined);
  assert.match(t.variant,/^737-(300|500)W?@/);
  const seen=new Set();
  for(const [mass_kg,alt_ft,...rest] of t.records){
   const id=mass_kg+'/'+alt_ft;
   assert.ok(!seen.has(id));seen.add(id);
   const p=rest.at(-2),quality=rest.at(-1),values=rest.slice(0,-2);
   if(quality.includes('review_required')){
    assert.throws(()=>engine.lookup(t.variant,t.name,{mass_kg,alt_ft}),/WITHHELD/);withheld++;
   }else{
    const r=engine.lookup(t.variant,t.name,{mass_kg,alt_ft},{trace:true});
    assert.equal(r.interpolated,false);
    assert.deepEqual(Object.values(r.values),values);
    assert.deepEqual(r.pages,[p]);assert.equal(r.lookup_trace.node.kind,'cell');
    compared++;
   }
  }
 }
 assert.equal(compared,826);assert.equal(withheld,2);
});
test('strategic literal reference points use the right variant and avoid extrapolation',()=>{
 assert.deepEqual(engine.lookup('737-300W@22000','oei_lrc',{mass_kg:44000,alt_ft:26000}).values,{n1_pct:92.8,kias:250,ff_kg_h_eng:1890,mach:.617});
 assert.deepEqual(engine.lookup('737-300@22000','oei_holding_flaps_up',{mass_kg:46000,alt_ft:25000}).values,{n1_pct:90.8,kias:213,ff_kg_h_eng:1860});
 assert.deepEqual(engine.lookup('737-300W@20000','gear_hold',{mass_kg:62000,alt_ft:25000}).values,{n1_pct:91.5,kias:220,ff_kg_h_eng:1910});
 assert.deepEqual(engine.lookup('737-300W@22000','gear_cruise',{mass_kg:64000,alt_ft:23000}).values,{n1_pct:90.7,kias:230,ff_kg_h_eng:1893,mach:.536});
 assert.throws(()=>engine.lookup('737-300W@20000','oei_holding_flaps_up',{mass_kg:62000,alt_ft:20000}),/OUT_OF_RANGE/);
 assert.throws(()=>engine.lookup('737-300W@20000','gear_cruise',{mass_kg:63000,alt_ft:15000}),/EXACT_AXIS_ONLY/);
 assert.throws(()=>engine.lookup('737-400@22000','gear_cruise',{mass_kg:64000,alt_ft:23000}),/NO_TABLE/);
});
