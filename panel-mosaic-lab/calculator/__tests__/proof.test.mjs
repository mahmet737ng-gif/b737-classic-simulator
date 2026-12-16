import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {createPerformance094} from '../pi_v094.mjs';
import {pmcObstacle} from '../pmc_review088.mjs';

const read = name => JSON.parse(gunzipSync(readFileSync(new URL('../'+name+'.json.gz',import.meta.url))));
const base=read('performance');
const batch=read('batch10');
const rich=createPerformance({...base,tables:{...base.tables,...batch.tables}});
const id='737-500@18500';
const trace={trace:true};

test('reference brake energy records exact QRH cell, not a guessed cooling value',()=>{
 const x={mass_kg:55000,oat_c:15,corrected_kias:80,alt_ft:4000};
 const {lookup_trace:t,...r}=rich.lookup(id,'brake_reference',x,trace);
 assert.deepEqual(r,rich.lookup(id,'brake_reference',x));
 assert.equal(r.values.million_ft_lb,11.4);
 assert.deepEqual(t.node,{kind:'cell',page:397,quality:'native',coords:x,values:[11.4]});
 assert.equal(batch.cooling_zones[id+'/A'],undefined);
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
 const {lookup_trace:t,...r}=pmcObstacle('737-400@22000',x,trace);
 assert.deepEqual(r,pmcObstacle('737-400@22000',x));
 assert.deepEqual([t.node.lo,t.node.hi],[30000,40000]);
 assert.equal(t.node.values[0],r.delta_kg);
});
test('N1 proof preserves result and references only contributing lookup tables',()=>{
 const variants=['landing090','n1_review090','drift089'].map(read);
 const normal=createPerformance094(base,...variants,{trainingOnly:true});
 const traced=createPerformance094(base,...variants,{trainingOnly:true,trace:true});
 const x={alt_ft:0,oat_c:13,engines:2,packs:'OFF',engine_ai:false,wing_ai:false};
 const {proof_tables,correction_tables,...r}=traced.n1(id,'GA',x);
 assert.deepEqual(r,normal.n1(id,'GA',x));
 assert.deepEqual(proof_tables.map(p=>p.name),['n1_GA','bleed_GA_packs_off']);
 assert.equal(correction_tables.length,1);
});
