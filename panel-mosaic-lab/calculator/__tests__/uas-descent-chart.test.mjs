import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {chartSpecs,originalChart,plateKey} from '../chart-map.mjs';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
const tables=['performance','uas300-103'].flatMap(n=>Object.values(read(n).tables)).filter(t=>t.name.startsWith('uas_descent_'));

test('both printed descent speed schedules mark all 117 verified QRH operating points on seven original pages',()=>{
 const pages=new Set();
 let n=0;
 for(const t of tables)for(const r of t.records){
  const [mass_kg,alt_ft,pitch_deg,vs_fpm,page]=r,trace={name:t.name,axes:t.axes,fields:t.fields,
   node:{kind:'cell',coords:{mass_kg,alt_ft},values:[pitch_deg,vs_fpm],page}};
  const spec=originalChart(trace);assert.ok(spec,JSON.stringify([t.variant,r]));pages.add(page);n++;
  assert.match(spec.title,/^Descent \((?:\.73M|280 KIAS)\)$/);
  assert.equal(plateKey(t.name),'gear-descent');
  assert.equal(spec.marks.length,1);assert.equal(spec.marks[0].boxes.length,5);
  assert.ok(spec.marks[0].label.includes(pitch_deg+'° pitch'));
 }
 assert.equal(pages.size,7);assert.equal(n,117);
});
test('table corners are all marked in an interpolated view; mismatched schedule is not marked',()=>{
 const cell=(mass_kg,alt_ft,values)=>({kind:'cell',page:368,coords:{mass_kg,alt_ft},values});
 const trace={name:'uas_descent_M073',axes:['mass_kg','alt_ft'],fields:['pitch_deg','vs_fpm'],
  node:{kind:'between',axis:'mass_kg',lo:34000,hi:38000,x:36000,lower:cell(34000,30000,[-3.5,-4100]),upper:cell(38000,30000,[-3,-3800])}};
 assert.equal(chartSpecs({lookup_trace:trace})[0].marks.length,2);
 trace.node.upper.coords.alt_ft=20000;
 assert.equal(originalChart(trace),null);
 assert.doesNotMatch(chartSpecs({lookup_trace:trace})[0].title,/uas|M073|Source chart/i);
});
