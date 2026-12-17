import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {createPerformance094} from '../pi_v094.mjs';
import {createYellowAudit} from '../pi_yellow_audit.mjs';
import {pmcSpeed} from '../pmc_review088.mjs';
const root=new URL('../',import.meta.url);
const read=name=>JSON.parse(gunzipSync(readFileSync(new URL(name+'.json.gz',root))));
const excluded=p=>Number.isInteger(p)&&p>=466&&p<=537;
test('calculator payload has no 737-400 tables, landing rows, cooling data or chart anchors',()=>{
 for(const file of readdirSync(root).filter(x=>x.endsWith('.json.gz'))){
  const d=read(file.slice(0,-8));
  assert.doesNotMatch(JSON.stringify(d),/737-400@/,file);
  for(const t of Object.values(d.tables??{}))if(t.source==='QRH')assert.ok(t.records.every(r=>!excluded(r.at(-2))),file);
  if(/anchors|map/.test(file))assert.ok(Object.keys(d).every(p=>!excluded(Number(p))),file);
 }
 const landing=read('landing090');
 assert.equal(new Set(landing.rows.map(r=>r.variant)).size,7);
 assert.ok([...landing.rows,...landing.blocked].every(r=>!excluded(r.pdf_page)));
});
test('calculator rejects retired variant but computes preserved 500 landing without the retired drift table',()=>{
 const base=read('performance'),retired='737-400@22000';
 const core=createPerformance(base);
 assert.throws(()=>core.lookup(retired,'n1_CLB',{alt_ft:0,tat_c:0}),/NO_TABLE/);
 assert.equal(core.trim400,undefined);
 assert.throws(()=>createYellowAudit(base).taxiResidual(retired,{}),/VARIANT/);
 assert.throws(()=>pmcSpeed(retired,{flaps:5,alt_ft:0,oat_c:15}),/VARIANT/);
 const api=createPerformance094(base,read('landing090'),read('n1_review090'),read('drift089'),{trainingOnly:true,trace:true});
 assert.throws(()=>api.landing(retired+'/496/Dry/normal_f15/max_manual',{}),/SOURCE_REREAD_REQUIRED/);
 const r=api.landing('737-500@18500/374/Dry/normal_f15/max_manual',{mass_kg:50000,alt_ft:4000,headwind_kt:5,downhill_pct:1,above_chart_speed_kt:5,isa_delta_c:15,reversers:2,manual_speedbrakes:false});
 assert.equal(r.distance_ft,3385);
 assert.equal(api.driftTime('737-300@20000',{air_nm:1400}).time_min>0,true);
});
