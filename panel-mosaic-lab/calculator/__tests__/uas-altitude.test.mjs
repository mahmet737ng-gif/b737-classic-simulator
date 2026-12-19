import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {uasAltitudeEvidence,uasAltitudeError,withUasAltitudePath} from '../uas-altitude.mjs';
import {uasSourceChart} from '../uas-source-chart.mjs';
const read=name=>JSON.parse(gunzipSync(readFileSync(new URL('../'+name+'.json.gz',import.meta.url))));
const base=read('performance'),extra=read('uas300-103');
const tables={...base.tables,...extra.tables}, performance=createPerformance({...base,tables});
const weights=(t)=>[...new Set(t.records.map(x=>x[0]))];
const variants=Object.keys(tables).filter(k=>k.endsWith('/uas_descent_280')).map(k=>k.split('/')[0]);
test('strict same-variant descent cannot combine the 20k/280 and 30k/.73 printed rows',()=>{
 assert.equal(variants.length,7);
 for(const variant of variants){
  const lo=tables[variant+'/uas_descent_280'],hi=tables[variant+'/uas_descent_M073'];
  assert.match(uasAltitudeEvidence(lo,tables).choices,/280 KIAS: 10,000 \/ 20,000 ft · Mach 0.73: 30,000 ft/);
  for(const branch of [lo,hi]){
   assert.throws(()=>performance.lookup(variant,branch.name,{mass_kg:weights(branch)[2],alt_ft:24000}),/OUT_OF_RANGE:alt_ft/);
   assert.match(uasAltitudeError(branch,tables,24000),/No same-speed pressure-altitude bracket for 24,000 ft/);
  }
  assert.ok(performance.lookup(variant,lo.name,{mass_kg:weights(lo)[2],alt_ft:18000}).interpolated);
 }
});
test('climb at 24k interpolates the actual 20k/25k 280 KIAS rows on PDF 368',()=>{
 const variant='737-500@18500',name='uas_climb_280';
 const result=withUasAltitudePath(performance.lookup(variant,name,{mass_kg:54000,alt_ft:24000},{trace:true}));
 assert.deepEqual(result.values,{pitch_deg:5.7,vs_fpm:1600});
 assert.deepEqual(result.calculation_steps[0].lines,['24,000 ft: (24,000 − 20,000) ÷ (25,000 − 20,000) = 0.8']);
 const trace=result.lookup_trace,cells=[trace.node.lower,trace.node.upper];
 assert.deepEqual(cells.map(x=>x.coords.alt_ft),[20000,25000]);
 assert.equal(uasSourceChart(trace,368,cells).marks.length,2);
});
test('source holes and truly unsupported altitude remain withheld',()=>{
 const variant='737-500@18500',name='uas_climb_M073';
 const t=tables[variant+'/'+name];
 assert.throws(()=>performance.lookup(variant,name,{mass_kg:64000,alt_ft:35000}));
 assert.match(uasAltitudeError(t,tables,35000),/Blank cells are not interpolated/);
 const lo=tables[variant+'/uas_climb_280'];
 assert.match(uasAltitudeError(lo,tables,42000),/No same-speed pressure-altitude bracket/);
});
