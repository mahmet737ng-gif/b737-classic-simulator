import test from 'node:test';
import assert from 'node:assert/strict';
import {resultMetrics} from '../result-summary.mjs';
test('uses the requested quantity instead of intermediate values',()=>{
 assert.deepEqual(resultMetrics('brake',{total_million_ft_lb:13,bti:3,ground_min:37.5,inflight_gear_down_min:3.5}).map(x=>[x.value,x.unit]),[[37.5,'min'],[3.5,'min']]);
 assert.equal(resultMetrics('brake',{status:'NO_EXACT_PRINTED_COOLING_CELL',total_million_ft_lb:13}).length,0);
 assert.equal(resultMetrics('brake',{status:'FUSE_PLUG_MELT_ZONE',zone_actions:{},ground_min:4}).length,0);
 assert.deepEqual(resultMetrics('landing:normal',{distance_ft:6868.2,distance_m:2093.4274,pdf_page:381,terms_ft:{reference:6200}}).map(x=>x.key),['distance_ft','distance_m']);
 assert.equal(resultMetrics('driftTime',{air_nm:45,time_min:8,fuel_kg:210})[0].unit,'min');
 assert.equal(resultMetrics('route:gear',{time_min:9,fuel_kg:400,reference_fuel_kg:425})[0].key,'time_min');
 assert.equal(resultMetrics('drift',{kias:203,level_ft:15600,level_kg:47500})[1].key,'level_ft');
 assert.equal(resultMetrics('maneuver',{kias:210,mass_kg:50_000})[0].unit,'kt');
 assert.equal(resultMetrics('pmcSpeed',{delta_kt:{v1:-3,vr:-5}})[0].unit,'kt');
});
test('both cooling modes show distinct times and never show times for source status cases',()=>{
 const times={ground_min:32,inflight_gear_down_min:3,bti:3.2};
 for(const mode of ['brake','coolBti']){
  assert.deepEqual(resultMetrics(mode,{status:'PRINTED_CELL',...times}),[
   {key:'ground_min',label:'Ground Cooling Time',unit:'min',value:32},
   {key:'inflight_gear_down_min',label:'Flight Cooling Time (gear down)',unit:'min',value:3}
  ]);
  assert.deepEqual(resultMetrics(mode,{status:'PRINTED_CELL',ground_min:32}).map(x=>x.key),['ground_min']);
  for(const status of ['CAUTION','FUSE_PLUG_MELT_ZONE','NO_SPECIAL_PROCEDURE_TABLE','NO_PRINTED_VALUE',
   'NO_EXACT_PRINTED_COOLING_CELL','COOLING_SOURCE_NOT_AVAILABLE','AMBIGUOUS_PRINTED_BTI_BOUNDARY']){
   assert.deepEqual(resultMetrics(mode,{status,...times}),[],mode+': '+status);
  }
 }
});
