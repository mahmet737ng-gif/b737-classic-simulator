import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {qrhTitle,sections,landingPlate,landingGroups} from '../qrh-titles.mjs';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
test('printed QRH section order and actual 737-500/18.5K labels',()=>{
 assert.deepEqual(sections,['General','Advisory Information','Engine Inoperative','PMC Off','Gear Down']);
 assert.equal(qrhTitle('brake').title,'Recommended Brake Cooling Schedule');
 assert.equal(qrhTitle('raw:brake_reference').detail,'Reference Brake Energy Per Brake (Millions of Foot Pounds)');
 assert.match(qrhTitle('raw:brake_none_rto').detail,/No Reverse Thrust \/ RTO MAX MAN$/);
 assert.match(qrhTitle('raw:brake_two_ab3').detail,/Two Engine Detent Reverse Thrust \/ AUTOBRAKE 3$/);
 assert.equal(qrhTitle('raw:diversion_reference','737-500@18500').title,
  'Long Range Cruise Diversion Fuel and Time / Reference Fuel and Time Required at Check Point');
 assert.equal(qrhTitle('raw:gear_adjust','737-500@18500').title,'220 KIAS Enroute Fuel and Time / Fuel Required Adjustments (1000 KG)');
 assert.equal(qrhTitle('raw:diversion_adjust','737-300@20000').detail,'Fuel Required Adjustment (1000 KG)');
 assert.equal(qrhTitle('raw:gear_descent').title,'Descent at 220 KIAS');
 assert.match(qrhTitle('raw:bleed_CLB_packs_off').title,/%N1 Adjustments for Engine Bleeds/);
 assert.equal(qrhTitle('n1:GA').title,'Go-around %N1');
});
test('all supported lookup IDs keep their source headings; no machine-name fallback',()=>{
 const source=readFileSync(new URL('../calculator.mjs',import.meta.url),'utf8');
 const allowed=new RegExp(source.match(/const rawAllowed=\/(.+)\/;/)[1]);
 let count=0;
 for(const f of ['performance','batch10','drift089','pmc089','n1_review090','route103','oei-cruise103','uas300-103']){
  for(const t of Object.values(read(f).tables??{})){
   if(!allowed.test(t.name))continue;
   const o=qrhTitle('raw:'+t.name,t.variant);
   assert.ok(o?.title,`${t.variant}/${t.name} has no QRH title`);
   assert.ok(!o.title.includes('_'));
   count++;
  }
 }
 assert.ok(count>160);
 for(const id of landingGroups)assert.ok(qrhTitle('landing:'+id)?.title);
 assert.equal(qrhTitle('raw:not-a-source-table'),null);
});
test('landing lookup preserves available flaps and published headings instead of database keys',()=>{
 const row=read('landing090').rows[0];
 assert.equal(landingPlate(row,'normal'),'Normal Configuration Landing Distance / Flaps 15 · Dry · MAX MANUAL · PDF 374');
 assert.match(landingPlate({condition:'te_asym_30_to_40',pdf_page:434},'te_asym'),/TRAILING EDGE FLAP ASYMMETRY \(30 ≤ Flaps <40\)/);
 assert.match(landingPlate({condition:'te_asym_30',pdf_page:666},'te_asym'),/TRAILING EDGE FLAP ASYMMETRY \(Flap Lever 30\)/);
 assert.match(landingPlate({condition:'te_disagree_15_to_30',pdf_page:434},'te_disagree'),/TRAILING EDGE FLAP DISAGREE \(15 ≤ Flaps <30\)/);
});
