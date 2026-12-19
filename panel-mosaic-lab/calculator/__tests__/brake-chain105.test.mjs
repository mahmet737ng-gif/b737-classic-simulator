import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {calculateBrakeChain,brakeEventOptions} from '../brake-chain.mjs';
import {extendCooling,readCoolingBTI,readCooling,sourceHash} from '../brake-cooling.mjs';
import {createYellowAudit} from '../pi_yellow_audit.mjs';
import {createPerformance} from '../performance.mjs';
import {chartSpecs,selectPlate} from '../chart-map.mjs';
import {sourceGap20} from '../source-gaps105.mjs';
import {resultMetrics} from '../result-summary.mjs';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
const base=read('performance'), audit=createYellowAudit(base);
const {tables,zones}=extendCooling(read('batch10'),sourceHash);
const core=createPerformance({...base,tables:{...base.tables,...tables}});
const v='737-300@20000';
const x={mass_kg:40000,oat_c:0,corrected_kias:80,alt_ft:4000,reverse:'none',event:'rto',taxi_miles:1,residual_million_ft_lb:1,category:'A',cooling_method:'printed'};
const plates={pages:{617:{chart:{box:[31,55,348,402],file:'full-617'},'brake-reference':{box:[31,67,348,329],file:'short-617'}},618:{chart:{box:[54,55,376,417],file:'full-618'},'brake-none':{box:[54,93,376,187]},'brake-two':{box:[54,184,376,250]},'cool-a':{box:[62.8,250,366.1,323.14]}}}};
test('20K chain carries reference → adjustment → taxi + residual → ground and inflight cooling + BTI',()=>{
 const r=calculateBrakeChain(core,audit,zones,v,x);
 assert.deepEqual([r.reference_million_ft_lb,r.adjusted_million_ft_lb,r.total_million_ft_lb,r.ground_min,r.inflight_gear_down_min,r.bti],[10,10,12,32,3,3.2]);
 assert.deepEqual(r.pages,[617,618]);
 const specs=chartSpecs(r);
 assert.deepEqual(specs.map(s=>s.name),['brake_reference','brake_none_rto','brake_taxi_note','brake_cooling_a']);
 assert.equal(selectPlate(plates,specs[0],'brake').plate.file,'full-617'); // original short crop clips lighter rows
 assert.ok(specs.every(s=>s.marks?.length&&selectPlate(plates,s,'brake')));
});
test('two reversers use the 20K-specific shared AB1/2 row, not a row from another chart',()=>{
 const adj=calculateBrakeChain(core,audit,zones,v,{...x,reverse:'two',event:'ab2',taxi_miles:0,residual_million_ft_lb:0});
 assert.equal(adj.adjusted_million_ft_lb,3.7);
 assert.deepEqual(brakeEventOptions(v,'two').map(a=>a[0]),['max_auto','ab3','ab2','ab1']);
 const specs=chartSpecs(adj);
 assert.ok(selectPlate(plates,specs[1],'brake'));
});
test('reviewed No Reverse / Autobrake 3 cell is 14.6 M ft·lb and is usable in the chain',()=>{
 const t=core.lookup(v,'brake_none_ab3',{reference_million_ft_lb:20},{trace:true});
 assert.equal(t.values.adjusted_million_ft_lb,14.6);
 assert.equal(t.lookup_trace.node.page,618);
 const r=calculateBrakeChain(core,audit,zones,v,{...x,mass_kg:50000,oat_c:15,corrected_kias:120,alt_ft:0,event:'ab3',taxi_miles:0,residual_million_ft_lb:0});
 assert.ok(r.adjusted_million_ft_lb>14.6&&r.adjusted_million_ft_lb<18.2);
 const s=chartSpecs(r).find(s=>s.name==='brake_none_ab3');
 assert.ok(s.marks.some(m=>m.label==='14.6 M ft·lb'));
});
test('BTI 6.3 makes one labelled simulation decision, highlights overlap and never yields minutes',()=>{
 const r=readCoolingBTI(tables,zones,v,6.3),specs=chartSpecs(r);
 assert.deepEqual(r.printed_zone_matches,['CAUTION','FUSE_PLUG_MELT_ZONE']);
 assert.equal(r.decision_basis,'SIMULATOR_CAUTION_AT_BTI_BOUNDARY');
 assert.equal(r.status,'CAUTION');
 assert.equal(r.possible_statuses,undefined);
 assert.equal(r.ground_min,undefined); assert.equal(specs.length,1);
 assert.equal(specs[0].marks.length,2);
 assert.equal(specs[0].marks.filter(m=>m.label.endsWith('selected by simulator rule')).length,1);
 assert.ok(selectPlate(plates,specs[0],'coolBti'));
 assert.equal(chartSpecs(readCoolingBTI(tables,zones,v,3.2))[0].marks.length,1);
});
test('printed 28.9 is used as-is, highlighted on PDF 617, and passed to the next table',()=>{
 const r=calculateBrakeChain(core,audit,zones,v,{...x,mass_kg:60000,oat_c:40,corrected_kias:140,alt_ft:0,taxi_miles:0,residual_million_ft_lb:0});
 assert.equal(r.reference_million_ft_lb,28.9);
 assert.equal(r.adjusted_million_ft_lb,28.9);
 assert.equal(r.status,'FUSE_PLUG_MELT_ZONE');
 assert.equal(r.ground_min,undefined);
 assert.ok(chartSpecs(r)[0].marks.some(m=>m.label==='28.9 M ft·lb'));
 assert.throws(()=>core.lookup(v,'brake_reference',{mass_kg:60000,oat_c:40,corrected_kias:140,alt_ft:2000}),/OUT_OF_RANGE/);
});
test('proof stops at unsupported adjustment without inventing downstream values',()=>{
 const one=calculateBrakeChain(core,audit,zones,v,{...x,reverse:'one'});
 assert.equal(one.reference_million_ft_lb,10);
 assert.equal(one.adjusted_million_ft_lb,undefined); assert.equal(one.ground_min,undefined);
 assert.equal(one.status,'NO_PUBLISHED_REVERSE_EVENT_ADJUSTMENT');
 assert.equal(sourceGap20(v,'oeiCapability',{mass_kg:64000,isa_delta_c:20},new RangeError('OUT_OF_RANGE:isa_delta_c')).values,undefined);
 assert.equal(sourceGap20('737-300@22000','n1:MCT_OEI',{},new RangeError('WITHHELD')),null);
});
test('20K BTI and adjusted-energy zones display the corresponding QRH actions, never a computed time',()=>{
 const exact=readCoolingBTI(tables,zones,v,6.3),lower=readCoolingBTI(tables,zones,v,6.2),upper=readCoolingBTI(tables,zones,v,6.4);
 const cautionEnergy=calculateBrakeChain(core,audit,zones,v,{...x,taxi_miles:9,residual_million_ft_lb:0});
 const fuseEnergy=calculateBrakeChain(core,audit,zones,v,{...x,taxi_miles:14,residual_million_ft_lb:0});
 for(const r of [exact,lower,cautionEnergy,upper,fuseEnergy]){
  assert.equal(r.zone_actions.pdf_page,618);
  assert.equal(r.zone_actions.printed_folio,'PI-QRH.51.13');
  assert.equal(r.ground_min,undefined);
  assert.equal(r.inflight_gear_down_min,undefined);
 }
 for(const r of [exact,lower,cautionEnergy]){
  assert.equal(r.zone_actions.label,'Caution');
  assert.match(r.zone_actions.lines.join(' '),/one hour.*7 minutes/);
 }
 for(const r of [upper,fuseEnergy]){
  assert.equal(r.zone_actions.label,'Fuse Plug Melt Zone');
  assert.match(r.zone_actions.lines.join(' '),/runway immediately.*parking brake.*one hour.*12 minutes/);
 }
 assert.equal(chartSpecs(cautionEnergy).find(s=>s.name==='brake_cooling_a').marks.length,1);
 assert.equal(chartSpecs(fuseEnergy).find(s=>s.name==='brake_cooling_a').marks.length,1);
 assert.equal(readCoolingBTI(tables,zones,v,3.2).ground_min,32);
});

