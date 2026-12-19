'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),{execFileSync}=require('node:child_process');
const Laws=require('../engine/flight/flight-control-laws-v1.js');
const Core=require('../engine/flight/flight-scenario-core-v1.js');
const FCC=require('../engine/afds/fcc-flight-guidance-v1.js');
const FMC=require('../engine/afds/fmc-training-guidance-v1.js');
const makeRoute=require('./ehsi-completed-route/route.cjs');
const {patchNav}=require('./ehsi-completed-route/turn-overlay.cjs');
const {patchCore}=require('./flight-performance/overlay.cjs');
const pin='159b868108df49f598c8c1ab620c610ad0f845e2',pinDir=process.env.EHSI_PINNED_FILE_DIRECTORY;
const pinned=p=>pinDir?fs.readFileSync(pinDir+'/'+p.split('/').at(-1),'utf8'):
 execFileSync('git',['show',pin+':runtime/fast-unified/'+p],{encoding:'utf8',maxBuffer:10e6});
const mcp={power:true,modes:{autopilot:'CMD_A',lateral:'LNAV'},axisControl:{roll:'CMD'},values:{heading:90}};
const context={origin:'OIMM',destination:'OIII'};
const active={ORIGIN:context.origin,DEST:context.destination};
const source={connected:true,activeContext:context,active:{geometries:{}}};
const session={routeActivated:true,routeRevision:1,active:{...active,TO1:'TEST'},
 activeNavFixEvidence:{ORIGIN:{lat:35,lon:50,elevationFt:2000},TO1:{ident:'TEST',lat:35,lon:51.5}}};
const delta=(a,b)=>((b-a+540)%360)-180;
const offset=(a,p)=>({x:p.lon-a.lon,y:p.lat-a.lat});
function simulate({s=session,src=source,flight,count=2000,variation=0,observe}){
 const fmc=FMC.create(),fcc=FCC.createState();
 let bank=0;
 for(let i=0;i<count;i++){
  const nav=fmc.evaluate(s,src,flight,mcp,{power:true,positionValid:true,variation});
  if(!nav.fmcTrackValid)break;
  bank=Math.max(bank,Math.abs(flight.bankDeg));assert.ok(bank<=25);
  observe?.(nav,flight,i);
  const c=FCC.evaluate(fcc,mcp,flight,nav);
  for(const a of c.actions.filter(a=>['HEADING','BANK_LIMIT'].includes(a.type)))
   flight=Core.command(flight,{...a,source:'FCC_CMD'});
  flight=Core.step(flight,.1);
 }
 return {bank,flight};
}
function load(f){return Core.newScenario({airport:'OIMM',preset:'MANUAL',airborne:true,lat:35,lon:50.18,
 headingDeg:90,altitudeFt:10000,speedKt:250,vsFpm:0,...f});}
function routeEngine(){const root={};vm.runInNewContext(patchNav(pinned('engine/fmc/iran-navdata-client-v2.js')),root);
 globalThis.B737RouteEngine=root.B737RouteEngine;}
