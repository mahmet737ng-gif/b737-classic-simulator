import test from 'node:test';
import assert from 'node:assert/strict';
import {withSourcePrecision} from '../source-precision.mjs';
import {formatResultNumber} from '../result-cards.mjs';
const variant='737-300@20000';
const cell=(page,values,quality='visual_source_reread')=>({kind:'cell',page,values,quality});
const trace=(name,fields,node)=>({name,fields,node});
const show=(m,r,tables)=>withSourcePrecision(m,r,{variant,tables}).map(formatResultNumber);
test('same units round differently when the original QRH columns have different precision',()=>{
 const metrics=Object.freeze([{key:'ground_min',unit:'min',value:25.235},{key:'inflight_gear_down_min',unit:'min',value:6.25}]);
 const r={cooling_trace:trace('cooling',['ground_min','inflight_gear_down_min'],{
  kind:'between',values:[25.235,6.25],lower:cell(11,[19,6]),upper:cell(11,[32,6.5])})};
 assert.deepEqual(show(metrics,r),['25','6.3']);
 assert.equal(metrics[0].value,25.235);
 assert.deepEqual(r.cooling_trace.node.values,[25.235,6.25]);
});
test('uses the same page and output column, ignoring an unrelated column or estimated row',()=>{
 const data={lookup_trace:trace('hold',['kias','n1_pct'],cell(24,[241,91]))};
 const table={axes:['mass_kg'],fields:['kias','n1_pct'],records:[
  [55,240,92.4,24,'printed'],[60,241,91,24,'printed'],
  [61,240.55,90.88,24,'estimate'],[62,244.5,90.23,25,'printed']
 ]};
 assert.deepEqual(show([{key:'kias',unit:'kt',value:241},{key:'n1_pct',unit:'%',value:91}],data,{[variant+'/hold']:table}),['241','91.0']);
});
test('a verified integer source overrides a unit default; printed quarter-degree pitch and decimal N1 stay intact',()=>{
 let data={proof_tables:[trace('pitch',['pitch_deg'],cell(30,[6])),trace('n1',['n1_pct'],cell(31,[91.3]))]};
 assert.deepEqual(show([{key:'pitch_deg',unit:'°',value:6.49},{key:'n1_pct',unit:'%',value:91.3}],data),['6','91.3']);
 data={lookup_trace:trace('pitch',['pitch_deg'],cell(30,[-3.25]))};
 assert.deepEqual(show([{key:'pitch_deg',unit:'°',value:-3.25}],data),['-3.25']);
 assert.deepEqual(show([{key:'distance_ft',unit:'ft',value:6254.548}],{}),['6,255']);
});
