const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),Module=require('node:module');
const repo=path.resolve(__dirname,'..');
const Core=require(repo+'/engine/flight/flight-scenario-core-v1.js');
const FCC=require(repo+'/engine/afds/fcc-flight-guidance-v1.js');
const FMC=require(repo+'/engine/afds/fmc-training-guidance-v1.js');
const mcp={power:true,modes:{autopilot:'CMD_A',lateral:'LNAV'},axisControl:{roll:'CMD'},values:{heading:90}};
const fix={ident:'TEST',lat:35,lon:50.5},source={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{geometries:{}}};
const d=(a,b)=>((b-a+540)%360)-180,norm=x=>(x+360)%360,t=Math.PI/180;
function replay(dir,off,kind,altitudeFt,nominalIAS,windKt=0){
 const sign=dir==='R'?1:-1,hdg=norm(90+sign*off);
 const hold={...fix,origin:'OIMM',dest:'OIII',inbound:90,dir};
 const pos=(h,n)=>({lat:fix.lat+Math.cos(h*t)*n/60,lon:fix.lon+Math.sin(h*t)*n/(60*Math.cos(fix.lat*t))});
 const session={routeActivated:true,routeRevision:1,active:{ORIGIN:'OIMM',DEST:'OIII',TO1:'TEST',VIA1:'DIRECT',HOLD_1:JSON.stringify(hold)},
 activeNavFixEvidence:{ORIGIN:pos(hdg,-4),TO1:fix}};
 const fmc=FMC.create(),fcc=FCC.createState();
 let flight=Core.newScenario({airport:'OIMM',preset:'MANUAL',airborne:true,...pos(hdg,-.68),headingDeg:hdg,altitudeFt,speedKt:nominalIAS,windKt,windFromDeg:40,vsFpm:0});
 let pOut=null,outSecs=null,bank=0,estBank=25,lap=false,sec=null,phases=[],trackError=null,pathError=null,last=null,pastOnTrackSecs=0;
 for(let i=0;i<8000;i++){
  const nav=fmc.evaluate(session,source,flight,mcp,{power:true,positionValid:true,variation:0,adcValid:false});
  if(nav.hold?.active){
   assert.equal(nav.hold.entry,kind);
   const p=nav.hold.phase;
   if(p==="ENTRY OUTBOUND"){pOut??=i*.15;}else if(pOut!==null&&outSecs===null)outSecs=i*.15-pOut;
   if(phases.at(-1)!==p)phases.push(p);
   bank=Math.max(bank,Math.abs(flight.bankDeg));estBank=nav.hold.maxBankDeg??25;
   last=nav;sec??=i*.15;
   if(p==='INBOUND'&&nav.hold.lap===0&&nav.distanceNm>.15&&nav.distanceNm<1){trackError=Math.abs(d(flight.trueTrackDeg,90));pathError=Math.abs(nav.crossTrackNm);if(trackError<10&&pathError<.15)pastOnTrackSecs+=.15;}
   if(nav.hold.lap===1){lap=true;sec=i*.15-sec;break;}
  }
  const c=FCC.evaluate(fcc,mcp,flight,nav);
  for(const a of c.actions.filter(a=>['HEADING','BANK_LIMIT'].includes(a.type)))flight=Core.command(flight,{...a,source:'FCC_CMD'});
  flight=Core.step(flight,.15);
 }
 return {outSecs,dir,kind,altitudeFt,nominalIAS,windKt,lap,sec,bank,estBank,trackError,pathError,pastOnTrackSecs,inboundCaptureNm:last?.hold.inboundCaptureNm,phases};
}
const test=require('node:test');
test('native FMC HOLD execution captures inbound rather than heading for fix, both turn senses and all entry sectors',()=>{
 for(const dir of ['R','L'])for(const [off,k] of [[15,'DIRECT'],[-95,'PARALLEL'],[150,'TEARDROP']]){
  for(const [alt,ias,w] of [[7800,210,0],[16000,220,16]]){
   const b=replay(dir,off,k,alt,ias,w);
   assert.ok(b.lap,JSON.stringify(b));
   assert.ok(b.phases.includes('INBOUND INTERCEPT')&&b.phases.includes('INBOUND CAPTURE'));
   assert.ok(b.pastOnTrackSecs>=8,JSON.stringify(b));
   assert.ok(b.trackError<3&&b.pathError<.10,JSON.stringify(b));
   assert.ok(b.bank<=25+1e-8,JSON.stringify(b));
   assert.ok(Math.abs(b.outSecs-(alt>14000?90:60))<.5,JSON.stringify(b));
  }
 }
});
const cd=(a,b)=>Math.hypot((a.lat-b.lat)*60,(a.lon-b.lon)*60*Math.cos(a.lat*t));
test('ICAO entry sector senses, outbound track, FL140 cutover, authored time and leg distance',()=>{
 for(const dir of ['R','L'])for(const [off,k] of [[15,'DIRECT'],[-95,'PARALLEL'],[150,'TEARDROP']]){
  const sign=dir==='R'?1:-1,hdg=norm(90+sign*off);
  for(const [altitude,holdOverride,legNm,nominalSec] of [[14000,{},220/60,60],[14001,{},220/40,90],[17000,{time:1.2},4.4,72],[17000,{dist:5},5,null]]){
   const h={...fix,hold:{...holdOverride,dir}},q=FMC.holdEntry(h,90,hdg,220,altitude,25,hdg);
   assert.equal(q.kind,k);assert.equal(q.nominalOutboundSec,nominalSec);
   assert.equal(q.outboundTrack,norm(270-(k==='TEARDROP'?sign*30:0)));
   const i=q.phases.indexOf('ENTRY OUTBOUND');
   assert.ok(i>=1&&!q.unavailable);assert.ok(Math.abs(cd(q.points[i-1],q.points[i])-legNm)<.018);
   assert.ok(q.inboundCaptureNm>.34);
  }
 }
});
test('holding bank follows rate-of-turn limit at low TAS and never exceeds 25 degrees',()=>{
 const slow=FMC.holdTurnBank(120),fast=FMC.holdTurnBank(240);
 assert.ok(slow<25);assert.equal(fast,25);
 assert.ok(Math.abs(9.80665*Math.tan(slow*t)/(120*.514444)/t-3)<1e-8);
});
