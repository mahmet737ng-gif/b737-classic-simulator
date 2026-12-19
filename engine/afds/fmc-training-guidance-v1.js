/* Simulator-only FMC guidance. FCOM SHI 4.10.6-7, 4.10.13.
 * Uses executed, typed source legs only. Numerical gains/TOD are training estimates,
 * not Boeing performance or control-law data. No interface to real aircraft.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737FmcTrainingGuidanceV1=api;})(typeof globalThis==='object'?globalThis:null,function(){
 'use strict';
 const finite=Number.isFinite,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),norm=x=>(x%360+360)%360,delta=(a,b)=>((b-a+540)%360)-180;
 const coord=p=>p&&finite(p.lat)&&finite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&!(p.lat===0&&p.lon===0);
 const vec=(a,b)=>({x:delta(a.lon,b.lon)*60*Math.cos(a.lat*Math.PI/180),y:(b.lat-a.lat)*60});
 const length=p=>Math.hypot(p.x,p.y),bearing=p=>norm(Math.atan2(p.x,p.y)*180/Math.PI),dot=(a,b)=>a.x*b.x+a.y*b.y,cross=(a,b)=>a.x*b.y-a.y*b.x;
 const alt=v=>{const m=/^(FL)?(\d{2,5})([AB])?$/.exec(String(v||''));if(!m)return null;const ft=Number(m[2])*(m[1]?100:1);return ft<=41000?{ft,restriction:m[3]||''}:null;};
 const speed=v=>{const x=String(v||'').split('/')[0];return /^\d{2,3}$/.test(x)&&Number(x)>=100&&Number(x)<=350?Number(x):null;};
 function compile(session,source){
  const a=session?.active||{},origin=a.ORIGIN||'',dest=a.DEST;
  if(session?.routeActivated!==true||!dest||origin===dest||source?.connected!==true||(source.activeContext?.origin??source.origin??'')!==origin||(source.activeContext?.destination??source.destination)!==dest)return null;
  const bank=source.active,geo=bank?.geometries||{},legs=[];let previous=null;
  const validFix=(p)=>coord(p)&&typeof p.ident==='string'&&/^[A-Z0-9._-]{1,24}$/.test(p.ident);
  const publishedOrigin=globalThis.B737FlightScenarioCoreV1?.AIRPORTS?.[origin];
  const originFix=session.activeNavFixEvidence?.ORIGIN;
  const start=[geo['RUNWAY_DEP@'+origin]?.fixes?.[0],originFix,publishedOrigin].find(coord);
  const originElevationFt=[start?.elevationFt,originFix?.elevationFt,publishedOrigin?.elevationFt,publishedOrigin?.elevation,publishedOrigin?.altitudeFt].find(finite);
  if(coord(start))previous={lat:start.lat,lon:start.lon,ident:start.ident??origin};
  function gap(reason){if(legs.at(-1)?.type!=='GAP')legs.push({type:'GAP',reason});previous=null;}
  function fixed(p,raw={},kind='RTE'){
   if(!validFix(p)){gap('UNVERIFIED_FIX');return;}
   if(previous?.ident===p.ident&&length(vec(previous,p))<.05)return;
   const af=Number(raw.Altitude??raw.alt),sf=Number(raw.Speed??raw.speed),r=String(raw.AltitudeRestriction??raw.restriction??'').toUpperCase();
   legs.push({type:'FIX',ident:p.ident,lat:p.lat,lon:p.lon,from:previous,
    kind,terminal:kind==='APP'&&(raw.Type??raw.type)==='Runway',turnDir:['Left','Right'].includes(raw.Sp_Turn??raw.turn)?raw.Sp_Turn??raw.turn:null,altitude:finite(af)&&af>0?{ft:af,restriction:['ABOVE','A'].includes(r)?'A':['BELOW','B'].includes(r)?'B':''}:null,
    speed:finite(sf)&&sf>=100&&sf<=350?sf:null,flyOver:/over/i.test(String(raw.Flytype??raw.Fly??raw.fly??''))});
   previous={ident:p.ident,lat:p.lat,lon:p.lon};
  }
  function append(g,kind){
   const raw=g?.program?.input?.legs;
   if(g?.program?.version!=='IRAN-ROUTE-PREVIEW-V2'||!Array.isArray(raw)){gap('UNSUPPORTED_PROCEDURE');return;}
   for(const [rawIndex,l] of raw.entries()){
    const t=l.Type??l.type,id=l.Name??l.ident,lat=Number(l.Latitude??l.lat),lon=Number(l.Longitude??l.lon);
    if(t==='Runway'&&kind==='SID'&&!legs.length){if(validFix({ident:id,lat,lon}))previous={ident:id,lat,lon};continue;}
    if(t==='Hold'){
     const published=globalThis.B737RouteEngine?.publishedHold?.(l,g,rawIndex,origin,dest);
     if(!published){gap('INVALID_PUBLISHED_HOLD');continue;}
     fixed({ident:id,lat,lon},l,kind);const target=legs.at(-1);if(target?.type!=='FIX'||target.ident!==id){gap('INVALID_HOLD_FIX');continue;}
     let override=null;try{override=JSON.parse(a[published.key]);}catch(_){}
     if(override?.deleted!==true){const h={...published,...override,key:published.key,ident:published.ident,lat:published.lat,lon:published.lon,origin,dest,published:true};if(!finite(h.inbound)||!['L','R'].includes(h.dir)){gap('INVALID_HOLD_OVERRIDE');continue;}target.hold=h;target.flyOver=true;}
     continue;
    }
    if(t==='Normal'||t==='Runway'){fixed({ident:id,lat,lon},l,kind);continue;}
    if(t==='ConstHdgtoAlt'){
     const h=Number(l.Hdg_Crs_value??l.heading),target=Number(l.Altitude??l.alt);
     if(!finite(h)||h<0||h>360||!finite(target)||target<0||target>41000){gap('INVALID_CONDITIONAL');continue;}
     legs.push({type:'ALTITUDE',kind,ident:'('+target+')',headingMag:norm(h),headingOnly:String(l.Hdg_Crs??'').toUpperCase()==='HDG',altitude:{ft:target,restriction:'A'},from:previous,climb:kind==='SID'});previous=null;continue;
    }
    if(['DmeIntc','VorRadialIntc','Intc'].includes(t)){
     const h=Number(l.Hdg_Crs_value??l.heading),d=Number(l.DMEtoIntercept??l.dme),radial=Number(l.RadialtoIntercept??l.radial),ref={lat,lon,ident:id},publishedSpeed=speed(l.Speed??l.speed);
     if(!coord(ref)||!finite(h)||h<0||h>360||!(t==='DmeIntc'?finite(d)&&d>0:finite(radial)&&radial>=0&&radial<=360)){gap('INVALID_INTERCEPT');continue;}
     legs.push({type:t==='DmeIntc'?'DME':'RADIAL',kind,ident:t==='DmeIntc'?'('+id+'-'+d+')':t==='Intc'?'(INTC)':'('+id+String(radial).padStart(3,'0')+')',headingMag:norm(h),headingOnly:String(l.Hdg_Crs??'').toUpperCase()==='HDG',station:ref,from:previous,target:t==='DmeIntc'?d:norm(radial),...(publishedSpeed!==null?{speed:publishedSpeed}:{})});previous=null;continue;
    }
    gap(t==='Discontinuity'?'ROUTE_DISCONTINUITY':'UNSUPPORTED_'+String(t));
   }
  }
  if(bank?.selections?.['SID@'+origin]){append(geo['SID@'+origin],'SID');if(a.QRH_SID_GAP==='1')gap('ROUTE_DISCONTINUITY');}
  const rows=Object.keys(a).map(k=>/^TO(\d+)$/.exec(k)).filter(Boolean).map(m=>Number(m[1])).sort((x,y)=>x-y);
  for(const n of rows){const g=geo['RTE@'+n],to=a['TO'+n];if(!to)continue;
   if(g?.program?.input?.legs?.length&&g.fixes?.at(-1)?.ident===to)append(g,'RTE');
   else {const evidence=session.activeNavFixEvidence?.['TO'+n];if((!a['VIA'+n]||['DIRECT','DCT'].includes(a['VIA'+n]))&&evidence?.ident===to)fixed(evidence);else gap('UNVERIFIED_AIRWAY');}
  }
  for(const kind of ['STAR','APP'])if(bank?.selections?.[kind+'@'+dest]){
   const g=geo[kind+'@'+dest],raw=g?.program?.input?.legs;
   const first=Array.isArray(raw)?raw[0]:null,t=first?.Type??first?.type;
   const p={ident:first?.Name??first?.ident,lat:Number(first?.Latitude??first?.lat),lon:Number(first?.Longitude??first?.lon)};
   if(legs.length&&previous&&['Normal','Runway'].includes(t)&&validFix(p)&&!(previous.ident===p.ident&&length(vec(previous,p))<.05))gap('ROUTE_DISCONTINUITY');
   append(g,kind);
  }
  if(!legs.length)return null;
  // User-entered constraints override the same executed row, never MOD.
  for(let i=0;i<legs.length;i++){const l=legs[i];if(!l.ident)continue;const key='LEG_CONSTRAINT_'+[origin,dest,i,l.ident].join('_').replace(/[^A-Z0-9_]/g,'_');const v=a[key];if(typeof v==='string'){const [s,h]=v.split('/');l.speed=speed(s)??l.speed;l.altitude=alt(h)??l.altitude;l.constraintText=v;}}
  for(let i=1;i<=5;i++){
   const key='HOLD_'+i;let hold;try{hold=JSON.parse(a[key]);}catch(_){continue;}
   if(!coord(hold)||!finite(hold.inbound)||hold.inbound<0||hold.inbound>=360||!['L','R'].includes(hold.dir)||hold.origin!==origin||hold.dest!==dest)continue;
   const same=(l,p)=>l.type==='FIX'&&p&&l.ident===p.ident&&length(vec(l,p))<.05;
   if(hold.ppos){const matches=legs.map((l,j)=>same(l,hold.anchor)?j:-1).filter(j=>j>=0);if(matches.length!==1)continue;const j=matches[0];legs.splice(j,0,{type:'FIX',kind:'RTE',ident:'PPOS',lat:hold.lat,lon:hold.lon,from:null,flyOver:true,hold:{...hold,key}});}
   else{const matches=legs.filter(l=>same(l,hold));if(matches.length!==1)continue;matches[0].hold={...hold,key};matches[0].flyOver=true;}
  }
  const direct=bank?.directTo;
  let directToSerial=null;
  if(Number.isInteger(direct?.serial)&&direct.serial>0&&direct.origin===origin&&direct.destination===dest&&validFix(direct.target)){
   const same=(l,p)=>l.type==='FIX'&&validFix(p)&&l.ident===p.ident&&length(vec(l,p))<.05;
   const find=p=>p?legs.map((l,i)=>same(l,p)?i:-1).filter(i=>i>=0)[p.ordinal??0]:undefined;
   const target=direct.target,existing=direct.existing?find(target):undefined;
   if(Number.isInteger(existing)){
    legs.splice(0,existing);legs[0]={...legs[0],from:null,turnDir:null,directTo:true};
    directToSerial=direct.serial;
   }else if(!direct.existing){
    const resume=find(direct.resume);
    const onward=Number.isInteger(resume)?legs.slice(resume):[];
    if(onward.length&&direct.joined===true)onward[0]={...onward[0],from:{ident:target.ident,lat:target.lat,lon:target.lon}};
    legs.splice(0,legs.length,{type:'FIX',kind:'RTE',ident:target.ident,lat:target.lat,lon:target.lon,from:null,altitude:null,speed:null,flyOver:false,directTo:true},
     ...(direct.joined===true&&onward.length?[]:[{type:'GAP',reason:'ROUTE_DISCONTINUITY',directToGap:true}]),...onward);
    directToSerial=direct.serial;
   }
  }
  return {origin,dest,legs,directToSerial,executedDirectFrom:directToSerial!==null?direct.executedFrom??null:null,revision:session.routeRevision||0,planKey:globalThis.B737AvionicsFmcComputerV1?.planKey?.(session)??null,originResetRevision:session.originResetRevision??0,performance:{...a},originPoint:coord(start)?{lat:start.lat,lon:start.lon,elevationFt:originElevationFt??null}:null,destinationPoint:geo['RUNWAY_ARR@'+dest]?.fixes?.[0]||session.activeNavFixEvidence?.DEST||globalThis.B737FlightScenarioCoreV1?.AIRPORTS?.[dest]||null};
 }
 const RAD=Math.PI/180;
 function routeArc(a,b){
  // Separate geodetic measurement for distance/ETA; keep local lateral
  // steering and intercept geometry unchanged.
  const phi=a.lat*RAD,psi=b.lat*RAD,lon=(b.lon-a.lon)*RAD;
  const h=clamp(Math.sin((psi-phi)/2)**2+Math.cos(phi)*Math.cos(psi)*Math.sin(lon/2)**2,0,1);
  const distance=2*3440.065*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
  const trueCourse=distance>.001?norm(Math.atan2(Math.sin(lon)*Math.cos(psi),
    Math.cos(phi)*Math.sin(psi)-Math.sin(phi)*Math.cos(psi)*Math.cos(lon))/RAD):null;
  return {distance,trueCourse};
 }
 function project(p,track,nm){
  const a=p.lat*RAD,b=p.lon*RAD,r=track*RAD,t=nm/3440.065;
  const lat=Math.asin(Math.sin(a)*Math.cos(t)+Math.cos(a)*Math.sin(t)*Math.cos(r));
  const lon=b+Math.atan2(Math.sin(r)*Math.sin(t)*Math.cos(a),Math.cos(t)-Math.sin(a)*Math.sin(lat));
  return {lat:lat/RAD,lon:delta(0,lon/RAD)};
 }
 const TURN_BANK_DEG=25,TURN_KT_TO_MPS=.514444,TURN_G=9.80665;
 // For constant wind, d(track)/d(heading) = TAS*cos(crab)/GS. Together
 // with the plant's g*tan(bank)/TAS that gives this ground-track radius.
 const groundTurnRadius=(gs,bank,cosCrab=1)=>(gs*TURN_KT_TO_MPS)**2/
   (TURN_G*Math.tan(bank*RAD)*clamp(cosCrab,.65,1))/1852;
 const crabCos=(frame,course)=>Math.cos(delta(course,vectorWind(frame,course).heading)*RAD);
 // A later tailwind can require a wider ground arc than the entry speed
 // alone. Choose the most demanding groundspeed in the committed course
 // change using current TAS and the scenario's own constant wind vector.
 function windFeasibleRadius(frame,course,deflection,gs){
  let radius=groundTurnRadius(gs,TURN_BANK_DEG,crabCos(frame,course));
  if(!finite(frame.windKt)||frame.windKt<=0||!finite(frame.windFromDeg))return radius;
  const courses=[course+deflection],tail=norm(frame.windFromDeg+180);
  if(norm(Math.sign(deflection)*(tail-course))<=Math.abs(deflection))courses.push(tail);
  for(const heading of courses){
   const wind=vectorWind(frame,heading);
   if(finite(wind.along)&&wind.along>0)
    radius=Math.max(radius,groundTurnRadius(wind.along,TURN_BANK_DEG,crabCos(frame,heading)));
  }
  return radius;
 }
 const liveTurnSpeed=(frame,course,fallback)=>{
  if(!finite(fallback))return null;
  const current=finite(frame.gsKt)&&frame.gsKt>=70&&frame.gsKt<=400?frame.gsKt:null;
  if(current!==null&&finite(frame.trueTrackDeg)&&Math.abs(delta(frame.trueTrackDeg,course))<5)return current;
  const projected=vectorWind(frame,course).along;
  return finite(projected)&&projected>=70&&projected<=400?projected:current??fallback;
 };
 // Approximate heading still accumulated during the plant's rate-limited
 // rollout. Small-step integral uses the same actuator rates as the plant.
 function rolloutTrackLead(frame,track){
  let bank=frame.bankDeg,demand=frame.flightControl?.commandedBankDeg??bank;
  if(!finite(bank)||Math.abs(bank)<.1||!finite(frame.gsKt)||frame.gsKt<60)return 0;
  const r=globalThis.B737FlightControlLawsV1?.RATES,rate=r?.lnavRollDegSec??6,tau=r?.lnavRollTauSec??.5;
  const decay=Math.exp(-.25/tau),turnGain=TURN_G*crabCos(frame,track)/(frame.gsKt*TURN_KT_TO_MPS)*.25/RAD;
  let degrees=0;
  for(let n=0;n<40&&Math.abs(bank)>.1;n++){
   demand*=decay;bank+=clamp(demand-bank,-rate*.25,rate*.25);
   degrees+=Math.tan(bank*RAD)*turnGain;
  }
  return degrees;
 }
 // Capture angle always shrinks as the lateral error closes, independently
 // of the separate FCOM arm/capture eligibility check. At 3 NM the two
 // training schedules meet smoothly (a far-off active LNAV can re-intercept).
 function lineIntercept(course,xtk,gs){
  const near=20*clamp(Math.abs(xtk)/.6,0,1);
  const far=25*clamp((Math.abs(xtk)-3)/2.5,0,1);
  const horizon=finite(gs)?clamp(gs*22/3600,.8,2.4):1.4;
  const body=Math.min(near,Math.atan2(Math.abs(xtk),horizon)/RAD);
  return norm(course+Math.sign(xtk)*(body+far));
 }
 // A fly-by is one tangent-to-tangent turn, not sequencing to the next
 // fix then steering across its outbound leg. Do not shrink the radius to
 // force a curve into short legs; leave an uncommitted corner in that case.
 function flyByPath(from,at,next,frame,inbound){
  if(!coord(from)||!coord(at)||!coord(next)||!inbound||at.directTo||at.flyOver||
   at.turnDir||at.hold||next.type!=='FIX'||next.turnDir||next.hold||next.directTo)return null;
  const incoming=routeArc(at,from),outgoing=routeArc(at,next);
  if(!finite(incoming.trueCourse)||!finite(outgoing.trueCourse))return null;
  const course=norm(incoming.trueCourse+180),outbound=outgoing.trueCourse,deflection=delta(course,outbound);
  const sweep=Math.abs(deflection),sign=Math.sign(deflection);
  const gs=liveTurnSpeed(frame,course,at.speed??frame.gsKt);
  if(!finite(gs)||gs<70||gs>400||sweep<=2||sweep>=150)return null;
  const radiusNm=windFeasibleRadius(frame,course,deflection,gs);
  const leadNm=radiusNm*Math.tan(sweep*RAD/2);
  if(leadNm>inbound.len*.45||leadNm>outgoing.distance*.45)return null;
  const entry=project(at,incoming.trueCourse,leadNm),exit=project(at,outbound,leadNm);
  const entryCourse=routeArc(entry,at).trueCourse??course;
  const center=project(entry,entryCourse+sign*90,radiusNm),start=routeArc(center,entry).trueCourse;
  const count=Math.max(2,Math.ceil(sweep/3)),points=[entry];
  for(let i=1;i<count;i++)points.push(project(center,start+sign*sweep*i/count,radiusNm));
  points.push(exit);
  return {points,entry,exit,center,start,sweep,sign,radiusNm,turnSpeedKt:gs,
   bankDeg:TURN_BANK_DEG,exitCourse:outbound,leadNm,flyBy:true};
 }
 function directedTurnPath(entry,entryTrack,fix,turnSpeedKt,cosCrab=1,radiusOverride=null){
  if(!coord(entry)||!coord(fix)||!finite(entryTrack)||!finite(turnSpeedKt)||turnSpeedKt<70||turnSpeedKt>400)return null;
  const sign=fix.turnDir==='Right'?1:fix.turnDir==='Left'?-1:0;if(!sign)return null;
  const radiusNm=radiusOverride??groundTurnRadius(turnSpeedKt,TURN_BANK_DEG,cosCrab);
  const center=project(entry,entryTrack+sign*90,radiusNm),start=bearing(vec(center,entry));
  const target=vec(center,fix),distance=length(target);if(distance<=radiusNm+.003)return null;
  const angle=Math.acos(radiusNm/distance)/RAD,base=bearing(target);
  const end=norm(base-sign*angle),sweep=norm(sign*(end-start));
  if(sweep<.5||sweep>359)return null;
  const count=Math.max(3,Math.ceil(sweep/3));
  const points=[entry];for(let i=1;i<=count;i++)points.push(project(center,start+sign*sweep*i/count,radiusNm));
  return {points,center,start,sweep,sign,radiusNm,turnSpeedKt,bankDeg:TURN_BANK_DEG,exit:points.at(-1),exitCourse:norm(end+sign*90)};
 }
 // The endpoint tangent changes as the radius widens. Iterate the common
 // chart/steering geometry a few times, keeping the min-bank safe curve.
 function measuredDirectedTurn(entry,track,fix,gs,frame){
  const cosine=crabCos(frame,track);
  let p=directedTurnPath(entry,track,fix,gs,cosine);
  if(!(frame.windKt>0))return p;
  for(let i=0;p&&i<3;i++){
   const radius=windFeasibleRadius(frame,track,p.sign*p.sweep,gs);
   if(radius<=p.radiusNm+.003)break;
   const widened=directedTurnPath(entry,track,fix,gs,cosine,radius);
   if(!widened)break; // retain the authored turn when no wider tangent exists
   p=widened;
  }
  return p;
 }
 // Direct-to chooses the shortest forward tangent of either bank direction;
 // normal/authored left/right legs continue to use directedTurnPath unchanged.
 function directToPath(entry,track,fix,gs){
  if(!coord(entry)||!coord(fix)||!finite(track)||!finite(gs)||gs<70||gs>450)return null;
  const bankDeg=TURN_BANK_DEG,radiusNm=(gs*TURN_KT_TO_MPS)**2/(TURN_G*Math.tan(bankDeg*RAD))/1852;
  const direct=routeArc(entry,fix);
  if(direct.distance<=.16||Math.abs(delta(track,direct.trueCourse))<=1)return null;
  const earth=3440.065,r=radiusNm/earth,options=[];
  for(const sign of [-1,1]){
   const center=project(entry,track+sign*90,radiusNm),start=routeArc(center,entry).trueCourse,target=routeArc(center,fix);
   if(target.distance<=radiusNm+.003||target.distance>=earth*Math.PI/2)continue;
   const end=norm(target.trueCourse-sign*Math.acos(clamp(Math.tan(r)/Math.tan(target.distance/earth),-1,1))/RAD);
   const sweep=norm(sign*(end-start));if(sweep<.25||sweep>359.5)continue;
   const count=Math.max(2,Math.ceil(sweep/3)),points=[{lat:entry.lat,lon:entry.lon}];
   for(let i=1;i<=count;i++)points.push(project(center,start+sign*sweep*i/count,radiusNm));
   const exit=points.at(-1),continuation=routeArc(exit,fix);
   const exitCourse=norm(routeArc(exit,center).trueCourse-sign*90);
   // Numerical check against backward/wrong tangency, including antimeridian.
   if(!finite(continuation.trueCourse)||Math.abs(delta(exitCourse,continuation.trueCourse))>.05)continue;
   options.push({points,center,start,sweep,sign,radiusNm,turnSpeedKt:gs,bankDeg,exit,exitCourse,
    distanceNm:radiusNm*sweep*RAD+continuation.distance,directTo:true});
  }
  return options.sort((a,b)=>a.distanceNm-b.distanceNm||a.sweep-b.sweep)[0]??null;
 }
 function conditionalTurnSpeed(plan,index,altitude){
  const fix=plan.legs[index],before=plan.legs[index-1];
  if(fix?.type!=='FIX'||!fix.turnDir||before?.type!=='ALTITUDE')return null;
  // A tighter executed constraint wins. A standard 250-kt departure cap
  // is the nominal training turn speed only when no tighter value exists.
  const cap=speedCap(plan.performance,'CLIMB',altitude,fix);
  return Math.min(250,cap,finite(before.speed)?before.speed:Infinity);
 }
 function vectorWind(frame,course){
  const tas=frame.tasKt??frame.iasKt, wind=frame.windKt, from=frame.windFromDeg;
  if(!finite(tas)||tas<40||!finite(wind)||wind<0||!finite(from))
   return {heading:course,along:frame.gsKt??tas};
  const angle=delta(course,from)*RAD;
  const crab=Math.asin(clamp(wind*Math.sin(angle)/tas,-.96,.96));
  return {heading:norm(course+crab/RAD),along:tas*Math.cos(crab)-wind*Math.cos(angle)};
 }
 function projectedAltitudes(plan,index,frame,variationAt,variation){
  const result=[];
  // Avoid extrapolating from very low/invalid rates; keep the existing
  // fallback forecast in those cases. Groundspeed and signed V/S are live.
  if(frame.airborne!==true||!finite(frame.vsFpm)||Math.abs(frame.vsFpm)<150)return result;
  let start=frame,altitude=frame.altitudeFt;
  for(let i=index;i<plan.legs.length;i++){
   const l=plan.legs[i], mag=variationAt?.(start)??variation;
   if(l.type!=='ALTITUDE'||!finite(mag))break;
   const difference=l.altitude.ft-altitude, minutes=difference/frame.vsFpm;
   if(minutes<0||minutes>18)break;
   const reference=norm(l.headingMag+mag);
   let track=reference,gs=vectorWind(frame,reference).along;
   if(l.headingOnly&&[frame.windKt,frame.windFromDeg,frame.tasKt].every(finite)){
    const x=frame.tasKt*Math.sin(reference*RAD)-frame.windKt*Math.sin(frame.windFromDeg*RAD);
    const y=frame.tasKt*Math.cos(reference*RAD)-frame.windKt*Math.cos(frame.windFromDeg*RAD);
    track=bearing({x,y});gs=Math.hypot(x,y);
   }
   if(!finite(gs)||gs<20||gs*minutes/60>120)break;
   // Quantize only the display forecast (roughly 60 m) to prevent map
   // rebuilding on every physics tick. Never sequence from predicted points.
   const point=project(start,track,gs*minutes/60);
   result.push({index:i,ident:l.ident,lat:Math.round(point.lat*2000)/2000,
    lon:Math.round(point.lon*2000)/2000,trackTrueDeg:track,segmentNm:gs*minutes/60,estimated:true});
   altitude=l.altitude.ft;start=point;
  }
  return result;
 }
 // Read-only route geometry for PROGRESS, independent of PERF INIT.
 // Do not infer CTA/ETA/fuel, bridge a discontinuity or extend an
 // en-route last fix straight to the airport without a terminal leg.
 function progressGeometry(plan,index,frame,{course=null,activeDistance=null,altitudePoints=[],radioPoints=[],activeTurn=null}={}){
  if(frame?.airborne!==true||!coord(frame)||!plan?.legs?.length||!plan.legs[index])return null;
  const rows=[];let point=frame,distance=0,stopReason=null;
  for(let i=index;i<plan.legs.length;i++){
   const leg=plan.legs[i];
   if(leg.type==='GAP'){stopReason=leg.reason??'ROUTE_DISCONTINUITY';break;}
   const computed=radioPoints.find(p=>p.index===i&&p.ident===leg.ident&&p.estimated===true&&coord(p));
   const projected=leg.type==='ALTITUDE'?altitudePoints.find(p=>p.index===i&&p.ident===leg.ident&&coord(p))??computed:
    ['DME','RADIAL'].includes(leg.type)?computed:null;
   const fix=leg.type==='FIX'&&coord(leg)?leg:null,at=fix??projected;
   const row={index:i,ident:leg.ident??null,courseTrueDeg:i===index&&finite(course)?course:null,distanceNm:null,
    estimated:leg.type!=='FIX'};
   if(!at){rows.push(row);stopReason='UNRESOLVED_'+leg.type;break;}
   const arc=routeArc(point,at);
   let segmentNm=projected?.segmentNm??(i===index&&finite(activeDistance)?activeDistance:arc.distance);
   if(fix&&((leg.turnDir||leg.directTo===true)&&i===index&&activeTurn?.turning===true||leg.turnDir&&i>index&&plan.legs[i-1]?.type==='ALTITUDE')){
    const prior=plan.legs[i-1],s=prior?.type==='ALTITUDE'?conditionalTurnSpeed(plan,i,prior.altitude.ft):null;
    const turn=i===index?activeTurn?.path:
     finite(point.trackTrueDeg)&&finite(s)?directedTurnPath(point,point.trackTrueDeg,fix,s):null;
    if(!turn){rows.push(row);stopReason='TURN_GEOMETRY_UNAVAILABLE';break;}
    const progress=i===index?clamp(activeTurn?.progress??0,0,turn.sweep):0,n=turn.points.length-1;
    const j=Math.min(n,Math.floor(progress/turn.sweep*n)+1);
    const points=[point,...turn.points.slice(j),fix];
    segmentNm=points.slice(1).reduce((sum,p,k)=>sum+routeArc(points[k],p).distance,0);
    row.estimated=true;
   }
   if(!finite(segmentNm)||segmentNm<0){rows.push(row);stopReason='GEOMETRY_UNAVAILABLE';break;}
   distance+=segmentNm;row.distanceNm=distance;
   row.courseTrueDeg??=projected?.trackTrueDeg??projected?.courseTrueDeg??arc.trueCourse;
   rows.push(row);point=projected&&finite(projected.courseTrueDeg)&&!finite(at.trackTrueDeg)?{...at,trackTrueDeg:projected.courseTrueDeg}:at;
   if(leg.hold){stopReason='HOLD_DURATION_UNKNOWN';break;}
   if(leg.terminal===true)break;
  }
  const last=rows.at(-1),arrival=plan.destinationPoint;
  const routeEnd=!stopReason&&last&&(plan.legs[last.index]?.terminal===true||last.index===plan.legs.length-1&&coord(arrival)&&length(vec(point,arrival))<=.1);
  const following=plan.legs[index]?.terminal===true?null:plan.legs[index+1],nextKnown=following?.type!=='GAP'&&typeof following?.ident==='string'?
   {index:index+1,ident:following.ident,courseTrueDeg:null,distanceNm:null}:null;
  return {quality:'SIMULATED_ROUTE_GEOMETRY',origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,planKey:plan.planKey,
   active:rows[0]??null,next:rows[1]??nextKnown,
   destination:routeEnd?{ident:plan.dest,distanceNm:distance,estimated:rows.some(r=>r.estimated)}:null,
   complete:routeEnd,stopReason:stopReason??(routeEnd?null:'UNVERIFIED_TERMINAL_GEOMETRY')};
 }
 const lnavLookahead=gs=>finite(gs)?clamp(gs*16/3600,.45,1.35):.85;
 const captureLookahead=(normal,quick,error)=>normal+(quick-normal)*clamp((Math.abs(error)-.08)/.32,0,1);
 function progressFromMeasuredClimb(plan,index,frame,conditions,altitudePoints){
  if(frame.airborne!==true||!finite(frame.vsFpm)||Math.abs(frame.vsFpm)<150||!altitudePoints.length)return null;
  let previousFt=frame.altitudeFt,seconds=0,dist=0;
  const flow=conditions.fuelFlowKgHr,measured=finite(conditions.fuelKg)&&conditions.fuelKg>=0&&finite(flow)&&flow>0&&flow<16000&&[1,2].includes(conditions.engines);
  const rows=[];
  for(const p of altitudePoints){
   const leg=plan.legs[p.index];if(leg?.ident!==p.ident||leg?.type!=='ALTITUDE')break;
   const alt=leg.altitude.ft,legSeconds=(alt-previousFt)/frame.vsFpm*60;
   if(!finite(legSeconds)||legSeconds<0||!finite(p.segmentNm)||p.segmentNm<0)break;
   seconds+=legSeconds;if(seconds>180)break; // Present rate and flow are a short-term observation, not an en route fuel model.
   dist+=p.segmentNm;previousFt=alt;
   const etaMs=finite(conditions.utcMs)?conditions.utcMs+seconds*1000:null;
   rows.push({ident:leg.ident,index:p.index,courseTrueDeg:p.trackTrueDeg,distanceNm:dist,etaMs,estimated:true,
    fuelKg:measured?Math.max(0,conditions.fuelKg-flow*seconds/3600):null});
  }
  return rows.length?{source:'MEASURED_CONDITIONAL_PROJECTION',active:rows[0],next:rows[1]??null,complete:false}:null;
 }
 function segment(from,to,p,heading,lookahead=null){
  const ab=vec(from,to),ap=vec(from,p),len=length(ab);if(len<.001)return null;
  const u={x:ab.x/len,y:ab.y/len},along=dot(ap,u),xtk=cross(u,ap);
  const nearest=clamp(along,0,len),dist=length({x:ap.x-u.x*nearest,y:ap.y-u.y*nearest});
  const course=bearing(u),hd=heading*Math.PI/180,h={x:Math.sin(hd),y:Math.cos(hd)},den=cross(h,u);
  const t=Math.abs(den)>1e-6?cross({x:-ap.x,y:-ap.y},u)/den:Infinity;
  const intersection=finite(t)?dot({x:ap.x+h.x*t,y:ap.y+h.y*t},u):Infinity;
  const engage=dist<=3||(Math.abs(delta(heading,course))<=90&&t>=0&&intersection>=0&&intersection<len);
  return {len,along,xtk,course,engage,track:norm(course+clamp(Math.atan2(xtk,lookahead===null?Math.max(1,Math.min(4,len-along)):captureLookahead(Math.max(1,Math.min(4,len-along)),lookahead,xtk))*180/Math.PI,-45,45))};
 }

 // SHI §11.31.16–17 — ordinary tracks are great-circle legs. Keep the
 // local segment helper for already-committed arcs and HOLD polylines.
 const sphereDot=(x,y)=>x[0]*y[0]+x[1]*y[1]+x[2]*y[2];
 const sphereCross=(x,y)=>[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
 const sphereScale=(x,f)=>x.map(v=>v*f);
 const sphereUnit=x=>{const n=Math.hypot(...x);return n>1e-10?sphereScale(x,1/n):null;};
 const spherePoint=p=>[Math.cos(p.lat*RAD)*Math.cos(p.lon*RAD),Math.cos(p.lat*RAD)*Math.sin(p.lon*RAD),Math.sin(p.lat*RAD)];
 const sphereAngle=(a,b,n)=>Math.atan2(sphereDot(n,sphereCross(a,b)),sphereDot(a,b));
 const sphereDistance=(a,b)=>Math.atan2(Math.hypot(...sphereCross(a,b)),sphereDot(a,b));
 function greatCircleSegment(from,to,p,heading,lookahead=null){
  if(!coord(from)||!coord(to)||!coord(p)||!finite(heading))return null;
  const radius=3440.065,a=spherePoint(from),b=spherePoint(to),x=spherePoint(p);
  const normal=sphereUnit(sphereCross(a,b));if(!normal)return null;
  const alpha=sphereAngle(a,b,normal),signed=clamp(sphereDot(x,normal),-1,1);
  const crossTrack=Math.asin(signed),xtk=crossTrack*radius;
  const foot=sphereUnit(x.map((v,i)=>v-signed*normal[i]));if(!foot)return null;
  const offset=sphereAngle(a,foot,normal),along=offset*radius,len=alpha*radius;
  const lat=p.lat*RAD,lon=p.lon*RAD;
  const east=[-Math.sin(lon),Math.cos(lon),0],north=[-Math.sin(lat)*Math.cos(lon),-Math.sin(lat)*Math.sin(lon),Math.cos(lat)];
  const tangent=sphereCross(normal,x),course=norm(Math.atan2(sphereDot(tangent,east),sphereDot(tangent,north))/RAD);
  const distanceToLeg=offset>=0&&offset<=alpha?Math.abs(xtk):radius*Math.min(sphereDistance(x,a),sphereDistance(x,b));
  let engage=distanceToLeg<=3;
  // Intersect the actual present-heading great circle with the finite
  // active leg, not the extension after the waypoint or behind the aircraft.
  if(!engage&&Math.abs(delta(heading,course))<=90){
   const h=east.map((e,i)=>e*Math.sin(heading*RAD)+north[i]*Math.cos(heading*RAD));
   const hNormal=sphereUnit(sphereCross(x,h));
   const q=hNormal&&sphereUnit(sphereCross(normal,hNormal));
   if(q)for(const candidate of [q,sphereScale(q,-1)]){
    const future=sphereAngle(x,candidate,hNormal),position=sphereAngle(a,candidate,normal);
    if(future>=0&&position>=0&&position<alpha-1e-10){engage=true;break;}
   }
  }
  const ld=Math.max(1,Math.min(4,len-along));
  return {len,along,xtk,course,engage,geometry:'GREAT_CIRCLE',
   track:norm(course+clamp(Math.atan2(xtk,lookahead===null?ld:captureLookahead(ld,lookahead,xtk))/RAD,-45,45))};
 }

 // TRAINING ESTIMATES ONLY. No Boeing drag/thrust/fuel/ECON tables supplied.
 // ISA pressure and compressible CAS/Mach conversion, not an actual-aircraft performance database.
 function atmosphere(ft,isa=0){
  const h=clamp(ft,0,41000)*.3048,base=Math.min(h,11000),T=288.15-.0065*base,p=101325*Math.pow(T/288.15,5.25588)*Math.exp(-Math.max(0,h-11000)*9.80665/(287.05287*216.65));
  return {p,T:Math.max(150,T+isa)};
 }
 function casAtMach(m,ft){const {p}=atmosphere(ft),q=p*(Math.pow(1+.2*m*m,3.5)-1);return 661.4788*Math.sqrt(5*(Math.pow(1+q/101325,2/7)-1));}
 function machAtCas(cas,ft){
  const {p}=atmosphere(ft),q=101325*(Math.pow(1+.2*Math.pow(cas/661.4788,2),3.5)-1);
  return Math.sqrt(5*(Math.pow(1+q/p,2/7)-1));
 }
 function tasAtCas(cas,ft,isa){const {p,T}=atmosphere(ft,isa),q=101325*(Math.pow(1+.2*Math.pow(cas/661.4788,2),3.5)-1),m=Math.sqrt(5*(Math.pow(1+q/p,2/7)-1));return m*Math.sqrt(1.4*287.05287*T)/.514444;}
 const num=v=>/^\d+(?:\.\d+)?$/.test(String(v??''))?Number(v):null;
 const signedNum=v=>/^[+-]?\d+(?:\.\d+)?$/.test(String(v??''))?Number(v):null;
 function perfInputs(a,fuelKg,{forecast=false,actual=null}={}){
  const [g,c]=String(a.GW_CG||'').split('/'),z=num(a.ZFW),f=finite(fuelKg)&&fuelKg>=0?fuelKg:num(a.FUEL)!==null?num(a.FUEL)*1000:null;
  const observedMass=finite(actual?.massKg)&&actual.massKg>=30000&&actual.massKg<=75000?actual.massKg:null;
  const gw=z!==null&&f!==null?z*1000+f:num(g)!==null?num(g)*1000:forecast?observedMass:null,crz=alt(a.CRZ_ALT)?.ft??null,ci=num(a.CI),res=num(a.RESERVES);
  const [wd,ws]=String(a.CRZ_WIND||'').split('/').map(num),std=crz!==null?15-1.9812*Math.min(crz,36089)/1000:null;
  const enteredIsa=a.PERF_TEMP_SOURCE==='OAT'&&std!==null&&signedNum(a.TC_OAT)!==null?signedNum(a.TC_OAT)-std:signedNum(a.ISA_DEV);
  const localIsa=forecast&&finite(actual?.satC)&&Math.abs(actual.satC)<=100&&finite(actual?.pressureAltitudeFt)?clamp(actual.satC-(15-1.9812*Math.min(actual.pressureAltitudeFt,36089)/1000),-45,45):null;
  const isa=enteredIsa??localIsa??0,forecastWind=finite(wd)&&wd>=0&&wd<=360&&finite(ws)&&ws>=0&&ws<=250;
  const observedWind=forecast&&finite(actual?.windFromDeg)&&actual.windFromDeg>=0&&actual.windFromDeg<=360&&finite(actual.windKt)&&actual.windKt>=0&&actual.windKt<=250;
  const dev=/^([+-]?\d{1,2})([CF])?$/.exec(String(a.DESC_ISA??'').trim().toUpperCase());
  const descentIsa=dev?Number(dev[1])*(dev[2]==='F'?5/9:1):null;
  return {gw,z,fuelKg:f,cg:num(c)??18.5,ci,res,crz,isa,descentIsa,windFromDeg:forecastWind?wd%360:observedWind?actual.windFromDeg%360:0,windKt:forecastWind?ws:observedWind?actual.windKt:0,
   windSource:forecastWind?'ENTERED_CRUISE_FORECAST':observedWind?'SIMULATOR_OBSERVED_WIND_PERSISTENCE':'NO_FORECAST_WIND_ENTERED',
   temperatureSource:enteredIsa!==null?'ENTERED_TEMPERATURE':localIsa!==null?'SIMULATOR_OBSERVED_ISA_DEVIATION':'STANDARD_ATMOSPHERE',
   massSource:z!==null&&f!==null?'ZFW_PLUS_FUEL':num(g)!==null?'EXECUTED_GROSS_WEIGHT':observedMass!==null?'SIMULATOR_CONFIGURED_MASS':null,
   transitionAltitudeFt:alt(a.TRANS_ALT)?.ft??18000,
   ready:finite(gw)&&gw>0&&f!==null&&gw>f&&finite(crz)&&crz>0&&Number.isInteger(ci)&&ci>=0&&ci<=200&&(forecast&&res===null||res!==null&&res>=0&&res<=99.9)};
 }
 function speedBounds(a,phase,ft){
  const prefix=phase==='CLIMB'?'CLB':phase==='DESCENT'?'DES':'CRZ';
  const parse=(v,d)=>{const x=String(v||d).split('/');return [num(x[0]),/^\.\d{2,3}$/.test(x[1]||'')?Number(x[1]):null];};
  const lo=parse(a[prefix+'_MIN'],'210/.400'),hi=parse(a[prefix+'_MAX'],'340/.820');
  if([...lo,...hi].some(x=>x===null))return null;
  const maxMach=Math.min(.82,hi[1]),max=Math.min(340,hi[0],casAtMach(maxMach,ft));
  // The CAS/Mach crossover is the lesser speed of each schedule.
  const min=Math.min(lo[0],casAtMach(lo[1],ft));
  return min<=max?{min,max,maxMach,prefix}:null;
 }
 function speedCap(a,phase,ft,leg){
  const prefix=phase==='CLIMB'?'CLB':phase==='DESCENT'?'DES':'CRZ';
  const rest=/^(\d{2,3})\/(\d{3,5})$/.exec(String(a[prefix+'_REST']||''));
  const standard=ft<10000?250:Infinity;
  const entered=rest&&ft<Number(rest[2])&&Number(rest[1])>=100?Number(rest[1]):Infinity;
  const cap=Math.min(standard,entered);
  return Math.min(cap,finite(leg?.speed)&&leg.speed>0?leg.speed:Infinity);
 }
 function climbReference(a,massKg,ft,leg){
  const b=speedBounds(a,'CLIMB',ft);if(!b||!finite(massKg)||massKg<30000||massKg>75000||!finite(ft))return null;
  const clean=220*Math.sqrt(massKg/55000),limit=Math.min(b.max,speedCap(a,'CLIMB',ft,leg));
  if(!finite(limit)||limit<100)return null;
  const rate=Math.min(clean+50,casAtMach(.74,ft)),angle=Math.min(clean,casAtMach(.74,ft));
  return {quality:'TRAINING_ESTIMATE',source:'CLASSIC_FCTM_3_3_3_4_APPROX_WITH_UNIFIED_CLEAN_CUE',massKg,altitudeFt:ft,cleanKt:Math.round(clean),
   maxRateKt:Math.round(Math.min(limit,clamp(rate,b.min,b.max))),maxAngleKt:Math.round(Math.min(limit,clamp(angle,b.min,b.max)))};
 }
 function crossoverAltitudeFt(iasKt,mach){
  if(!finite(iasKt)||!finite(mach)||iasKt<=0||mach<=0||
     casAtMach(mach,0)<iasKt||casAtMach(mach,41000)>iasKt)return null;
  let lo=0,hi=41000;
  for(let i=0;i<24;i++){const mid=(lo+hi)/2;if(casAtMach(mach,mid)>iasKt)lo=mid;else hi=mid;}
  return Math.round((lo+hi)/2);
 }
 // The FCOM defines CI behavior and valid values, not the FMC database.
 // CLB/DES use explicit training bands, centered on Classic speed references,
 // with diminishing acceleration per additional unit of time/fuel cost ratio.
 // These endpoints/sensitivities are model settings, NOT Boeing table data.
 function trainingPair(d,phase,track){
  if(!d.ready||!Number.isInteger(d.ci)||d.ci<0||d.ci>200)return null;
  const [lowKt,highKt,lowMach,highMach]=phase==='CLIMB'?[255,320,.69,.79]:
   phase==='DESCENT'?[245,315,.68,.79]:[248,320,.695,.80];
  const ciFraction=(1-Math.exp(-d.ci/90))/(1-Math.exp(-200/90));
  const massScale=Math.sqrt(clamp(d.gw,34000,70000)/55000);
  const headwind=d.windKt*Math.cos(delta(track??0,d.windFromDeg)*Math.PI/180);
  const windKt=phase==='CRUISE'?clamp(headwind*.05,-6,9):0;
  // Verify crossover from the pressure curve, not a fixed flight level.
  // Compute using the displayed target precision, so the two labels agree.
  const iasKt=Math.round(clamp(lowKt*massScale+(highKt-lowKt*massScale)*ciFraction+windKt,205,340));
  const mach=Number(clamp(lowMach+(massScale-1)*.08*(1-ciFraction)+(highMach-lowMach)*ciFraction+windKt*.00025,.62,.82).toFixed(3));
  return {iasKt,mach,costIndex:d.ci,crossoverPressureAltitudeFt:crossoverAltitudeFt(iasKt,mach),
   source:'ECON_'+phase+'_TRAINING',displayLabel:'TGT SPD EST',quality:'TRAINING_ESTIMATE',
   certification:'SIMULATION_ONLY'};
 }
 function phaseEconomy(a,d,phase,track){
  const prefix=phase==='CLIMB'?'CLB':'DES';
  if(a[prefix+'_SPEED']||phase==='CLIMB'&&['MAX_RATE','MAX_ANGLE'].includes(a.CLB_MODE))return null;
  return trainingPair(d,phase,track);
 }
 function sharedEconomy(a,d,track,provider){
  if(!d.ready||!finite(d.crz))return null;
  const ft=Math.min(d.crz,provider?.altitudeLimits?.()?.maximumOperatingAltitudeFt??37000,37000),bounds=speedBounds(a,'CRUISE',ft);
  if(!bounds)return null;
  const pair=trainingPair(d,'CRUISE',track);
  const fallback=clamp(Math.min(pair.iasKt,casAtMach(pair.mach,ft)),bounds.min,bounds.max);
  const trainingMax=Math.min(bounds.max,320,casAtMach(.8,ft));
  const fromProvider=provider?.speed?.('CRUISE',ft,track,d.gw,{targetKt:fallback,source:'ECON_TRAINING',bounds:{...bounds,max:Math.max(bounds.min,trainingMax)}});
  const iasKt=Math.min(Math.round(clamp(finite(fromProvider)?fromProvider:fallback,bounds.min,bounds.max)),Math.floor(bounds.max));
  const mach=machAtCas(iasKt,ft),iasLimitKt=Math.max(iasKt,pair.iasKt);
  return {iasKt,iasLimitKt,mach,referenceAltitudeFt:ft,crossoverPressureAltitudeFt:crossoverAltitudeFt(iasLimitKt,mach),
   costIndex:d.ci,source:'SHARED_ECON_TRAINING',displayLabel:'ECON CRZ SIM EST',quality:'TRAINING_ESTIMATE',
   referenceSource:provider?.lrc?.(ft,d.gw)?.source??'GENERIC_TRAINING_MODEL'};
 }
 const performanceProvider=(d,c={})=>globalThis.B737TrajectoryPerformanceV2?.make({weightKg:d.gw,isa:d.isa,ci:d.ci,windFromDeg:d.windFromDeg,windKt:d.windKt,engines:c.engines,engineAI:c.engineAI,wingAI:c.wingAI});
 function routeEconomyTrack(plan,frame){
  const origin=plan.legs?.find(l=>coord(l.from))?.from??frame;
  return coord(origin)&&coord(plan.destinationPoint)?bearing(vec(origin,plan.destinationPoint)):frame.trueHeadingDeg;
 }
 function phaseSpeed(a,d,phase,ft,track,leg,shared){
  const b=speedBounds(a,phase,ft);if(!b||!d.ready)return null;
  const [raw,cross]=String(a[b.prefix+'_SPEED']||'').split('/');
  const enteredCas=/^\.\d{2,3}$/.test(raw)?casAtMach(Number(raw),ft):speed(raw);
  const manual=enteredCas!==null&&/^\.\d{2,3}$/.test(cross||'')?Math.min(enteredCas,casAtMach(Number(cross),ft)):enteredCas;
  const wind=d.windKt*Math.cos(delta(track??0,d.windFromDeg)*Math.PI/180);
  const lrc=phase==='CRUISE'&&a.CRZ_MODE==='LRC'&&manual===null;
  const specialClimb=phase==='CLIMB'&&manual===null&&['MAX_RATE','MAX_ANGLE'].includes(a.CLB_MODE);
  const economy=phase==='CRUISE'&&manual===null&&!lrc?
    shared===undefined?sharedEconomy(a,d,track,performanceProvider(d)):shared:null;
  const climbSchedule=phase==='CLIMB'&&manual===null&&!specialClimb?phaseEconomy(a,d,'CLIMB',track):null;
  const descentSchedule=phase==='DESCENT'&&manual===null?phaseEconomy(a,d,'DESCENT',track):null;
  const pair=climbSchedule??descentSchedule??economy;
  const pairMachCas=pair?casAtMach(pair.mach,ft):null;
  const pairIas=pair?.iasLimitKt??pair?.iasKt;
  const econ=pair?Math.min(pairIas,pairMachCas):null;
  const machSet=manual!==null?
   (raw.startsWith('.')?Number(raw):/^\.\d{2,3}$/.test(cross||'')&&casAtMach(Number(cross),ft)<=enteredCas?Number(cross):null):
   pair&&pairMachCas<pairIas?pair.mach:null;
  const lrcData=lrc?performanceProvider(d)?.lrc(ft,d.gw):null;
  if(lrc&&!finite(lrcData?.iasKt))return null;
  const reference=specialClimb?climbReference(a,d.gw,ft,leg):null;
  if(specialClimb&&!reference||!specialClimb&&manual===null&&!lrc&&!finite(econ))return null;
  let target=reference?(a.CLB_MODE==='MAX_RATE'?reference.maxRateKt:reference.maxAngleKt):
   manual!==null?Math.min(manual,b.max):lrc?clamp(lrcData.iasKt,b.min,b.max):clamp(econ,b.min,b.max);
  const cap=speedCap(a,phase,ft,leg);
  const machCap=finite(leg?.mach)?casAtMach(leg.mach,ft):Infinity;
  // Normal ECON descent uses 240 KIAS below the configured restriction
  // altitude. Explicit speeds and tighter restrictions still take precedence.
  const descentRestriction=/^(\d{2,3})\/(\d{3,5})$/.exec(a.DES_REST||'250/10000');
  const normalDescentCap=descentSchedule&&descentRestriction&&ft<Number(descentRestriction[2])?240:Infinity;
  target=Math.min(target,cap,machCap,normalDescentCap);
  const candidateMach=finite(machCap)&&target===machCap?leg.mach:
   target===b.max&&Math.abs(target-casAtMach(b.maxMach,ft))<.05?b.maxMach:machSet;
  const targetMach=finite(candidateMach)&&Math.abs(target-casAtMach(candidateMach,ft))<.05?candidateMach:null;
  return {targetKt:Math.min(Math.round(target),Math.floor(b.max),Math.floor(cap),Math.floor(normalDescentCap)),limitKt:finite(Math.min(cap,normalDescentCap))?Math.min(cap,normalDescentCap):null,
   source:manual!==null?'MANUAL':reference?a.CLB_MODE+'_TRAINING':lrc?'LRC':pair?.source??'ECON_TRAINING',bounds:b,wind,
   economy,climbSchedule,descentSchedule,speedMode:targetMach===null?'IAS':'MACH',targetMach};
 }
 const forecastCache=new WeakMap(),rtaFastCache=new WeakMap(),rtaSlowCache=new WeakMap();
 function conditionalFix(prev,l,prevFt,d,conditions,provider){
  const mag=conditions.variationAt?.(prev)??conditions.variation;if(!finite(mag)||!finite(l.headingMag))return null;
  const course=norm(l.headingMag+mag),r=course*Math.PI/180,u={x:Math.sin(r),y:Math.cos(r)};let nm=null;
  if(l.type==='ALTITUDE'){
   const ft=l.altitude?.ft;if(!finite(ft))return null;const satisfied=l.climb?prevFt>=ft:prevFt<=ft;
   const phase=ft>=prevFt?'CLIMB':'DESCENT',fn=phase==='CLIMB'?provider?.climbAirNm:provider?.descentAirNm;
   const dist=h=>{const lo=Math.floor(h/1000)*1000,hi=Math.min(37000,lo+1000);return !fn?h/340:hi===lo?fn(lo):fn(lo)+(fn(hi)-fn(lo))*(h-lo)/(hi-lo);};
   nm=satisfied?0:Math.abs(dist(ft)-dist(prevFt))*(provider?.windFactor(course,phase)??1);
  }else if(l.type==='DME'&&coord(l.station)){
   const q=vec(prev,l.station),p=dot(q,u),disc=p*p-dot(q,q)+l.target*l.target;if(disc<0)return null;
   nm=[p-Math.sqrt(disc),p+Math.sqrt(disc)].filter(x=>x>=0).sort((a,b)=>a-b)[0];
  }else if(l.type==='RADIAL'&&coord(l.station)){
   const sm=conditions.variationAt?.(l.station)??mag,rr=norm(l.target+sm)*Math.PI/180,v={x:Math.sin(rr),y:Math.cos(rr)},q=vec(prev,l.station),den=cross(u,v);if(Math.abs(den)<1e-6)return null;
   nm=cross(q,v)/den;if(cross(q,u)/den<0)return null;
  }
  if(!finite(nm)||nm<0||nm>250)return null;
  const a=prev.lat*Math.PI/180,b=prev.lon*Math.PI/180,t=nm/3440.065,lat=Math.asin(Math.sin(a)*Math.cos(t)+Math.cos(a)*Math.sin(t)*Math.cos(r)),lon=b+Math.atan2(Math.sin(r)*Math.sin(t)*Math.cos(a),Math.cos(t)-Math.sin(a)*Math.sin(lat));
  return {lat:lat*180/Math.PI,lon:((lon*180/Math.PI+540)%360)-180,estimated:true,distanceNm:nm,courseTrueDeg:course};
 }
 function routeForecast(plan,index,frame,conditions={},rtaBound=null){
  const cache=rtaBound==='FAST'?rtaFastCache:rtaBound==='SLOW'?rtaSlowCache:forecastCache;
  const a=plan.performance,d=perfInputs(a,conditions.fuelKg,{forecast:true,actual:conditions.forecastAir}),api=globalThis.B737TrajectoryPredictorV1;
  const empty={origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,quality:'UNAVAILABLE',ready:false,reason:!api?'TRAJECTORY_ENGINE_NOT_LOADED':!d.ready?'PERF_INIT_REQUIRED':!coord(frame)||!finite(frame.altitudeFt)?'POSITION_OR_ALTITUDE_REQUIRED':'ROUTE_GEOMETRY_REQUIRED',requiredInput:!d.ready?d.fuelKg===null?'FUEL_QUANTITY':d.gw===null?'GROSS_WEIGHT':d.crz===null?'CRUISE_ALTITUDE':d.ci===null?'COST_INDEX':'PERF_INIT':null,waypoints:[],destination:null};
  if(!d.ready||!coord(frame)||!finite(frame.altitudeFt)||!api)return empty;
  const selected=globalThis.B737AircraftProfileStore?.get?.(),oei=conditions.engines===1?globalThis.B737QrhOeiV1:null,oeiConfig=oei?.config?.(conditions.failedSide),oeiInputs=oei?.flightInputs?.({active:a},frame,globalThis.B737UnifiedAvionicsNetworkV1),key=JSON.stringify([conditions.directedTurnState?.turning,Math.round(conditions.directedTurnState?.progress??0),oeiConfig,oeiInputs?.isa,oeiInputs?.tatC,oeiInputs?.mach,index,Math.round(frame.lat*2000),Math.round(frame.lon*2000),Math.round(frame.altitudeFt/20),speedCap(a,'CLIMB',frame.altitudeFt,null),speedCap(a,'DESCENT',frame.altitudeFt,null),speedCap(a,'CRUISE',frame.altitudeFt,null),d.ci,d.crz,a.CLB_MODE,a.CLB_SPEED,a.CLB_REST,a.CLB_MIN,a.CLB_MAX,a.CRZ_MODE,a.CRZ_SPEED,a.CRZ_MIN,a.CRZ_MAX,a.DES_MODE,a.DES_SPEED,a.DES_REST,a.DES_MIN,a.DES_MAX,Math.round(d.fuelKg/10),Math.round(d.gw/25),Math.round(d.isa*4),Math.round(d.windFromDeg),Math.round(d.windKt),finite(conditions.fuelFlowKgHr)?Math.round(conditions.fuelFlowKgHr/50):null,conditions.forecastPhase,Math.floor((conditions.utcMs??0)/1000),conditions.engines,conditions.failedSide,conditions.engineAI,conditions.wingAI,selected?.aircraftModel,selected?.engineVariant,globalThis.B737PerformanceEngineV07?.selectedRating?.(selected?.aircraftModel),conditions.variation,frame.airborne,globalThis.B737TrajectoryPerformanceV2?.maintenance?.revision()??0]);
  const cached=cache.get(plan);if(cached?.key===key)return cached.value;
  const provider=performanceProvider(d,conditions);
  const economy=(conditions.engines===2||conditions.engines===undefined)&&!a.CRZ_SPEED&&a.CRZ_MODE!=='LRC'?
   sharedEconomy(a,d,routeEconomyTrack(plan,frame),provider):null;
  let prev=frame,prevFt=frame.altitudeFt,complete=true,stopReason=null;const legs=[];
  let cruiseWind=null;const uniqueId=id=>plan.legs.filter(l=>l.ident===id).length===1;
  function updateCruiseWind(l){if(!l?.ident||!uniqueId(l.ident))return;const w=/^(\d{1,3})\/(\d{1,3})$/.exec(a['CRZ_WIND_AT_'+plan.origin+'_'+plan.dest+'_'+l.ident]||'');if(w&&+w[1]<=360&&+w[2]<=250)cruiseWind={from:+w[1]%360,kt:+w[2]};}
  for(let j=0;j<index;j++)updateCruiseWind(plan.legs[j]);
  for(let j=index;j<plan.legs.length;j++){
   const l=plan.legs[j];if(l.type==='GAP'){complete=false;stopReason=l.reason??'ROUTE_DISCONTINUITY';break;}
   const point=l.type==='FIX'&&coord(l)?l:conditionalFix(prev,l,prevFt,d,conditions,provider);if(!coord(point)){complete=false;stopReason='UNRESOLVED_'+l.type;break;}
   const arc=routeArc(prev,point);
   let nm=point.estimated===true?point.distanceNm:arc.distance,course=point.estimated===true?point.courseTrueDeg:arc.trueCourse??norm(l.headingMag??frame.trueHeadingDeg??0);
   let pathPoints=null;
   const earlier=plan.legs[j-1],turnSpeed=conditionalTurnSpeed(plan,j,earlier?.altitude?.ft);
   if(turnSpeed&&l.type==='FIX'){
    const activeTurn=j===index?conditions.directedTurnState:null,earlierMag=conditions.variationAt?.(prev)??conditions.variation;
    const turn=activeTurn?.turning===true?activeTurn.path:
     prev.estimated===true&&finite(prev.courseTrueDeg??earlierMag)?
      directedTurnPath(prev,prev.courseTrueDeg??norm(earlier.headingMag+earlierMag),l,turnSpeed):null;
    if(turn){
     const count=turn.points.length-1,progress=activeTurn?.turning?clamp(activeTurn.progress,0,turn.sweep):0;
     const at=Math.min(count,Math.floor(progress/turn.sweep*count)+1);
     pathPoints=[{lat:prev.lat,lon:prev.lon},...turn.points.slice(at),{lat:l.lat,lon:l.lon}];
     nm=pathPoints.slice(1).reduce((sum,p,i)=>sum+routeArc(pathPoints[i],p).distance,0);
     if(nm>.001)course=bearing(vec(pathPoints[0],pathPoints[1]));
    }
   }
   const al=l.altitude?String(l.altitude.ft)+(l.type==='ALTITUDE'?(l.climb?'A':'B'):l.altitude.restriction||''):'-----';
   updateCruiseWind(l);
   legs.push({cruiseWind,ident:l.ident,index:j,segmentNm:nm,courseTrueDeg:course,...(pathPoints?{pathPoints}:{}),constraint:l.constraintText??((l.speed??'----')+'/'+al),lat:point.lat,lon:point.lon,estimated:point.estimated===true});prev=point;
   if(finite(l.altitude?.ft))prevFt=l.type==='ALTITUDE'?(l.climb?Math.max(prevFt,l.altitude.ft):Math.min(prevFt,l.altitude.ft)):l.altitude.ft;else prevFt=Math.min(d.crz,prevFt+nm*300);
   // ETA/FOB to the entry fix are valid before a holding delay is known.
   if(l.hold){complete=false;stopReason='HOLD_DURATION_UNKNOWN';break;}
   if(l.terminal===true)break; // published missed approach is not part of the planned landing.
  }
  const lastRouteLeg=legs.at(-1),lastSource=plan.legs[lastRouteLeg?.index];
  const landingRunway=complete&&lastSource?.terminal===true;
  const progressTerminalVerified=complete&&!!lastRouteLeg&&(landingRunway||coord(plan.destinationPoint)&&length(vec(lastRouteLeg,plan.destinationPoint))<=.1);
  const progressInput={wind:d.windSource,temperature:d.temperatureSource,mass:d.massSource,
   fuel:finite(conditions.fuelKg)?'LIVE_FUEL_SUMMATION':'EXECUTED_PERF_FUEL',altitude:conditions.adcValid===true?'PRESSURE_ALTITUDE':'SIMULATOR_PROFILE'};

  if(!legs.length&&!(complete&&coord(plan.destinationPoint)))return {...empty,reason:stopReason??empty.reason};
  if(landingRunway){/* Already at the executed runway; do not extend to airport reference. */}
  else if(complete&&coord(plan.destinationPoint)){
   const arc=routeArc(prev,plan.destinationPoint),nm=arc.distance;
   if(nm>.01)legs.push({cruiseWind,ident:plan.dest,index:plan.legs.length,segmentNm:nm,courseTrueDeg:arc.trueCourse,lat:plan.destinationPoint.lat,lon:plan.destinationPoint.lon});
  }else {complete=false;stopReason=stopReason??'DESTINATION_COORDINATES_REQUIRED';}
  const airport=globalThis.B737FlightScenarioCoreV1?.AIRPORTS?.[plan.dest];
  const elevation=[landingRunway?lastSource?.altitude?.ft:null,plan.destinationPoint?.elevationFt,airport?.elevationFt,airport?.elevation,airport?.altitudeFt].find(finite);
  if(conditions.engines===null)return {...empty,reason:'ENGINE_STATE_UNAVAILABLE'};
  if(conditions.engines===0)return {...empty,reason:'ALL_ENGINES_INOPERATIVE'};
  if(conditions.engines===1){
   const eo=globalThis.B737QrhOeiV1,side=conditions.failedSide,total=complete?legs.reduce((s,l)=>s+l.segmentNm,0):null;
   const wind=finite(total)&&total>0?legs.reduce((s,l)=>s+l.segmentNm*d.windKt*Math.cos(delta(l.courseTrueDeg,d.windFromDeg)*Math.PI/180),0)/total:null;
   const context=eo?.runtimeContext(side,{...eo.flightInputs({active:a},frame,globalThis.B737UnifiedAvionicsNetworkV1),massKg:d.gw,groundNm:total,headwindKt:wind});
   const result=context?eo.evaluate(context):null;
   if(result&&context){result.continuousPoint=eo.point(context);result.driftProfile=eo.profile(context);}
   const trip=result?.trip,etaMs=finite(trip?.timeMin)&&finite(conditions.utcMs)?conditions.utcMs+trip.timeMin*60000:null;
   const remaining=complete&&finite(trip?.fuelKg)?d.fuelKg-trip.fuelKg:null;
   const tripReady=complete&&finite(total)&&total>0&&finite(trip?.fuelKg)&&trip.fuelKg>=0&&finite(trip?.timeMin)&&trip.timeMin>0;
   const warnings=tripReady?api.fuelWarnings(remaining,d.res===null?null:d.res*1000):[];
   const value={...empty,origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,quality:'QRH_OEI_ADVISORY',source:result?.source??null,reason:['QRH_SOURCE_ADVISORY','FCOM_SOURCE_ADVISORY'].includes(result?.quality)?'ENGINE_OUT_SOURCE_ADVISORY':'QRH_ENGINE_OUT_UNAVAILABLE',engineOut:result??null,actualFailedSide:side,complete:tripReady,ready:tripReady,routeStopReason:stopReason,requiredFuelKg:tripReady?trip.fuelKg:null,remainingFuelRawKg:tripReady?remaining:null,reserveWarnings:warnings,
    progressTerminalVerified,progressInput,fuelAtDestinationKg:tripReady?Math.max(0,remaining):null,destination:tripReady?{ident:plan.dest,distanceNm:total,etaMs,eta:finite(etaMs)?new Date(etaMs).toISOString().slice(11,16).replace(':','')+'Z':null,fuelKg:Math.max(0,remaining)}:null};
   cache.set(plan,{key,value});return value;
  }
  const terminal=legs.at(-1),runwayHeight=/^RW(?:Y)?\d{2}[LRC]?$/i.test(terminal?.ident||'')?api.limits(terminal.constraint):null;
  const endFt=complete&&runwayHeight&&runwayHeight.lo===runwayHeight.hi&&Math.abs(runwayHeight.lo-(elevation??runwayHeight.lo))<=150?runwayHeight.lo:elevation??0;
  const descentWinds=[1,2,3].map(n=>{const h=alt(a['DESC_ALT'+n])?.ft,w=/^(\d{1,3})\/(\d{1,3})$/.exec(String(a['DESC_WIND'+n]||''));return finite(h)&&w&&+w[1]<=360&&+w[2]<=250?{altitudeFt:h,from:+w[1]%360,kt:+w[2]}:null;}).filter(Boolean);
  const stepWind=/^(\d{1,3})\/(\d{1,3})$/.exec(a.CRZ_STEP_WIND||'');
  const value=api.solve({observedFlow:frame.airborne===true&&!rtaBound&&conditions.engines===2?{phase:conditions.forecastPhase,kgHr:conditions.fuelFlowKgHr}:null,engineAI:conditions.engineAI,wingAI:conditions.wingAI,stepAltitudeFt:rtaBound?null:alt(a.CRZ_STEP)?.ft??null,rtaActive:!!(a.RTA_WPT&&a.RTA_TIME),stepWind:stepWind?{from:+stepWind[1]%360,kt:+stepWind[2]}:null,descentWinds,descentIsa:d.descentIsa,legs,startPoint:frame,startFt:frame.altitudeFt,endFt,crz:d.crz,gw:d.gw,fuelKg:d.fuelKg,ci:d.ci,isa:d.isa,windFromDeg:d.windFromDeg,windKt:d.windKt,transitionAltitudeFt:d.transitionAltitudeFt,nowMs:conditions.utcMs,origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,engines:conditions.engines,computeTrip:!rtaBound&&frame.airborne===false,complete,reservesKg:d.res===null?null:d.res*1000,onGround:frame.airborne===false,assumedDestinationAltitude:elevation===undefined,
   speedAt:(phase,ft,course,weight,restriction)=>{
    const choice=phaseSpeed(a,{...d,gw:weight},phase,ft,course,{speed:restriction?.speed,mach:restriction?.mach},economy);
    if(rtaBound&&choice?.bounds){
     const machLimit=finite(restriction?.mach)?casAtMach(restriction.mach,ft):Infinity;
     const bound=Math.min(machLimit,choice.limitKt??Infinity,choice.bounds[rtaBound==='FAST'?'max':'min']);
     if(finite(bound))return {...choice,source:'RTA_LIMIT_TRAINING',lockedSchedule:true,targetKt:bound,bounds:{...choice.bounds,min:bound,max:bound}};
    }
    // Keep the selected CLB reference and CRZ estimate independent in the
    // predictor. Preserve true RTA bounds in phaseSpeed and the RTA branch.
    return choice?{...choice,lockedSchedule:true}:choice;
   }})??empty;
  value.progressTerminalVerified=progressTerminalVerified;value.progressInput=progressInput;
  if(economy)value.economyCruise=economy;
  const economyTrack=routeEconomyTrack(plan,frame);
  const climbSchedule=phaseEconomy(a,d,'CLIMB',economyTrack),descentSchedule=phaseEconomy(a,d,'DESCENT',economyTrack);
  if(climbSchedule)value.climbSpeedSchedule=climbSchedule;
  if(descentSchedule)value.descentSpeedSchedule=descentSchedule;
  if(stopReason)value.routeStopReason=stopReason;cache.set(plan,{key,value});return value;
 }
 const MOD_ROUTE=/^(?:ORIGIN|DEST|CO_ROUTE|FLIGHT|RUNWAY|SID|STAR|APP|WPT\d+(?:_CONSTRAINT)?|(?:VIA|TO)\d+|LEG_CONSTRAINT_[A-Z0-9_]+|HOLD_(?:[1-5]|PUB_[A-F0-9]{8}))$/;
 const modificationKey=(s,source)=>JSON.stringify([source?.revision??null,Object.entries(s.pending??{}).filter(([k,v])=>MOD_ROUTE.test(k)&&v!==s.active?.[k]).sort(([a],[b])=>a.localeCompare(b))]);
 function modifiedProgress(session,source,frame,conditions,sequence){
  const edits=Object.entries(session?.pending??{}).filter(([k,v])=>MOD_ROUTE.test(k)&&v!==session.active?.[k]);
  if(!session?.routeActivated||!conditions.power||conditions.engines!==2||source?.connected!==true||(!edits.length&&!source.modified))return null;
  const a={...session.active};
  for(const [k,v] of edits){if(v==='')delete a[k];else a[k]=v;}
  // Do not model a changed departure airport from the present aircraft.
  if(a.ORIGIN!==session.active.ORIGIN||a.ORIGIN!==source.origin||a.DEST!==source.destination)return null;
  if(edits.some(([k])=>['SID','STAR','APP','RUNWAY'].includes(k))&&!source.modified)return null;
  const candidate=compile({...session,active:a,activeNavFixEvidence:{...session.activeNavFixEvidence,...session.navFixEvidence}},
   {...source,activeContext:{origin:a.ORIGIN,destination:a.DEST},active:source.modified??source.active});
  if(!candidate)return null;
  let index=0,point=frame;
  if(conditions.preflight===true&&frame?.airborne!==true){
   if(!coord(candidate.originPoint)||!finite(candidate.originPoint.elevationFt))return null;
   point={...candidate.originPoint,altitudeFt:candidate.originPoint.elevationFt,trueHeadingDeg:0,airborne:false};
  }else{
   if(!conditions.positionValid||!coord(frame)||frame.airborne!==true||!sequence||sequence.blocked||!coord(sequence.activePoint))return null;
   const prev=[...(sequence.flownLegs??[]),...(sequence.remainingLegs??[]).slice(0,1)];
   if(!prev.length||!prev.every((x,i)=>{const l=candidate.legs[i];return l?.ident===x.ident&&l.type===x.type&&((!coord(x)&&!coord(l))||(coord(x)&&coord(l)&&length(vec(x,l))<.05));}))return null;
   index=sequence.activeIndex;
  }
  const p=routeForecast(candidate,index,point,{...conditions,directedTurnState:null,variation:conditions.variationAt?.(point)??conditions.variation});
  if(p?.quality!=='TRAINING_ESTIMATE'||!p.complete||!p.destination)return null;
  return {key:modificationKey(session,source),origin:a.ORIGIN,dest:a.DEST,routeRevision:session.routeRevision??0,destination:p.destination};
 }
 // RTA targets are UTC, anchored to the nearest day consistently in the page
 // and in guidance. The performance predictor supplies the actual modeled path.
 function rtaMoment(raw,now){
  const m=/^(\d{2})(\d{2})(?:(\d{2}))?$/.exec(raw??'');
  if(!m||+m[1]>23||+m[2]>59||+(m[3]??0)>59||!finite(now))return null;
  const utc=new Date(now);const t=utc.setUTCHours(+m[1],+m[2],+(m[3]??0),0);
  return t<now-43200000?t+86400000:t>now+43200000?t-86400000:t;
 }
 const rtaRecord=(f,wpt)=>{
  if(f?.quality!=='TRAINING_ESTIMATE')return null;
  const xs=(f.waypoints??[]).filter(x=>x.ident===wpt);
  return xs.length===1&&finite(xs[0].etaMs)?xs[0]:xs.length===0&&f.destination?.ident===wpt&&finite(f.destination.etaMs)?f.destination:null;
 };
 const rtaCommands=new WeakMap();
 function rtaCommand(plan,index,frame,conditions,forecast,selected,leg=null,phase='CRUISE',limit=Infinity){
  const a=plan.performance,wpt=a.RTA_WPT,now=conditions.utcMs,t=rtaMoment(a.RTA_TIME,now);
  if(!wpt||!finite(t)||!selected?.bounds||forecast?.ready!==true||
     frame.airborne!==true||conditions.engines!==undefined&&conditions.engines!==2||
     !['CLIMB','CRUISE','DESCENT'].includes(phase)||selected.source==='MANUAL')return null;
  const x=rtaRecord(forecast,wpt);
  if(!x||!finite(x.index)||x.index<index)return null;
  const key=[wpt,a.RTA_TIME,phase,Math.round(frame.altitudeFt/20),selected.targetKt,limit,leg?.speed,leg?.mach].join('/');
  const cached=rtaCommands.get(forecast);if(cached?.key===key)return cached.value;
  const sections=(forecast.profile??[]).filter(y=>y.legIndex<=x.index&&y.rta);
  if(!sections.length||sections.length>3000||sections.at(-1).legIndex!==x.index)return null;
  // A bounded adjustment of the predictor's own IAS/Mach schedule. It does
  // not redesign the vertical path or infer an unknown holding delay.
  const band=(phase,ft,cas,mach,extraCas,extraMach)=>{
   phase=phase==='LEVEL'?'CRUISE':phase;
   const b=speedBounds(a,phase,ft);if(!b)return null;
   const top=Math.min(b.max,speedCap(a,phase,ft,null),finite(extraCas)?extraCas:Infinity,finite(extraMach)?casAtMach(extraMach,ft):Infinity);
   if(!finite(top)||top<100||!finite(cas))return null;
   const low=Math.min(b.min,top),mid=clamp(cas,low,top);
   return {low,mid,top,mach:finite(mach)?mach:null,maxMach:b.maxMach};
  };
  const slices=[];
  for(const z of sections){
   const {nm,ft,headKt,crossKt,isa,casLimit,machLimit}=z.rta,bandAt=band(z.phase,ft,z.casKt,z.mach,casLimit,machLimit);
   if(!bandAt||![nm,ft,headKt,crossKt,isa].every(finite))return null;
   slices.push({...bandAt,ft,nm,headKt,crossKt,isa});
  }
  const cap=Math.min(speedCap(a,phase,frame.altitudeFt,leg),limit,selected.limitKt??Infinity);
  const local=band(phase,frame.altitudeFt,selected.targetKt,selected.targetMach,cap,leg?.mach);
  if(!local)return null;
  const mix=(b,f)=>b.mid+f*(f>=0?b.top-b.mid:b.mid-b.low);
  const travel=f=>slices.reduce((sum,z)=>{
   const tas=tasAtCas(mix(z,f),z.ft,z.isa),gs=Math.sqrt(Math.max(0,tas*tas-z.crossKt*z.crossKt))-z.headKt;
   return gs>30?sum+z.nm/gs*3600:Infinity;
  },0);
  // Align the zero-adjustment time to the same nominal ETA (which retains
  // unrounded speeds); offsets use precisely the same winds and track.
  const modeledBase=travel(0),required=(t-x.etaMs)/1000,tol=num(a.RTA_TOL)??30;
  if(!finite(modeledBase))return null;
  const difference=f=>travel(f)-modeledBase,fast=difference(1),slow=difference(-1);
  let adjustment=0;
  if(Math.abs(required)>tol){
   if(required<=fast)adjustment=1;
   else if(required>=slow)adjustment=-1;
   else {let lo=-1,hi=1;for(let i=0;i<14;i++){const m=(lo+hi)/2;if(difference(m)>required)lo=m;else hi=m;}adjustment=(lo+hi)/2;}
  }
  const nominalMach=local.mach??(phase==='CLIMB'?selected.climbSchedule?.mach:phase==='DESCENT'?selected.descentSchedule?.mach:selected.economy?.mach);
  const mach=finite(nominalMach)?Math.min(local.maxMach,nominalMach+Math.max(0,adjustment)*(local.maxMach-nominalMach)):null;
  const etaMs=x.etaMs+difference(adjustment)*1000,errorSec=(etaMs-t)/1000;
  const value=finite(etaMs)?{wpt,time:a.RTA_TIME,targetMs:t,errorSec,toleranceSec:tol,status:Math.abs(errorSec)<=tol?'ON TIME':errorSec<0?'EARLY':'LATE',
   targetKt:Math.min(Math.floor(local.top),Math.round(mix(local,adjustment))),targetMach:mach,distanceNm:x.distanceNm,etaMs,quality:'TRAINING_ESTIMATE'}:null;
  rtaCommands.set(forecast,{key,value});return value;
 }

 // CDU advisory window uses the same path/forecast winds with both PERF LIMITS
 // schedules. The ground solve begins at the executed departure, not GPS PPOS.
 function progressRta(plan,index,frame,conditions,forecast,command=null,leg=null,phase=null,holdKt=null){
  const a=plan.performance,wpt=a.RTA_WPT,now=conditions.utcMs;
  const targetMs=rtaMoment(a.RTA_TIME,now);
  if(!wpt||!finite(targetMs)||forecast?.quality!=='TRAINING_ESTIMATE'||typeof frame.airborne!=='boolean')return null;
  const nominal=rtaRecord(forecast,wpt);if(!nominal)return null;
  const ground=frame.airborne===false,fast=rtaRecord(routeForecast(plan,index,frame,conditions,'FAST'),wpt),slow=rtaRecord(routeForecast(plan,index,frame,conditions,'SLOW'),wpt);
  // A contradictory or nonqualified envelope is not a usable RTA window.
  const window=fast&&slow&&fast.etaMs<=slow.etaMs?[fast.etaMs,slow.etaMs]:null;
  const first=window?(ground?targetMs-(window[1]-now):window[0]):null,last=window?(ground?targetMs-(window[0]-now):window[1]):null;
  const commandedEta=command?.quality==='TRAINING_ESTIMATE'&&finite(command.etaMs)?command.etaMs:null;
  const etaMs=commandedEta??nominal.etaMs;
  const toleranceSec=num(a.RTA_TOL)??30;
  const errorSec=ground?(window?(now<first?(now-first)/1000:now>last?(now-last)/1000:0):null):(etaMs-targetMs)/1000;
  let speedRestriction=null;
  if(!ground&&finite(frame.altitudeFt)){
   const k=phase==='CLIMB'?'CLB':phase==='DESCENT'?'DES':'CRZ',rest=/^(\d{2,3})\/(\d{3,5})$/.exec(a[k+'_REST']||'');
   const standard=frame.altitudeFt<10000?250:Infinity,entered=rest&&frame.altitudeFt<+rest[2]?+rest[1]:Infinity;
   const posted=finite(leg?.speed)&&leg.speed>0?leg.speed:Infinity,bound=Math.min(standard,entered,posted);
   if(finite(bound))speedRestriction=bound===posted?String(bound)+'/'+leg.ident:bound===entered?rest[0]:'250/10000';
  }
  if(!ground&&finite(holdKt))speedRestriction=String(Math.round(holdKt))+'/HOLD';
  return {wpt,time:a.RTA_TIME,phase,quality:'TRAINING_ESTIMATE',targetMs,etaMs,distanceNm:nominal.distanceNm,toleranceSec,holdKt,
   ...(command?.quality==='TRAINING_ESTIMATE'&&finite(command.targetKt)?{targetKt:command.targetKt,targetMach:command.targetMach??null}:{}),speedRestriction,
   recommendedTakeoffMs:ground?targetMs-(nominal.etaMs-now):null,windowFirstMs:first,windowLastMs:last,errorSec,
   status:finite(errorSec)?Math.abs(errorSec)<=(ground?0:toleranceSec)?'ON TIME':errorSec<0?'EARLY':'LATE':null};
 }

 // Simulator-only FCOM 11.31.37 and 11.43.7–8: DES NOW is an EXECuted
 // request tied to the current flight; it is not an actuator command.
 const descentToken=(origin,dest,reset)=>[origin,dest,reset??0].join('/');
 function speedDescentCommand(a,d,leg,frame,m,track,reason,conditions={}){
  const now=frame.altitudeFt,selected=phaseSpeed(a,d,'DESCENT',now,track,leg);
  if(!selected||!finite(frame.iasKt)||!finite(m))return {valid:false,engage:false,reason:'DESCENT_SPEED_UNAVAILABLE'};
  const restriction=leg?.altitude,lower=finite(restriction?.ft)&&restriction.restriction!=='B'?restriction.ft:-1000;
  let target=Math.min(now,Math.max(m,lower)),speed=Math.min(selected.targetKt,liveMaximumSpeed(conditions.mcp,frame));
  const rest=/^(\d{2,3})\/(\d{3,5})$/.exec(a.DES_REST||'250/10000');
  if(rest&&now>=+rest[2]&&target<+rest[2]){
   if(now-+rest[2]<=Math.max(500,Math.abs(frame.vsFpm||0)/2))speed=Math.min(speed,+rest[1]);
   if(frame.iasKt>+rest[1]+1)target=Math.min(now,+rest[2]);
  }
  const p=frame.propulsion,velocity=Math.max((frame.tasKt??frame.iasKt)*.514444,35);
  const available=finite(p?.thrustN)&&finite(p?.dragN)&&finite(p?.massKg)&&p.massKg>0?(p.thrustN-p.dragN)*velocity/(p.massKg*9.80665)*60/.3048:-1200;
  const accel=finite(p?.accelerationKtSec)?clamp(p.accelerationKtSec,-6,5):0,captureAltitudeFt=target===m?m:null;
  const level=now-target<=(captureAltitudeFt===null?50:1);
  const energyRate=clamp(available+(frame.iasKt-speed)*90+accel*80,-5000,0);
  const vs=level?0:captureAltitudeFt!==null?energyRate:Math.max(energyRate,(target-now)*2);
  return {valid:true,engage:true,phase:level?'LEVEL':'DESCENT',targetKt:speed,targetMach:speed===selected.targetKt?selected.targetMach:null,targetMachIasKt:selected.targetKt,speedSource:selected.source,targetAltitudeFt:target,captureAltitudeFt,vsFpm:vs,mode:level?'VNAV PTH':'VNAV SPD',thrust:level?'FMC SPD':conditions.idle===true?'ARM':'RETARD',reason:level?'MCP_OR_CONSTRAINT_LEVEL':reason,guidanceSource:'TRAINING_SPEED_DESCENT',pathAltitudeFt:null,verticalDeviationFt:null};
 }
 function liveMaximumSpeed(mcp,frame){
  const limit=mcp?.speedLimit;
  let max=limit?.upperLimitComplete===true&&finite(limit.maximumSpeedKt)?limit.maximumSpeedKt:Infinity;
  // Actual TE flap, not the preselected CDU flap, lever, or instructor cue.
  // The familiar Classic-profile fallback is applied only to physical
  // simulator observations and is not a certified FCC limit.
  const flap=frame?.flapActual,profile=globalThis.B737ClassicFlapSpeedProfileV1;
  if(finite(flap)&&flap>.05&&profile?.DETENTS){
   const detent=profile.DETENTS.find(d=>d>=flap-.05&&d>0);
   const vfe=detent===undefined?null:profile.get(detent).maximumKt;
   if(finite(vfe))max=Math.min(max,vfe);
  }
  return max;
 }
 function vertical(plan,leg,frame,mcp,index,remaining,liveFuel,conditions={}){
  if(conditions.engines===1||conditions.engines===0||conditions.engines===null)return {valid:false,engage:false,reason:conditions.engines===1?'ENGINE_OUT_ADVISORY_MANUAL_VERTICAL_MODE':conditions.engines===0?'ALL_ENGINES_INOPERATIVE':'ENGINE_STATE_UNAVAILABLE'};
  const a=plan.performance,crz=alt(a.CRZ_ALT),m=mcp?.values?.altitude,now=frame.altitudeFt;
  const numeric=x=>/^\d+(?:\.\d+)?$/.test(String(x??'').split('/')[0])?Number(String(x).split('/')[0]):null;
  const z=numeric(a.ZFW),gw=numeric(a.GW_CG),fuel=finite(liveFuel)&&liveFuel>=0?liveFuel/1000:numeric(a.FUEL);
  const ci=numeric(a.CI),res=numeric(a.RESERVES);
  const ready=crz&&crz.ft>0&&finite(m)&&finite(now)&&fuel!==null&&fuel>=0&&(z!==null&&z>0||gw!==null&&gw>fuel)&&res!==null&&res>=0&&res<=99.9&&ci!==null&&Number.isInteger(ci)&&ci>=0&&ci<=200&&finite(frame.radioAltitudeFt)&&frame.radioAltitudeFt>=400&&frame.airborne===true;
  if(!ready)return {valid:false,engage:false,reason:frame.airborne!==true||!finite(frame.radioAltitudeFt)||frame.radioAltitudeFt<400?'VNAV_RADIO_ALTITUDE_INHIBIT':'PERF_INIT_REQUIRED'};
  const forecast=conditions.forecast??routeForecast(plan,index,frame,{...conditions,fuelKg:liveFuel}),g=forecast?.guidance;
  const d=perfInputs(a,liveFuel),track=coord(leg)?bearing(vec(frame,leg)):frame.trueHeadingDeg;
  const early=a.DES_NOW===descentToken(plan.origin,plan.dest,plan.originResetRevision)&&!!plan.origin&&!!plan.dest;
  const pathAvailable=!!g&&finite(g.descentPathFt)&&(forecast.complete===true||g.complete===true&&forecast.reason==='ABOVE_DESCENT_PATH'&&g.recoverable===true);
  const speedRequested=a.DES_MODE==='SPEED';
  const descending=conditions.wasDescending===true||g?.phase==='DESCENT'||early;
  const verifiedLeg=leg?.type==='FIX'&&coord(leg)&&!leg.hold;
  // Without E/D, speed guidance is possible on an observed executed leg,
  // but must not synthesize a route, TOD, ETA, or a vertical path.
  if(verifiedLeg&&descending&&(speedRequested||!pathAvailable)&&(!g||!pathAvailable||early&&g.phase!=='DESCENT'))return speedDescentCommand(a,d,leg,frame,m,track,'SPD_DESCENT_WITHOUT_PATH',{...conditions,mcp});
  // Early path descent intercept: approximately 1000 fpm until computed path.
  if(early&&!speedRequested&&pathAvailable&&g.phase!=='DESCENT'&&verifiedLeg&&m<now-50&&now<=g.descentPathFt+100){
   const sp=phaseSpeed(a,d,'DESCENT',now,track,leg),floor=leg.altitude?.restriction!=='B'&&finite(leg.altitude?.ft)?leg.altitude.ft:-1000;
   if(sp){const target=Math.min(now,Math.max(m,floor)),targetKt=Math.min(sp.targetKt,liveMaximumSpeed(mcp,frame));return {valid:true,engage:true,phase:target<now-50?'DESCENT':'LEVEL',targetKt,targetMach:targetKt===sp.targetKt?sp.targetMach:null,targetMachIasKt:sp.targetKt,speedSource:sp.source,targetAltitudeFt:target,vsFpm:Math.max(-1000,(target-now)*2),mode:'VNAV PTH',thrust:target<now-50?'FMC SPD':'FMC SPD',reason:'DES_NOW_PATH_INTERCEPT',guidanceSource:'TRAINING_EARLY_PATH_DESCENT',pathAltitudeFt:g.descentPathFt,verticalDeviationFt:now-g.descentPathFt};}
  }
  // A future minimum is advisory during a valid current climb. When the
  // active SID fix is reached via a directed turn, the predictor's straight
  // chord can also underestimate time available to its lower-only crossing.
  // Keep the advisory during that turn without dropping VNAV or relaxing any
  // upper/exact constraint. The altitude estimate itself remains unqualified.
  const turnMinimum=conditions.directedTurn===true&&leg.kind==='SID'&&leg.altitude?.restriction==='A';
  const activeClimbValid=g?.phase==='CLIMB'&&forecast?.reason==='ALTITUDE_CONSTRAINT_UNREACHABLE'&&
   Array.isArray(forecast.conflicts)&&forecast.conflicts.length>0&&forecast.conflicts.every(c=>c.index>=1||
    turnMinimum&&c.index===0&&c.ident===leg.ident&&c.minFt===leg.altitude.ft)&&
   finite(g.nextMaximumFt)&&g.nextMaximumFt>now&&m>now&&finite(g.profileGradientFtNm)&&g.profileGradientFtNm>0;
  if(!g||!(forecast.quality==='TRAINING_ESTIMATE'||forecast.reason==='ABOVE_DESCENT_PATH'&&g.recoverable||activeClimbValid)){
   if(leg.hold){const selected=phaseSpeed(a,d,'CRUISE',now,track,leg);if(selected)return {valid:true,engage:true,phase:'LEVEL',targetKt:selected.targetKt,targetAltitudeFt:now,vsFpm:0,mode:'VNAV PTH',thrust:'FMC SPD',guidanceSource:'HOLD_LEVEL'};}
   return {valid:false,engage:false,reason:forecast?.reason??'PROFILE_UNAVAILABLE'};
  }
  let phase=g.phase,commanded=now,reason=null,speedDescent=false,captureAltitudeFt=null;const gs=Math.max(0,frame.gsKt||0);
  const selected=phaseSpeed(a,d,phase==='LEVEL'?'CRUISE':phase,now,track,leg,forecast.economyCruise);
  if(!selected||!finite(g.targetKt))return {valid:false,engage:false,reason:'PERFORMANCE_SPEED_UNAVAILABLE'};
  const rta=rtaCommand(plan,index,frame,conditions,forecast,selected,leg,phase,liveMaximumSpeed(mcp,frame));
  const cap=speedCap(a,phase==='LEVEL'?'CRUISE':phase,now,leg);
  // Current CLB schedule is authoritative; keep tighter forecast deceleration.
  const scheduled=Math.min(selected.targetKt,g.targetKt);
  let targetKt=Math.floor(Math.min(rta?rta.targetKt:scheduled,cap,liveMaximumSpeed(mcp,frame))),vs=0;
  if(phase==='DESCENT'){
   if(m>=now){phase='LEVEL';commanded=now;vs=0;reason='RESET_MCP_ALT';
    if(m===now||frame.altitudeCapture?.predictive===true&&frame.altitudeCapture.targetAltitudeFt===m){commanded=m;captureAltitudeFt=m;}
   }
   else{if(![g.nextMinimumFt,g.nextAltitudeFt,g.descentGradientFtNm,g.verticalDeviationFt].every(finite))return {valid:false,engage:false,reason:'DESCENT_PATH_DATA_UNAVAILABLE'};
    commanded=Math.min(now,Math.max(m,g.nextMinimumFt,g.nextAltitudeFt));const err=commanded-now;
    const pathVs=clamp(g.descentGradientFtNm*gs/60-g.verticalDeviationFt*1.2,-3000,0);
    if(commanded===m)captureAltitudeFt=m;
    vs=captureAltitudeFt!==null?pathVs:Math.abs(err)<=80?clamp(err*2,-160,0):Math.max(pathVs,err*2);if(g.verticalDeviationFt>300)reason='DRAG_REQUIRED';
    if(a.DES_MODE==='SPEED'&&(err<-80||captureAltitudeFt!==null)&&finite(frame.iasKt)){
     speedDescent=true;const p=frame.propulsion,velocity=Math.max((frame.tasKt??frame.iasKt)*.514444,35);
     const available=finite(p?.thrustN)&&finite(p?.dragN)&&finite(p?.massKg)&&p.massKg>0?(p.thrustN-p.dragN)*velocity/(p.massKg*9.80665)*60/.3048:pathVs;
     const accel=finite(p?.accelerationKtSec)?clamp(p.accelerationKtSec,-6,5):0;
     const rest=/^(\d{2,3})\/(\d{3,5})$/.exec(a.DES_REST||'250/10000');
     if(rest&&now>=+rest[2]&&commanded<+rest[2]&&now-+rest[2]<=Math.max(500,Math.abs(frame.vsFpm||0)/2))targetKt=Math.min(targetKt,+rest[1]);
     if(rest&&now>=+rest[2]&&commanded<+rest[2]&&frame.iasKt>+rest[1]+1){commanded=Math.min(now,+rest[2]);if(now-commanded<=80){reason='SPEED_RESTRICTION_DECELERATION';}}
     if(commanded!==m)captureAltitudeFt=null;
     const energyRate=clamp(available+(frame.iasKt-targetKt)*90+accel*80,-5000,0);
     vs=captureAltitudeFt!==null?energyRate:Math.max(energyRate,(commanded-now)*2);
     if(captureAltitudeFt===null&&now-commanded<=80)vs=0;
    }}
  }else if(phase==='CLIMB'){
   const top=Math.min(m,g.cruiseTargetFt,g.nextMaximumFt);
   commanded=Math.max(now,top);const err=commanded-now;
   if(finite(top)&&(top===m||top===g.cruiseTargetFt))captureAltitudeFt=top;
   // VNAV SPD uses observed excess power. Predicted gradient is only the fallback.
   const velocity=Math.max((frame.tasKt??frame.iasKt??0)*.514444,35),p=frame.propulsion;
   const measuredEnergy=finite(p?.thrustN)&&finite(p?.dragN)&&finite(p?.massKg)&&p.massKg>0;
   // The final trajectory segment's gradient collapses to zero by
   // construction. Until physics capture, use observed climb in the
   // kinematic fallback instead of that shrinking forecast gradient.
   const available=measuredEnergy?(p.thrustN-p.dragN)*velocity/(p.massKg*9.80665)*60/.3048:
    captureAltitudeFt!==null&&err<1500&&finite(frame.vsFpm)&&frame.vsFpm>=55?frame.vsFpm:g.profileGradientFtNm*gs/60;
   const speedError=finite(frame.iasKt)?frame.iasKt-targetKt:0;
   const accel=finite(p?.accelerationKtSec)?clamp(p.accelerationKtSec,-6,5):0;
   // Training gains shared in scale with LVL CHG; no certified FCC law claimed.
   const energyRate=clamp(available+(measuredEnergy||captureAltitudeFt===null?speedError*90+accel*80:0),0,5000);
   vs=captureAltitudeFt!==null?(err>1?energyRate:0):Math.abs(err)<=80?clamp(err*2,0,160):Math.min(energyRate,err*2);
   if(err<=(captureAltitudeFt===null?50:1)){phase='LEVEL';reason='MCP_OR_CONSTRAINT_LEVEL';}
  }else{commanded=phase==='CRUISE'?g.cruiseTargetFt:g.plannedAltitudeFt;
   if(!finite(commanded))return {valid:false,engage:false,reason:'LEVEL_TARGET_UNAVAILABLE'};
   if(phase==='CRUISE'&&m>=commanded){captureAltitudeFt=commanded;}
   else if(phase==='CRUISE'&&m<commanded&&m>=now-5){commanded=m;captureAltitudeFt=m;}
   else if((commanded-now)*(m-now)<0||Math.abs(m-now)<50)commanded=now;
   else if(commanded>now)commanded=Math.min(commanded,m);else commanded=Math.max(commanded,m);
   vs=clamp((commanded-now)*(captureAltitudeFt===null?2:6),-800,800);}
  return {valid:finite(vs),engage:finite(vs),phase,targetKt,targetMach:rta&&finite(rta.targetMach)&&Math.abs(casAtMach(rta.targetMach,now)-targetKt)<.6?rta.targetMach:!rta&&targetKt===selected.targetKt?selected.targetMach:null,targetMachIasKt:selected.targetKt,speedSource:rta?'RTA_TRAINING':selected.source??g.source,rta,targetAltitudeFt:commanded,captureAltitudeFt,vsFpm:vs,
   mode:(phase==='CLIMB'&&Math.abs(commanded-now)>100||speedDescent&&Math.abs(commanded-now)>80)?'VNAV SPD':'VNAV PTH',thrust:phase==='CRUISE'||phase==='LEVEL'||Math.abs(commanded-now)<=100?'FMC SPD':phase==='CLIMB'?(conditions.n1Ready===true?'N1':'ARM'):(conditions.idle===true?'ARM':'RETARD'),
   todNm:g.topOfDescentNm??forecast.topOfDescentNm??null,pathAltitudeFt:g.descentPathFt,verticalDeviationFt:g.verticalDeviationFt,guidanceSource:g.source,reason:reason??(activeClimbValid?(turnMinimum?'TURN_ALTITUDE_FORECAST_LIMITED':'FUTURE_ALTITUDE_CONSTRAINT_UNREACHABLE'):null)};
 }
 // Approximate simulator racetrack; no certified holding performance model.
 function holdGeometry(fix,course,gs,altitude,bank=25,frame={}){
  const hold=fix.hold,sign=hold.dir==='L'?-1:1,rad=course*RAD;
  const outbound=norm(course+180),outGs=vectorWind({...frame,gsKt:gs},outbound).along??gs;
  const radius=clamp(groundTurnRadius(Math.max(80,outGs),bank,crabCos(frame,outbound)),.18,12);
  const L=hold.dist??Math.max(.2,outGs*(hold.time??(altitude>14000?1.5:1))/60);
  const p=(x,y)=>project(fix,norm(course+Math.atan2(y,x)/RAD),Math.hypot(x,y));
  const pts=[p(0,0)];for(let i=1;i<=12;i++){const t=Math.PI*i/12;pts.push(p(radius*Math.sin(t),sign*radius*(1-Math.cos(t))));}
  pts.push(p(-L,2*sign*radius));for(let i=1;i<=12;i++){const t=Math.PI*i/12;pts.push(p(-L-radius*Math.sin(t),sign*radius*(1+Math.cos(t))));}
  pts.push(p(0,0));return pts;
 }
 // ICAO Doc 8168 Vol I, Part II Section 6 Ch.2 §§2.1–2.3 and Fig II-6-2-1.
 // Training ground-track synthesis, not protection-area/procedure design.
 function holdTurnBank(tas){
  return Math.min(25,Math.atan(Math.max(1,tas)*.514444*(3*RAD)/9.80665)/RAD);
 }
 function holdEntry(fix,course,arrival,gs,altitude,bank,arrivalTrack=arrival,frame={}){
  const dir=fix.hold.dir==='L'?-1:1,d=dir*delta(course,arrival);
  // Deterministic nominal sector boundaries within ICAO's ±5° flexibility.
  const kind=d>110?'TEARDROP':d< -70?'PARALLEL':'DIRECT';
  const tas=finite(frame.tasKt)?frame.tasKt:gs;
  const maxBank=holdTurnBank(tas),radius=clamp((Math.max(80,gs)*.514444)**2/(9.80665*Math.tan(maxBank*RAD))/1852,.18,12);
  const local=(x,y)=>project(fix,norm(course+dir*Math.atan2(y,x)/RAD),Math.hypot(x,y));
  const outboundTrack=norm(course+180-dir*(kind==='TEARDROP'?30:0));
  const outboundGs=[frame.tasKt,frame.windKt,frame.windFromDeg].every(finite)?
   vectorWind(frame,outboundTrack).along??gs:gs;
  const minutes=fix.hold.time??(altitude>14000?1.5:1);
  const L=fix.hold.dist??Math.max(.2,outboundGs*minutes/60);
  const race=holdGeometry(fix,course,gs,altitude,maxBank,frame);
  if(kind==='DIRECT'&&Math.abs(delta(course,arrivalTrack))<3)return {kind,points:race,race,maxBank,nominalOutboundSec:fix.hold.dist==null?minutes*60:null,outboundTrack};
  const first=kind==='TEARDROP'?150:180;
  const initial={x:0,y:0,h:dir*delta(course,arrivalTrack)};
  const advance=(a,length)=>({x:a.x+Math.cos(a.h*RAD)*length,y:a.y+Math.sin(a.h*RAD)*length,h:a.h});
  const turn=(a,heading,sign,emit,turnRadius=radius)=>{
   const sweep=sign*norm(sign*(heading-a.h)),n=Math.ceil(Math.abs(sweep)/6),r=turnRadius*sign;
   const at=h=>({x:a.x+r*(Math.sin(h*RAD)-Math.sin(a.h*RAD)),y:a.y+r*(Math.cos(a.h*RAD)-Math.cos(h*RAD)),h});
   if(emit)for(let i=1;i<=n;i++)emit(at(a.h+sweep*i/n));
   return at(a.h+sweep);
  };
  const points=[{lat:fix.lat,lon:fix.lon}],phases=['FIX'];
  const emit=phase=>a=>{points.push(local(a.x,a.y));phases.push(phase);};
  const outTurn=kind==='DIRECT'?1:kind==='PARALLEL'?-1:delta(initial.h,first)<0?-1:1;
  // The straight leg starts on the reciprocal/offset tangent. The geometry
  // uses wind-adjusted ground travel for the authored time or leg distance.
  const returnSign=kind==='PARALLEL'?-1:1;
  let join=null;
  // Solve turn–tangent–turn continuity against the inbound course *before*
  // the fix. Never extend the specified outbound leg for a forced solution.
  const nominal=kind==='DIRECT'?1.18:1;
  for(const entryScale of kind==='DIRECT'?[nominal,1,1.08,1.35,1.55,1.8]:[nominal,1.12,1.3,1.50]){
   const a=advance(turn(initial,first,outTurn,null,radius*entryScale),L);
   for(const angle of [25,20,30,35,15,40,45,50,55,60,65,70,75,80,85]){
    for(const heading of [angle,-angle])for(const scale of [1,1.07,1.18,1.30,1.45]){
    const b=turn(a,heading,returnSign,null,radius*scale);
    const straightEnd=turn(b,0,-Math.sign(heading));
    const dist=-straightEnd.y/Math.sin(heading*RAD);
    if(dist<.015||!finite(dist))continue;
    const c=advance(b,dist),end=turn(c,0,-Math.sign(heading));
    if(end.x>-.35)continue;
    const cost=Math.abs(angle-25)*.017+dist*.12+Math.abs(end.x)*.012+
     Math.abs(norm(returnSign*(heading-a.h)))*.002+(scale-1)*.4+Math.abs(entryScale-nominal)*2;
     if(!join||cost<join.cost)join={heading,dist,end,cost,scale,entryScale};
    }
   }
  }
  if(join){
   const out=turn(initial,first,outTurn,emit('ENTRY TURN'),radius*join.entryScale);
   const a=advance(out,L);emit('ENTRY OUTBOUND')(a);
   const b=turn(a,join.heading,returnSign,emit('ENTRY RETURN TURN'),radius*join.scale);
   const c=advance(b,join.dist);emit('INBOUND INTERCEPT')(c);
   turn(c,0,-Math.sign(join.heading),emit('INBOUND CAPTURE'));
   points.push(race[0]);phases.push('INBOUND');
  }else{
   // Inhibited geometry: do not claim a flyable entry or sequence a fix.
   return {kind,points:[],race,maxBank,unavailable:true,outboundTrack};
  }
  return {kind,points,race,maxBank,phases,nominalOutboundSec:fix.hold.dist==null?minutes*60:null,outboundTrack,
   inboundCaptureNm:-join.end.x,interceptDeg:dir*join.heading};
 }
 function crossesHoldFix(previous,frame,fix,radius){
  // A near-side sample is not fix passage: the prior-to-current sweep must
  // actually reach the perpendicular closest point, especially when an
  // offset entry begins immediately with no turn.
  if(!coord(previous))return length(vec(fix,frame))<=.025;
  const a=vec(fix,previous),b=vec(fix,frame),ab={x:b.x-a.x,y:b.y-a.y},l2=dot(ab,ab);
  if(l2<.000001||l2>4)return false; // ignore relocation/discontinuity
  const t=-dot(a,ab)/l2;
  return t>0&&t<=1&&length({x:a.x+t*ab.x,y:a.y+t*ab.y})<=radius;
 }
 // Explicitly approximate training performance, separate from certified Boeing tables.
 function holdBestSpeed(performance,fuelKg){
  const raw=String(performance.GW_CG||'').split('/')[0],z=String(performance.ZFW||'');
  const valid=x=>/^\d+(?:\.\d+)?$/.test(x)&&Number(x)>0;
  const gw=valid(z)&&finite(fuelKg)?Number(z)+fuelKg/1000:valid(raw)?Number(raw):null;
  return finite(gw)&&gw>=25&&gw<=80?Math.round(clamp(210*Math.sqrt(gw/50),170,260)):null;
 }
 function holdStats(plan,index,frame,conditions,holding){
  const out={},gs=frame.gsKt,now=conditions.utcMs,flow=conditions.fuelFlowKgHr,availableFuel=conditions.fuelKg;
  if(!finite(gs)||gs<30)return out;
  const bestKt=holdBestSpeed(plan.performance,availableFuel),res=Number(plan.performance.RESERVES);
  for(let i=index;i<plan.legs.length;i++){
   const l=plan.legs[i];if(l.type==='GAP')break;if(!l.hold)continue;
   const h=l.hold;let distance=0,valid=true,prev=frame;
   for(let j=index;j<=i;j++){const x=plan.legs[j];if(x.type!=='FIX'){valid=false;break;}distance+=length(vec(prev,x));prev=x;}
   if(holding?.key===h.key){const pts=holding.points,step=holding.step;if(pts?.[step]){distance=length(vec(frame,pts[step]));for(let k=step+1;k<pts.length;k++)distance+=length(vec(pts[k-1],pts[k]));valid=true;}}
   const etaMs=valid&&finite(now)?now+distance/gs*3600000:null;
   const eta=finite(etaMs)?new Date(etaMs).toISOString().slice(11,16).replace(':','')+'Z':null;
   let rest=0,complete=true;prev=l;
   for(let j=i+1;j<plan.legs.length;j++){const x=plan.legs[j];if(x.type!=='FIX'){complete=false;break;}rest+=length(vec(prev,x));prev=x;}
   const destination=plan.destinationPoint;
   if(!coord(destination)||length(vec(prev,destination))>3)complete=false;
   const availableMinutes=valid&&complete&&finite(flow)&&flow>0&&finite(availableFuel)&&String(plan.performance.RESERVES??'').trim()!==''&&finite(res)&&res>=0?Math.max(0,(availableFuel-res*1000-(distance+rest)/gs*flow)/flow*60):null;
   let efcMinutes=null;if(h.efc&&finite(etaMs)){const t=new Date(etaMs);const [hh,mm]=[Number(h.efc.slice(0,2)),Number(h.efc.slice(2))];let end=Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate(),hh,mm);if(end<etaMs)end+=86400000;efcMinutes=(end-etaMs)/60000;}
   out[h.key]={bestKt,eta,availableMinutes,efcMinutes,projectedDestinationFuelKg:availableMinutes!==null&&finite(efcMinutes)?Math.max(0,availableFuel-flow*((distance+rest)/gs+efcMinutes/60)):null,quality:'TRAINING_ESTIMATE'};
  }
  return out;
 }
