import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {qrhTitle,landingLabels,landingGroups} from '../qrh-titles.mjs';
import {landingGroup} from '../pi_v094.mjs';
import {groupOperations,splitChart,chartAxes,automaticPrimary,n1BleedInput} from '../qrh-entry-ui.mjs';
const read=n=>JSON.parse(gunzipSync(readFileSync(new URL('../'+n+'.json.gz',import.meta.url))));
const source=readFileSync(new URL('../calculator.mjs',import.meta.url),'utf8');
const allowed=new RegExp(source.match(/const rawAllowed=\/(.+)\/;/)[1]);
const fixed=['brake','coolBti','taxi','drift','driftRange','driftTime','oeiCapability','oeiFuel','gear','route:gear','route:diversion','pmcWeight','pmcObstacle','pmcSpeed','maneuver',...['CLB','GA','MCT_INITIAL','MCT_OEI'].map(k=>'n1:'+k),...landingGroups.map(k=>'landing:'+k)];
const make=(id,v)=>({id,...qrhTitle(id,v)});
test('each printed heading is listed once per section while every selectable QRH operation remains reachable',()=>{
 const inputs=['performance','batch10','drift089','pmc089','n1_review090','route103','oei-cruise103','uas300-103'].flatMap(f=>Object.values(read(f).tables??{}));
 for(const v of [...new Set(inputs.map(t=>t.variant))]){
  const ids=new Set([...fixed,...inputs.filter(t=>t.variant===v&&allowed.test(t.name)&&!t.records.some(r=>typeof r.at(-1)!=='string'||/approx|trace_partial|estimate/.test(r.at(-1)))).map(t=>'raw:'+t.name)]);
  const grouped=groupOperations([...ids].map(id=>make(id,v)));
  const keys=grouped.map(g=>g.section+' / '+g.heading);
  assert.equal(new Set(keys).size,keys.length);
  assert.equal(grouped.flatMap(g=>g.entries).length,ids.size);
  for(const g of grouped){
   assert.ok(g.heading&&!g.heading.includes('_'));
   const labels=g.entries.map(e=>chartAxes.map(([key])=>e[key]??'').join(' / '));
   assert.equal(new Set(labels).size,labels.length,v+' / '+g.heading+' / '+labels.join(', '));
  }
 }
});
test('long printed table details are split into distinct kinds, including the complete cooling calculation',()=>{
 const r=splitChart(make('raw:brake_two_ab3'));
 assert.deepEqual(chartAxes.map(([key])=>r[key]),['Adjusted Brake Energy Per Brake','Two Engine Detent Reverse Thrust','AUTOBRAKE 3',undefined]);
 assert.equal(splitChart(make('brake')).chart,'Cooling Time (Minutes)');
 assert.equal(splitChart(make('raw:uas_cruise_M073')).chart,'Cruise (.73M)');
 assert.equal(splitChart(make('raw:bleed_CLB_packs_off')).correction,'ENGINE BLEED TO PACKS OFF');
});
test('every reviewed landing source row remains uniquely reachable by subtype / surface / braking',()=>{
 const rows=read('landing090').rows;
 for(const v of new Set(rows.map(r=>r.variant))){
  const entries=rows.filter(r=>r.variant===v);
  const keys=entries.map(r=>{
   const g=landingGroup(r.condition),l=landingLabels(r,g);
   assert.ok(!l.title.includes('_'));
   return [g,l.chart,l.surface,l.braking].join(' / ');
  });
  assert.equal(new Set(keys).size,keys.length,v+' duplicated landing rows');
 }
 assert.equal(landingLabels(rows[0],'normal').chart,'Flaps 15');
 const antiskid=rows.find(r=>r.variant==='737-500@18500'&&landingGroup(r.condition)==='antiskid_inop');
 assert.equal(landingLabels(antiskid,'antiskid_inop').chart,'Flaps 15');
});

test('all four N1 headings use the base operation; correction lookups remain out of the picker',()=>{
 for(const mode of ['CLB','GA','MCT_INITIAL','MCT_OEI']){
  const name='n1:'+mode;
  const byHeading=groupOperations([make(name,'737-500@18500')])[0];
  assert.equal(automaticPrimary(byHeading).id,name);
  assert.equal(byHeading.entries.length,1);
 }
 assert.equal(allowed.test('bleed_CLB_packs_off'),false);
 assert.equal(allowed.test('bleed_GA_wing_ai_OEI'),false);
 assert.equal(automaticPrimary({entries:[make('brake')]}),null);
});
test('N1 controls translate only the applicable anti-ice selection, preserving the pack setting',()=>{
 assert.deepEqual(n1BleedInput('CLB',{anti_ice:'off',packs:'AUTO'}),{packs:'AUTO',engine_ai:false,wing_ai:false});
 assert.deepEqual(n1BleedInput('CLB',{anti_ice:'engine',packs:'HIGH'}),{packs:'HIGH',engine_ai:true,wing_ai:false});
 assert.deepEqual(n1BleedInput('MCT_OEI',{anti_ice:'engine_wing',packs:'AUTO'}),{packs:'AUTO',engine_ai:true,wing_ai:true});
 assert.deepEqual(n1BleedInput('GA',{wing_ai:true,packs:'OFF',engines:1}),{packs:'OFF',engines:1,engine_ai:false,wing_ai:true});
});
