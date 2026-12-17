import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {gunzipSync as gz} from 'node:zlib';
const upstream=process.env.QRH_CALC_DIR??new URL('../',import.meta.url).pathname;
const {createPerformance}=await import(upstream+'/performance.mjs');
const a=JSON.parse(gz(read(process.env.QRH_UAS_FILE??new URL('../uas300-103.json.gz',import.meta.url)))),base=JSON.parse(gz(read(upstream+'/performance.json.gz')));
const c=createPerformance({...base,tables:{...base.tables,...a.tables}});
test('UAS variant tables replay all 351 visually re-read cells',()=>{
 let n=0;
 for(const [id,t] of Object.entries(a.tables)){assert(!base.tables[id]);for(const r of t.records){assert.deepEqual(Object.values(c.lookup(t.variant,t.name,Object.fromEntries(t.axes.map((k,i)=>[k,r[i]]))).values),r.slice(t.axes.length,-2));n++;}}
 assert.equal(n,351);
});
test('22K go-around is sourced while 20K remains withheld',()=>{
 for(const v of ['737-300W@20000','737-300@20000'])assert.throws(()=>c.lookup(v,'uas_go_around',{mass_kg:32000,alt_ft:0}),/NO_TABLE/);
 assert.equal(c.lookup('737-300W@22000','uas_go_around',{mass_kg:32000,alt_ft:0}).values.pitch_deg,25.5);
 assert.equal(c.lookup('737-300W@20000','uas_final_f30',{mass_kg:48000}).values.kias,141);
});
