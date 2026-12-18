import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {chartSpecs,landingChart} from '../chart-map.mjs';
import {createLanding090} from '../landing090.mjs';

const load=name=>JSON.parse(gunzipSync(readFileSync(new URL('../'+name+'.json.gz',import.meta.url))));
const packages=['performance','drift089','n1_review090','batch10','pmc089','route103','oei-cruise103','uas300-103'];
const tables=Object.assign({},...packages.map(n=>load(n).tables));
const anchors=load('lookup-anchors');
const seven=new Set(['737-300@20000','737-300@22000','737-300W@20000','737-300W@22000','737-500@18500','737-500@20000','737-500W@18500']);
const active=/^(vref_f|drift_(air_nm|fuel_only|time_only)$|pmc_off_n1_|brake_reference$|brake_(none|two|cooling)_|oei_lrc|gear_cruise|gear_hold|gear_descent|gear_reference|gear_adjust|gear_air_nm$|diversion_air_nm$|diversion_reference|diversion_adjust|oei_holding_flaps_up$|uas_|n1_|bleed_|oei_driftdown|gear_capability)/;
test('every qualified numeric lookup source point in the active seven-aircraft QRH has verified marks',()=>{
 let checked=0;
 for(const t of Object.values(tables)){
  if(t.source!=='QRH'||!seven.has(t.variant)||!active.test(t.name))continue;
  for(const record of t.records){
   const page=record.at(-2),quality=record.at(-1),v=record.slice(0,-2);
   if(!Number.isInteger(page)||typeof quality!=='string'||/approx|trace_partial|estimate|review_required/.test(quality)||!v.every(Number.isFinite))continue;
   const coords=Object.fromEntries(t.axes.map((k,i)=>[k,v[i]])),values=v.slice(t.axes.length);
   const trace={name:t.name,axes:t.axes,fields:t.fields,node:{kind:'cell',page,quality,coords,values}};
   const specs=chartSpecs({variant:t.variant,pages:[page],proof_tables:[trace]},anchors);
   assert.ok(specs.some(s=>s.page===page&&s.marks?.length&&!s.missingCells),[t.variant,t.name,page,...v].join(' / '));
   checked++;
  }
 }
 assert.equal(checked,22860);
});
test('all landing rows have all required published operand marks including manual speedbrake notes',()=>{
 const source=load('landing090'),map=load('landing-map'),api=createLanding090(load('performance'),source,{allowProvisional:true});
 assert.equal(Object.keys(map).length,137);
 let checked=0,withNotes=0;
 for(const r of source.rows){
  const x={mass_kg:r.ref_mass_kg+r.weight_step_kg,alt_ft:1000,headwind_kt:10,downhill_pct:1,above_chart_speed_kt:10};
  if(r.chart_type==='detailed')Object.assign(x,{isa_delta_c:15,reversers:1});
  if(r.condition.startsWith('normal_f'))x.manual_speedbrakes=Boolean(r.braking==='max_manual'&&map[r.pdf_page]?.rows?.[r.id.split('/').slice(2).join('/')]?.cells?.speedbrakes);
  const result=api.calculate(r.id,x,{trace:true});
  const proof=landingChart(map,result,x);
  assert.ok(proof?.marks?.length,r.id);
  if(x.manual_speedbrakes){assert.ok(proof.terms.some(t=>t.id==='speedbrakes'));withNotes++;}
  checked++;
 }
 assert.equal(checked,1564);
 assert.equal(withNotes,84);
});
test('mixed corrected holding and verified neighboring cells all remain marked',()=>{
 const mk=(alt_ft,n1,kias,ff,q)=>({kind:'cell',page:629,coords:{mass_kg:60000,alt_ft},values:[n1,kias,ff],quality:q});
 const t=tables['737-300@20000/oei_holding_flaps_up'];
 const row=t.records.find(r=>r[0]===60000&&r[1]!==1500&&r[1]!==15000&&r.at(-1)!=='printed_cell_review_required'&&r.slice(0,-2).every(Number.isFinite));
 assert.ok(row);
 const lower=mk(1500,88.8,241,2420,'owner_confirmed_source_correction_109');
 const owner=t.records.find(r=>r.at(-1)==='owner_confirmed_source_correction_109');
 if(owner){lower.coords.alt_ft=owner[1];lower.values=owner.slice(2,-2);}
 const upper=mk(row[1],...row.slice(2,-2),row.at(-1));
 const spec=chartSpecs({proof_tables:[{name:t.name,axes:t.axes,fields:t.fields,node:{kind:'between',lower,upper}}]},anchors)[0];
 assert.equal(spec.marks.length,2);
});
