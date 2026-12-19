/* Owns the isolated stand-alone exercise. Flight, route guidance, AFDS mode
 * qualification and FCC servos are their existing Unified engines. No live
 * aircraft/Unified I/O; no certified runway, dispatch or performance claim. */
(function(root,factory){
 'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.B737StandaloneSimV1=api;
})(typeof globalThis==='object'?globalThis:null,function(){
 'use strict';
 const finite=Number.isFinite,coord=p=>finite(p?.lat)&&finite(p?.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&(p.lat!==0||p.lon!==0);
 const rw=x=>{const s=String(x??'').toUpperCase().replace(/^RW/,'');return /^(0?[1-9]|[12]\d|3[0-6])[LRC]?$/.test(s)?s.padStart(s.match(/[LRC]$/)?3:2,'0'):null;};
 const reciprocal=r=>String((Number(r.slice(0,2))+17)%36+1).padStart(2,'0')+({L:'R',R:'L',C:'C'}[r.slice(2)]??'');
 const safeAlt=x=>{const m=/^(FL)?(\d{2,5})$/.exec(String(x??''));const n=m?Number(m[2])*(m[1]?100:1):NaN;return n>=1000&&n<=37000?n:null;};
 const norm=x=>(x%360+360)%360;
 const perfDefaults=Object.freeze({ZFW:'48.0',FUEL:'6.0',RESERVES:'2.0',CI:'15'});
 function seedPerfDefaults(session){
  const active=session?.active;if(!active)return;
  const pending=session.pending??{};
  for(const [k,v] of Object.entries(perfDefaults)){
   if(k==='ZFW'&&(active.GW_CG||Object.hasOwn(pending,'GW_CG')))continue;
   if((active[k]===undefined||active[k]===null||active[k]==='')&&!Object.hasOwn(pending,k))active[k]=v;
  }
 }
 function threshold(Core,record,id){
  const n=rw(id),apt=record?.icao,airport=Core.AIRPORTS[apt];
  if(!airport||record.source_cycle!=='AIRAC-2611'||!n||!Object.hasOwn(airport.runways,n)||
    !record.published_runways?.includes(n)||!record.published_runways.includes(reciprocal(n)))return null;
  const rows=record.runways??[],selected=rows.filter(r=>r.runway===n),opposite=rows.filter(r=>r.runway===reciprocal(n));
  if(selected.length!==1||opposite.length!==1)return null;
  const [a]=selected,[b]=opposite;
  const point={lat:a.threshold_lat,lon:a.threshold_lon},end={lat:b.threshold_lat,lon:b.threshold_lon};
  if(!coord(point)||!coord(end)||!finite(a.airport_elevation_ft)||a.airport_elevation_ft< -1000||a.airport_elevation_ft>15000)return null;
  if(Core.distanceNm(point,end)<.35||Core.distanceNm(point,end)>3.5||Core.distanceNm(airport,point)>=8)return null;
  const courseTrueDeg=Core.bearing(point,end),courseMagDeg=finite(a.magnetic_heading_deg)?norm(a.magnetic_heading_deg):null;
  if(Math.abs(Core.angle(airport.runways[n],courseTrueDeg))>22)return null;
  return {airport:apt,runway:n,...point,elevationFt:a.airport_elevation_ft,courseTrueDeg,courseMagDeg,source:'AIRAC_2611_RUNWAY_THRESHOLD'};
 }
 function scopeSource(s,source,loaded){
  if(!loaded)return [source,'LOAD A RUNWAY'];
  if(source?.connected!==true)return [null,'AIRAC 2611 NOT CONNECTED'];
  const a=s?.active??{};
  if(s?.routeActivated!==true||!a.ORIGIN||!a.DEST)return [source,'ENTER, ACTIVATE AND EXECUTE A ROUTE'];
  if(a.ORIGIN!==loaded.airport)return [null,'CDU ORIGIN MUST MATCH '+loaded.airport];
  if((source.activeContext?.origin??source.origin??'')!==a.ORIGIN||
      (source.activeContext?.destination??source.destination)!==a.DEST)return [source,'WAITING FOR EXECUTED AIRAC ROUTE'];
  const bank=source.active??{},dep='DEP@'+a.ORIGIN,sid=bank.selections?.['SID@'+a.ORIGIN];
  const picks=[a.RUNWAY,bank.runways?.[dep],sid?.runway].filter(x=>x&&x!=='ALL'&&x!=='All');
  if(picks.some(x=>rw(x)!==loaded.runway))return [null,'CDU DEPARTURE RUNWAY MUST MATCH '+loaded.runway];
  const k='RUNWAY_DEP@'+a.ORIGIN;
  const point={ident:'RW'+loaded.runway,lat:loaded.lat,lon:loaded.lon,elevationFt:loaded.elevationFt};
  // This is a verified scenario location, not a new selected CDU procedure.
  const geometry=bank.geometries?.[k];
  const q=geometry?.fixes?.[0];
  if(coord(q)&&(Math.abs(q.lat-point.lat)>1e-5||Math.abs(q.lon-point.lon)>1e-5))return [null,'CDU RUNWAY GEOMETRY DOES NOT MATCH LOADED THRESHOLD'];
  return [{...source,active:{...bank,geometries:{...bank.geometries,[k]:{...geometry,fixes:[point]}}}},null];
 }
 const output=(types,st,action)=>types.Mcp.transition(st,action);
 function create(types,{variationAt=null,utcMs=null}={}){
  const {Core,Mcp,FCC,FMC,Dyn,Servo}=types;
  if(!Core||!Mcp||!FCC||!FMC||!Dyn||!Servo)throw Error('UNIFIED TRAINING ENGINES UNAVAILABLE');
  let loaded=null,f=null,mcp=null,fcc=null,guide=null,machine=FMC.create(),plan=null,status='EMPTY',notice=null,seed=null,started=false,timer=0,utcStart=null,key=null,scoped=null,engine=null,servo=null,throttle=0,burned=0,holdAltitude=null;
  const conditions=(session)=>{
   const variation=variationAt?.(f,loaded),fuel=String(session?.active?.FUEL??'');
   return {power:true,positionValid:true,adcValid:true,engines:2,
    variation:finite(variation)?variation:null,variationAt:p=>{const x=variationAt?.(p,loaded);return finite(x)?x:null;},
    ...(fuel.trim()!==''&&finite(Number(fuel))&&Number(fuel)>=0?{fuelKg:Math.max(0,Number(fuel)*1000-burned)}:{}),
    ...(finite(utcStart)?{utcMs:utcStart+f.elapsedSec*1000}:{}),
    // Separate simulated engine samplers; no live system/aircraft inputs.
    preflight:f.airborne===false,engineAI:false,wingAI:false};
  };
  function reset(){
   machine=FMC.create();guide=null;fcc=FCC.createState();seed=null;timer=0;key=null;scoped=null;plan=null;servo=Servo.initial();holdAltitude=null;
   throttle=f.airborne?Servo.throttleForN1(Servo.holdN1(f.iasKt,f.vsFpm)):0;
   engine=Dyn.runningTarget({throttle,onGround:!f.airborne,pressureAltitudeFt:f.altitudeFt,iasKt:f.iasKt});
   // This aircraft is explicitly loaded on simulator DC power, not a
   // switch-derived claim about the full simulator's electrical network.
   mcp=output(types,Mcp.initialState(),{type:'ELECTRICAL',snapshot:{
    schema:'B737_ELECTRICAL_V7_RESULT',revision:1,bus:{electronic1:true,dc1:true,battery:true}}});
   mcp=output(types,mcp,{type:'FD',side:'left',on:true});
   mcp=output(types,mcp,{type:'AT_ARM',armed:true});
  }
  function load(anchor,preset='RUNWAY_READY',takeoff={}){
   if(!anchor||!coord(anchor)||!['RUNWAY_READY','LINE_UP','FINAL_5','FINAL_10'].includes(preset)||anchor.source!=='AIRAC_2611_RUNWAY_THRESHOLD')throw Error('VERIFIED RUNWAY REQUIRED');
   const thresholds={[anchor.airport]:{[anchor.runway]:anchor}};
   const mass=takeoff.massKg;
   const lineUp=preset==='LINE_UP'?Core.move(anchor.lat,anchor.lon,anchor.courseTrueDeg,200/6076.1155):null;
   const candidate=Core.newScenario({airport:anchor.airport,runway:anchor.runway,preset:lineUp?'MANUAL':preset,
    ...(lineUp?{...lineUp,headingDeg:anchor.courseTrueDeg,airborne:false}:{}),
    ...(finite(mass)&&mass>=30000&&mass<=75000?{massKg:mass}:{})},thresholds);
   candidate.initialPositionPreset=preset;
   if(candidate.georefQuality!=='VERIFIED_INPUT')throw Error('UNVERIFIED START POSITION');
   loaded=anchor;f=candidate;started=false;burned=0;reset();notice=null;utcStart=typeof utcMs==='function'?utcMs():null;status='READY';
   return view();
  }
  function sync(session,source){
   const token=JSON.stringify([session?.routeActivated,session?.routeRevision,session?.active?.ORIGIN,session?.active?.DEST,session?.active?.RUNWAY,
    source?.connected,source?.activeRevision??source?.active,source?.activeContext]);
   if(token!==key){
    key=token;
    const [qualified,error]=scopeSource(session,source,loaded);scoped=qualified;notice=error;
    plan=!error&&qualified?FMC.compile(session,qualified):null;
    if(!notice&&(!plan?.legs?.length||plan.legs[0]?.type==='GAP'))notice='VERIFY FIRST EXECUTED LEG';
   }
   return !notice&&!!plan;
  }
  function observation(){
   mcp=output(types,mcp,{type:'FLIGHT_OBSERVATION',sample:{schema:'B737_AFDS_FLIGHT_OBSERVATION_V1',confirmed:true,source:'SIMULATED_FCC',
    altitudeFt:f.altitudeFt,pressureAltitudeFt:f.altitudeFt,radioAltitudeFt:f.radioAltitudeFt,
    iasKt:f.iasKt,tasKt:f.tasKt,headingDeg:f.trueHeadingDeg,verticalSpeedFpm:f.vsFpm,
    bankDeg:f.bankDeg,pitchDeg:f.pitchDeg,onGround:!f.airborne,navKind:'NONE',navValid:false,
    apDisengageBarUp:true,stabTrimAutopilotNormal:true,controlWheelForceApplied:false}});
  }
  function start(session,source){
   if(!f||status!=='READY'||!sync(session,source))return false;
   if(!f.airborne){
    const mass=FMC.perfInputs(session.active,null)?.gw;
    if(finite(mass)&&mass>=30000&&mass<=75000)f=Core.command(f,{type:'AERO_CONFIG',
     flapLever:f.flapLever,flapActual:f.flapActual,slatsFull:f.slatsFull,massKg:mass});
    f=Core.command(f,{type:'TAKEOFF_ROLL'});
   }
   started=true;status='RUNNING';timer=0;return true;
  }
  function halt(){
   if(status!=='RUNNING'&&status!=='PAUSED')return false;
   status=status==='RUNNING'?'PAUSED':'RUNNING';return true;
  }
  function jump(session,source,index,nm){
   if(!f||!sync(session,source)||![2,5].includes(nm))return false;
   const leg=plan.legs[index],from=leg?.from;
   if(leg?.type!=='FIX'||!coord(from)||!coord(leg)||leg.hold||leg.directTo||Core.distanceNm(from,leg)-nm<.08)return false;
   const alt=f.airborne?f.altitudeFt:safeAlt(session.active.CRZ_ALT);
   if(!finite(alt)||alt<loaded.elevationFt+400)return false;
   const perf=FMC.perfInputs(session.active,null),sp=FMC.phaseSpeed(session.active,perf,'CRUISE',alt,Core.bearing(from,leg),leg);
   const ias=f.airborne&&f.iasKt>=100?Math.min(f.iasKt,FMC.speedCap(session.active,'CRUISE',alt,leg)):sp?.targetKt;
   if(!finite(ias)||ias<100||ias>350)return false;
   const pos=Core.move(leg.lat,leg.lon,Core.bearing(leg,from),nm),heading=Core.bearing(pos,leg);
   const thresholds={[loaded.airport]:{[loaded.runway]:loaded}};
   const id=from.ident||'RW'+loaded.runway;
   f=Core.newScenario({airport:loaded.airport,runway:loaded.runway,preset:'MANUAL',lat:pos.lat,lon:pos.lon,altitudeFt:alt,headingDeg:heading,speedKt:ias,massKg:f.massKg??54000},thresholds);
   reset();seed=JSON.stringify({...pos,from:{...from,ident:id},to:{ident:leg.ident,lat:leg.lat,lon:leg.lon}});
   status='PAUSED';started=true;return true;
  }
  function apply(action){
   const t=f.target,v=action.value;
   if(action.type==='HEADING'&&t.lateralMode==='HEADING'&&Math.abs(Core.angle(t.headingDeg,v))<.03&&t.lateralAuthority===action.lateralAuthority||
      action.type==='BANK_LIMIT'&&t.bankLimitDeg===v||action.type==='SPEED'&&Math.abs(t.speedKt-v)<.1||
      action.type==='VS'&&t.verticalMode==='VS'&&Math.abs(t.vsFpm-v)<3&&t.verticalAuthority===action.verticalAuthority||
      action.type==='ALTITUDE'&&t.verticalMode==='ALTITUDE'&&t.altitudeFt===v||
      action.type==='ALT_ACQ'&&t.verticalMode==='ALT_ACQ'&&f.altitudeCapture?.targetAltitudeFt===v)return;
   f=Core.command(f,{...action,source:'FCC_CMD'});
  }
  function guideNow(session,source,control=true){
   const ready=sync(session,source);
   if(!ready){guide=null;return;}
   const scopedSession=seed?{...session,active:{...session.active,QRH_START_LEG:seed}}:session;
   const c=conditions(session);
   observation();
   let out=Mcp.output(mcp);
   const desired=safeAlt(session.active?.CRZ_ALT);
   const fallback=Math.ceil((loaded.elevationFt+1200)/100)*100;
   const crz=desired&&desired>loaded.elevationFt?desired:fallback;
   // Only a qualified forecast with a known published landing threshold can
   // lower the simulated MCP selector. No automatic visual landing mode.
   const descent=guide?.performance?.complete===true&&guide.performance?.guidance?.phase==='DESCENT'
     &&guide.sequence?.remainingLegs?.some(x=>x.kind==='APP'&&x.type==='FIX')
     &&finite(guide.destinationElevationFt);
   const selected=descent?Math.ceil((guide.destinationElevationFt+600)/100)*100:crz;
   if(out.values.altitude!==selected){mcp=output(types,mcp,{type:'VALUE',id:'altitude',value:selected});out=Mcp.output(mcp);}
   guide=machine.evaluate(scopedSession,scoped,f,out,c);
   if(!control||!started||!f.airborne)return;
   if(guide.sequence?.ended===true||guide.sequence?.blocked===true){
    status=guide.sequence.ended?'COMPLETE':'BLOCKED';return;
   }
   if(f.radioAltitudeFt<400)return;
   const priorLateral=out.modes.lateral;
   mcp=output(types,mcp,{type:'FMC_GUIDANCE',sample:{confirmed:true,source:'SIMULATED_FCC',
    lateral:guide.fmcTrackValid===true,vertical:guide.fmcVerticalValid===true,lnavEngage:guide.lnavEngage===true,
    vnavEngage:guide.vnavEngage===true,mode:guide.vnavMode,thrust:guide.thrust,targetKt:guide.targetKt,reason:guide.reason,
    lateralReason:guide.lateralReason,verticalReason:guide.verticalReason}});
   out=Mcp.output(mcp);
   if(guide.lnavEngage===true&&out.modes.lateral!=='LNAV')mcp=output(types,mcp,{type:'BUTTON',id:'LNAV'});
   if(guide.vnavEngage===true&&out.modes.vertical!=='VNAV')mcp=output(types,mcp,{type:'BUTTON',id:'VNAV'});
   out=Mcp.output(mcp);
   // After runway climb, if the authored active leg has no initial capture
   // (for example opposite departure heading), use the shared FMC intercept
   // command in observed heading-select mode. Never display LNAV before
   // its existing capture criteria succeed; never build a direct-to path.
   if(out.modes.lateral!=='LNAV'&&guide.fmcTrackValid===true&&finite(guide.steeringHeadingDeg)&&finite(c.variation)){
    const selectedHeading=Math.round(norm(guide.steeringHeadingDeg-c.variation))%360;
    if(out.values.heading!==selectedHeading)mcp=output(types,mcp,{type:'VALUE',id:'heading',value:selectedHeading});
    if(out.modes.lateral!=='HDG_SEL')mcp=output(types,mcp,{type:'BUTTON',id:'HDG_SEL'});
    out=Mcp.output(mcp);
   }
   if((['LNAV','HDG_SEL'].includes(out.modes.lateral)||out.modes.vertical==='VNAV')&&!out.modes.autopilot)
    mcp=output(types,mcp,{type:'BUTTON',id:'CMD_A'});
   out=Mcp.output(mcp);
   if(out.modes.vertical!=='VNAV'&&out.modes.thrust!=='SPEED'){
    mcp=output(types,mcp,{type:'VALUE',id:'speed',value:210});
    mcp=output(types,mcp,{type:'BUTTON',id:'SPEED'});out=Mcp.output(mcp);
   }
   if(priorLateral==='LNAV'&&!out.modes.lateral)apply({type:'HEADING',value:f.trueHeadingDeg});
   const cmd=FCC.evaluate(fcc,out,f,{...guide,magneticVariationDeg:c.variation});fcc=cmd.state;
   for(const action of cmd.actions)apply(action);
   if (out.modes.vertical==='VNAV'&&guide.fmcVerticalValid===true&&finite(guide.targetKt))apply({type:'SPEED',value:guide.targetKt});
   if(out.modes.vertical==='VNAV')holdAltitude=null;
   else{
    // Missing/rejected PERF or forecast is not an unlimited takeoff-N1
    // mode. Keep a safe independent training altitude (never start an
    // unplanned descent from cruise) and use the accepted MCP SPD mode.
    holdAltitude??=Math.max(fallback,Math.ceil(f.altitudeFt/100)*100);
    apply({type:'ALTITUDE',value:holdAltitude});
   }
  }
  function propulsion(dt){
   const o=Mcp.output(mcp),packet={running:true,n1Percent:engine.n1Percent,throttle};
   const early=!f.airborne||f.radioAltitudeFt<400&&f.iasKt<195;
   const limit=Servo.resolveN1Limit({},early?'TO':'CLB','engine1',{packet:null,measuredN1:engine.n1Percent}).pct;
   servo=Servo.step(servo,{dtSec:dt,mcp:o,flight:f,engines:{engine1:packet,engine2:packet},n1LimitPct:limit});
   if(servo.active)throttle=servo.throttle;
   else if(early||o.modes.thrust==='N1'||(o.modes.vertical==='VNAV'&&guide?.vertical?.phase==='CLIMB'))
    throttle=Servo.throttleForN1(limit);
   else if(o.modes.thrust==='RETARD')throttle=0;
   else throttle=Servo.throttleForN1(Servo.holdN1(f.iasKt,f.vsFpm));
   engine=Dyn.stepRunning(engine,{deltaMs:dt*1000,throttle,onGround:!f.airborne,pressureAltitudeFt:f.altitudeFt,iasKt:f.iasKt});
   burned+=2*engine.fuelFlowKgHr*dt/3600;
   return {valid:true,engines:[{running:true,n1Percent:engine.n1Percent},{running:true,n1Percent:engine.n1Percent}],
    ratedThrustLbf:20000,parkingBrake:false,gearExtension:f.airborne&&f.radioAltitudeFt>50?0:1};
  }
  function step(session,source,dt){
   if(status!=='RUNNING'||!finite(dt)||dt<=0||!f)return false;
   if(!sync(session,source)){if(notice!=='WAITING FOR EXECUTED AIRAC ROUTE')status='BLOCKED';return false;}
   const ms=Math.min(dt,6);
   // Substeps preserve roll-in and altitude capture at high simulation rates.
   for(let remaining=ms;remaining>1e-6&&status==='RUNNING';){
    const t=Math.min(.125,remaining);
    if(timer<=1e-7){guideNow(session,source);timer=.75;}
    if(status!=='RUNNING')break;
    f=Core.step(f,t,propulsion(t));timer-=t;remaining-=t;
   }
   return true;
  }
  function view(){
   return {flight:f,loaded,guide,plan,afds:mcp?Mcp.output(mcp):null,status,notice,engine:engine?{n1Percent:engine.n1Percent,fuelUsedKg:burned,source:'STANDALONE_SHARED_ISN_TRAINING'}:null};
  }
  return {load,prepare(session,source){if(f){guideNow(session,source,false);}},start,halt,jump,step,view};
 }
 return Object.freeze({threshold,scopeSource,create,safeAlt,seedPerfDefaults});
});