function followHold(points,step,frame,gs){
 const n=points.length-1;if(n<1)return {done:false,step:1,track:null,xtk:null};let j=Math.max(1,Math.min(step,n)),s=segment(points[j-1],points[j],frame,frame.trueHeadingDeg);
 // Follow the nearest point on a short future window; monotonic progress.
 let best=Infinity,along=0;
 for(let k=j;k<=Math.min(n,j+5);k++){
  const a=points[k-1],b=points[k],ab=vec(a,b),ap=vec(a,frame),l=length(ab);
  if(l<.0001)continue;
  const t=clamp(dot(ap,ab)/(l*l),0,1);
  const dist=length({x:ap.x-ab.x*t,y:ap.y-ab.y*t});
  if(dist<best){best=dist;step=k;along=t*l;}
 }
 j=step;s=segment(points[j-1],points[j],frame,frame.trueHeadingDeg);
 if(j===n&&s){
  const m=finite(frame.trueTrackDeg)?frame.trueTrackDeg:frame.trueHeadingDeg;
  if((s.along>=s.len||length(vec(frame,points[n]))<=.09)&&Math.abs(s.xtk)<.13&&Math.abs(delta(m,s.course))<15)return {done:true,step:j};
  return {done:false,step:j,track:lineIntercept(s.course,s.xtk,gs),xtk:s.xtk,finalInbound:true};
 }
 let look=Math.max(.25,Math.min(.9,gs/3600*8.5)),target=points[n];
 for(let k=j;k<=n;k++){
  const a=points[k-1],b=points[k],l=length(vec(a,b)),offset=k===j?along:0;
  if(look<=l-offset&&l>0){const f=(offset+look)/l;target={lat:a.lat+(b.lat-a.lat)*f,lon:a.lon+(b.lon-a.lon)*f};break;}
  look-=Math.max(0,l-offset);
 }
 return {done:false,step:j,track:bearing(vec(frame,target)),xtk:s?.xtk??null};
}
 // Display-only copy of qualified normal LEGS predictions for the same
 // compiled EXEC plan. Never feed these to VNAV or OEI trip calculations.
 const normalLegPlans=new WeakMap();
 function retainedLegPlan(plan,forecast,index){
  const qualified=forecast?.quality==='TRAINING_ESTIMATE'?forecast.waypoints:
   forecast?.quality==='UNABLE'&&forecast.progressPrefix?.source==='VERIFIED_REACHABLE_PREFIX'?
    forecast.progressPrefix.waypoints:null;
  if(Array.isArray(qualified)){
   const rows=normalLegPlans.get(plan)??new Map();
   for(const p of qualified){
    const l=plan.legs[p.index];
    if(!l||l.type==='GAP'||l.ident!==p.ident||!coord(p))continue;
    const {ident,lat,lon,index,predictedIasKt,predictedMach,speedMode,altitudeFt}=p;
    const previous=rows.get(index)??{};
    if(finite(predictedIasKt)||finite(altitudeFt))rows.set(index,{...previous,ident,lat,lon,index,
     ...(finite(predictedIasKt)?{predictedIasKt,predictedMach,speedMode}:{}),
     ...(finite(altitudeFt)?{altitudeFt}:{})});
   }
   normalLegPlans.set(plan,rows);
  }
  return [...(normalLegPlans.get(plan)?.values()??[])].filter(p=>p.index>=index);
 }
 function preserveHoldEdit(previous,next){
  if(!previous||previous.origin!==next.origin||previous.dest!==next.dest||
     previous.originResetRevision!==next.originResetRevision||previous.directToSerial!==next.directToSerial||
     previous.legs.length!==next.legs.length)return;
  const rows=normalLegPlans.get(previous);
  if(!rows?.size)return;
  const json=JSON.stringify,perf=p=>Object.fromEntries(Object.entries(p.performance).filter(([k])=>!/^HOLD_[1-5]$/.test(k)).sort(([a],[b])=>a.localeCompare(b)));
  if(json(perf(previous))!==json(perf(next))||json(previous.originPoint)!==json(next.originPoint)||json(previous.destinationPoint)!==json(next.destinationPoint))return;
  const same=new Set(),crossings=new Set();let holdEdited=false;
  for(let i=0;i<next.legs.length;i++){
   const a=previous.legs[i],b=next.legs[i];
   if(json(a)===json(b)){same.add(i);continue;}
   const {hold:ah,flyOver:af,...ap}=a,{hold:bh,flyOver:bf,...bp}=b;
   if(a.type!=='FIX'||json(ah)===json(bh)||ah?.ppos||bh?.ppos||json(ap)!==json(bp))return;
   // Adding or changing a HOLD does not move the named FIX. Its old
   // estimate remains the *crossing* plan, never the racetrack's speed.
   if(bh)crossings.add(i);else same.add(i);
   holdEdited=true;
  }
  if(holdEdited){
   const keep=new Map();
   for(const [i,row] of rows){
    if(crossings.has(i))keep.set(i,{...row,fixCrossingOnly:true});
    else if(same.has(i))keep.set(i,{...row,fixCrossingOnly:!!next.legs[i].hold&&row.fixCrossingOnly===true});
   }
   normalLegPlans.set(next,keep);
  }
 }
 function create(){
  let holding=null,holdApproach=null,completed=new Map(),explicitDirect=null;
  let qrhStartPending=false;
  let plan=null,signature='',index=0,from=null,previousAltitude=null,previousCondition=null,directed=null,lastElapsed=null,wasDescending=false,priorAirborne=false,history=[],turnHistory=new Map(),routePathHistory=new Map();
  function sequenceState(){
   if(!plan)return null;
   const l=plan.legs[index],start=plan.legs[0]?.from;
   const row=(p,i)=>({index:i,ident:p.ident??null,type:p.type,kind:p.kind??null,
    lat:coord(p)?p.lat:null,lon:coord(p)?p.lon:null,altitude:p.altitude??null,turnSpeedKt:p.speed??null,
    turnFlyOver:p.flyOver===true,turnDir:p.turnDir??null,holdKey:p.hold?.key??null,directTo:p.directTo===true});
   return {origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,planKey:plan.planKey,activeIndex:index,
    activeIdent:l?.ident??null,activePoint:coord(l)?{lat:l.lat,lon:l.lon}:null,ended:!l,blocked:l?.type==='GAP',
    legStart:coord(from)?{lat:from.lat,lon:from.lon}:coord(l?.from)?{lat:l.from.lat,lon:l.from.lon}:null,
    // These are display/sequence evidence, never lateral or vertical commands.
    routeStart:explicitDirect?.origin??(coord(start)?{lat:start.lat,lon:start.lon}:null),
    directToSerial:plan.directToSerial,
    remainingLegs:plan.legs.slice(index).map((p,i)=>row(p,index+i)),
    flownLegs:plan.legs.slice(0,index).map(row),lastPassed:history.at(-1)??null,history:history.slice(),
    routePathHistory:[...routePathHistory.values()],
    directedTurns:[...(explicitDirect?.path?[{...explicitDirect.path,index:0,ident:plan.legs[0]?.ident,status:'CAPTURED'}]:[]),...turnHistory.values()],retainedLegPlan:retainedLegPlan(plan,null,index)};
  }
  function pass(l,frame,conditions){if(!l?.ident||frame.airborne!==true)return;const ms=finite(conditions.utcMs)?conditions.utcMs:null;history.push({ident:l.ident,index,routeRevision:plan.revision,type:l.type,altitudeFt:finite(frame.altitudeFt)?frame.altitudeFt:null,ataMs:ms,ata:ms===null?null:new Date(ms).toISOString().slice(11,16).replace(':','')+'Z',fuelKg:finite(conditions.fuelKg)&&conditions.fuelKg>=0?conditions.fuelKg:null,lat:frame.lat,lon:frame.lon,elapsedSec:frame.elapsedSec??null});if(history.length>501)history.shift();
   if(['ALTITUDE','DME','RADIAL'].includes(l.type))routePathHistory.set(index,{index,ident:l.ident,type:l.type,lat:frame.lat,lon:frame.lon});
  }
  function sequencedRta(a,frame){
   const matches=a.RTA_WPT?plan.legs.filter(l=>l.type==='FIX'&&l.ident===a.RTA_WPT):[];
   return frame.airborne===true&&matches.length===1&&history.some(x=>x.type==='FIX'&&x.ident===a.RTA_WPT&&plan.legs[x.index]===matches[0]&&x.routeRevision===plan.revision)
    ?{wpt:a.RTA_WPT,time:a.RTA_TIME,origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,planKey:plan.planKey}:null;
  }
  function reset(){qrhStartPending=false;explicitDirect=null;directed=null;turnHistory.clear();routePathHistory.clear();holding=null;holdApproach=null;completed.clear();plan=null;signature='';index=0;from=null;previousAltitude=null;previousCondition=null;lastElapsed=null;wasDescending=false;priorAirborne=false;history=[];}
  function evaluate(session,source,frame,mcp,conditions={}){
   const off={fmcTrackValid:false,fmcVerticalValid:false,lnavEngage:false,vnavEngage:false,reason:'NO_EXECUTED_ROUTE'};
   if(!session?.routeActivated){reset();return off;}
   const a=session.active||{},revision=session.routeRevision||0;
   // Pending changes to the reference context cannot replace the committed plan.
   if(source?.connected!==true){previousCondition=null;previousAltitude=null;holdApproach=null;priorAirborne=false;return {...off,reason:'NAV_SOURCE_LOST',sequence:sequenceState()};}
   if((source.activeContext?.origin??source.origin??'')===(a.ORIGIN||'')&&(source.activeContext?.destination??source.destination)===a.DEST){
    const sig=JSON.stringify([revision,a,source.activeRevision??source.active]);
    if(sig!==signature){const next=compile(session,source);if(next){const sameFlight=plan?.origin===next.origin&&plan?.dest===next.dest&&plan?.originResetRevision===next.originResetRevision;const sameGeometry=sameFlight&&JSON.stringify(plan.legs)===JSON.stringify(next.legs);if(!sameFlight){history=[];routePathHistory.clear();priorAirborne=false;qrhStartPending=typeof a.QRH_START_LEG==='string';}const oldIndex=index,old=plan?.legs?.[index],match=old?.ident?next.legs.map((l,i)=>l.ident===old.ident&&l.type===old.type?i:-1).filter(i=>i>=0):[];const newPpos=next.legs.findIndex(l=>l.hold?.ppos&&!plan?.legs?.some(x=>x.hold?.key===l.hold.key));const directChanged=next.directToSerial!==null&&next.directToSerial!==plan?.directToSerial,directRejoined=next.directToSerial!==null&&next.directToSerial===plan?.directToSerial&&old?.directToGap===true&&next.legs[1]?.type==='FIX';index=directChanged?0:directRejoined?1:newPpos>=0?newPpos:sameGeometry?Math.min(index,next.legs.length):sameFlight&&match.length===1?match[0]:0;if(!next.legs[index]?.hold||next.legs[index].hold.key!==holding?.key)holding=null;if(sameGeometry&&plan.planKey===next.planKey&&plan.revision===next.revision&&normalLegPlans.has(plan))normalLegPlans.set(next,normalLegPlans.get(plan));else preserveHoldEdit(plan,next);if(directChanged||!sameFlight||next.directToSerial===null)explicitDirect=null;if(!sameGeometry||directChanged){const sameActivePrefix=sameFlight&&!directChanged&&!directRejoined&&index===oldIndex&&JSON.stringify(plan.legs.slice(0,index+1))===JSON.stringify(next.legs.slice(0,index+1));holdApproach=null;if(!sameActivePrefix){directed=null;turnHistory.clear();routePathHistory.clear();from=null;previousAltitude=null;previousCondition=null;wasDescending=false;}else {for(const i of turnHistory.keys())if(i>index)turnHistory.delete(i);for(const i of routePathHistory.keys())if(i>=index)routePathHistory.delete(i);}}plan=next;}else{plan=null;index=0;}signature=sig;}
   }else{previousCondition=null;previousAltitude=null;holdApproach=null;priorAirborne=false;if(!plan||plan.origin!==(a.ORIGIN||'')||plan.dest!==a.DEST||plan.revision!==revision)reset();return {...off,reason:'EXECUTED_NAV_CONTEXT_MISMATCH',sequence:sequenceState()};}
   if(!plan)return off;
   // A simulator exercise may begin partway down an executed, verified leg.
   // Preserve the published route and never synthesize waypoint passage/ATA.
   if(qrhStartPending&&frame?.airborne===true&&coord(frame)&&conditions.positionValid===true){
    qrhStartPending=false;
    let seed=null;try{seed=JSON.parse(a.QRH_START_LEG);}catch(_){}
    const same=(x,y)=>coord(x)&&coord(y)&&x.ident===y.ident&&length(vec(x,y))<.06;
    if(coord(seed)&&coord(seed.from)&&coord(seed.to)&&frame.elapsedSec>=0&&frame.elapsedSec<=45&&length(vec(seed,frame))<=2){
     const u=vec(seed.from,seed.to),v=vec(seed.from,frame),d=length(u);
     const progress=d>.1?dot(u,v)/(d*d):-1,crossTrack=d>.1?Math.abs(cross(u,v))/d:99;
     const picks=plan.legs.map((l,i)=>l.type==='FIX'&&same(l,seed.to)&&same(l.from,seed.from)?i:-1).filter(i=>i>=0);
     if(progress>=.02&&progress<=.98&&crossTrack<=1.5&&picks.length===1){index=picks[0];from=plan.legs[index].from;}
    }
   }

   // Use the executed departure runway/airport, not the current gate/IRS
   // position. This forecast cannot supply track, servo or VNAV authority.
   const takeoffFt=plan.originPoint?.elevationFt??frame?.altitudeFt;
   // Match routeForecast's fuel source precedence: qualified live
   // summation first, otherwise use only the executed PERF INIT FUEL.
   const enteredFuel=num(a.FUEL);
   const preflightFuelKnown=finite(conditions.fuelKg)&&conditions.fuelKg>=0||enteredFuel!==null&&enteredFuel>=0;
   const groundStart=conditions.preflight===true&&conditions.power&&preflightFuelKnown&&coord(plan.originPoint)&&finite(takeoffFt)?
    {...plan.originPoint,altitudeFt:takeoffFt,airborne:false,trueHeadingDeg:0}:null;
   const groundConditions=groundStart?{...conditions,engines:2,directedTurnState:null,variation:conditions.variationAt?.(groundStart)??conditions.variation}:null;
   const groundForecast=()=>routeForecast(plan,0,groundStart,groundConditions);
   if(groundStart&&(!conditions.positionValid||!coord(frame)||!finite(frame.trueHeadingDeg)||!finite(frame.altitudeFt))){
    const forecast=conditions.softwareDegraded?null:groundForecast();
    return {...off,reason:'GROUND_ADVISORY_ONLY',sequence:{...sequenceState(),retainedLegPlan:conditions.softwareDegraded?[]:retainedLegPlan(plan,forecast,0)},performance:forecast,rta:conditions.softwareDegraded?null:progressRta(plan,0,groundStart,groundConditions,forecast)};
   }
   if(!conditions.power||!conditions.positionValid||!coord(frame)||!finite(frame.trueHeadingDeg)||!finite(frame.altitudeFt)){previousCondition=null;previousAltitude=null;holdApproach=null;priorAirborne=false;return {...off,reason:'FMC_OR_IRS_UNAVAILABLE',sequence:sequenceState()};}
   if(finite(lastElapsed)&&finite(frame.elapsedSec)&&frame.elapsedSec<lastElapsed){explicitDirect=null;directed=null;turnHistory.clear();routePathHistory.clear();index=0;from=null;previousAltitude=null;previousCondition=null;wasDescending=false;holding=null;completed.clear();history=[];priorAirborne=false;}
   lastElapsed=frame.elapsedSec;
   let leg=plan.legs[index];
   if(leg?.hold&&completed.get(leg.hold.key)===JSON.stringify(leg.hold)){index++;from={lat:leg.lat,lon:leg.lon};leg=plan.legs[index];}
   if(!leg||leg.type==='GAP'){
    const terminal=plan.legs.at(-1),arrived=!leg&&coord(terminal)&&
     (terminal.terminal===true||coord(plan.destinationPoint)&&length(vec(terminal,plan.destinationPoint))<=.1)&&length(vec(frame,terminal))<=1.5;
    const destination=arrived?{ident:plan.dest,distanceNm:0,etaMs:history.at(-1)?.ataMs??null,fuelKg:history.at(-1)?.fuelKg??null}:null;
    const rtaSequenced=sequencedRta(a,frame);
    return {...off,reason:leg?.reason||'END_OF_ROUTE',activeIndex:index,sequence:sequenceState(),rtaSequenced,
     ...(destination?{routeProgress:{quality:'SIMULATED_ROUTE_GEOMETRY',origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,planKey:plan.planKey,complete:true,destination}}:{})};
   }
   // Altitude termination is a level condition, not an edge that can be
   // missed during power restoration, fast simulation or consecutive legs.
   while(frame.airborne===true&&leg?.type==='ALTITUDE'&&(leg.climb?frame.altitudeFt>=leg.altitude.ft:frame.altitudeFt<=leg.altitude.ft)){
    const observed=priorAirborne&&finite(previousAltitude)&&(leg.climb?previousAltitude<leg.altitude.ft:previousAltitude>leg.altitude.ft);
    if(observed)pass(leg,frame,conditions);
    // If already satisfied on acquisition, sequence without inventing ATA.
    index++;previousCondition=null;from={lat:frame.lat,lon:frame.lon};leg=plan.legs[index];
   }
   if(leg&&['DME','RADIAL'].includes(leg.type)){
    const stationVariation=conditions.variationAt?.(leg.station)??conditions.variation;
    const v=leg.type==='DME'?length(vec(leg.station,frame))-leg.target:finite(stationVariation)?delta(leg.target,norm(bearing(vec(leg.station,frame))-stationVariation)):null;
    if(frame.airborne===true&&finite(v)&&finite(previousCondition)&&Math.abs(v-previousCondition)<180&&((previousCondition<0&&v>=0)||(previousCondition>0&&v<=0))){pass(leg,frame,conditions);index++;from={lat:frame.lat,lon:frame.lon};leg=plan.legs[index];previousCondition=null;}else previousCondition=v;
   }
   previousAltitude=frame.altitudeFt;priorAirborne=frame.airborne===true;
   const rtaSequenced=sequencedRta(a,frame);

   if(!leg||leg.type==='GAP')return {...off,reason:leg?.reason||'END_OF_ROUTE',activeIndex:index,sequence:sequenceState(),rtaSequenced};
   let track=null,engage=false,remaining=null,course=null,xtk=null,bearingTo=null,headingOnly=false,turnSteering=null,pendingFlyby=null;
   const motion=finite(frame.trueTrackDeg)?frame.trueTrackDeg:frame.trueHeadingDeg;
   function conditional(l){
    if(!finite(conditions.variation))return;
    if(!from)from=coord(l.from)?l.from:{lat:frame.lat,lon:frame.lon};
    const mag=conditions.variationAt?.(from)??conditions.variation;
    course=norm(l.headingMag+mag);headingOnly=l.headingOnly;
    const unit={x:Math.sin(course*RAD),y:Math.cos(course*RAD)};
    xtk=headingOnly?null:cross(unit,vec(from,frame));
    track=headingOnly?course:lineIntercept(course,xtk,frame.gsKt);
    engage=Math.abs(delta(headingOnly?frame.trueHeadingDeg:motion,course))<=90||Math.abs(xtk??Infinity)<=3;
   }
   let holdStatus=null,holdExited=null,holdReturn=null,holdEntryUnavailable=false;
   const hold=leg.hold,mag=hold?(conditions.variationAt?.(leg)??conditions.variation):null;
   if(hold&&finite(mag)&&frame.airborne===true){
    const inbound=norm(hold.inbound+mag),gs=Math.max(100,frame.gsKt||frame.iasKt||180),bank=holdTurnBank(frame.tasKt??gs);
    const config=JSON.stringify([hold.inbound,hold.dir,hold.time,hold.dist,hold.speed]);
    const geometry=()=>holdGeometry(leg,inbound,gs,frame.altitudeFt,bank,frame);
    const approachKey=JSON.stringify([plan.originResetRevision,plan.revision,index,hold.key,leg.lat,leg.lon]);
    const prior=holdApproach?.key===approachKey?holdApproach.position:null;
    const passed=history.at(-1),qualifiedAxis=coord(leg.from)||passed?.index===index-1&&coord(passed);
    const axis=coord(from)?from:leg.from;
    const inboundLeg=qualifiedAxis&&coord(axis)?segment(axis,leg,frame,motion):null;
    const radius=(gs*.514444)**2/(9.80665*Math.tan(25*RAD))/1852;
    const distanceToFix=length(vec(leg,frame));
    const canReturn=!holding&&!hold.ppos&&mcp?.modes?.lateral==='LNAV'&&
     finite(inboundLeg?.course)&&distanceToFix<=(holdApproach?.returning===true?14:7);
    const missedEstablishedFix=canReturn&&coord(prior)&&inboundLeg.along>=inboundLeg.len;
    const returning=canReturn&&(holdApproach?.key===approachKey&&holdApproach.returning===true||missedEstablishedFix);
    let turnaround=returning&&holdApproach?.key===approachKey?holdApproach.turnaround:null;
    if(missedEstablishedFix&&holdApproach?.returning!==true){
     turnaround=project(leg,inboundLeg.course,Math.max(3,3.8*radius));
    }
    if(coord(turnaround)&&length(vec(frame,turnaround))<.7)turnaround=null;
    holdApproach={key:approachKey,position:{lat:frame.lat,lon:frame.lon},returning,turnaround,entryUnavailable:holdApproach?.key===approachKey&&holdApproach?.entryUnavailable===true};
    if(!holding&&crossesHoldFix(prior,frame,leg,.10)){
     const entry=holdEntry(leg,inbound,frame.trueHeadingDeg,gs,frame.altitudeFt,bank,motion,frame);
     holdEntryUnavailable=entry.unavailable===true;
     if(!holdEntryUnavailable)holding={key:hold.key,points:entry.points,race:entry.race,entry:entry.kind,entrySpec:entry,step:1,laps:0,config,exitInhibited:false,exitPath:false};
    }else if(returning){
     holdReturn={course:inboundLeg.course,xtk:inboundLeg.xtk,track:bearing(vec(frame,turnaround??leg)),distance:distanceToFix};
    }
    if(holding?.key===hold.key){
     if(holding.config!==config){holding.config=config;holding.exitInhibited=true;}
     if(hold.exit&&!holding.exitInhibited&&!holding.exitPath){
      // EXIT HOLD is armed until the verified inbound crossing. A direct
      // shortcut to the fix would exit from the wrong direction.
      holding.exitPath=true;
     }
     let p=followHold(holding.points,holding.step,frame,gs);holding.step=p.step;
     if(p.done){
       if(hold.exit&&holding.exitPath){holdExited={key:hold.key,ident:leg.ident,expected:plan.performance[hold.key]};completed.set(hold.key,JSON.stringify(hold));holding=null;pass(leg,frame,conditions);index++;from={lat:leg.lat,lon:leg.lon};leg=plan.legs[index];if(!leg||leg.type==='GAP')return {...off,holdExited,reason:leg?.reason||'END_OF_ROUTE',activeIndex:index,sequence:sequenceState(),rtaSequenced};}
       else{holding.race=geometry();holding.points=holding.race;holding.step=1;holding.laps++;holding.exitInhibited=false;p=followHold(holding.points,holding.step,frame,gs);holding.step=p.step;}
     }
     if(holding){
      track=p.track;course=inbound;engage=true;remaining=length(vec(frame,leg));bearingTo=bearing(vec(frame,leg));xtk=p.xtk;
      if(p.finalInbound)turnSteering=norm(vectorWind(frame,track).heading-rolloutTrackLead(frame,motion));
      holdStatus={key:hold.key,active:true,exit:hold.exit===true,exitInhibited:holding.exitInhibited,
       lap:holding.laps,entry:holding.entry,maxBankDeg:bank,points:holding.points,patternPoints:holding.race,
       nominalOutboundSec:holding.entrySpec.nominalOutboundSec,outboundTrack:holding.entrySpec.outboundTrack,
       inboundCaptureNm:holding.entrySpec.inboundCaptureNm??null,
       phase:holding.exitPath?'EXIT':holding.points!==holding.race?holding.entrySpec.phases?.[holding.step]??'ENTRY':holding.step<=12?'OUTBOUND TURN':holding.step===13?'OUTBOUND':holding.step<=25?'INBOUND TURN':'INBOUND'};
     }
    }
   }
   if(holdEntryUnavailable){holdApproach={...holdApproach,entryUnavailable:true};}
   if(holdApproach?.entryUnavailable===true&&hold&&!holding){
    return {...off,reason:'HOLD_ENTRY_GEOMETRY_UNAVAILABLE',activeIndex:index,sequence:sequenceState(),rtaSequenced};
   }
   if(holdStatus){/* the holding controller owns lateral guidance until exit */}
   else if(holdReturn){({track,course,xtk,distance:remaining}=holdReturn);bearingTo=bearing(vec(frame,leg));engage=true;}
   else if(['ALTITUDE','DME','RADIAL'].includes(leg.type))conditional(leg);
   else{
    if(!from)from=coord(leg.from)?leg.from:{lat:frame.lat,lon:frame.lon};
    if(leg.directTo===true&&index===0&&plan.directToSerial!==null){
     if(!explicitDirect){
      // Strictly one origin/sample per explicit transaction, not per redraw.
      // In an older state replay without the EXEC stamp, first qualified ACT
      // evaluation supplies the frame; no MOD sample enters active guidance.
      const saved=plan.executedDirectFrom;
      const at=coord(saved)?saved:frame,entryTrack=coord(saved)?saved.trueTrackDeg:motion;
      const gs=at.gsKt;
      const origin={lat:at.lat,lon:at.lon};
      explicitDirect={origin,path:frame.airborne===true?directToPath(origin,entryTrack,leg,gs):null};
     }
     if(!directed||directed.index!==index){
      const path=explicitDirect.path;
      from=explicitDirect.origin;
      directed={index,path,turning:!!path,progress:0};
     }
    }
    const captureLook=lnavLookahead(frame.gsKt);
    let s=greatCircleSegment(from,leg,frame,motion,captureLook);remaining=routeArc(frame,leg).distance;
    const next=plan.legs[index+1],flyby=flyByPath(from,leg,next,frame,s);
    // Roll-in lead covers the reaction of the simulated servo, before the
    // tangent; never start an anticipatory turn when already off the leg.
    const rollRate=globalThis.B737FlightControlLawsV1?.RATES?.lnavRollDegSec??6;
    const rollInNm=flyby?flyby.turnSpeedKt/3600*TURN_BANK_DEG/rollRate*.45:0;
    const takeTurn=flyby&&directed?.turning!==true&&mcp?.modes?.lateral==='LNAV'&&s.along>=s.len-flyby.leadNm-rollInNm&&s.along<=s.len&&
     Math.abs(s.xtk)<.15&&Math.abs(delta(motion,s.course))<12;
    if(frame.airborne===true&&!leg.hold&&(remaining<=.16&&(!leg.directTo||!directed?.turning)||s&&(directed?.turning!==true&&s.along>=s.len&&Math.abs(s.xtk)<.23||takeTurn))){
     pass(leg,frame,conditions);index++;previousCondition=null;from={lat:leg.lat,lon:leg.lon};leg=plan.legs[index];
     if(!leg||leg.type==='GAP')return {...off,reason:leg?.reason||'END_OF_ROUTE',activeIndex:index,sequence:sequenceState(),rtaSequenced};
     if(takeTurn){
      directed={index,path:flyby,turning:true,progress:0};
      turnHistory.set(index,{...flyby,index,ident:leg.ident,status:'CAPTURED'});
     }
     if(['ALTITUDE','DME','RADIAL'].includes(leg.type))conditional(leg);else{s=greatCircleSegment(from,leg,frame,motion,captureLook);remaining=routeArc(frame,leg).distance;}
    }else if(flyby&&directed?.turning!==true&&mcp?.modes?.lateral==='LNAV')pendingFlyby={...flyby,index:index+1,ident:next.ident,status:'PREDICTED'};
    if(leg.type==='FIX'){
     bearingTo=routeArc(frame,leg).trueCourse??s?.course??null;
     const desiredTurn=leg.turnDir==='Left'?-1:leg.turnDir==='Right'?1:0;
     if(!directed||directed.index!==index){
      const intercept=s?.track??(leg.directTo?bearingTo:null);
      const error=finite(intercept)?delta(frame.trueHeadingDeg,vectorWind(frame,intercept).heading):0;
      const before=plan.legs[index-1],turnSpeed=conditionalTurnSpeed(plan,index,before?.altitude?.ft);
      const gs=liveTurnSpeed(frame,motion,turnSpeed);
      const path=gs&&coord(from)?measuredDirectedTurn(from,motion,leg,gs,frame):null;
      directed={index,turning:path?true:!!desiredTurn&&Math.abs(error)>8,path,progress:0};
      if(path)turnHistory.set(index,{...path,index,ident:leg.ident,status:'CAPTURED'});
     }
     if(directed.turning&&directed.path){
      const p=directed.path,relative=vec(p.center,frame),r=p.directTo?routeArc(p.center,frame):null,radial=r?.trueCourse??bearing(relative);
      const expected=norm(p.start+p.sign*directed.progress);
      directed.progress=Math.max(directed.progress,directed.progress+p.sign*delta(expected,radial));
      const gs=clamp(frame.gsKt??p.turnSpeedKt,80,400);
      const exitAhead=p.sweep-directed.progress;
      const lead=Math.min(20,Math.max(.5,Math.abs(rolloutTrackLead(frame,motion))));
      if(exitAhead<=lead){
       directed.turning=false;
       from=p.exit;
       s=greatCircleSegment(from,leg,frame,motion,captureLook);
      }else{
       course=p.flyBy&&directed.progress===0?norm(p.start+p.sign*90):
        p.directTo?norm((routeArc(frame,p.center).trueCourse??norm(radial+180))-p.sign*90):norm(radial+p.sign*90);
       const error=(r?.distance??length(relative))-p.radiusNm;
       xtk=error;
       track=lineIntercept(course,p.sign*error,gs);
       // Curvature feed-forward is expressed through the existing LNAV
       // heading-to-bank servo, constrained by its normal 25-degree limit.
       const bank=Math.min(TURN_BANK_DEG,Math.atan((gs*TURN_KT_TO_MPS)**2/
        (TURN_G*p.radiusNm*1852*clamp(crabCos(frame,course),.65,1)))/RAD);
       turnSteering=norm(vectorWind(frame,track).heading+p.sign*bank/1.35);
       engage=true;
      }
     }else if(directed.turning){
      const intercept=s?.track??(leg.directTo?bearingTo:null);
      const error=finite(intercept)?delta(frame.trueHeadingDeg,vectorWind(frame,intercept).heading):0;
      if(Math.abs(error)<=8){
       directed.turning=false;
       // Keep the executed segment anchor through an uncompensated turn.
       // Reanchoring at rollout silently turns an ordinary leg into DTO.
      }else{
       course=s?.course??intercept;xtk=s?.xtk??null;engage=true;
       track=norm(motion+desiredTurn*Math.min(55,Math.max(14,norm(desiredTurn*error))));
      }
     }
     if(!directed.turning&&s){course=s.course;xtk=s.xtk;track=lineIntercept(course,xtk,frame.gsKt);engage=greatCircleSegment(from,leg,frame,frame.trueHeadingDeg)?.engage===true;}
    }
   }
   const forecastConditions={...conditions,directedTurnState:directed?.index===index?directed:null};
   const forecast=conditions.softwareDegraded?null:groundStart?groundForecast():routeForecast(plan,index,frame,forecastConditions);
   const v=conditions.softwareDegraded?{valid:false,engage:false,reason:'VNAV INVALID - PERF'}:!plan.origin?{valid:false,engage:false,reason:'ORIGINLESS_ROUTE_ADVISORY_ONLY'}:conditions.adcValid===false?{valid:false,engage:false,reason:'ADC_SIGNAL_UNAVAILABLE'}:vertical(plan,leg,frame,mcp,index,remaining??0,conditions.fuelKg,{...conditions,wasDescending,forecast,directedTurn:directed?.index===index&&directed.turning===true});
   const metrics=conditions.softwareDegraded?{}:holdStats(plan,index,frame,conditions,holding),nextHold=plan.legs.slice(index).find(l=>l.hold);
   let rtaHoldKt=null;
   if(v.valid&&nextHold?.hold){const h=nextHold.hold,best=metrics[h.key]?.bestKt,target=h.speed??best,eta=metrics[h.key]?.eta;const close=holdStatus||leg===nextHold&&finite(remaining)&&finite(frame.gsKt)&&remaining/frame.gsKt*60<=3;if(close&&finite(target)){v.targetKt=Math.min(target,speedCap(plan.performance,v.phase==='LEVEL'?'CRUISE':v.phase,frame.altitudeFt,leg));if(v.phase==='CRUISE'&&!holdStatus)rtaHoldKt=v.targetKt;}}
   if(v.valid)v.targetKt=Math.floor(Math.min(v.targetKt,liveMaximumSpeed(mcp,frame)));
   if(holdStatus&&v.valid){const holdAltitude=frame.altitudeFt;v.targetAltitudeFt=holdAltitude;v.vsFpm=0;v.mode='VNAV PTH';v.thrust='FMC SPD';}
   // Chapter 11.31.44: evidence for the selected approach entry, not an altitude guess.
   const approachIndex=plan.legs.findIndex(l=>l.kind==='APP'&&l.type==='FIX'&&coord(l));
   const approachEntry=approachIndex>=0&&index<=approachIndex&&
    !plan.legs.slice(index,approachIndex+1).some(l=>l.type==='GAP')?
    {ident:plan.legs[approachIndex].ident,distanceNm:length(vec(frame,plan.legs[approachIndex]))}:null;
   const elevation=plan.destinationPoint?.elevationFt;
   wasDescending=frame.airborne===true&&(v.phase==='DESCENT'||wasDescending&&v.phase==='LEVEL');
   const sequence=sequenceState(),liveAltitudePoints=projectedAltitudes(plan,index,frame,conditions.variationAt,conditions.variation);
   const progressEstimate=conditions.softwareDegraded?null:forecast?.progressPrefix??(forecast?.quality!=='TRAINING_ESTIMATE'?
    progressFromMeasuredClimb(plan,index,frame,conditions,liveAltitudePoints):null);
   const term=liveAltitudePoints.at(-1),next=plan.legs[term?.index+1],before=plan.legs[term?.index];
   const plannedTurn=before&&finite(term.trackTrueDeg)?conditionalTurnSpeed(plan,term.index+1,before.altitude.ft):null;
   const predicted=plannedTurn?measuredDirectedTurn(term,term.trackTrueDeg,next,
    liveTurnSpeed(frame,term.trackTrueDeg,plannedTurn),frame):null;
   if(predicted)sequence.directedTurns.push({...predicted,index:term.index+1,ident:next.ident,status:'PREDICTED'});
   if(pendingFlyby)sequence.directedTurns.push(pendingFlyby);
   const routeProgress=progressGeometry(plan,index,frame,{course,activeDistance:remaining,
    altitudePoints:liveAltitudePoints,radioPoints:forecast?.quality==='TRAINING_ESTIMATE'?forecast.waypoints:undefined,
    activeTurn:directed?.index===index?directed:null});
   // A previous position sample is not a new route anchor. Require an
   // authored fixed origin or the measured conditional (including its
   // committed tangent) from this exact flown path.
   const observedStart=routePathHistory.get(index-1),arcStart=directed?.path?.points?.[0],arcExit=directed?.path?.exit;
   const near=(a,b)=>coord(a)&&coord(b)&&length(vec(a,b))<.03;
   const anchoredLeg=leg.directTo===true&&(near(explicitDirect?.origin,from)||near(explicitDirect?.path?.exit,from))||
    coord(leg.from)&&(near(leg.from,from)||directed?.path?.flyBy===true&&near(arcExit,from))||
    coord(observedStart)&&(near(observedStart,from)||near(observedStart,arcStart)&&near(arcExit,from));
   const lnavRecenterVerified=frame.airborne===true&&!!plan.origin&&leg.type==='FIX'&&coord(from)&&anchoredLeg&&
    !holdStatus&&directed?.turning!==true&&finite(track)&&finite(course)&&finite(xtk)&&Math.abs(xtk)>.23;
   const capturedLine=engage&&frame.airborne===true&&finite(xtk)&&Math.abs(xtk)<=3&&finite(course)&&finite(track)&&
    (leg.type==='FIX'&&!holdStatus&&!holdReturn&&directed?.turning!==true||
     !headingOnly&&['ALTITUDE','DME','RADIAL'].includes(leg.type));
   const groundLead=capturedLine?rolloutTrackLead(frame,motion):0;
   const interceptHeading=finite(track)?norm(vectorWind(frame,track).heading-groundLead):null;
   return {routeProgress,progressEstimate,rtaSequenced,approachEntry,destinationElevationFt:finite(elevation)?elevation:null,fmcTrackValid:finite(track),trackDeg:track,lnavRecenterVerified,
    steeringHeadingDeg:finite(track)?headingOnly?track:turnSteering??(directed?.index===index&&directed.turning?
     norm(frame.trueHeadingDeg+delta(motion,track)):interceptHeading):null,lnavEngage:!!plan.origin&&engage&&finite(track),
    fmcVerticalValid:v.valid===true,vnavEngage:v.engage===true,
    vsFpm:v.vsFpm,vnavMode:v.mode,targetKt:v.targetKt,thrust:v.thrust,targetAltitudeFt:v.targetAltitudeFt,
    sequence:{...sequence,liveAltitudePoints,retainedLegPlan:conditions.softwareDegraded?[]:retainedLegPlan(plan,forecast,index)},hold:holdStatus,holdExited,holdMetrics:metrics,activeIndex:index,activeIdent:leg.ident,distanceNm:remaining,courseTrueDeg:course,crossTrackNm:xtk,bearingTrueDeg:bearingTo,reason:v.reason||'TRAINING_ROUTE_GUIDANCE',verticalReason:v.reason??null,lateralReason:finite(track)?null:'ACTIVE_LEG_TRACK_UNAVAILABLE',vertical:v,performance:forecast,rta:conditions.softwareDegraded?null:groundStart?progressRta(plan,0,groundStart,groundConditions,forecast):progressRta(plan,index,frame,forecastConditions,forecast,rtaHoldKt===null?v.rta:null,leg,v.phase,finite(rtaHoldKt)?v.targetKt:null)};
  }
  return {evaluate,reset};
 }
 return Object.freeze({compile,segment,greatCircleSegment,directToPath,progressGeometry,vertical,perfInputs,phaseSpeed,sharedEconomy,climbReference,crossoverAltitudeFt,speedCap,routeForecast,retainedLegPlan,rtaCommand,progressRta,modifiedProgress,modificationKey,casAtMach,tasAtCas,holdGeometry,holdEntry,holdTurnBank,holdStats,holdBestSpeed,create});
});
