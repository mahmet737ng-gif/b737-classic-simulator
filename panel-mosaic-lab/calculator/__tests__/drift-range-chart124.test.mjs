import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {chartSpecs,selectPlate,sourceCells} from '../chart-map.mjs';
import {createPerformance} from '../performance.mjs';
import {driftRange} from '../qrh-completion.mjs';
const dataset=JSON.parse(gunzipSync(readFileSync(new URL('../drift089.json.gz',import.meta.url))));
const variants={405:'737-500@18500',449:'737-300W@20000',579:'737-500@20000',625:'737-300@20000',679:'737-300@22000',737:'737-300W@22000',795:'737-500W@18500'};
const core=createPerformance({meta:{revision:'0.8',simulation_only:true},tables:dataset.tables});
test('reported ground-to-air and fuel/time chain marks the same QRH cells used in the exact math',()=>{
 const r=driftRange(core,variants[405],{distance_source:'ground',start_kg:52500,ground_nm:350,headwind_kt:-20});
 assert.equal(r.air_nm,329.5);
 const specs=chartSpecs(r);
 assert.deepEqual(specs.map(s=>s.name),['drift_air_nm','drift_fuel_only','drift_time_only']);
 assert.deepEqual(specs.map(s=>s.marks.length),[2,4,2]);
 assert.deepEqual(specs[0].marks.map(m=>m.label),['282 NM','377 NM']);
 assert.deepEqual(specs[0].marks.map(m=>m.target.map(x=>+x.toFixed(1))),[[226.3,148.9],[226.3,157.7]]);
 const first=specs[0].marks[0];
 assert.ok(first.from[0]<first.target[0],'tailwind route heads to the right of ground distance');
 assert.equal(first.to[0],226.3);
});
test('all seven source charts have coordinates for their original wind, fuel and time grids only',()=>{
 for(const [page,variant] of Object.entries(variants)){
  const r=driftRange(core,variant,{distance_source:'ground',start_kg:52500,ground_nm:350,headwind_kt:20});
  const specs=chartSpecs(r);
  assert.equal(specs.length,3,variant);
  for(const s of specs){
   assert.equal(s.page,Number(page));
   assert.ok(s.marks.length);
   for(const m of s.marks)for(const [x,y,w,h] of m.boxes)assert.ok(x>0&&y>80&&x+w<395&&y+h<490);
   assert.ok(s.marks.length===sourceCells(s.trace.node).length);
  }
  assert.ok(specs[0].marks.every(m=>m.from[0]>m.target[0]),'headwind route heads to the left');
  assert.ok(selectPlate({pages:{[page]:{chart:{box:[0,80,395,495]}}}},specs[1],'driftRange',''));
 }
 const zero=chartSpecs(driftRange(core,variants[405],{distance_source:'ground',start_kg:50000,ground_nm:300,headwind_kt:0}))[0];
 assert.equal(zero.marks.length,1);
 assert.equal(zero.marks[0].boxes.length,1);
 assert.match(zero.marks[0].label,/no wind correction/);
 assert.equal(chartSpecs({lookup_trace:{name:'drift_air_nm',fields:['air_nm'],axes:['ground_nm','headwind_kt'],node:{kind:'cell',page:404,coords:{ground_nm:300,headwind_kt:-20},values:[282]}}})[0].marks,undefined);
});
