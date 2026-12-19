'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const api=require('./briefing-route.js');
const a={ident:'DUP',lat:35,lon:51},dup={ident:'DUP',lat:30,lon:51},b={ident:'MID',lat:35.1,lon:51},c={ident:'END',lat:35.2,lon:51};
const item={state:{origin:'OIMM',destination:'OIAW',runway:'31R',callsign:'SHI 1234',airborne:true,lat:35.15,lon:51,fromFix:'MID',toFix:'END',routePlan:[{entry:'DUP',airway:'W6',exit:'END'}]}};
const response=json=>({ok:!!json,json:async()=>json});
function make(){
 const calls=[];
 const w={location:{search:''},B737UnifiedSGSourceGeometryV1:{compile(){}},B737CduSgBridgeV1:{isConnected:()=>true,preloadEnroute:async()=>true,request:async url=>{
  calls.push(url);const u=new URL(url,'https://example.test');
  if(u.pathname.endsWith('/fix'))return response({matches:[dup,a]});
  if(u.pathname.endsWith('/airway-check')){
   const o=Object.fromEntries(u.searchParams);return response({available:true,valid:o.lat==='35',from:o.from,to:o.to,airway:o.airway,source:'OWNER_WPNAVRTE_VERIFIED',points:[a,b,c]});
  }
  return response(null);
 }}};
 return {w,calls};
}
test('route evidence resolves duplicate fix by exact airway and retains unavailable procedures',async()=>{
 const {w,calls}=make(),x=await api.prepare(w,item);
 assert.equal(x.flight,'SHI1234');assert.equal(x.draft.fields.VIA1,'W6');assert.equal(x.draft.fields.TO1,'END');
 assert.equal(JSON.parse(x.draft.fields.QRH_START_LEG).from.ident,'MID');
 assert.equal(x.approach,null);assert.ok(x.warnings.some(x=>x.startsWith('Approach unavailable')));
 assert.equal(calls.filter(x=>x.includes('airway-check')).length,2);
});
test('started airborne leg is refused if not on the exact matching segment',()=>{
 const groups=[{points:[a,b,c]}];assert.equal(api.exactStart({...item.state,lon:51.2},groups),null);
 assert.equal(api.exactStart({...item.state,fromFix:'DUP'},groups),null);
 assert.equal(api.exactStart(item.state,groups).to.ident,'END');
});
test('never overwrites a crew modification or treats a preview as an active RTE',()=>{
 const {w}=make();assert.equal(api.confirm(w,item,{flight:'SHI1234',revision:1}),false);
 w.B737UnifiedFmc={snapshot:()=>({stagedRoute:{DEST:'OIII'}})};assert.throws(()=>api.assertEmpty(w),/already exists/);
 w.location.search='?crewRoom=TEST';return assert.rejects(api.prepare(w,item),/local cockpit/);
});
