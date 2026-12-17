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

test('completed HOLD preserves advanced pinned owner keys and invalidates revision on both peers',()=>{
 const {create,apply}=require('./cdu-session.js'),hub=create();
 const h=JSON.stringify({ident:'FIXA',exit:true});
 const a={active:{HOLD_1:h},pending:{},stagedRoute:{},routeActivated:true,routeRevision:3,fixInfo:{1:{ident:'FIXA'}},page:'HOLD',scratch:'A'};
 const b={active:{},pending:{},page:'LEGS',scratch:'B'};
 const attach=(seat,s)=>hub.attach(seat,{read:()=>s,write:x=>apply(s,x),refresh(){}});
 attach('CAPT',a);attach('FO',b);
 assert.equal(hub.completeHold({key:'HOLD_1',ident:'FIXA',expected:h}),true);
 assert.equal(a.active.HOLD_1,undefined);assert.equal(b.active.HOLD_1,undefined);
 assert.equal(a.routeRevision,4);assert.equal(b.routeRevision,4);assert.equal(b.scratch,'B');assert.equal(b.fixInfo[1].ident,'FIXA');
 assert.equal(hub.revision(),1);
});