test('routine active LNAV intercepts both sides within 20 degrees and rolls out on centerline',()=>{
 for(const sign of [-1,1])for(const speedKt of [180,250,300]){
  let maxIntercept=0,overshoot=0,endXtk;
  const {bank}=simulate({flight:load({lat:35+sign*.0125,speedKt}),observe(nav){
   maxIntercept=Math.max(maxIntercept,Math.abs(delta(nav.courseTrueDeg,nav.trackDeg)));
   overshoot=Math.max(overshoot,-nav.crossTrackNm*sign);endXtk=nav.crossTrackNm;
  }});
  assert.ok(maxIntercept<=20.000001&&maxIntercept>=10);
  assert.ok(bank<22);assert.ok(overshoot<.045);assert.ok(Math.abs(endXtk)<.015);
 }
});
test('90-degree fly-by draws exactly the captured current-speed tangent and holds the outbound',()=>{
 routeEngine();
 const s={...session,active:{...session.active,TO2:'EXIT'},activeNavFixEvidence:{...session.activeNavFixEvidence,
  TO1:{ident:'TEST',lat:35,lon:50.25},TO2:{ident:'EXIT',lat:35.3,lon:50.25}}};
 try{for(const [speedKt,radius] of [[180,1.012],[250,1.953],[300,2.812]]){
  let projected=false,captured=false,overshoot=0,endXtk;
  const {bank}=simulate({s,flight:load({speedKt}),count:1900,observe(nav,f,i){
   const t=nav.sequence.directedTurns.find(t=>t.flyBy);
   if(i===0){assert.equal(t?.status,'PREDICTED');assert.ok(Math.abs(t.radiusNm-radius)<.001);projected=true;}
   if(t?.status==='CAPTURED'&&!captured){
    assert.ok(f.lon<t.entry.lon&&t.entry.lon<50.25);
    for(const mode of ['MAP','CTR_MAP']){
     const map=makeRoute(nav.sequence,nav.performance,f,null,mode,offset);
     assert.deepEqual(map.displayPaths.find(p=>p.turnRadiusNm===t.radiusNm)?.points,t.points.map(x=>offset(f,x)));
    }
    captured=true;
   }
   if(nav.activeIndex===1&&nav.courseTrueDeg===0)overshoot=Math.max(overshoot,-nav.crossTrackNm);
   endXtk=nav.crossTrackNm;
  }});
  assert.ok(projected&&captured);assert.ok(bank>24);assert.ok(overshoot<.02);assert.ok(Math.abs(endXtk)<.013);
 }}finally{delete globalThis.B737RouteEngine;}
});
test('configured SID heading-to-altitude is preserved and subsequent directed arc widens with actual GS',()=>{
 routeEngine();
 const turnAt={lat:36.253,lon:59.612},msd={lat:36.2311666,lon:59.6505556};
 const raw=[{Type:'ConstHdgtoAlt',Hdg_Crs:'TRK',Hdg_Crs_value:305,Altitude:6000},
  {Type:'Normal',Name:'MSD',Latitude:msd.lat,Longitude:msd.lon,Sp_Turn:'Right'}];
 const src={...source,active:{geometries:{'SID@OIMM':{program:{version:'IRAN-ROUTE-PREVIEW-V2',input:{legs:raw}}}},selections:{'SID@OIMM':true}}};
 const s={...session,active,activeNavFixEvidence:{ORIGIN:{lat:36.224014,lon:59.657142,elevationFt:3266}}};
 try{for(const [speedKt,radius] of [[180,1.012],[250,1.953],[300,2.812]]){
  let captured=false,error=0,final;
  simulate({s,src,flight:Core.command(load({...turnAt,headingDeg:309.5,altitudeFt:5990,speedKt,vsFpm:1000}),{type:'VS',value:1000}),count:1900,variation:4.5,observe(nav,f,i){
   const t=nav.sequence.directedTurns.find(t=>t.ident==='MSD');
   if(i===0){assert.equal(nav.activeIdent,'(6000)');assert.equal(t?.status,'PREDICTED');assert.ok(Math.abs(t.radiusNm-radius)<.001);}
   if(t?.status==='CAPTURED'){
    if(!captured){
     assert.ok(f.altitudeFt>=6000);assert.equal(t.sign,1);assert.ok(Math.abs(t.radiusNm-radius)<.001);
     const map=makeRoute(nav.sequence,nav.performance,f,null,'MAP',offset);
     assert.deepEqual(map.displayPaths.find(p=>p.turnRadiusNm===t.radiusNm)?.points,t.points.map(x=>offset(f,x)));
     captured=true;
    }
    error=Math.max(error,Math.abs(nav.crossTrackNm));final=nav.crossTrackNm;
   }
  }});
  assert.ok(captured);assert.ok(error<.16);assert.ok(Math.abs(final)<.012);
 }}finally{delete globalThis.B737RouteEngine;}
});
test('LNAV roll-in and roll-out are faster while actual bank remains at or below 25',()=>{
 const target={lateralMode:'HEADING',lateralAuthority:'FMC_LNAV',headingDeg:90,bankLimitDeg:30,vsFpm:0};
 let f={...load({}),bankDeg:0,trueHeadingDeg:0};
 f=Laws.stepAttitude(f,target,1);assert.equal(f.bankDeg,6);
 f={...load({}),bankDeg:25,trueHeadingDeg:0,flightControl:{commandedBankDeg:25}};
 const out=Laws.stepAttitude(f,{...target,headingDeg:0},1);
 assert.equal(out.bankDeg,19);
 let disturbed=Core.command({...load({}),bankDeg:31},{type:'HEADING',value:180,source:'FCC_CMD',lateralAuthority:'FMC_LNAV'});
 disturbed=Core.step(disturbed,.1,{fuelImbalanceKg:4000});
 assert.equal(disturbed.bankDeg,25);
 const published=pinned('panel-mosaic-lab/cockpit/desktop-bundle-e4da0a11b25f3c4b.js');
 const marker='/* panel-mosaic-lab/cockpit/',i=published.indexOf('/* Unified Flight Scenario Core');
 assert.ok(i>=0,marker);
 const k=published.indexOf('\n}catch(error)',i);
 const patched=patchCore(published.slice(i,k));new Function(patched);
 assert.match(patched,/lateralAuthority==='FMC_LNAV'\)s\.bankDeg=clamp\(s\.bankDeg,-25,25\)/);
});
