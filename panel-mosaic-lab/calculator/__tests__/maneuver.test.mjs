import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createPerformance} from '../performance.mjs';
import {maneuverLookup} from '../maneuver.mjs';
const db=JSON.parse(gunzipSync(readFileSync(new URL('../performance.json.gz',import.meta.url))));
const core=createPerformance(db);
test('maneuver uses inclusive limits, RSEP and variant-specific reference',()=>{
 const v='737-500@18500';
 assert.equal(maneuverLookup(core,v,{flaps:5,mass_kg:53070,rsep:false}).kias,180);
 assert.equal(maneuverLookup(core,v,{flaps:5,mass_kg:53071,rsep:false}).kias,190);
 assert.equal(maneuverLookup(core,v,{flaps:0,mass_kg:62823,rsep:true}).kias,220);
 assert.equal(maneuverLookup(core,v,{flaps:0,mass_kg:62824,rsep:true}).kias,230);
 assert.equal(maneuverLookup(core,v,{flaps:30,mass_kg:50000,rsep:true}).selection,'VREF30');
 assert.throws(()=>maneuverLookup(core,'737-300W@20000',{flaps:0,mass_kg:50000,rsep:true}),/NO_TABLE/);
});
