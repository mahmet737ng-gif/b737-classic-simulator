import {test} from 'node:test';
import assert from 'node:assert/strict';
const path=new URL('../',import.meta.url).href;
const {pmcWeight,pmcObstacle,pmcSpeed,reviewedPmcTables}=await import(path+'pmc_review088.mjs');
const source=(await import('../pmc-off-source.mjs')).pmcSource;
test('seven independent QRH pages verify all published PMC OFF takeoff adjustment cells',()=>{
 let verified=0,withheld=0;
 for(const [v,s] of Object.entries(source.variants)){
  assert.equal(reviewedPmcTables.variants[v][0],s.pdf_page);
  const a=s.altitude_threshold_ft,t=s.temperature_threshold_c, high=s.higher_includes_boundary;
  const alts=high?[a-1,a]:[a,a+1];
  for(let i=0;i<4;i++){
   const x={flaps:5,alt_ft:alts[i>>1],oat_c:i%2===0?t+1:t};
   const w=pmcWeight(v,x);
   assert.deepEqual(Object.values(w.delta_kg),s.weight_rows_kg[i].map(c=>c.value));
   verified+=5;
   const cols=s.group==='300_20'?(i>>1):i;
   const values=Object.values(s.speed_rows_kias).map(row=>row[cols]?.value??null);
   const p=pmcSpeed(v,x);
   if(values.every(x=>x===null)){assert.equal(p.status,'NO_PRINTED_VALUE');assert.equal(p.delta_kt,null);withheld+=3}
   else{assert.deepEqual(Object.values(p.delta_kt),values);verified+=3}
  }
  for(const [n,...adj] of s.obstacle_rows_kg){
   for(const [j,c] of adj.entries()){
    const out=pmcObstacle(v,{flaps:5,alt_ft:alts[j],normal_limit_kg:n.value});
    assert.equal(out.delta_kg,c.value);verified++;
   }
  }
 }
 assert.equal(verified,244); // 140 weight + 50 obstacle + 54 speed (12 repeated altitude-only).
 assert.equal(withheld,30);
});
test('source-adjustment trace reaches exact published cells, not upper blank cells',async()=>{
 const {chartSpecs,selectPlate}=await import(path+'chart-map.mjs');
 for(const [v,s] of Object.entries(source.variants)){
  const alt=s.altitude_threshold_ft-1;
  const atlas={pages:{[s.pdf_page]:{chart:{box:[0,0,396,612]},'pmc-speed':{box:[0,300,396,540]}}}};
  const r=pmcSpeed(v,{flaps:5,alt_ft:alt,oat_c:s.temperature_threshold_c},{trace:true});
  const specs=chartSpecs(r);
  assert.equal(specs[0].marks.length,3);
  assert.ok(selectPlate(atlas,specs[0],'pmcSpeed',''));
  assert.equal(pmcWeight(v,{flaps:5,alt_ft:alt,oat_c:s.temperature_threshold_c},{trace:true}).lookup_trace.node.proof_cells.length,5);
  if(s.group!=='300_20')assert.equal(pmcSpeed(v,{flaps:5,alt_ft:s.altitude_threshold_ft+1,oat_c:0},{trace:true}).lookup_trace,undefined);
 }
});
