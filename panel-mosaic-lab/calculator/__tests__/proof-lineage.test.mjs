import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createLanding090} from '../landing090.mjs';
import {readCooling,readCoolingBTI,extendCooling} from '../brake-cooling.mjs';
import {createYellowAudit} from '../pi_yellow_audit.mjs';
import {createPerformance} from '../performance.mjs';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
const base=read('performance'),rows=read('landing090');
const landing=createLanding090(base,rows,{allowProvisional:true});
const v='737-300@20000',cool=extendCooling(read('batch10'),base.meta.sources.QRH.sha256);
const core=createPerformance({...base,tables:{...base.tables,...cool.tables}});
const x={mass_kg:42000,alt_ft:2500,headwind_kt:-10,downhill_pct:-1,above_chart_speed_kt:12,isa_delta_c:-10,reversers:1,manual_speedbrakes:true};
test('landing lineage records actual signed operands, selected QRH fields and footnote without changing result',()=>{
 const id='737-500@18500/374/Dry/normal_f15/max_manual';
 const {landing_trace,...out}=landing.calculate(id,x,{trace:true});
 assert.deepEqual(out,landing.calculate(id,x));
 assert.equal(landing_trace.row_key,'Dry/normal_f15/max_manual');
 assert.equal(landing_trace.page,374);
 assert.deepEqual(landing_trace.entries.find(t=>t.key==='mass'),{key:'mass',kind:'table_cell',column:'mass',source_field:'lighter',
  coefficient_ft:-170,input:'mass_kg',value:-3000,divisor:5000,applied_ft:-102,baseline_kg:45000,entered_kg:42000});
 assert.equal(landing_trace.entries.find(t=>t.key==='wind').source_field,'tail');
 assert.equal(landing_trace.entries.find(t=>t.key==='temperature').source_field,'colder');
 assert.equal(landing_trace.entries.find(t=>t.key==='reverse').column,'one');
 assert.equal(landing_trace.entries.find(t=>t.key==='speedbrakes').kind,'printed_note');
 assert.equal(landing_trace.entries.find(t=>t.key==='speedbrakes').applied_ft,200);
 assert.equal(landing_trace.entries.reduce((n,t)=>n+t.applied_ft,0),out.distance_ft);
});
test('all landing rows retain their existing math and do not invent columns absent from compact tables',()=>{
 for(const r of rows.rows){
  const input={mass_kg:r.ref_mass_kg,alt_ft:0,headwind_kt:0,downhill_pct:0,above_chart_speed_kt:0};
  if(r.chart_type==='detailed')Object.assign(input,{isa_delta_c:0,reversers:r.engine_out?1:2});
  if(r.condition.startsWith('normal_f'))input.manual_speedbrakes=false;
  const {landing_trace,...out}=landing.calculate(r.id,input,{trace:true});
  assert.deepEqual(out,landing.calculate(r.id,input));
  assert.deepEqual(landing_trace.entries.map(t=>t.key),Object.keys(out.terms_ft));
  assert.equal(landing_trace.entries.reduce((n,t)=>n+t.applied_ft,0),out.distance_ft);
  if(r.chart_type==='compact')assert.ok(!landing_trace.entries.some(t=>['temperature','reverse','speedbrakes'].includes(t.key)));
 }
});
test('zone trace distinguishes no action, overlap, caution and fuse decisions from numeric time',()=>{
 const quiet=readCooling(core,cool.zones,v,'A',8,'training');
 assert.deepEqual(quiet.cooling_decision.printed_matches,[{label:'NO_SPECIAL_PROCEDURE_TABLE',operator:'<=',limit:8}]);
 assert.equal(quiet.source_stops[0].energyZone,'NO_SPECIAL_PROCEDURE_TABLE');
 const bti=readCoolingBTI(cool.tables,cool.zones,v,6.3);
 assert.equal(bti.cooling_decision.selection,'CAUTION');
 assert.equal(bti.cooling_decision.basis,'SIMULATOR_CAUTION_AT_BTI_BOUNDARY');
 assert.deepEqual(bti.cooling_decision.printed_matches,[
  {label:'CAUTION',operator:'inclusive_range',min:4.9,max:6.3},
  {label:'FUSE_PLUG_MELT_ZONE',operator:'>=',limit:6.3},
 ]);
 const overlap=readCoolingBTI(cool.tables,cool.zones,'737-500@20000',6.3);
 assert.equal(overlap.cooling_decision.selection,null);
 assert.equal(overlap.cooling_decision.is_cooling_time,false);
 assert.equal(overlap.ground_min,undefined);
 const fuse=readCooling(core,cool.zones,v,'A',23.8,'training');
 assert.equal(fuse.cooling_decision.selection,'FUSE_PLUG_MELT_ZONE');
 assert.equal(fuse.ground_min,undefined);
 assert.equal(readCooling(core,cool.zones,v,'A',12,'training').cooling_decision,undefined);
});
test('taxi rule records exact operands and does not manufacture a table cell',()=>{
 const r=createYellowAudit(base,{trace:true}).taxiResidual(v,{adjusted_million_ft_lb:15,taxi_miles:1.2,residual_million_ft_lb:2});
 assert.deepEqual(r.taxi_trace,{name:'brake_total_energy',page:618,adjusted_million_ft_lb:15,taxi_miles:1.2,energy_per_mile:1,taxi_million_ft_lb:1.2,
  residual_million_ft_lb:2,total_million_ft_lb:18.2});
 assert.equal(r.lookup_trace,undefined);
});
