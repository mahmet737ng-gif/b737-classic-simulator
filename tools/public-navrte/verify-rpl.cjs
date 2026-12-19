'use strict';
// Run on the emitted client, not a second implementation of DEP/ARR.
const assert=require('node:assert/strict'),vm=require('node:vm');
const expected='OIAA OIAW OIBK OICC OIFM OIGG OIIE OIII OIKB OIKK OIKQ OIMM OIMS OISS OITT OIZC'.split(' ');
function verify(json,source){
 const data=JSON.parse(String(json)),sandbox={module:{exports:{}},URL};
 vm.runInNewContext(String(source),sandbox);
 const c=sandbox.module.exports.createCatalog(data);
 assert.deepEqual(Object.keys(c.airports).sort(),expected);
 assert.deepEqual(data.rpl_scope.terminal_airports,expected);
 assert.deepEqual(data.rpl_scope.roles,['ORIGIN','DESTINATION','ALTERNATE']);
 assert.equal(Object.keys(data.rpl_scope.terminal_upload_sha256).length,12);
 const counts={airport:0,runway:0,SID:0,STAR:0,APP:0};
 for(const a of expected){
  const airport=c.request('/api/cdu/airport?icao='+a);assert.equal(airport.icao,a);counts.airport++;
  assert.ok(airport.runways.length>=2);counts.runway+=airport.runways.length;
  for(const r of airport.runways)assert.ok([r.threshold_lat,r.threshold_lon,r.airport_elevation_ft].every(Number.isFinite));
  for(const kind of ['SID','STAR','APP']){
   const base='airport='+a+'&kind='+kind;
   const items=c.request('/api/cdu/catalog?'+base).items;
   assert.ok(items.length>0,a+' '+kind);counts[kind]+=items.length;
   for(const p of items){
    assert.ok(p.runways.length>0,a+' '+p.ident);
    for(const runway of p.runways){
     const result=c.request('/api/cdu/procedure?'+base+'&ident='+p.ident+'&runway='+runway);
     assert.equal(result.fmc_executable,false);
     assert.ok(result.rawLegs.length,base+' '+p.ident+' '+runway);
     if(kind==='APP')assert.equal(result.rawLegs.at(-1)?.Name,'RW'+runway);
    }
   }
  }
 }
 assert.throws(()=>c.request('/api/cdu/airport?icao=OIZH'),/AIRPORT NOT IN NAV DATA/);
 const awz=c.request('/api/cdu/procedure?airport=OIAW&kind=APP&ident=VDMZ12&runway=12&transition=AWZ1');
 assert.ok(awz.rawLegs.some(x=>x.Type==='DmeIntc'&&x.Speed==='220'));
 assert.ok(awz.missedRawLegs?.length>0);
 const vectors=c.request('/api/cdu/procedure?airport=OIIE&kind=SID&ident=IKA1A&runway=29L');
 assert.ok(vectors.rawLegs.some(x=>x.Type==='Discontinuity'&&x.Name==='(VECTORS)'));
 return counts;
}
module.exports={verify};
