import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {originalChart,sourceCells} from '../chart-map.mjs';

const read=name=>JSON.parse(gunzipSync(readFileSync(new URL('../'+name+'.json.gz',import.meta.url))));
const base=read('performance'), add=read('oei-cruise103');
const data={...base,tables:{...base.tables,...add.tables}};
const lookup=createPerformance(data).lookup;
const tables=Object.values(data.tables).filter(t=>t.name==='oei_lrc');
test('all seven Long Range Cruise Control plates mark every used printed result',()=>{
 assert.deepEqual(tables.map(t=>t.records[0].at(-2)).sort((a,b)=>a-b),[407,451,581,627,681,739,797]);
 for(const t of tables)for(const [mass_kg,alt_ft] of t.records){
  const r=lookup(t.variant,t.name,{mass_kg,alt_ft},{trace:true});
  const spec=originalChart(r.lookup_trace);
  assert.equal(spec.page,r.pages[0]);assert.equal(spec.marks.length,1);
  assert.equal(spec.marks[0].boxes.length,6);
  assert.equal(spec.marks[0].guides.length,2);
  assert.ok(spec.marks[0].boxes.slice(3).every((b,i)=>b[1]>spec.marks[0].boxes[i+2][1]));
 }
});
test('50 tonnes / 15,000 ft uses four printed corners, not a fictional 50-tonne cell',()=>{
 const r=lookup('737-500@18500','oei_lrc',{mass_kg:50000,alt_ft:15000},{trace:true});
 const cells=sourceCells(r.lookup_trace.node);
 assert.deepEqual(cells.map(c=>[c.coords.mass_kg,c.coords.alt_ft,c.values[0]]),
  [[48000,14000,86.2],[48000,16000,87.6],[52000,14000,88.1],[52000,16000,89.5]]);
 const spec=originalChart(r.lookup_trace);
 assert.equal(spec.marks.length,4);
 assert.ok(Math.abs(r.values.n1_pct-87.85)<1e-8);
 assert.throws(()=>lookup('737-500@18500','oei_lrc',{mass_kg:50000,alt_ft:30000}),/OUT_OF_RANGE:alt_ft/);
 assert.equal(originalChart({...r.lookup_trace,node:{...r.lookup_trace.node,lower:{kind:'cell',page:407,
  coords:{mass_kg:50000,alt_ft:15000},values:[0,0,0,0]}}}),null);
});
