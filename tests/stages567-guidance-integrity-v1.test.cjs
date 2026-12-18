'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const G=require('../engine/afds/fmc-training-guidance-v1'),F=require('../engine/afds/fcc-flight-guidance-v1'),P=require('../cdu-standalone-v6/engine/ch11-performance-pages-v1');
const active={ORIGIN:'AAAA',DEST:'BBBB',CRZ_ALT:'FL240',GW_CG:'54/20',FUEL:'5',CI:'40',RESERVES:'2'},s={active,routeActivated:true,routeRevision:1,activeNavFixEvidence:{TO1:{ident:'TEST',lat:35,lon:51}}};
active.TO1='TEST';active.VIA1='DIRECT';
const src={connected:true,activeContext:{origin:'AAAA',destination:'BBBB'},active:{geometries:{'RUNWAY_DEP@AAAA':{fixes:[{lat:35,lon:50}]}}}};
const f={schema:'B737_FLIGHT_SCENARIO_STATE_V1',lat:35,lon:50.1,altitudeFt:14000,radioAltitudeFt:13000,iasKt:250,tasKt:300,gsKt:300,trueHeadingDeg:90,trueTrackDeg:90,airborne:true,elapsedSec:10};
const m={power:true,values:{altitude:14000},modes:{lateral:'LNAV',vertical:'VNAV',autopilot:'CMD_A'},axisControl:{pitch:'CMD',roll:'CMD'}};
const c={power:true,positionValid:true,variation:0,engines:2,fuelKg:5000};
test('executed source context must match even when revision is unchanged',()=>{const t=G.create();a.equal(t.evaluate(s,src,f,m,c).fmcTrackValid,true);const o=t.evaluate(s,{...src,activeContext:{origin:'XXXX',destination:'YYYY'}},f,m,c);a.equal(o.fmcTrackValid,false);a.equal(o.reason,'EXECUTED_NAV_CONTEXT_MISMATCH');a.equal(t.evaluate(s,src,f,m,c).fmcTrackValid,true);});
test('FCC refuses explicit lost capture and respects MCP altitude',()=>{const nav={fmcTrackValid:true,trackDeg:90,lnavEngage:false,fmcVerticalValid:true,vnavEngage:true,vsFpm:-2000,targetKt:250,targetAltitudeFt:9000,vnavMode:'VNAV PTH'};const r=F.evaluate(F.createState(),m,f,nav);a.equal(r.actions.some(x=>x.type==='HEADING'),false);a.equal(r.actions.find(x=>x.type==='ALTITUDE')?.value,14000);});
test('unknown or actual failed propulsion never grants normal VNAV',()=>{for(const engines of [null,0,1])a.equal(G.vertical({performance:active},{},f,m,0,50,5000,{engines}).valid,false);});
test('OEI preview is information-only and LRC never substitutes drift speed',()=>{const q={page:'ENG_OUT',active,pending:{},routeActivated:true,routeRevision:1,engineOutSide:'LT',fmcPageInputs:{engineOut:{actualSide:'LT',options:{LT:{drift:{speedKt:230}}}}}};a.equal(P.view(q).rows[1].valueL,'230KT');q.engineOutSchedule='LRC';a.equal(P.view(q).rows[1].valueL,'');a.equal(Object.keys(q.pending).length,0);});

test('CLB engine-out preview and ERASE preserve shared performance inputs',()=>{const q={page:'CLB',active:{...active},pending:{},scratch:'',fmcPageInputs:{engineOut:{options:{LT:{alternateCeiling:{altitudeFt:18500}}}}}};const core={choose(s,p,v){s.page=v},addMessage(s,m){s.message=m}};P.invoke(q,{},'LSK_R4',core);P.invoke(q,{},'LSK_L4',core);a.equal(P.view(q).title,'MOD ENG OUT CLB');a.equal(P.view(q).rows[0].valueR,'FL185');P.invoke(q,{},'LSK_R6',core);a.equal(q.page,'CLB');a.equal(Object.keys(q.pending).length,0);});
