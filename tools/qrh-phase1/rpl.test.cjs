'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const api=require('./runtime.js');
const catalog=require('./catalog.json');
const find=id=>catalog.cases.find(x=>x.id==='qrh06-'+id);
const row={id:'RPL-TEST-1',pdfPage:2,tableRow:1,callsign:'SHI9990',aircraft:'B733',origin:'OIMM',destination:'OIAW',
 route:'ABC A11 DEF/N0456F330 B22 GHI C33 JKL',sid:'ABC1A',star:'JKL1B',speed:'N0450',level:'F320',
 segments:[{entry:'ABC',exit:'DEF',airway:'A11',speed:'N0450',level:'F320'},{entry:'DEF',exit:'GHI',airway:'B22',speed:'N0456',level:'F330'},{entry:'GHI',exit:'JKL',airway:'C33',speed:'N0456',level:'F330'}],
 legs:[{from:'ABC',to:'DEF',airway:'A11',a:[36,59],b:[35,58],speed:'N0450',level:'F320'},{from:'DEF',to:'GHI',airway:'B22',a:[35,58],b:[34,55],speed:'N0456',level:'F330'},{from:'GHI',to:'JKL',airway:'C33',a:[34,55],b:[31,48],speed:'N0456',level:'F330'}]};
const source={serial:'TEST',validFrom:'2000-01-01',validUntil:'2000-01-02'};
const bank={schema:'unified-qrh-rpl-v1',source,rows:[row,{...row,id:'RPL-TEST-2'},{...row,id:'RPL-TEST-3',callsign:'SHI9991'},{...row,id:'RPL-TEST-4',aircraft:'B735'}]};
test('rejects mixed step speeds and unverified coordinate discontinuity',()=>{
 assert.equal(api.validateRpl(bank),bank);
 const bad=structuredClone(bank);bad.rows[0].legs[1].speed='N0450';assert.throws(()=>api.validateRpl(bad),/geometry/);
 const gap=structuredClone(bank);gap.rows[0].legs[1].a[0]+=1;assert.throws(()=>api.validateRpl(gap),/geometry/);
});
test('chooses a whole matched plan without weighting duplicate days, then loads filed step values',()=>{
 const x=find('bleed-trip-off'),pool=api.rplCandidates(x,bank);
 assert.equal(pool.length,2);
 const y=api.assignRpl(x,pool,()=>0);
 assert.equal(y.state.callsign,'SHI9990');assert.equal(y.state.destination,'OIAW');assert.equal(y.state.airway,'B22');
 assert.equal(y.state.altitudeFt,33000);assert.equal(y.state.iasKt,api.casForTas(456,33000));
 assert.equal(api.plan(y).config.altitudeFt,33000);assert.match(y.briefingFa,/DEF/);
 assert.equal(y.cueFa,x.cueFa);
 assert.equal(api.assignRpl(x,pool,()=>0,y.rpl.row.id).state.callsign,'SHI9991');
});
test('keeps phase-specific altitude and start when there is no qualified match',()=>{
 const x=find('cabin-altitude-warning-or-rapid-depressurization');
 assert.equal(api.rplCandidates(x,bank).some(x=>x.relocate),false);
 const z=find('wing-body-overheat-737-400');assert.equal(api.assignRpl(z,api.rplCandidates(z,bank)),z);
});
