'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const {install,owners,evidence,createRecovery,patchFcc}=require('./overlay.cjs');
const rec=(primary,secondary='UNKNOWN',quality='VALID')=>({quality,value:{FMC1:{feed:primary},FMC2:{feed:secondary}}});
const air={quality:'VALID',value:{onGround:false}},ground={quality:'VALID',value:{onGround:true}};
test('confirmed shared-feed interruption only; a hot spare or stale source cannot reset the CDU',()=>{
 assert.equal(evidence(rec('ABSENT','PRESENT')),'PRESENT');
 assert.equal(evidence(rec('ABSENT','ABSENT','STALE')),'UNKNOWN');
 assert.equal(evidence(rec('ABSENT')),'UNKNOWN');
 const f=createRecovery();
 f(rec('ABSENT','ABSENT'),ground,0); // Cold and dark is not a running FMC loss.
 assert.equal(f(rec('PRESENT'),ground,20000),null);
 f(rec('ABSENT','ABSENT'),ground,22000);
 assert.equal(f(rec('PRESENT'),ground,31999),null);
 f(rec('ABSENT','ABSENT'),ground,40000);
 assert.equal(f(rec('PRESENT'),ground,50000),'GROUND_RESET');
});
test('airborne 10s boundary, retained data and late validated air/ground',()=>{
 const f=createRecovery();
 f(rec('PRESENT'),air,0);f(rec('ABSENT','ABSENT'),air,1000);
 assert.equal(f(rec('PRESENT'),air,11000),null);
 f(rec('ABSENT','ABSENT'),air,12000);
 assert.equal(f(rec('PRESENT'),null,22001),null);
 assert.equal(f.awaitingPhase(),true);
 assert.equal(f(rec('PRESENT'),air,22500),'REJOIN_REQUIRED');
 assert.equal(f.awaitingPhase(),false);
});
test('deployed renderer and both CDI sessions receive the long interruption command without deleting the airborne plan', {skip:!process.env.S32_RUNTIME},()=>{
 const bytes=new Map(Object.values(owners).map(f=>[f,fs.readFileSync(path.join(process.env.S32_RUNTIME,path.basename(f)))]));
 install(bytes);
 const session=bytes.get(owners.session).toString();
 const i=session.indexOf('/* One shared FMC dataset'),j=session.indexOf('\n}catch(error)',i);
 const ctx={};vm.runInNewContext(session.slice(i,j),ctx);
 const shared=ctx.B737CduSession.create(),capt={active:{ORIGIN:'OIII',DEST:'OIMM'},routeActivated:true,routeRevision:3},fo={};
 let captPaint=0,foPaint=0;
 for(const [seat,local,paint]of [['CAPT',capt,()=>captPaint++],['FO',fo,()=>foPaint++]])shared.attach(seat,{read:()=>local,write:x=>Object.assign(local,x),refresh:paint});
 assert.equal(shared.applyFmcPowerRecovery('REJOIN_REQUIRED'),true);
 assert.equal(fo.active.DEST,'OIMM');assert.equal(capt.fmcPowerRecovery,'REJOIN_REQUIRED');
 assert.equal(shared.applyFmcPowerRecovery('REJOIN_EXECUTED'),true);
 assert.equal(capt.fmcPowerRecovery,null);
 assert.equal(shared.applyFmcPowerRecovery('GROUND_RESET'),true);
 assert.deepEqual(Object.keys(fo.pending),[]);assert.equal(capt.active.DEST,'');assert.equal(fo.routeActivated,false);
 assert.equal(captPaint,4);assert.equal(foPaint,4);
 assert.match(String(bytes.get(owners.cdu)),/SELECT ACTIVE WPT\/LEG/);
 assert.match(String(bytes.get(owners.route)),/state|fmcPowerRecoveryPending/);
});
test('restored airborne FMC cannot recapture without a new correctly executed Direct-To',()=>{
 const {bridge}=require('./overlay.cjs');
 let now=0,feed=rec('PRESENT'),serial=7;
 const a={active:{ORIGIN:'OIII',DEST:'OIMM'},routeRevision:3,routeActivated:true};
 const source=()=>({active:{directTo:{serial,origin:'OIII',destination:'OIMM',target:{ident:'KAKAK',lat:35,lon:51}}}});
 const flow=bridge({
  performance:{now:()=>now},queueMicrotask:fn=>fn(),addEventListener(){},setInterval(){},
  B737UnifiedAvionicsNetworkV1:{getSignalView:t=>t==='electrical.fmcFeeds'?feed:air,subscribe(){}},
  B737UnifiedFmc:{snapshot:()=>a,applyFmcPowerRecovery:r=>{a.fmcPowerRecovery=r==='REJOIN_EXECUTED'?null:r}},
  B737CduSgRouteV1:{snapshot:source}
 });
 assert.equal(flow.allowRoute(a,source()),true);
 now=100;feed=rec('ABSENT','ABSENT');assert.equal(flow.allowRoute(a,source()),false);
 now=10300;feed=rec('PRESENT');assert.equal(flow.allowRoute(a,source()),false);
 assert.equal(a.fmcPowerRecovery,'REJOIN_REQUIRED');assert.equal(a.active.DEST,'OIMM');
 a.routeRevision++;assert.equal(flow.allowRoute(a,source()),false,'non-direct EXEC is insufficient');
 serial++;const wrong=source();wrong.active.directTo.destination='OISS';
 assert.equal(flow.allowRoute(a,wrong),false);
 assert.equal(flow.allowRoute(a,source()),true);assert.equal(a.fmcPowerRecovery,null);
});
