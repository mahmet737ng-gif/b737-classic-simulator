import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {qrhSources,loadQrhStartup} from '../qrh-startup.mjs';
import {renderResultCards} from '../result-cards.mjs';
import {resultMetrics} from '../result-summary.mjs';

test('Pages package returns all nine source datasets in one request with bytes decoded faithfully',async()=>{
 const fixtures=Object.fromEntries(qrhSources.map((n,i)=>[n,{rows:[[i,-(i+1),0,'Not available']],meta:{source:n}}]));
 const dir=mkdtempSync(join(tmpdir(),'qrh-boot-test-'));
 try{
  for(const [name,value] of Object.entries(fixtures))writeFileSync(join(dir,name+'.json.gz'),gzipSync(JSON.stringify(value)));
  execFileSync(process.execPath,[new URL('../../../tools/build-calculator-startup.mjs',import.meta.url).pathname,dir]);
  const bytes=readFileSync(join(dir,'qrh-startup-117.json.gz'));
  assert.deepEqual(JSON.parse(gunzipSync(bytes)),fixtures);
  const hits=[];
  const data=await loadQrhStartup({retry:'attempt',fetcher:async url=>{hits.push(url);return new Response(bytes);}});
  assert.deepEqual(data,qrhSources.map(n=>fixtures[n]));
  assert.deepEqual(hits,['./qrh-startup-117.json.gz?retry=attempt']);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('handles a missing local package without masking a real server error or a timeout',async()=>{
 const urls=[];
 const data=await loadQrhStartup({fetcher:async u=>{urls.push(u);return urls.length===1?new Response(null,{status:404}):Response.json({u});}});
 assert.equal(data.length,9);assert.equal(urls.length,10);
 await assert.rejects(loadQrhStartup({fetcher:async()=>new Response(null,{status:503})}),/HTTP 503/);
 await assert.rejects(loadQrhStartup({timeoutMs:5,fetcher:(_,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason)))}),/timed out/);
 await assert.rejects(loadQrhStartup({fetcher:async()=>Response.json({performance:{}})}),/Incomplete/);
});
function node(tag='main'){return {tag,dataset:{},children:[],textContent:'',append(...kids){this.children.push(...kids)}}}
test('distinct Driftdown values are equal result cards and units stay attached',()=>{
 const box=node(),doc={createElement:node};
 renderResultCards(box,resultMetrics('drift',{kias:212.9,level_ft:18940}),doc);
 assert.deepEqual(box.children[0].children.map(c=>[c.className,c.dataset.metric,c.children[1].className,c.children[1].textContent,c.children[1].children[0].textContent]),[
  ['calc-result-card','kias','result','212.9',' kt'],['calc-result-card','level_ft','result','18,940',' ft']
 ]);
 const landing=node();
 renderResultCards(landing,resultMetrics('landing:normal',{distance_ft:3385,distance_m:1031.748}),doc);
 assert.equal(landing.children[0].children.length,1);
 assert.equal(landing.children[0].children[0].children[2].textContent,'Metric equivalent: 1,031.748 m');
 const blocked=node();renderResultCards(blocked,resultMetrics('brake',{zone_actions:{},ground_min:123}),doc);assert.equal(blocked.children.length,0);
});

test('engine ratings use K for all 4 display formats without changing lookup identifiers',async()=>{
 const {aircraftLabel}=await import('../aircraft-labels.mjs');
 for(const [suffix,display] of [['18500','18.5K'],['20000','20K'],['22000','22K'],['23500','23.5K']]){
  assert.equal(aircraftLabel('737-300W@'+suffix),'737-300W / '+display);
 }
 assert.equal(aircraftLabel('737-500'),'737-500');
});
