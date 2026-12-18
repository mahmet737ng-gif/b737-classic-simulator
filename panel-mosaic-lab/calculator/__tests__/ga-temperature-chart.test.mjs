import test from 'node:test';
import assert from 'node:assert/strict';
import {gaTemperatureChart} from '../ga-temperature-chart.mjs';
import {sourceCells} from '../chart-map.mjs';
import {createPerformance094} from '../pi_v094.mjs';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
const api=createPerformance094(...['performance','landing090','n1_review090','drift089'].map(read),{trainingOnly:true,trace:true});
const pages={'737-500@18500':372,'737-300W@20000':427,'737-500@20000':546,'737-300@20000':603,
 '737-300@22000':646,'737-300W@22000':704,'737-500W@18500':762};
const config={alt_ft:0,engines:2,packs:'AUTO',engine_ai:false,wing_ai:false};

test('GA OAT conversion highlights exact printed entries, and spans both rows for interpolation',()=>{
 for(const [variant,page] of Object.entries(pages)){
  for(const [oat_c,count] of [[15,1],[13,2]]){
   const {input_lookup_trace:trace}=api.n1(variant,'GA',{...config,oat_c});
   assert.ok(trace);
   const cells=sourceCells(trace.node),spec=gaTemperatureChart(trace,page,cells);
   assert.equal(spec.marks.length,count);
   assert.equal(spec.page,page);
   assert.match(spec.marks[0].label,/OAT \d+ °C → TAT \d+ °C/);
   for(const [{boxes},cell] of spec.marks.map((m,i)=>[m,cells[i]])){
    assert.equal(cell.page,page);
    assert.equal(boxes.length,2);
    assert.ok(boxes[0][0]+boxes[0][2]<boxes[1][0]);
    assert.ok(Math.abs(boxes[0][1]-boxes[1][1])<.001);
   }
   assert.equal(gaTemperatureChart(trace,999,cells),null);
   assert.equal(gaTemperatureChart(trace,page,[{...cells[0],values:[99]}]),null);
  }
 }
});
