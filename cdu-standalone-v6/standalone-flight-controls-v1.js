/* Standalone CDU flight scenario; all CDU input continues through native keys. */
(function(w){
 'use strict';if(!w||w.parent!==w)return;
 const d=w.document,RATES=[1,2,4,8,16,32];
 const finite=Number.isFinite,coord=p=>finite(p?.lat)&&finite(p?.lon);
 const mark=(x)=>String(Math.round(x));
 function mount(){
  const s=typeof state==='object'?state:null,host=d.getElementById('standalone-flight-controls'),display=w.B737StandaloneUnifiedDisplayV1;
  const Sim=w.B737StandaloneSimV1,Core=w.B737FlightScenarioCoreV1,FMC=w.B737FmcTrainingGuidanceV1;
  if(!host||!s||!display||!Sim||host.dataset.ready==='yes')return;
  host.dataset.ready='yes';host.setAttribute('aria-label','Standalone flight controls');
  host.innerHTML='<div class="sfr-main sfr-setup"><label>Airport <select data-flight-airport aria-label="Airport"></select></label><label>Runway <select data-flight-runway aria-label="Runway" disabled></select></label><label>Position <select data-flight-position aria-label="Position"><option value="RUNWAY_READY">Runway threshold</option><option value="LINE_UP">Runway line-up (+200 ft)</option><option value="FINAL_5">5 NM final</option><option value="FINAL_10">10 NM final</option></select></label><button type="button" data-action="load" disabled>Load</button></div><div class="sfr-main"><strong>TRAINING FLIGHT</strong><button type="button" data-action="start" disabled>Start Flight</button><button type="button" data-action="pause" disabled>Pause</button><label>Sim Rate <select data-rate aria-label="Simulation rate">'+RATES.map(n=>'<option value="'+n+'">'+n+'×</option>').join('')+'</select></label><button type="button" data-action="jump" aria-expanded="false" disabled>Jump</button></div><div data-picker hidden><label>Executed waypoint <select data-waypoint aria-label="Executed waypoint"></select></label><button type="button" data-offset="2">2 NM Before</button><button type="button" data-offset="5">5 NM Before</button></div><output data-replay-status aria-live="off"></output><small class="sfr-training-note">Training only. Load sets both simulated IRS to NAV. PERF defaults when blank: ZFW 48 t, fuel 6 t, reserves 2 t, CI 15. Enter and EXEC CRZ ALT in the CDU for VNAV; no autoland.</small>';
  const find=q=>host.querySelector(q),btn=k=>find('[data-action="'+k+'"]'),output=find('[data-replay-status]'),picker=find('[data-picker]'),way=find('[data-waypoint]'),rate=find('[data-rate]'),airport=find('[data-flight-airport]'),runway=find('[data-flight-runway]');
  const rowOption=(value,label)=>Object.assign(d.createElement('option'),{value,textContent:label});
  const source=()=>w.B737CduSgRouteV1?.snapshot?.();
  function variationAt(p,loaded){
   const value=w.B737CduSgBridgeV1?.magneticVariation?.(p);
   if(finite(value))return value;
   const wmm=w.B737WMM2025V1?.evaluate?.({lat:p.lat,lon:p.lon,altitudeFt:finite(p.altitudeFt)?p.altitudeFt:0,date:new Date()});
   if(wmm?.valid===true&&finite(wmm.declinationDeg))return wmm.declinationDeg;
   return finite(loaded?.courseMagDeg)&&Core.distanceNm(loaded,p)<20?Core.angle(loaded.courseMagDeg,loaded.courseTrueDeg):null;
  }
  let sim;
  try{sim=Sim.create({Core,FMC,Mcp:w.B737McpModeCoreV1,FCC:w.B737FccFlightGuidanceV1,Dyn:w.B737ISNEngineStartDynamicsV1,Servo:w.B737AutothrottleSpeedServoV1},{variationAt,utcMs:()=>Date.now()});}
  catch{output.textContent='Unified flight engines unavailable.';return;}
  function telemetry(){
   const x=sim.view();
   return {status:x.status,notice:x.notice,flight:x.flight?{...x.flight,target:{...x.flight.target}}:null,loaded:x.loaded?{...x.loaded}:null,
    engine:x.engine?{...x.engine}:null,afds:x.afds?{power:x.afds.power,modes:{...x.afds.modes}}:null,
    guide:x.guide?{activeIndex:x.guide.activeIndex,activeIdent:x.guide.activeIdent,fmcTrackValid:x.guide.fmcTrackValid,
      fmcVerticalValid:x.guide.fmcVerticalValid,vnavMode:x.guide.vnavMode,crossTrackNm:x.guide.crossTrackNm,
      targetKt:x.guide.targetKt,reason:x.guide.reason,distanceNm:x.guide.distanceNm}:null};
  }
  w.B737StandaloneFlightV1=Object.freeze({snapshot:telemetry});
  for(const a of Object.values(Core.AIRPORTS))airport.append(rowOption(a.icao,a.icao+' · '+a.name.split(' / ')[0]));
  airport.value='OIII';
  let catalog=null,request=0,raf=0,stamp=null,lastPaint=0,lastCDU=0,srcToken=null,pickerKey='',loading=false,setupError=null,reseedPending=false;
  const text=x=>{if(output.textContent!==x)output.textContent=x;};
  async function loadRunways(){
   const trial=++request,id=airport.value,bridge=w.B737CduSgBridgeV1;
   loading=true;setupError=null;catalog=null;runway.disabled=true;runway.replaceChildren(rowOption('','Loading AIRAC…'));controls();
   if(bridge?.isConnected?.()!==true){loading=false;setupError='Waiting for AIRAC 2611.';controls();return;}
   try{
    const reply=await bridge.request('/api/cdu/airport?icao='+encodeURIComponent(id));
    const data=reply?.ok?await reply.json():null;
    if(trial!==request||airport.value!==id)return;
    const valid=(data?.published_runways??[]).map(x=>Sim.threshold(Core,data,x)).filter(Boolean);
    if(data?.icao!==id||!valid.length)throw Error('No verified runway thresholds for '+id+'.');
    catalog=new Map(valid.map(a=>[a.runway,a]));runway.replaceChildren(...valid.map(x=>rowOption(x.runway,'RWY '+x.runway)));
    runway.value=catalog.has(Core.AIRPORTS[id].defaultRunway)?Core.AIRPORTS[id].defaultRunway:valid[0].runway;
    runway.disabled=false;
   }catch(error){if(trial===request){runway.replaceChildren(rowOption('','Unavailable'));setupError=error.message==='Failed to fetch'?'AIRAC runway data unavailable.':error.message;}}
   finally{if(trial===request){loading=false;controls();}}
  }
  function load(){
   const a=catalog?.get(runway.value);
   if(!a||sim.view().status==='RUNNING')return;
   try{
    Sim.seedPerfDefaults(s);const perf=FMC.perfInputs(s.active,null);
    sim.load(a,find('[data-flight-position]').value,{massKg:perf.gw});srcToken=null;setupError=null;
    reseedPending=s.routeActivated!==true||s.active.ORIGIN!==a.airport;
    s.active.REF_AIRPORT=a.airport;
    check(true);paint(true);
   }catch(error){setupError=error.message;controls();}
  }
  function check(force=false){
   const src=source(),a=s.active??{};let seeded=false;
   // The native standalone RTE owner clears PERF when accepting a new origin.
   // Restore only the disclosed missing defaults on the first ACT for this load.
   if(reseedPending&&s.routeActivated===true&&a.ORIGIN===sim.view().loaded?.airport){
    Sim.seedPerfDefaults(s);reseedPending=false;seeded=true;
   }
   const token=JSON.stringify([s.routeActivated,s.routeRevision,a,src?.connected,src?.activeRevision??src?.revision]);
   if(force||token!==srcToken){srcToken=token;sim.prepare(s,src);}
   const x=sim.view(),p=x.plan,key=JSON.stringify(p?.legs?.map(l=>[l.ident,l.type,l.lat,l.lon,l.from?.lat,l.from?.lon,!!l.hold,l.directTo]));
   if(key!==pickerKey){
    pickerKey=key;way.replaceChildren();let ix=-1;
    p?.legs.forEach((v,i)=>{if(v.type!=='FIX'||!coord(v)||!coord(v.from)||v.hold||v.directTo||Core.distanceNm(v,v.from)<2.08)return;
     way.append(rowOption(String(i),v.ident+' · Leg '+(i+1)));if(ix<0)ix=i;
    });
    if(ix>=0)way.value=String(ix);
    picker.hidden=true;btn('jump').setAttribute('aria-expanded','false');
   }
   return seeded;
  }
  function controls(){
   const {flight:f,status,loaded,notice,guide,afds,plan}=sim.view();
   const running=status==='RUNNING',notReady=!f||!!notice||!plan;
   btn('load').disabled=loading||running||!catalog?.has(runway.value);
   btn('start').disabled=notReady||status!=='READY';
   btn('pause').disabled=!['RUNNING','PAUSED'].includes(status);
   btn('pause').textContent=status==='PAUSED'?'Resume':'Pause';btn('jump').disabled=notReady||!way.options.length;
   const candidate=way.value===''?null:plan?.legs?.[Number(way.value)];
   const perfOk=!!f&&(f.airborne||Sim.safeAlt(s.active?.CRZ_ALT)>loaded.elevationFt+400);
   for(const node of host.querySelectorAll('[data-offset]'))node.disabled=!perfOk||!coord(candidate?.from)||Core.distanceNm(candidate,candidate.from)<Number(node.dataset.offset)+.08;
   if(!f){text(setupError||'Select a published runway and press Load.');return;}
   const point=guide?.activeIdent,dist=finite(guide?.distanceNm)?' · '+guide.distanceNm.toFixed(1)+' NM':'';
   const cruiseMissing=Sim.safeAlt(s.active?.CRZ_ALT)===null;
   const perfHint=cruiseMissing?' · Enter and EXEC CRZ ALT for VNAV':!FMC.perfInputs(s.active,null).ready?' · PERF INIT incomplete; VNAV unavailable':'';
   if(setupError){text(setupError);return;}
   if(status==='READY'){text(loaded.airport+' RWY '+loaded.runway+' · IRS NAV · '+(notice||'READY TO START')+perfHint);return;}
   if(status==='COMPLETE'){text('Route complete · simulation stopped. No automatic landing.');return;}
   if(status==='BLOCKED'){text('Flight stopped · '+(notice||guide?.reason||'NO QUALIFIED FLIGHT PATH'));return;}
   const lateral=afds?.modes?.lateral==='LNAV'?'LNAV':afds?.modes?.lateral==='HDG_SEL'?'HDG SEL (leg intercept)':f.airborne?'LNAV waiting for capture':'RWY HDG';
   const vertical=afds?.modes?.vertical==='VNAV'?guide?.vnavMode??'VNAV':f.airborne&&f.radioAltitudeFt>=400?(cruiseMissing?'VNAV awaiting CRZ ALT':'VNAV unavailable'):'VNAV not captured';
   text(status+' · '+(guide?.vertical?.valid&&afds?.modes?.vertical==='VNAV'?guide.vertical.phase:f.phase.replaceAll('_',' '))+' · '+mark(f.iasKt)+' KIAS · '+mark(f.altitudeFt)+' FT · '+lateral+' / '+vertical+
     (point?' · '+point+dist:'')+' · '+rate.value+'×'+(notice?' · '+notice:''));
  }
  function displayRows(x){
   const guide=x.guide,seq=guide?.sequence,forecast=guide?.performance;
   const coords=new Map([...(forecast?.waypoints??[]),...(seq?.liveAltitudePoints??[]),...(seq?.routePathHistory??[])]
     .filter(coord).map(l=>[l.index,l]));
   let previous=x.plan?.originPoint??null;
   return (x.plan?.legs??[]).map((leg,index)=>{
    const point=coord(leg)?leg:coords.get(index),target=coord(point)?{...point,ident:leg.ident??point.ident}:null;
    const from=leg.type==='GAP'?null:leg.directTo&&index===seq?.activeIndex?seq.routeStart:
      coord(leg.from)?leg.from:coord(previous)?previous:index===seq?.activeIndex?seq.legStart:null;
    previous=target;
    return {index,target,from:coord(from)?from:null};
   });
  }
  function paint(full){
   const x=sim.view(),f=x.flight,g=x.guide;
   if(f){
    const pre=w.B737CDUPreflightEvidenceV1,format=(v,n)=>pre?.formatCoord(v,n);
    const lat=format(f.lat,2),lon=format(f.lon,3),pos=lat&&lon?lat+' '+lon:'',irs={mode:'NAV',powered:true,positionEntered:true,positionValid:true,position:{lat:f.lat,lon:f.lon},gsKt:f.gsKt};
    s.preflightEvidence={...s.preflightEvidence,irs:{L:{...irs},R:{...irs}},lastFmcPosition:{origin:'FMC_COMPUTED',quality:'VALID',positionValid:true,lat:f.lat,lon:f.lon}};
    s.irsPositionRequired=false;s.irsPositionDisplay=pos;s.fmcOnGroundVerified=!f.airborne;
    const p=s.fmcPageInputs??{};
    s.fmcPageInputs={...p,flightPhase:{onGround:!f.airborne,phase:f.airborne?(g?.vertical?.phase??'CLIMB'):f.groundRoll?'TAKEOFF':'PREFLIGHT'},
     motion:{groundSpeedKt:f.gsKt,verticalSpeedFpm:f.vsFpm,windFromDeg:f.windFromDeg,windKt:f.windKt},position:{quality:'VALID',latitudeDeg:f.lat,longitudeDeg:f.lon,groundSpeedKt:f.gsKt,source:'STANDALONE_ALIGNED_IRS'},
     routeMatches:!!g?.sequence,sequence:g?.sequence??null,progressEstimate:g?.progressEstimate??null,trainingPerformance:g?.performance??null,performance:g?.performance??null,rta:g?.rta??null,holdMetrics:g?.holdMetrics??null,guidance:g?{...g,effectiveTargetKt:g.targetKt}:null};
    const rows=w.CDU_PAGES?.POS_REF?.rows;
    if(rows)for(let i=0;i<3;i++){rows[i][0].value=pos;rows[i][1].value=Math.round(f.gsKt)+'KT';}
    d.body.dataset.standaloneCduPage=s.page;
    display.update({rows:displayRows(x),index:g?.activeIndex??null,position:{point:f,track:f.trueTrackDeg,heading:f.trueHeadingDeg,gs:f.gsKt,bank:f.bankDeg,left:g?.distanceNm??null,etaMs:g?.routeProgress?.active?.etaMs??null},source:'STANDALONE_TRAINING_FLIGHT'});
   }
   host.dataset.flightStatus=x.status;controls();
   if(full)w.updateStage5View?.();
  }
  function requestFrame(){if(!raf)raf=w.requestAnimationFrame(frame);}
  function frame(now){
   raf=0;if(sim.view().status!=='RUNNING')return;
   if(stamp===null)stamp=now;
   const dt=Math.min(.16,Math.max(0,(now-stamp)/1000))*Number(rate.value);stamp=now;
   const before=sim.view().guide?.activeIndex;
   sim.step(s,source(),dt);
   const v=sim.view(),changed=before!==v.guide?.activeIndex||v.status!=='RUNNING';
   if(changed||now-lastPaint>=90){const full=changed||(['PROG','PROG2','POS_INIT','POS_REF','LEGS','CLB','CRZ','DES'].includes(s.page)&&now-lastCDU>=900);
    paint(full);lastPaint=now;if(full)lastCDU=now;}
   if(v.status==='RUNNING')requestFrame();
  }
  host.addEventListener('keydown',e=>e.stopPropagation());
  host.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b||b.disabled)return;
   if(b.dataset.action==='load'){load();return;}
   check();
   if(b.dataset.action==='start'&&sim.start(s,source())){stamp=null;requestFrame();paint(true);}
   else if(b.dataset.action==='pause'&&sim.halt()){
    stamp=null;if(sim.view().status==='RUNNING')requestFrame();else if(raf){w.cancelAnimationFrame(raf);raf=0;}paint(true);
   }else if(b.dataset.action==='jump'){
    picker.hidden=!picker.hidden;b.setAttribute('aria-expanded',String(!picker.hidden));if(!picker.hidden)way.focus();
   }else if(b.dataset.offset&&sim.jump(s,source(),Number(way.value),Number(b.dataset.offset))){
    if(raf)w.cancelAnimationFrame(raf);raf=0;stamp=null;picker.hidden=true;btn('jump').setAttribute('aria-expanded','false');btn('jump').focus();
    sim.prepare(s,source());paint(true);
   }
  });
  airport.addEventListener('change',loadRunways);runway.addEventListener('change',controls);way.addEventListener('change',controls);rate.addEventListener('change',()=>{stamp=null;controls();});
  d.addEventListener('visibilitychange',()=>{stamp=null;});
  d.addEventListener('click',e=>{if(e.target.closest?.('#clickmap'))d.body.dataset.standaloneCduPage=s.page;});
  d.addEventListener('keydown',()=>{d.body.dataset.standaloneCduPage=s.page;});
  let connected=false;
  w.setInterval(()=>{
   const connection=w.B737CduSgBridgeV1?.isConnected?.()===true;
   if(connection!==connected){connected=connection;loadRunways();}
   if(sim.view().status!=='RUNNING'){paint(check());}
  },300);
  text('Waiting for AIRAC 2611.');
 }
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(typeof window==='object'?window:null);
