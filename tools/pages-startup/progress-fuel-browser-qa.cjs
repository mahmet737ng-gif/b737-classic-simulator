'use strict';
// Local fixtures exercise deployed flight-model → computed FMC → both CDU owners
// without writing simulated flight or fuel values into the live cockpit network.
async function verifyProgressFuel(page){
 const assert=require('node:assert/strict');
 await page.waitForFunction(()=>window.B737FmcTrainingGuidanceV1?.compile&&window.B737AvionicsFmcComputerV1?.project&&
  ['CAPT','FO'].every(s=>document.getElementById('cduFrame'+s)?.contentWindow?.CDU_CH11_ROUTE_PAGES?.view),null,{timeout:30000});
 const result=await page.evaluate(()=>{
  const t=window.B737FmcTrainingGuidanceV1,f=window.B737AvionicsFmcComputerV1;
  const start={lat:36.23,lon:59.66},end={ident:'OIII',lat:35.69,lon:51.31,elevationFt:3962};
  const now=Date.UTC(2026,11,18,20,45);
  const a={ORIGIN:'OIMM',DEST:'OIII',FLIGHT:'SHI4311',TO1:'TEST1',TO2:'TEST2',TO3:'OIII',CRZ_ALT:'FL290',CI:'40',ZFW:'45',RESERVES:'2'};
  const s={routeActivated:true,routeRevision:3,active:a,pending:{},stagedRoute:{},activeNavFixEvidence:{ORIGIN:{ident:'OIMM',...start,elevationFt:3260},TO1:{ident:'TEST1',lat:36.3,lon:58},TO2:{ident:'TEST2',lat:36.1,lon:54},TO3:end,DEST:end}};
  const src={connected:true,activeContext:{origin:'OIMM',destination:'OIII'},active:{geometries:{},selections:{}}};
  const frame={...start,altitudeFt:4200,airborne:true,trueHeadingDeg:265,tasKt:255,gsKt:255,iasKt:240,vsFpm:2000,elapsedSec:10};
  const c={power:true,positionValid:true,adcValid:true,engines:2,fuelKg:5900,forecastPhase:'CLIMB',fuelFlowKgHr:4050,utcMs:now,variation:5,forecastAir:{pressureAltitudeFt:4200,satC:8,windKt:25,windFromDeg:270}};
  const g=t.create().evaluate(s,src,frame,{altitude:29000},c),p=g.performance;
  const key=f.planKey(s),record=(topic,value)=>({topic,quality:'VALID',origin:'TRAINING_SCENARIO',value});
  const read=topic=>{
   if(topic==='electrical.fmcFeeds')return record(topic,{FMC1:{feed:'PRESENT'}});
   if(topic==='navigation.gps1')return record(topic,{lat:frame.lat,lon:frame.lon,fixValid:true,gsKt:255,trackDeg:265,windKt:25,windFromDeg:270});
   if(topic==='crew.flightplan')return record(topic,{origin:'OIMM',dest:'OIII',active:true,routeRevision:3,planKey:key});
   if(topic==='fuel.quantity')return record(topic,{totalKg:5900});
   if(topic==='fmc.guidance')return record(topic,{...g,observedAtMs:Date.now()});
   return {quality:'UNKNOWN'};
  };
  const computed=f.project({read});
  const out=['CAPT','FO'].map(seat=>{
   const w=document.getElementById('cduFrame'+seat).contentWindow;
   const pageInputs=f.pageInputs(record('fmc.computed',computed),s);
   const v=w.CDU_CH11_ROUTE_PAGES.view({...s,page:'PROG',subpage:1,fmcPageInputs:pageInputs,chapter11RoutePages:true});
   const fields=[1,2,3].map(i=>v.rows[i].progressColumns.values.map(x=>x.text));
   return {seat,fields,total:v.rows[4].valueR};
  });
  const w=t.routeForecast(t.compile(s,src),0,frame,{...c,forecastAir:{...c.forecastAir,windFromDeg:90}});
  const missing={...s,active:{...a,TO3:''}};
  const m=t.routeForecast(t.compile(missing,src),0,frame,c);
  return {quality:p.quality,verified:p.progressTerminalVerified,tailKg:w.requiredFuelKg,headKg:p.requiredFuelKg,
   missingTerminal:m.progressTerminalVerified,authority:computed.guidance.canCommandAircraft,out,fuelSources:p.fuelSources};
 });
 assert.equal(result.quality,'TRAINING_ESTIMATE');assert.equal(result.verified,true);assert.equal(result.missingTerminal,false);
 assert.equal(result.authority,false);assert.ok(result.headKg>result.tailKg);assert.ok(result.fuelSources.includes('NEAR_TERM_MEASURED_FLOW_BLEND'));
 const [c,f]=result.out;assert.deepEqual(c.fields,f.fields);assert.equal(c.total,'5.9');
 for(const s of result.out){
  assert.deepEqual(s.fields.map(a=>a[0]),['TEST1','TEST2','OIII']);
  assert.ok(+s.fields[0][1]>0&&+s.fields[0][1]<+s.fields[1][1]&&+s.fields[1][1]<+s.fields[2][1]);
  assert.ok(5.9>+s.fields[0][3]&&+s.fields[0][3]>+s.fields[1][3]&&+s.fields[1][3]>+s.fields[2][3]);
  assert.ok(s.fields.every(a=>/^\d{4}Z$/.test(a[2])));
 }
 console.log('LIVE_UNIFIED_PROG_FUEL_PREDICTION '+JSON.stringify(result));
}
module.exports={verifyProgressFuel};