test('all seven QRH cooling tables expose printed neighbours, never infer a zone, and isolate training estimates',()=>{
 assert.equal(Object.keys(zones).length,7);
 for(const id of Object.keys(zones)){
  const [variant,category]=id.split('/');
  const printed=readCooling(core,zones,variant,category,13,'printed'),training=readCooling(core,zones,variant,category,13,'training');
  assert.equal(printed.status,'NO_EXACT_PRINTED_COOLING_CELL');assert.equal(printed.ground_min,undefined);
  assert.deepEqual(printed.cooling_columns,[{input:12,ground_min:32,inflight_gear_down_min:3},{input:14,ground_min:43,inflight_gear_down_min:4}]);
  assert.equal(printed.cooling_training_available,true);
  assert.deepEqual([training.status,training.ground_min,training.inflight_gear_down_min,training.bti],['TRAINING_INTERPOLATION',37.5,3.5,undefined]);
  for(const n of [9,18.3,23.75]){const r=readCooling(core,zones,variant,category,n,'training');assert.equal(r.status,'NO_PRINTED_VALUE');assert.equal(r.ground_min,undefined);assert.equal(r.cooling_training_available,undefined);assert.ok(r.cooling_explanation);}
  for(const [n,p] of [[8,'NO_SPECIAL_PROCEDURE_TABLE'],[18.5,'CAUTION'],[23.8,'FUSE_PLUG_MELT_ZONE']]){
   const r=readCooling(core,zones,variant,category,n,'training');assert.equal(r.status,p);assert.equal(r.ground_min,undefined);if(n>8)assert.equal(r.zone_actions.pdf_page,zones[id].pdf_page);
  }
  assert.equal(readCooling(core,zones,variant,category,12+Number.EPSILON*8,'printed').ground_min,32);
  assert.equal(readCoolingBTI(tables,zones,variant,3.4).ground_min,undefined);
  assert.equal(readCoolingBTI(tables,zones,variant,3.4).cooling_columns.length,2);
  assert.equal(readCoolingBTI(tables,zones,variant,6.3).status,variant==='737-300@20000'?'CAUTION':'AMBIGUOUS_PRINTED_BTI_BOUNDARY');
 }
 const printed=calculateBrakeChain(core,audit,zones,v,{...x,residual_million_ft_lb:2});
 const training=calculateBrakeChain(core,audit,zones,v,{...x,residual_million_ft_lb:2,cooling_method:'training'});
 assert.deepEqual([printed.reference_million_ft_lb,printed.adjusted_million_ft_lb,printed.total_million_ft_lb,printed.ground_min],[10,10,13,undefined]);
 assert.deepEqual(printed.pages,[617,618]);assert.equal(training.ground_min,37.5);
});

