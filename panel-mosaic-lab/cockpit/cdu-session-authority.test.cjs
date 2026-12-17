'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create,apply}=require('./cdu-session');
test('central FMC revision and independent CDU UI',()=>{
 const a={active:{ORIGIN:'OIII'},pending:{},page:'RTE',scratch:'A'},b={active:{},pending:{},page:'IDENT',scratch:'B'},hub=create();
 const attach=(seat,s)=>hub.attach(seat,{read:()=>s,write:v=>apply(s,v),refresh(){}});
 const capt=attach('CAPT',a),fo=attach('FO',b);
 a.pending.DEST='OIMM';capt.publish();
 assert.equal(b.pending.DEST,'OIMM');assert.equal(b.scratch,'B');
 b.active.CRZ_ALT='FL350';fo.publish();
 assert.equal(a.active.CRZ_ALT,'FL350');assert.equal(a.page,'RTE');assert.equal(hub.revision(),2);
 fo.publish();assert.equal(hub.revision(),2);
 const snapshot=hub.snapshot();snapshot.active.ORIGIN='TEST';assert.equal(hub.snapshot().active.ORIGIN,'OIII');
});
test('reentrant refresh cannot publish a competing transaction',()=>{
 const a={active:{ORIGIN:'OIII'}},b={active:{}},hub=create();let fo;
 const capt=hub.attach('CAPT',{read:()=>a,write:v=>apply(a,v),refresh(){}});
 fo=hub.attach('FO',{read:()=>b,write:v=>apply(b,v),refresh(){if(fo)fo.publish();}});
 a.active.DEST='OIMM';capt.publish();assert.equal(hub.revision(),1);assert.equal(b.active.DEST,'OIMM');
});
