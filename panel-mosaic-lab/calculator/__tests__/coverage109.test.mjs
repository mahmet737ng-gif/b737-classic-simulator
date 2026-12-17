import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance094} from '../pi_v094.mjs';
import {createPerformance} from '../performance.mjs';
import {oeiLrcCapability} from '../lrc-conditions.mjs';
import {rawWithPartial} from '../qrh-completion.mjs';
import {chartSpecs} from '../chart-map.mjs';
import {sourceGap20} from '../source-gaps105.mjs';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
const v='737-300@20000',b=read('performance'),o=read('oei-cruise103'),core=createPerformance({...b,tables:{...b.tables,...o.tables}});
const api=createPerformance094(b,read('landing090'),read('n1_review090'),read('drift089'),{trainingOnly:true,trace:true});

test('20K actual Calculator handles literal 83.4 and retains published anti-ice corrections',()=>{
 const x={engines:1,packs:'AUTO',engine_ai:false,wing_ai:false,kias:240,alt_ft:18000,tat_c:-30};
 const a=api.n1(v,'MCT_OEI',x);
 assert.equal(a.base_n1_pct,83.4); assert.equal(a.n1_pct,83.4);
 assert.equal(a.interpolated,false);
 assert.equal(api.n1(v,'MCT_OEI',{...x,engine_ai:true}).n1_pct,82.4);
 assert.equal(chartSpecs(a)[0].marks[0].label,'83.4% N1 · printed value');
 assert.throws(()=>api.n1('737-300@22000','MCT_OEI',{...x,alt_ft:27000,tat_c:10}),/WITHHELD/);
});

test('blank LRC is an explicit categorical limit with original cell proof and no altitude',()=>{
 const x={mass_kg:64000,isa_delta_c:20,anti_ice:'off'};
 let e;
 try{oeiLrcCapability(core,v,x)}catch(error){e=error}
 for(const op of ['oeiCapability','raw:oei_lrc_capability']){
  const r=sourceGap20(v,op,x,e);
  assert.equal(r.status,'OUTSIDE_PUBLISHED_QRH_RANGE');
  assert.equal(r.values,undefined);
  assert.deepEqual(r.pages,[626]);
  assert.match(chartSpecs(r)[0].marks[0].label,/Blank/);
 }
 assert.equal(oeiLrcCapability(core,v,{...x,isa_delta_c:15}).values.capability_ft,2400);
 assert.equal(oeiLrcCapability(core,v,{...x,mass_kg:62000}).values.capability_ft,2500);
});

test('20K holding reads the confirmed 241 correction and original N1/fuel siblings',()=>{
 const t=o.tables[v+'/oei_holding_flaps_up'];
 const r=rawWithPartial(core,t,{mass_kg:60000,alt_ft:15000});
 assert.deepEqual(r.values,{n1_pct:88.8,kias:241,ff_kg_h_eng:2420});
 assert.deepEqual(r.quality,['owner_confirmed_source_correction_109']);
 assert.equal(r.interpolated,false);
 assert.match(chartSpecs(r)[0].marks[0].label,/owner-confirmed/);
});