test('the reported PDF 398 case yields one interpolated ground result from columns 16 and 18',()=>{
 const variant=Object.keys(zones).find(id=>zones[id].pdf_page===398).split('/')[0];
 const r=readCooling(core,zones,variant,'A',16.5215,'training');
 assert.equal(r.status,'TRAINING_INTERPOLATION');
 assert.ok(Math.abs(r.ground_min-55.086)<1e-10);
 assert.deepEqual([r.cooling_trace.node.lower.values[0],r.cooling_trace.node.upper.values[0]],[53,61]);
 assert.equal(readCooling(core,zones,variant,'A',18,'training').ground_min,61);
});
test('all seven source charts yield both timed Result cards and the same original folios for both modes',()=>{
 for(const id of Object.keys(zones)){
  const [variant,category]=id.split('/');
  const cols=[['brake',readCooling(core,zones,variant,category,12,'training')],
   ['coolBti',readCoolingBTI(tables,zones,variant,3.2)]];
  for(const [operation,data] of cols){
   assert.equal(data.status,'PRINTED_CELL');
   assert.deepEqual(resultMetrics(operation,data).map(x=>[x.key,x.value]),[['ground_min',32],['inflight_gear_down_min',3]]);
   assert.equal(data.cooling_source.pdf_page,zones[id].pdf_page);
   assert.equal(data.cooling_source.printed_folio,zones[id].printed_folio);
   assert.equal(chartSpecs(data).find(s=>s.name.startsWith('brake_cooling')).page,zones[id].pdf_page);
  }
  const estimate=readCooling(core,zones,variant,category,13,'training');
  assert.deepEqual(resultMetrics('brake',estimate).map(x=>x.value),[37.5,3.5]);
  for(const energy of [8,9,18.3,18.5,23.75,23.8]){
   assert.deepEqual(resultMetrics('brake',readCooling(core,zones,variant,category,energy,'training')),[]);
  }
 }
});
