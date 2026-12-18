import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {maneuverChart,additionalVrefChart} from '../maneuver-chart.mjs';
import {maneuverLookup} from '../maneuver.mjs';
import {createPerformance} from '../performance.mjs';
const a={
 "370": {
  "chart": {
   "box": [
    33.8843,
    55.78512,
    369.42149,
    191.73554
   ]
  }
 },
 "544": {
  "chart": {
   "box": [
    33.8843,
    55.78512,
    369.42149,
    191.73554
   ]
  }
 },
 "600": {
  "chart": {
   "box": [
    58.26446,
    55.78512,
    375.61983,
    209.09091
   ]
  }
 },
 "644": {
  "chart": {
   "box": [
    48.34711,
    55.78512,
    369.42149,
    196.69421
   ]
  }
 },
 "702": {
  "chart": {
   "box": [
    9.91736,
    55.78512,
    337.60331,
    179.33884
   ]
  }
 },
 "760": {
  "chart": {
   "box": [
    33.8843,
    55.78512,
    369.42149,
    190.90909
   ]
  }
 },
 "428": {
  "chart": {
   "box": [
    75.20661,
    55.78512,
    364.46281,
    161.57025
   ]
  }
 },
 "604": {
  "chart": {
   "box": [
    56.19835,
    55.78512,
    340.90909,
    199.17355
   ]
  }
 },
 "647": {
  "chart": {
   "box": [
    40.08264,
    55.78512,
    321.07438,
    142.14876
   ]
  }
 },
 "705": {
  "chart": {
   "box": [
    23.96694,
    55.78512,
    310.7438,
    154.54545
   ]
  }
 }
};
const book=JSON.parse(gunzipSync(fs.readFileSync(new URL('../performance.json.gz',import.meta.url))));
const core=createPerformance(book);
const matches=(p,m)=>Object.values(a[p]).some(({box:[l,t,r,b]})=>m.boxes.every(([x,y,w,h])=>x>=l&&y>=t&&x+w<=r&&y+h<=b));
const active=['737-300@20000','737-300@22000','737-300W@22000','737-500@18500','737-500@20000','737-500W@18500'];
test('exact Maneuver rows choose the original printed RSEP digit and show starred note only in that case',()=>{
 for(const variant of active)for(const flap of [0,1,5,10,15,25])for(const kg of [53070,62823,63000])for(const rsep of [true,false]){
  const r=maneuverLookup(core,variant,{flaps:flap,mass_kg:kg,rsep});
  const t=r.proof_tables[0],m=maneuverChart(t,t.node.page,[t.node]);
  assert.ok(m,JSON.stringify([variant,flap,kg,rsep]));
  assert.match(m.marks[0].label,new RegExp(r.kias+' KIAS'));
  assert.equal(m.marks[0].boxes.length,(flap===5||flap===10)&&!rsep?4:3);
  assert.ok(matches(t.node.page,m.marks[0]),JSON.stringify([variant,flap,kg,rsep]));
 }
});
test('Flaps 30/40 follows the actual printed VREF referral before looking up VREF',()=>{
 for(const variant of active)for(const flap of [30,40]){
  const r=maneuverLookup(core,variant,{flaps:flap,mass_kg:50000,rsep:true});
  assert.equal(r.proof_tables.length,2);
  const t=r.proof_tables[0];assert.equal(t.name,'maneuver_vref_referral');
  assert.match(maneuverChart(t,t.node.page,[t.node]).marks[0].label,new RegExp('VREF '+flap));
  assert.equal(r.proof_tables[1].name,'vref_f'+flap);
 }
});
test('all printed weights in four VREF plates align with all three dedicated flap columns',()=>{
 let n=0;
 for(const t of Object.values(book.tables).filter(t=>t.name.startsWith('vref_f')&&[428,604,647,705].includes(t.records[0].at(-2)))) {
  for(const [mass_kg,kias,page] of t.records) {
   const m=additionalVrefChart(t,page,[{coords:{mass_kg},values:[kias]}]);
   assert.ok(m&&matches(page,m.marks[0]));n++;
  }
 }
 assert.equal(n,84);
});
