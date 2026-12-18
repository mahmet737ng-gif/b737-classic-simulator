import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {createYellowAudit} from '../pi_yellow_audit.mjs';
import {extendCooling,readCoolingBTI,sourceHash} from '../brake-cooling.mjs';
import {calculateBrakeChain} from '../brake-chain.mjs';
import {chartSpecs,selectPlate,originalChart} from '../chart-map.mjs';

const read=file=>fs.readFileSync(new URL(file,import.meta.url));
const unzip=file=>JSON.parse(gunzipSync(read("../"+file)));
const base=unzip('performance.json.gz'),batch=unzip('batch10.json.gz');
const {tables:cooling,zones}=extendCooling(batch,sourceHash);
const tables={...base.tables,...cooling};
const core=createPerformance({...base,tables});
const audit=createYellowAudit(base);
const published=process.env.QRH_PATH_ATLAS_DIR;
const atlas=published?{pages:{...JSON.parse(fs.readFileSync(published+'/atlas.json')).pages,...JSON.parse(fs.readFileSync(published+'/extra.json')).pages}}:null;
const variants=['737-500@18500','737-300W@20000','737-500@20000','737-300@20000','737-300@22000','737-300W@22000','737-500W@18500'];
function validate(s,op){
 if(atlas)assert.ok(selectPlate(atlas,s,op,''),`${s.page} ${s.name} missing an original crop`);
 assert.ok(s.marks?.length,`${s.page} ${s.name} lacks marked source`);
 for(const {boxes} of s.marks)for(const b of boxes)assert.ok(b.length===4&&b.every(Number.isFinite)&&b[2]>0&&b[3]>0);
}
test('all seven variants: each numeric brake reference, adjustment, and cooling source cell has original chart geometry',()=>{
 let count=0;
 for(const {variant,name,axes,records} of Object.values(tables).filter(t=>t.name.startsWith('brake_'))){
  for(const record of records){
   if(record.at(-1)!=='visual'&&!/native|visual_provisional|visual_source_reread/.test(record.at(-1)))continue;
   const input=Object.fromEntries(axes.map((a,i)=>[a,record[i]]));
   const trace=core.lookup(variant,name,input,{trace:true}).lookup_trace;
   const s=originalChart(trace);
   assert.ok(s,`${name} ${record.at(-2)} ${JSON.stringify(input)} unmapped`);
   validate(s,'brake');count++;
  }
 }
 assert.equal(count,4179);
});
test('all seven variants: exact BTI, no special action, caution, melt, overlap, and printed gap are distinct paths',()=>{
 for(const v of variants)for(const bti of [1,2.4,2.8,3,3.2,3.6,4.2,4.8,4.85,5.9,6.3,7]){
  const r=readCoolingBTI(tables,zones,v,bti),specs=chartSpecs(r);
  assert.equal(specs.length,1,`${v} / ${bti}`);
  validate(specs[0],'coolBti');
  assert.equal(Boolean(r.ground_min),[2.8,3.2,3.6,4.2,4.8].includes(bti));
 }
});
test('all variants: standalone taxi and linked brake sequence prove the printed taxi-mile rule before cooling',()=>{
 for(const v of variants){
  const taxi=audit.taxiResidual(v,{adjusted_million_ft_lb:10,taxi_miles:1,residual_million_ft_lb:3});
  const specs=chartSpecs(taxi);
  assert.deepEqual(specs.map(s=>s.name),['brake_taxi_note']);
  assert.match(specs[0].value,/14 M ft/);
  validate(specs[0],'taxi');
  const r=calculateBrakeChain(core,audit,zones,v,{category:'A',corrected_kias:100,alt_ft:0,mass_kg:50000,oat_c:0,
   reverse:'none',event:'ab3',taxi_miles:1,residual_million_ft_lb:2,cooling_method:'training',speed_source:'corrected'});
  const slots=chartSpecs(r);
  assert.deepEqual(slots.map(s=>s.name),['brake_reference','brake_none_ab3','brake_taxi_note','brake_cooling_a'],v);
  slots.forEach(s=>validate(s,'brake'));
 }
});
