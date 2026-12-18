import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {originalChart,landingChart,chartSpecs} from '../chart-map.mjs';
const cell=(page,coords,values)=>({kind:'cell',page,coords,values});
test('55 t / 80 kt / 4000 ft / 15 C points to the printed 11.4 source cell',()=>{
 const t={name:'brake_reference',node:cell(397,{mass_kg:55000,oat_c:15,corrected_kias:80,alt_ft:4000},[11.4])};
 const m=originalChart(t).marks[0];
 assert.equal(m.label,'11.4 M ft·lb');
 assert(Math.abs(m.target[0]-166.25)<.2&&Math.abs(m.target[1]-281.85)<.3);
 const scanned=originalChart({...t,node:{...t.node,page:441}}).marks[0];
 assert.equal(scanned.label,'11.4 M ft·lb');
 assert(Math.abs(scanned.target[0]-170.5)<.2&&Math.abs(scanned.target[1]-294.25)<.3);
 assert.equal(originalChart({...t,node:{...t.node,coords:{...t.node.coords,alt_ft:3900}}}),null);
});
test('cooling trace keeps two printed cells and labels only the simulated result',()=>{
 const node={kind:'between',x:11.4,lo:10,hi:12,values:[28.1],lower:cell(398,{adjusted_million_ft_lb:10},[19]),upper:cell(398,{adjusted_million_ft_lb:12},[32])};
 const t={name:'brake_cooling_a',node};
 assert.equal(originalChart(t).value,undefined);
 const s=originalChart(t,{training:true});
 assert.deepEqual(s.marks.map(m=>m.label),['10 → 19 min','12 → 32 min']);
 assert.match(s.value,/= 28.1 min · Training interpolation/);
 assert.equal(originalChart({...t,name:'brake_cooling_b'}),null);
});
test('normal landing uses the matched row on the original page; unmapped rows never get fake lines',()=>{
 const map=JSON.parse(gunzipSync(readFileSync(new URL('../landing-map.json.gz',import.meta.url))));
 assert.equal(Object.keys(map).length,137);
 const d={id:'737-500@20000/549/Dry/normal_f30/max_manual',terms_ft:{reference:2530,altitude:50,reverse:40},distance_ft:2620,pdf_page:549};
 const s=landingChart(map,d,{reversers:1});
 assert.equal(s.marks[0].boxes.length,4);
 assert.match(s.value,/2,620 ft/);
 const [x,y]=s.marks[0].target;assert(Math.abs(x-105)<1&&Math.abs(y-186.7)<1);
 assert.equal(landingChart(map,{...d,id:'unknown'},{reversers:1}),null);
 assert.deepEqual(chartSpecs({pages:[549]}),[{page:549,title:'Source page'}]);
});

test('source plate selection loads only the related landing category and uses the original column heading', async ()=>{
 const {selectPlate}=await import('../chart-map.mjs');
 const chosen={file:'549-land-dry.webp',box:[0,170,396,230]};
 const header={file:'549-land-header.webp',box:[0,56,396,170]};
 const index={pages:{549:{'land-dry':chosen,'land-header':header,chart:{file:'549-chart.webp',box:[0,56,396,500]}}}};
 const spec={page:549,name:'landing',marks:[{boxes:[[150,200,10,7]]}]};
 assert.deepEqual(selectPlate(index,spec,'landing:normal','Dry'),{plate:chosen,header});
 assert.equal(selectPlate(index,{...spec,marks:[{boxes:[[150,250,10,7]]}]},'landing:normal','Dry').plate.file,'549-chart.webp');
});
test('N1 cell mapping requires matching page, axis values, and printed output',async ()=>{
 const {lookupChart}=await import('../chart-map.mjs');
 const map=JSON.parse(gunzipSync(readFileSync(new URL('../lookup-anchors.json.gz',import.meta.url))));
 const trace={name:'n1_CLB',axes:['alt_ft','tat_c'],node:cell(371,{alt_ft:0,tat_c:50},[88.9])};
 assert.equal(lookupChart(trace,371,map).marks[0].label,'88.9');
 assert.equal(lookupChart({...trace,node:cell(371,{alt_ft:0,tat_c:50},[88.8])},371,map),null);
});
