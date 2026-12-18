import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {createPerformance094} from '../pi_v094.mjs';
import {extendCooling,readCooling,sourceHash} from '../brake-cooling.mjs';
import {pmcObstacle} from '../pmc_review088.mjs';

const read = name => JSON.parse(gunzipSync(readFileSync(new URL('../'+name+'.json.gz',import.meta.url))));
const base=read('performance');
const batch=read('batch10');
const merged=extendCooling(batch,base.meta.sources.QRH.sha256);
const rich=createPerformance({...base,tables:{...base.tables,...merged.tables}});
const id='737-500@18500';
const trace={trace:true};

test('reference brake energy records exact QRH cell, not a guessed cooling value',()=>{
 const x={mass_kg:55000,oat_c:15,corrected_kias:80,alt_ft:4000};
 const {lookup_trace:t,...r}=rich.lookup(id,'brake_reference',x,trace);
 assert.deepEqual(r,rich.lookup(id,'brake_reference',x));
 assert.equal(r.values.million_ft_lb,11.4);
 assert.deepEqual(t.node,{kind:'cell',page:397,quality:'native',coords:x,values:[11.4]});

});
test('nested interpolation endpoints replay the actual final engine answer',()=>{
 const x={mass_kg:53000,oat_c:12,corrected_kias:77,alt_ft:2900};
 const {lookup_trace:t,...r}=rich.lookup(id,'brake_reference',x,trace);
 const replay=n=>{
  if(n.kind==='cell')return n.values;
  if(n.kind==='bin')return replay(n.child);
  const a=replay(n.lower),b=replay(n.upper);
  const out=a.map((v,j)=>v+(b[j]-v)*(n.x-n.lo)/(n.hi-n.lo));
  assert.deepEqual(out,n.values);
  return out;
 };
 assert.equal(replay(t.node)[0],r.values.million_ft_lb);
 assert.deepEqual(r,rich.lookup(id,'brake_reference',x));
 assert.throws(()=>rich.lookup(id,'brake_reference',{...x,alt_ft:99999},trace),/OUT_OF_RANGE/);
});
test('PMC obstacle proof reports the exact bounds used when interpolated',()=>{
 const x={flaps:5,alt_ft:0,normal_limit_kg:35000};
 const {lookup_trace:t,...r}=pmcObstacle('737-500@18500',x,trace);
 assert.deepEqual(r,pmcObstacle('737-500@18500',x));
 assert.deepEqual([t.node.lo,t.node.hi],[30000,40000]);
 assert.equal(t.node.values[0],r.delta_kg);
});
test('N1 proof preserves result and references only contributing lookup tables',()=>{
 const variants=['landing090','n1_review090','drift089'].map(read);
 const normal=createPerformance094(base,...variants,{trainingOnly:true});
 const traced=createPerformance094(base,...variants,{trainingOnly:true,trace:true});
 const x={alt_ft:0,oat_c:13,engines:2,packs:'OFF',engine_ai:false,wing_ai:false};
 const {proof_tables,correction_tables,input_lookup_trace,...r}=traced.n1(id,'GA',x);
 assert.deepEqual(r,normal.n1(id,'GA',x));
 assert.deepEqual(input_lookup_trace,{name:'ga_oat_to_tat',axes:['oat_c'],fields:['tat_c'],
  node:{kind:'between',axis:'oat_c',x:13,lo:10,hi:15,values:[16],
   lower:{kind:'cell',page:372,coords:{oat_c:10},values:[13]},
   upper:{kind:'cell',page:372,coords:{oat_c:15},values:[18]}}});
 assert.equal(traced.n1(id,'GA',{...x,oat_c:undefined,tat_c:18}).input_lookup_trace,undefined);
 assert.deepEqual(proof_tables.map(p=>p.name),['n1_GA','bleed_GA_packs_off']);
 assert.equal(correction_tables.length,1);
});

test('restored Category A records match each source page while original batch stays untouched',()=>{
 for(const [v,page] of [['737-500@18500',398],['737-500@20000',572],['737-300@20000',618],['737-500W@18500',788]]){
  assert.equal(batch.cooling_zones[v+'/A'],undefined);
  const c=readCooling(rich,merged.zones,v,'A',12,'printed');
  assert.equal(c.status,'PRINTED_CELL');
  assert.equal(c.ground_min,32);
  assert.equal(c.cooling_trace.node.page,page);
 }
 assert.throws(()=>extendCooling(batch,sourceHash.slice(1)),/SOURCE_MISMATCH/);
});
test('sample shows 28.1 minutes only in opt-in simulator interpolation',()=>{
 const strict=readCooling(rich,merged.zones,id,'A',11.4,'printed');
 assert.equal(strict.ground_min,undefined);
 assert.equal(strict.status,'NO_EXACT_PRINTED_COOLING_CELL');
 const c=readCooling(rich,merged.zones,id,'A',11.4,'training');
 assert.equal(c.status,'TRAINING_INTERPOLATION');
 assert.equal(+c.ground_min.toFixed(3),28.1);
 assert.deepEqual([c.cooling_trace.node.lower.values[0],c.cooling_trace.node.upper.values[0]],[19,32]);
 assert.equal(c.bti,undefined);
 for(const e of [8,8.5,18.3,18.5,23.75,23.8])assert.equal(readCooling(rich,merged.zones,id,'A',e,'training').ground_min,undefined);
 assert.equal(readCooling(rich,merged.zones,id,'B',11.4,'training').ground_min,undefined);
 assert.equal(readCooling(rich,merged.zones,'737-500@18500','B',11.4,'training').ground_min,undefined);
});
