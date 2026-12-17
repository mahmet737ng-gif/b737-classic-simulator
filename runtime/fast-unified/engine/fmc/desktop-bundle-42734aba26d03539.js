(async()=>{
;
/* ../../engine/fmc/trajectory-predictor-v1.js?v=FMC-CORE-20261217 */
try{
/* B737 Classic Unified: data-backed, simulation-only trajectory predictor V2. */
(function(root){const api=(function makeTrajectory(root){
 "use strict";
 const f=Number.isFinite,clamp=(x,l,h)=>Math.max(l,Math.min(h,x)),rad=Math.PI/180;
 const at=v=>{const m=/^(FL)?(\d{2,5})$/.exec(String(v||""));return m?+m[2]*(m[1]?100:1):null};
 const coord=p=>p&&f(p.lat)&&f(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
 const normLon=x=>((x+540)%360)-180;
 function limits(text){const [sp="",al=""]=String(text||"").split("/");let lo=-1000,hi=37000,speed=null,mach=null;
  const m=/^(FL\d{2,3}|\d{3,5})([AB])?(?:(FL\d{2,3}|\d{3,5})B)?$/.exec(al);
  if(m){const x=at(m[1]);if(m[2]!=="B")lo=x;if(m[2]!=="A")hi=x;if(m[3])hi=at(m[3]);}
  if(/^\d{2,3}$/.test(sp)&&+sp>=100&&+sp<=350)speed=+sp;
  if(/^\.\d{2,3}$/.test(sp)&&+sp>=.3&&+sp<=.82)mach=+sp;return {lo,hi,speed,mach};}
 function atmosphere(ft,isa){const h=clamp(ft,-1000,41000)*.3048,t=288.15-.0065*Math.min(11000,h),p=101325*(t/288.15)**5.25588*Math.exp(-Math.max(0,h-11000)*9.80665/(287.05287*216.65));return {p,t:Math.max(150,t+isa)}}
 function air(cas,ft,isa){const {p,t}=atmosphere(ft,isa),q=101325*((1+.2*(cas/661.4788)**2)**3.5-1),mach=Math.sqrt(5*((1+q/p)**(2/7)-1));return {mach,tas:mach*Math.sqrt(1.4*287.05287*t)/.514444};}
 function casAtMach(m,ft){const {p}=atmosphere(ft,0),q=p*((1+.2*m*m)**3.5-1);return 661.4788*Math.sqrt(5*((1+q/101325)**(2/7)-1))}
 function crossover(cas,mach){if(!f(cas)||!f(mach)||cas<=0||mach<=0)return null;let lo=0,hi=37000;if(casAtMach(mach,hi)>cas)return null;for(let i=0;i<32;i++){const m=(lo+hi)/2;if(casAtMach(mach,m)>cas)lo=m;else hi=m;}return (lo+hi)/2;}
 function geoAt(a,b,t){if(!coord(a)||!coord(b)||!f(t))return null;t=clamp(t,0,1);if(t===0)return {lat:a.lat,lon:a.lon};if(t===1)return {lat:b.lat,lon:b.lon};const u=p=>[Math.cos(p.lat*rad)*Math.cos(p.lon*rad),Math.cos(p.lat*rad)*Math.sin(p.lon*rad),Math.sin(p.lat*rad)],p=u(a),q=u(b),angle=Math.acos(clamp(p.reduce((s,v,i)=>s+v*q[i],0),-1,1));if(angle<1e-8)return {lat:a.lat+(b.lat-a.lat)*t,lon:normLon(a.lon+normLon(b.lon-a.lon)*t)};if(Math.abs(Math.sin(angle))<1e-8)return null;const v=p.map((x,i)=>(Math.sin((1-t)*angle)*x+Math.sin(t*angle)*q[i])/Math.sin(angle));return {lat:Math.atan2(v[2],Math.hypot(v[0],v[1]))/rad,lon:normLon(Math.atan2(v[1],v[0])/rad)};}
 function positionAtDistance(start,legs,distance){if(!coord(start)||!f(distance)||distance<0)return null;let previous=start,total=0;for(const l of legs){const n=l.segmentNm;if(!coord(l)||!f(n)||n<0)return null;if(distance<=total+n+1e-6&&n>1e-8)return geoAt(previous,l,(distance-total)/n);previous=l;total+=n;}return Math.abs(total-distance)<1e-5?{lat:previous.lat,lon:previous.lon}:null;}
 function makeCurve(fn,gradient){const heights=[-1000,0,...Array.from({length:37},(_,i)=>(i+1)*1000)],ds=heights.map(h=>h<0?h/gradient:(fn?fn(h):h/gradient));for(let i=0;i<ds.length;i++){if(!f(ds[i]))ds[i]=heights[i]/gradient;if(i&&ds[i]<=ds[i-1])ds[i]=ds[i-1]+(heights[i]-heights[i-1])/gradient;}
  function interp(xs,ys,x){if(x<=xs[0])return ys[0];if(x>=xs.at(-1))return ys.at(-1);let lo=0,hi=xs.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(xs[m]<=x)lo=m;else hi=m;}return ys[lo]+(ys[hi]-ys[lo])*(x-xs[lo])/(xs[hi]-xs[lo]);}return {d:h=>interp(heights,ds,h),h:x=>interp(ds,heights,x)};}
 // Forecast winds use vector interpolation (not linear compass degrees).
 // Geometry uses a mean descent wind; time/fuel integration uses wind at each sample.
 function descentWind(profile,h,fallback){
  const rows=(Array.isArray(profile)?profile:[]).filter(w=>f(w.altitudeFt)&&f(w.from)&&f(w.kt)&&w.altitudeFt>=0&&w.altitudeFt<=37000&&w.from>=0&&w.from<=360&&w.kt>=0&&w.kt<=250).sort((a,b)=>a.altitudeFt-b.altitudeFt);
  if(!rows.length)return fallback;
  const vec=w=>({x:w.kt*Math.cos(w.from*rad),y:w.kt*Math.sin(w.from*rad)});
  const a=rows.findLast(w=>w.altitudeFt<=h)??rows[0],b=rows.find(w=>w.altitudeFt>=h)??rows.at(-1);
  const x=vec(a),y=vec(b),t=a.altitudeFt===b.altitudeFt?0:clamp((h-a.altitudeFt)/(b.altitudeFt-a.altitudeFt),0,1);
  const u=x.x+(y.x-x.x)*t,v=x.y+(y.y-x.y)*t;return {from:(Math.atan2(v,u)/rad+360)%360,kt:Math.hypot(u,v)};
 }
 function solve(o){
  if(o.engines===1||o.engines===0)return {quality:'UNAVAILABLE',reason:'USE_QRH_OEI_ADVISORY_NOT_NORMAL_TRAJECTORY',origin:o.origin,dest:o.dest,routeRevision:o.routeRevision??null,ready:false,waypoints:[],profile:[],destination:null};
  const {legs,startFt,endFt,crz,gw,fuelKg,ci,isa=0,windFromDeg=0,windKt=0,transitionAltitudeFt=18000,nowMs,origin,dest,complete=true,onGround=false}=o;
  if(!Array.isArray(legs)||!legs.length||legs.length>501||![startFt,crz,gw,fuelKg,ci,isa,windFromDeg,windKt].every(f)||gw<=fuelKg||fuelKg<0||crz<1000||crz>41000||ci<0||ci>200||startFt< -1000||startFt>41000||windKt<0||windKt>250||complete&&(!f(endFt)||endFt< -1000||endFt>37000))return null;
  if(legs.some(l=>!f(l.segmentNm)||l.segmentNm<0||!f(l.courseTrueDeg)))return null;
  const provider=root.B737TrajectoryPerformanceV2?.make({model:o.model,rating:o.rating,weightKg:gw,isa,ci,windFromDeg,windKt,engines:o.engines,engineAI:o.engineAI,wingAI:o.wingAI});
  const pl=provider?.altitudeLimits()??{optimumAltitudeFt:null,maximumOperatingAltitudeFt:null,engineOutCeilingFt:null,certifiedCeilingFt:37000,native:false,source:"GENERIC_TRAINING_MODEL"};
  const base={...pl,source:"UNIFIED_TRAJECTORY_V2",origin,dest,routeRevision:o.routeRevision??null,transitionAltitudeFt,crz,gw,ci,isa,windFromDeg,windKt,performanceData:provider?.provenance??{source:"GENERIC_TRAINING_MODEL",certification:"SIMULATION_ONLY"}};
  if(crz>37000||startFt>37000)return {...base,quality:"UNABLE",reason:"CERTIFIED_ALTITUDE_LIMIT",waypoints:[],profile:[],destination:null,ready:false};
  const cap=Math.max(complete?endFt:-1000,Math.min(crz,pl.native&&f(pl.maximumOperatingAltitudeFt)?pl.maximumOperatingAltitudeFt:37000,o.engines===1&&f(pl.engineOutCeilingFt)?pl.engineOutCeilingFt:37000));
  const dist=[0],cs=[{lo:startFt,hi:startFt,speed:null,mach:null}];for(const l of legs){dist.push(dist.at(-1)+l.segmentNm);cs.push(limits(l.constraint));}
  const last=dist.length-1,total=dist[last];if(complete){cs[last].lo=Math.max(cs[last].lo,endFt);cs[last].hi=Math.min(cs[last].hi,endFt);}
  const up=makeCurve(provider?.climbAirNm,clamp(340/clamp(gw/55000,.7,1.5),220,460)),down=makeCurve(provider?.descentAirNm,350);
  const fallbackWind={from:windFromDeg,kt:windKt},hasDescentWinds=Array.isArray(o.descentWinds)&&o.descentWinds.length>0;
  const cruiseWind=l=>f(l.cruiseWind?.from)&&f(l.cruiseWind?.kt)&&l.cruiseWind.from>=0&&l.cruiseWind.from<=360&&l.cruiseWind.kt>=0&&l.cruiseWind.kt<=250?l.cruiseWind:fallbackWind;
  const midWind=descentWind(o.descentWinds,(cap+(complete?endFt:0))/2,fallbackWind);
  const factor=(course,phase)=>phase==="DESCENT"&&hasDescentWinds?clamp(1-midWind.kt*Math.cos((midWind.from-course)*rad)/370,.5,1.7):provider?.windFactor(course,phase)??clamp(1-windKt*Math.cos((windFromDeg-course)*rad)/(phase==="CLIMB"?330:370),.5,1.7);
  const uf=legs.map(l=>factor(l.courseTrueDeg,"CLIMB")),df=legs.map(l=>factor(l.courseTrueDeg,"DESCENT"));
  const climb=(h,dx,i)=>up.h(up.d(h)+Math.max(0,dx)/uf[i-1]),descend=(h,dx,i)=>down.h(down.d(h)+Math.max(0,dx)/df[i-1]);
  // Backward descent envelope intentionally independent of current altitude.
  const back=cs.map((v,i)=>i===0?cap:Math.min(cap,v.hi));for(let i=last-1;i>=0;i--)back[i]=Math.min(back[i],descend(back[i+1],dist[i+1]-dist[i],i+1));
  const hi=back.slice();hi[0]=Math.min(startFt,back[0]);for(let i=1;i<=last;i++)hi[i]=Math.min(hi[i],climb(hi[i-1],dist[i]-dist[i-1],i));
  const conflicts=cs.map((v,i)=>hi[i]<v.lo-1?{index:i-1,ident:legs[i-1]?.ident||origin,minFt:v.lo,reachableFt:hi[i],kind:i===0?"ABOVE_PATH":"ALTITUDE_CONSTRAINT"}:null).filter(Boolean);
  const altitude=(i,x)=>Math.min(cap,climb(hi[i-1],x-dist[i-1],i),descend(hi[i],dist[i]-x,i));
  const look=Math.min(1,Math.max(0,dist[1])),pathAltitudeFt=back[0],descentRef=x=>Math.min(cap,descend(back[1],dist[1]-x,1));
  const descentGradientFtNm=look>1e-6?(descentRef(look)-pathAltitudeFt)/look:0,currentGradient=look>1e-6?(altitude(1,look)-hi[0])/look:0;
  let currentPhase=currentGradient>1?"CLIMB":currentGradient< -1?"DESCENT":hi[0]>=cap-100?"CRUISE":"LEVEL";if(startFt>pathAltitudeFt+1)currentPhase="DESCENT";
  function schedule(phase,ft,course,weight,restriction){const p=phase==="LEVEL"?"CRUISE":phase,b=o.speedAt?.(p,ft,course,weight,restriction),v=provider?.speed(p,ft,course,weight,b);let cas=f(v)?v:f(b)?b:f(b?.targetKt)?b.targetKt:Math.min((p==="CRUISE"?255:250)*Math.sqrt(weight/50000)+ci*.25,casAtMach(.74+ci*.0003,ft),340);if(f(b?.limitKt))cas=Math.min(cas,b.limitKt);else if(ft<10000)cas=Math.min(cas,250);if(f(restriction?.speed))cas=Math.min(cas,restriction.speed);if(f(restriction?.mach))cas=Math.min(cas,casAtMach(restriction.mach,ft));return clamp(cas,100,340);}
  const phaseSpeeds=Object.fromEntries(["CLIMB","CRUISE","DESCENT"].map(p=>[p,Math.round(schedule(p,p===currentPhase?startFt:p==="CRUISE"?cap:Math.min(cap,12000),legs[0].courseTrueDeg,gw,null))]));
  const first=cs[1],firstSp=schedule(currentPhase,startFt,legs[0].courseTrueDeg,gw,{speed:first.speed===null?null:Math.sqrt(first.speed**2+3500*dist[1]),mach:dist[1]<2?first.mach:null});
  const guide={phase:currentPhase,plannedAltitudeFt:hi[0],descentPathFt:pathAltitudeFt,verticalDeviationFt:startFt-pathAltitudeFt,descentGradientFtNm,profileGradientFtNm:currentGradient,targetKt:Math.round(firstSp),nextAltitudeFt:hi[1],nextMinimumFt:first.lo,nextMaximumFt:first.hi,nextSpeedKt:first.speed,cruiseTargetFt:cap,source:"UNIFIED_TRAJECTORY_V2",recoverable:conflicts.length===1&&conflicts[0].kind==="ABOVE_PATH",complete};
  if(conflicts.length&&!onGround)return {...base,quality:"UNABLE",reason:guide.recoverable?"ABOVE_DESCENT_PATH":"ALTITUDE_CONSTRAINT_UNREACHABLE",conflicts,waypoints:[],profile:[],destination:null,ready:false,guidance:guide,phaseSpeeds};
  const advisory=conflicts.length>0;
  const records=[],samples=[],markers={},fuelSources=new Set();let burn=onGround?100:0,seconds=0,previousPhase=null,seenCruise=hi[0]>=cap-100,peak=hi[0];
  const utc=ms=>f(ms)?new Date(ms).toISOString().slice(11,16).replace(":","")+"Z":null;
  const marker=(label,d,h)=>{const p=positionAtDistance(o.startPoint,legs,d),etaMs=f(nowMs)?nowMs+seconds*1000:null;return {label,distanceNm:d,altitudeFt:Math.round(h),etaMs,eta:utc(etaMs),fuelKg:Math.max(0,fuelKg-burn),...(p||{})};};
  const mode=(phase,cas,ft,r)=>f(r?.speed)&&cas<=r.speed+.5?"IAS":f(r?.mach)?"MACH":ft>=(crossover((phase==="CLIMB"?280:phase==="DESCENT"?250:290)+ci*.08,.74+ci*.0002)??Infinity)?"MACH":"IAS";
  for(let i=1;i<=last;i++){
   const l=legs[i-1],from=dist[i-1],to=dist[i];let low=from,high=to;
   for(let k=0;k<32;k++){const m=(low+high)/2;if(climb(hi[i-1],m-from,i)<descend(hi[i],to-m,i))low=m;else high=m;}
   const breaks=[from,to,(low+high)/2,clamp(from+(up.d(cap)-up.d(hi[i-1]))*uf[i-1],from,to),clamp(to-(down.d(cap)-down.d(hi[i]))*df[i-1],from,to)];for(let x=from+5;x<to;x+=5)breaks.push(x);
   const xs=[...new Set(breaks)].sort((a,b)=>a-b);let phase=currentPhase;
   for(let j=1;j<xs.length;j++){const x1=xs[j-1],x2=xs[j],dx=x2-x1;if(dx<1e-6)continue;const h1=altitude(i,x1),h2=altitude(i,x2),mid=(h1+h2)/2,grad=(h2-h1)/dx;peak=Math.max(peak,h1,h2);
    phase=grad>1?"CLIMB":grad< -1?"DESCENT":mid>=cap-100?"CRUISE":"LEVEL";
    if(phase==="CRUISE"&&previousPhase==="CLIMB"&&!markers.tc&&cap>=crz-1)markers.tc=marker("T/C",x1,h1);
    if(phase==="DESCENT"&&seenCruise&&!markers.td)markers.td=marker("T/D",x1,h1);if(phase==="CRUISE")seenCruise=true;previousPhase=phase;
    const mass=Math.max(gw-fuelKg,gw-burn),restriction=cs[i],left=to-(x1+x2)/2,maxCas=restriction.speed!==null?Math.sqrt(restriction.speed**2+3500*left):null,cas=schedule(phase,mid,l.courseTrueDeg,mass,{speed:maxCas,mach:left<2?restriction.mach:null});
    const w=phase==="DESCENT"?descentWind(o.descentWinds,mid,fallbackWind):phase==="CRUISE"?cruiseWind(l):fallbackWind;
    const {tas,mach}=air(cas,mid,isa),head=w.kt*Math.cos((w.from-l.courseTrueDeg)*rad),crosswind=w.kt*Math.sin((w.from-l.courseTrueDeg)*rad),gs=Math.sqrt(Math.max(0,tas*tas-crosswind*crosswind))-head;
    if(!f(gs)||gs<=30||samples.length>15000)return {...base,quality:"UNAVAILABLE",reason:"WIND_SPEED_OR_SAMPLE_LIMIT",waypoints:[],profile:[],destination:null};
    const hours=dx/gs,external=o.fuelFlowAt?.(phase,mid,cas,mach,mass),tableFlow=provider?.fuelFlow(phase==="LEVEL"?"CRUISE":phase,mid,cas,mach,mass),flow=f(external)&&external>0?external:f(tableFlow?.kgHr)?tableFlow.kgHr:(phase==="CLIMB"?3800:phase==="DESCENT"?1250:2450+2*ci)*clamp(mass/55000,.7,1.5);
    fuelSources.add(f(external)&&external>0?"EXTERNAL_PERFORMANCE_PROVIDER":tableFlow?.source??"PHASE_FUEL_TRAINING_MODEL");burn+=flow*hours;seconds+=hours*3600;
    samples.push({distanceNm:x2,altitudeFt:h2,phase,gradientFtNm:grad,casKt:Math.round(cas),mach,tasKt:tas,gsKt:gs,fuelKg:Math.max(0,fuelKg-burn),elapsedSec:seconds,legIndex:l.index??i-1});
   }
   const ft=hi[i],cas=schedule(phase,ft,l.courseTrueDeg,Math.max(gw-fuelKg,gw-burn),cs[i]),spd=air(cas,ft,isa),etaMs=f(nowMs)?nowMs+seconds*1000:null;
   const atWind=phase==='DESCENT'?descentWind(o.descentWinds,ft,fallbackWind):phase==='CRUISE'?cruiseWind(l):fallbackWind;
   records.push({...l,index:l.index??i-1,distanceNm:to,phase,altitudeFt:Math.round(ft),predictedIasKt:Math.round(cas),predictedMach:spd.mach,speedMode:mode(phase,cas,ft,cs[i]),tasKt:spd.tas,etaMs,eta:utc(etaMs),fuelKg:Math.max(0,fuelKg-burn),grossWeightKg:Math.max(gw-fuelKg,gw-burn),speedRestrictionKt:cs[i].speed,forecastWindFromDeg:atWind.from,forecastWindKt:atWind.kt});
  }
  const remaining=fuelKg-burn,reserve=o.reservesKg,warnings=complete?[...(remaining<900?["INSUFFICIENT FUEL"]:[]),...(f(reserve)&&remaining<reserve?["USING RSV FUEL"]:[])]:[],destination=complete&&!advisory?{...records.at(-1),ident:dest,distanceNm:total}:null;
  if(complete)markers.ed=marker("E/D",total,endFt);
  // Advisory STEP CLIMB using the same solver, no second performance engine.
  // Never synthesize maximum altitude where the selected variant lacks data.
  let stepForecast=null;
  const step=o.stepAltitudeFt;
  if(f(step)&&step>crz&&step<=37000&&provider?.native===true&&complete&&!advisory&&!o.rtaActive&&f(markers.td?.distanceNm)&&markers.td.distanceNm>=100){
   const initial=startFt>=crz-100&&startFt<=crz+100?[{distanceNm:0,altitudeFt:startFt,elapsedSec:0,fuelKg}]:[];
   const candidates=[...initial,...samples.filter(s=>s.phase==='CRUISE')].filter(s=>s.distanceNm<=markers.td.distanceNm-100);
   const candidate=candidates.find(s=>{const mass=gw-(fuelKg-s.fuelKg),lim=provider.altitudeLimits(mass).maximumOperatingAltitudeFt;return f(lim)&&lim>=step;});
   if(candidate){
    const travelled=candidate.distanceNm,i=dist.findIndex((v,j)=>j>0&&v>travelled+1e-6);
    const startPoint=positionAtDistance(o.startPoint,legs,travelled);
    if(i>0&&coord(startPoint)){
     const manual=o.stepWind&&f(o.stepWind.from)&&f(o.stepWind.kt)&&o.stepWind.from>=0&&o.stepWind.from<=360&&o.stepWind.kt>=0&&o.stepWind.kt<=250?o.stepWind:null;
     const tail=legs.slice(i-1).map((l,j)=>({...l,segmentNm:j===0?dist[i]-travelled:l.segmentNm,...(manual?{cruiseWind:manual}:{})}));
     const mass=gw-(fuelKg-candidate.fuelKg),etaMs=f(nowMs)?nowMs+candidate.elapsedSec*1000:null;
     const result=solve({...o,legs:tail,startPoint,startFt:candidate.altitudeFt,crz:step,gw:mass,fuelKg:candidate.fuelKg,nowMs:etaMs,onGround:false,stepAltitudeFt:null,computeTrip:false,...(manual?{windFromDeg:manual.from,windKt:manual.kt}:{})});
     if(result?.quality==='TRAINING_ESTIMATE'&&result.complete&&result.cruiseReached&&f(result.fuelAtDestinationKg)&&f(result.requiredFuelKg)){
      const altSeconds=candidate.elapsedSec+(result.profile.at(-1)?.elapsedSec??0),baseCost=burn+ci*12*seconds/3600,stepCost=fuelKg-candidate.fuelKg+result.requiredFuelKg+ci*12*altSeconds/3600;
      if(baseCost>0)stepForecast={quality:'TRAINING_ESTIMATE',source:'SAME_TRAJECTORY_SOLVER_STEP_CLIMB',altitudeFt:step,distanceNm:travelled,eta:utc(etaMs),etaMs,fuelAtDestinationKg:result.fuelAtDestinationKg,savingsPct:(baseCost-stepCost)/baseCost*100};
     }
    }
   }
  }
  return {...base,quality:advisory?"UNABLE":"TRAINING_ESTIMATE",reason:advisory?"ALTITUDE_CONSTRAINT_UNREACHABLE":cap<crz-1?"UNABLE_CRZ_ALT":complete?"DATA_BACKED_TRAINING_APPROXIMATION":"PARTIAL_ROUTE",advisory,conflicts,ready:!advisory,complete:complete&&!advisory,waypoints:records,profile:samples,phaseSpeeds,active:records[0]??null,next:records[1]??null,destination,maxAltitudeFt:peak,cruiseReached:peak>=crz-1,achievableCruiseAltitudeFt:cap,tripAltitudeFt:complete&&o.computeTrip!==false?provider?.tripAltitude(total,startFt,endFt)??null:null,topOfClimb:markers.tc??null,topOfDescent:markers.td??null,endOfDescent:markers.ed??null,altitudeChange:markers.tc??markers.td??null,topOfDescentNm:markers.td?.distanceNm??null,requiredFuelKg:complete&&!advisory?burn:null,remainingFuelRawKg:complete&&!advisory?remaining:null,fuelAtDestinationKg:destination?.fuelKg??null,stepForecast,reserveWarnings:advisory?[]:warnings,reserveWarning:advisory?null:warnings[0]??null,guidance:{...guide,topOfDescentNm:markers.td?.distanceNm??null},fuelSources:[...fuelSources],assumptions:[...(provider?.provenance?.assumptions??["GENERIC_TRAINING_MODEL"]),...(o.assumedDestinationAltitude?["DEST_ALT_ASSUMED"]:[]),...(legs.some(l=>l.estimated)?["ESTIMATED_CONDITIONAL_GEOMETRY"]:[])]};
 }
 function sessionKey(s){if(s?.routeActivated!==true)return null;const p=root.B737AircraftProfileStore?.get?.()||{};return JSON.stringify([s.routeRevision??0,Object.entries(s.active||{}).sort(([a],[b])=>a.localeCompare(b)),p.aircraftModel??null,p.engineVariant??null]);}
 let preview=null;
 function publishPreview(result,session){const key=sessionKey(session),actual=root.B737UnifiedFmc?.snapshot?.();if(actual&&sessionKey(actual)!==key)return false;const value=key&&result?.quality==="TRAINING_ESTIMATE"&&result.origin===session.active?.ORIGIN&&result.dest===session.active?.DEST?result:null;const fingerprint=JSON.stringify(value?[key,value.topOfClimb,value.topOfDescent,value.endOfDescent,value.maxAltitudeFt]:[key,null]),changed=fingerprint!==preview?.fingerprint;preview={key,value,fingerprint,at:Date.now()};if(changed&&typeof root.dispatchEvent==="function"&&typeof root.CustomEvent==="function")root.dispatchEvent(new root.CustomEvent("b737:fmc-trajectory-preview",{detail:{key,valid:!!value}}));return !!value;}
 function getPreview(session){return preview?.key&&preview.key===sessionKey(session)&&Date.now()-preview.at<5000?preview.value:null;}
 return Object.freeze({solve,descentWind,limits,air,casAtMach,crossover,geoAt,positionAtDistance,publishPreview,getPreview,sessionKey});
})(root);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737TrajectoryPredictorV1=api;})(typeof globalThis==='object'?globalThis:null);

}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ../../engine/afds/fmc-training-guidance-v1.js?v=FMC-CORE-20261217 */
try{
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
  const a=session?.active||{},origin=a.ORIGIN,dest=a.DEST;
  if(session?.routeActivated!==true||!origin||!dest||origin===dest||source?.connected!==true||(source.activeContext?.origin??source.origin)!==origin||(source.activeContext?.destination??source.destination)!==dest)return null;
  const bank=source.active,geo=bank?.geometries||{},legs=[];let previous=null;
  const validFix=(p)=>coord(p)&&typeof p.ident==='string'&&/^[A-Z0-9._-]{1,24}$/.test(p.ident);
  const start=geo['RUNWAY_DEP@'+origin]?.fixes?.[0]||session.activeNavFixEvidence?.ORIGIN;
  if(coord(start))previous={lat:start.lat,lon:start.lon,ident:start.ident??origin};
  function gap(reason){if(legs.at(-1)?.type!=='GAP')legs.push({type:'GAP',reason});previous=null;}
  function fixed(p,raw={},kind='RTE'){
   if(!validFix(p)){gap('UNVERIFIED_FIX');return;}
   if(previous?.ident===p.ident&&length(vec(previous,p))<.05)return;
   const af=Number(raw.Altitude??raw.alt),sf=Number(raw.Speed??raw.speed),r=raw.AltitudeRestriction??raw.restriction;
   legs.push({type:'FIX',ident:p.ident,lat:p.lat,lon:p.lon,from:previous,
    kind,turnDir:['Left','Right'].includes(raw.Sp_Turn??raw.turn)?raw.Sp_Turn??raw.turn:null,altitude:finite(af)&&af>0?{ft:af,restriction:r==='above'?'A':r==='below'?'B':''}:null,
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
     legs.push({type:'ALTITUDE',kind,ident:'('+target+')',headingMag:norm(h),altitude:{ft:target,restriction:'A'},from:previous,climb:kind==='SID'});previous=null;continue;
    }
    if(['DmeIntc','VorRadialIntc','Intc'].includes(t)){
     const h=Number(l.Hdg_Crs_value??l.heading),d=Number(l.DMEtoIntercept??l.dme),radial=Number(l.RadialtoIntercept??l.radial),ref={lat,lon,ident:id};
     if(!coord(ref)||!finite(h)||h<0||h>360||!(t==='DmeIntc'?finite(d)&&d>0:finite(radial)&&radial>=0&&radial<=360)){gap('INVALID_INTERCEPT');continue;}
     legs.push({type:t==='DmeIntc'?'DME':'RADIAL',kind,ident:t==='DmeIntc'?'('+id+'-'+d+')':t==='Intc'?'(INTC)':'('+id+String(radial).padStart(3,'0')+')',headingMag:norm(h),station:ref,from:previous,target:t==='DmeIntc'?d:norm(radial)});previous=null;continue;
    }
    gap(t==='Discontinuity'?'ROUTE_DISCONTINUITY':'UNSUPPORTED_'+String(t));
   }
  }
  if(bank?.selections?.['SID@'+origin])append(geo['SID@'+origin],'SID');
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
  return {origin,dest,legs,revision:session.routeRevision||0,originResetRevision:session.originResetRevision??0,performance:{...a},destinationPoint:geo['RUNWAY_ARR@'+dest]?.fixes?.[0]||session.activeNavFixEvidence?.DEST||globalThis.B737FlightScenarioCoreV1?.AIRPORTS?.[dest]||null};
 }
 function segment(from,to,p,heading){
  const ab=vec(from,to),ap=vec(from,p),len=length(ab);if(len<.001)return null;
  const u={x:ab.x/len,y:ab.y/len},along=dot(ap,u),xtk=cross(u,ap);
  const nearest=clamp(along,0,len),dist=length({x:ap.x-u.x*nearest,y:ap.y-u.y*nearest});
  const course=bearing(u),hd=heading*Math.PI/180,h={x:Math.sin(hd),y:Math.cos(hd)},den=cross(h,u);
  const t=Math.abs(den)>1e-6?cross({x:-ap.x,y:-ap.y},u)/den:Infinity;
  const intersection=finite(t)?dot({x:ap.x+h.x*t,y:ap.y+h.y*t},u):Infinity;
  const engage=dist<=3||(Math.abs(delta(heading,course))<=90&&t>=0&&intersection>=0&&intersection<len);
  return {len,along,xtk,course,engage,track:norm(course+clamp(Math.atan2(xtk,Math.max(1,Math.min(4,len-along)))*180/Math.PI,-45,45))};
 }

 // TRAINING ESTIMATES ONLY. No Boeing drag/thrust/fuel/ECON tables supplied.
 // ISA pressure and compressible CAS/Mach conversion, not an actual-aircraft performance database.
 function atmosphere(ft,isa=0){
  const h=clamp(ft,0,41000)*.3048,base=Math.min(h,11000),T=288.15-.0065*base,p=101325*Math.pow(T/288.15,5.25588)*Math.exp(-Math.max(0,h-11000)*9.80665/(287.05287*216.65));
  return {p,T:Math.max(150,T+isa)};
 }
 function casAtMach(m,ft){const {p}=atmosphere(ft),q=p*(Math.pow(1+.2*m*m,3.5)-1);return 661.4788*Math.sqrt(5*(Math.pow(1+q/101325,2/7)-1));}
 function tasAtCas(cas,ft,isa){const {p,T}=atmosphere(ft,isa),q=101325*(Math.pow(1+.2*Math.pow(cas/661.4788,2),3.5)-1),m=Math.sqrt(5*(Math.pow(1+q/p,2/7)-1));return m*Math.sqrt(1.4*287.05287*T)/.514444;}
 const num=v=>/^\d+(?:\.\d+)?$/.test(String(v??''))?Number(v):null;
 const signedNum=v=>/^[+-]?\d+(?:\.\d+)?$/.test(String(v??''))?Number(v):null;
 function perfInputs(a,fuelKg){
  const [g,c]=String(a.GW_CG||'').split('/'),z=num(a.ZFW),f=finite(fuelKg)&&fuelKg>=0?fuelKg:num(a.FUEL)!==null?num(a.FUEL)*1000:null;
  const gw=z!==null&&f!==null?z*1000+f:num(g)!==null?num(g)*1000:null,crz=alt(a.CRZ_ALT)?.ft??null,ci=num(a.CI),res=num(a.RESERVES);
  const [wd,ws]=String(a.CRZ_WIND||'').split('/').map(num),std=crz!==null?15-1.9812*Math.min(crz,36089)/1000:null;
  const isa=a.PERF_TEMP_SOURCE==='OAT'&&std!==null&&signedNum(a.TC_OAT)!==null?signedNum(a.TC_OAT)-std:signedNum(a.ISA_DEV)??0;
  return {gw,z,fuelKg:f,cg:num(c)??18.5,ci,res,crz,isa,windFromDeg:wd??0,windKt:ws??0,transitionAltitudeFt:alt(a.TRANS_ALT)?.ft??18000,
   ready:finite(gw)&&gw>0&&f!==null&&gw>f&&finite(crz)&&crz>0&&Number.isInteger(ci)&&ci>=0&&ci<=200&&res!==null&&res>=0&&res<=99.9};
 }
 function speedBounds(a,phase,ft){
  const prefix=phase==='CLIMB'?'CLB':phase==='DESCENT'?'DES':'CRZ';
  const parse=(v,d)=>{const x=String(v||d).split('/');return [num(x[0]),/^\.\d{2,3}$/.test(x[1]||'')?Number(x[1]):null];};
  const lo=parse(a[prefix+'_MIN'],'210/.400'),hi=parse(a[prefix+'_MAX'],'340/.820');
  if([...lo,...hi].some(x=>x===null))return null;
  const max=Math.min(340,hi[0],casAtMach(Math.min(.82,hi[1]),ft));
  // The CAS/Mach crossover is the lesser speed of each schedule.
  const min=Math.min(lo[0],casAtMach(lo[1],ft));
  return min<=max?{min,max,prefix}:null;
 }
 function speedCap(a,phase,ft,leg){
  const prefix=phase==='CLIMB'?'CLB':phase==='DESCENT'?'DES':'CRZ';
  const rest=/^(\d{2,3})\/(\d{3,5})$/.exec(String(a[prefix+'_REST']||''));
  const cap=rest&&ft<Number(rest[2])?Number(rest[1]):ft<10000?250:Infinity;
  return Math.min(cap,finite(leg?.speed)&&leg.speed>0?leg.speed:Infinity);
 }
 function phaseSpeed(a,d,phase,ft,track,leg){
  const b=speedBounds(a,phase,ft);if(!b||!d.ready)return null;
  const raw=String(a[b.prefix+'_SPEED']||'').split('/')[0];
  const manual=/^\.\d{2,3}$/.test(raw)?casAtMach(Number(raw),ft):speed(raw);
  const wind=d.windKt*Math.cos(delta(track??0,d.windFromDeg)*Math.PI/180);
  // Heuristic school-trainer schedule; deliberately separate from certified predictions.
  const rangeCas=(phase==='CLIMB'?250:phase==='DESCENT'?250:255)*Math.sqrt(d.gw/50000);
  const range=Math.max(190,Math.min(rangeCas,casAtMach(.70,ft)));
  const fast=Math.max(range,Math.min(320,casAtMach(.80,ft)));
  const econ=clamp(range+(fast-range)*d.ci/200+Math.max(0,wind)*.07-Math.max(0,-wind)*.035,range,Math.max(range,fast));
  const lrc=phase==='CRUISE'&&a.CRZ_MODE==='LRC'&&manual===null;
  const lrcData=lrc?globalThis.B737TrajectoryPerformanceV2?.make({weightKg:d.gw,isa:d.isa,ci:d.ci,windFromDeg:d.windFromDeg,windKt:d.windKt})?.lrc(ft,d.gw):null;
  if(lrc&&!finite(lrcData?.iasKt))return null;
  let target=manual!==null?Math.min(manual,340,casAtMach(.82,ft)):lrc?clamp(lrcData.iasKt,b.min,b.max):clamp(econ,b.min,b.max);
  const cap=speedCap(a,phase,ft,leg);
  target=Math.min(target,cap);
  return {targetKt:Math.round(target),limitKt:finite(cap)?cap:null,source:manual!==null?'MANUAL':lrc?'LRC':'ECON_TRAINING',bounds:b,wind};
 }
 const forecastCache=new WeakMap();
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
 function routeForecast(plan,index,frame,conditions={}){
  const a=plan.performance,d=perfInputs(a,conditions.fuelKg),api=globalThis.B737TrajectoryPredictorV1;
  const empty={quality:'UNAVAILABLE',ready:false,reason:!api?'TRAJECTORY_ENGINE_NOT_LOADED':!d.ready?'PERF_INIT_REQUIRED':!coord(frame)||!finite(frame.altitudeFt)?'POSITION_OR_ALTITUDE_REQUIRED':'ROUTE_GEOMETRY_REQUIRED',waypoints:[],destination:null};
  if(!d.ready||!coord(frame)||!finite(frame.altitudeFt)||!api)return empty;
  const selected=globalThis.B737AircraftProfileStore?.get?.(),key=JSON.stringify([index,Math.round(frame.lat*2000),Math.round(frame.lon*2000),Math.round(frame.altitudeFt/20),Math.round(d.fuelKg/10),Math.floor((conditions.utcMs??0)/1000),conditions.engines,conditions.failedSide,selected?.aircraftModel,selected?.engineVariant,conditions.variation]);
  const cached=forecastCache.get(plan);if(cached?.key===key)return cached.value;
  const provider=globalThis.B737TrajectoryPerformanceV2?.make({weightKg:d.gw,isa:d.isa,ci:d.ci,windFromDeg:d.windFromDeg,windKt:d.windKt,engines:conditions.engines});
  let prev=frame,prevFt=frame.altitudeFt,complete=true,stopReason=null;const legs=[];
  let cruiseWind=null;const uniqueId=id=>plan.legs.filter(l=>l.ident===id).length===1;
  function updateCruiseWind(l){if(!l?.ident||!uniqueId(l.ident))return;const w=/^(\d{1,3})\/(\d{1,3})$/.exec(a['CRZ_WIND_AT_'+plan.origin+'_'+plan.dest+'_'+l.ident]||'');if(w&&+w[1]<=360&&+w[2]<=250)cruiseWind={from:+w[1]%360,kt:+w[2]};}
  for(let j=0;j<index;j++)updateCruiseWind(plan.legs[j]);
  for(let j=index;j<plan.legs.length;j++){
   const l=plan.legs[j];if(l.type==='GAP'||l.hold){complete=false;stopReason=l.reason??(l.hold?'HOLD_DURATION_UNKNOWN':'ROUTE_DISCONTINUITY');break;}
   const point=l.type==='FIX'&&coord(l)?l:conditionalFix(prev,l,prevFt,d,conditions,provider);if(!coord(point)){complete=false;stopReason='UNRESOLVED_'+l.type;break;}
   const v=vec(prev,point),nm=point.estimated===true?point.distanceNm:length(v),course=point.estimated===true?point.courseTrueDeg:nm>.0001?bearing(v):norm(l.headingMag??frame.trueHeadingDeg??0);
   const al=l.altitude?String(l.altitude.ft)+(l.type==='ALTITUDE'?(l.climb?'A':'B'):l.altitude.restriction||''):'-----';
   updateCruiseWind(l);
   legs.push({cruiseWind,ident:l.ident,index:j,segmentNm:nm,courseTrueDeg:course,constraint:l.constraintText??((l.speed??'----')+'/'+al),lat:point.lat,lon:point.lon,estimated:point.estimated===true});prev=point;
   if(finite(l.altitude?.ft))prevFt=l.type==='ALTITUDE'?(l.climb?Math.max(prevFt,l.altitude.ft):Math.min(prevFt,l.altitude.ft)):l.altitude.ft;else prevFt=Math.min(d.crz,prevFt+nm*300);
  }
  if(!legs.length&&!(complete&&coord(plan.destinationPoint)))return {...empty,reason:stopReason??empty.reason};
  if(complete&&coord(plan.destinationPoint)){
   const v=vec(prev,plan.destinationPoint),nm=length(v);
   if(nm>.01)legs.push({cruiseWind,ident:plan.dest,index:plan.legs.length,segmentNm:nm,courseTrueDeg:bearing(v),lat:plan.destinationPoint.lat,lon:plan.destinationPoint.lon});
  }else {complete=false;stopReason=stopReason??'DESTINATION_COORDINATES_REQUIRED';}
  const airport=globalThis.B737FlightScenarioCoreV1?.AIRPORTS?.[plan.dest];
  const elevation=[plan.destinationPoint?.elevationFt,airport?.elevationFt,airport?.elevation,airport?.altitudeFt].find(finite);
  if(conditions.engines===0)return {...empty,reason:'ALL_ENGINES_INOPERATIVE'};
  if(conditions.engines===1){
   const eo=globalThis.B737QrhOeiV1,side=conditions.failedSide,total=complete?legs.reduce((s,l)=>s+l.segmentNm,0):null;
   const wind=finite(total)&&total>0?legs.reduce((s,l)=>s+l.segmentNm*d.windKt*Math.cos(delta(l.courseTrueDeg,d.windFromDeg)*Math.PI/180),0)/total:null;
   const context=eo?.runtimeContext(side,{...eo.flightInputs({active:a},frame,globalThis.B737UnifiedAvionicsNetworkV1),massKg:d.gw,groundNm:total,headwindKt:wind});
   const result=context?eo.evaluate(context):null;
   if(result&&context){result.continuousPoint=eo.point(context);result.driftProfile=eo.profile(context);}
   const trip=result?.trip,etaMs=finite(trip?.timeMin)&&finite(conditions.utcMs)?conditions.utcMs+trip.timeMin*60000:null;
   const remaining=finite(trip?.fuelKg)?d.fuelKg-trip.fuelKg:null;
   const value={...empty,origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,quality:'QRH_OEI_ADVISORY',reason:result?.quality==='QRH_SOURCE_ADVISORY'?'ENGINE_OUT_QRH_ADVISORY':'QRH_ENGINE_OUT_UNAVAILABLE',engineOut:result??null,complete:complete&&!!trip,
    fuelAtDestinationKg:finite(remaining)?remaining:null,destination:complete&&trip?{ident:plan.dest,distanceNm:total,etaMs,eta:finite(etaMs)?new Date(etaMs).toISOString().slice(11,16).replace(':','')+'Z':null,fuelKg:remaining}:null};
   forecastCache.set(plan,{key,value});return value;
  }
  const terminal=legs.at(-1),runwayHeight=/^RW(?:Y)?\d{2}[LRC]?$/i.test(terminal?.ident||'')?api.limits(terminal.constraint):null;
  const endFt=complete&&runwayHeight&&runwayHeight.lo===runwayHeight.hi&&Math.abs(runwayHeight.lo-(elevation??runwayHeight.lo))<=150?runwayHeight.lo:elevation??0;
  const descentWinds=[1,2,3].map(n=>{const h=alt(a['DESC_ALT'+n])?.ft,w=/^(\d{1,3})\/(\d{1,3})$/.exec(String(a['DESC_WIND'+n]||''));return finite(h)&&w&&+w[1]<=360&&+w[2]<=250?{altitudeFt:h,from:+w[1]%360,kt:+w[2]}:null;}).filter(Boolean);
  const stepWind=/^(\d{1,3})\/(\d{1,3})$/.exec(a.CRZ_STEP_WIND||'');
  const value=api.solve({stepAltitudeFt:alt(a.CRZ_STEP)?.ft??null,rtaActive:!!(a.RTA_WPT&&a.RTA_TIME),stepWind:stepWind?{from:+stepWind[1]%360,kt:+stepWind[2]}:null,descentWinds,legs,startPoint:frame,startFt:frame.altitudeFt,endFt,crz:d.crz,gw:d.gw,fuelKg:d.fuelKg,ci:d.ci,isa:d.isa,windFromDeg:d.windFromDeg,windKt:d.windKt,transitionAltitudeFt:d.transitionAltitudeFt,nowMs:conditions.utcMs,origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,engines:conditions.engines,computeTrip:frame.airborne===false,complete,reservesKg:d.res*1000,onGround:frame.airborne===false,assumedDestinationAltitude:elevation===undefined,
   speedAt:(phase,ft,course,weight,restriction)=>phaseSpeed(a,{...d,gw:weight},phase,ft,course,{speed:restriction?.speed})})??empty;
  if(stopReason)value.routeStopReason=stopReason;forecastCache.set(plan,{key,value});return value;
 }
 function rtaCommand(plan,index,frame,conditions,forecast,selected){
  const a=plan.performance,wpt=a.RTA_WPT;if(!wpt||!a.RTA_TIME||!finite(conditions.utcMs)||!selected||!forecast.ready)return null;
  const matches=forecast.waypoints.filter(x=>x.ident===wpt);if(matches.length!==1||!forecast.complete)return null;
  const x=matches[0],legs=forecast.waypoints.filter(y=>y.index<=x.index);
  // Constant-altitude cruise RTA approximation only; no climb/descent/hold solve.
  if(!frame.airborne||legs.some(y=>y.phase!=='CRUISE')||Math.abs(frame.altitudeFt-forecast.crz)>500)return null;
  const match=/^(\d{2})(\d{2})(?:(\d{2}))?([AB])?$/.exec(a.RTA_TIME);if(!match)return null;
  const day=new Date(conditions.utcMs);day.setUTCHours(+match[1],+match[2],+(match[3]||0),0);
  let t=day.getTime();if(t<conditions.utcMs-12*3600000)t+=86400000;
  const seconds=(t-conditions.utcMs)/1000,tol=num(a.RTA_TOL)??30,b=selected.bounds;
  if(seconds<=0||!b)return {wpt,targetMs:t,errorSec:(x.etaMs-t)/1000,toleranceSec:tol,status:'UNABLE RTA',targetKt:selected.targetKt};
  const travel=cas=>legs.reduce((sum,l)=>{
   const restricted=finite(l.speedRestrictionKt)?Math.min(cas,l.speedRestrictionKt):cas;
   const wind=(l.forecastWindKt??forecast.windKt)*Math.cos(delta(l.courseTrueDeg,l.forecastWindFromDeg??forecast.windFromDeg)*Math.PI/180);
   const gs=tasAtCas(restricted,frame.altitudeFt,forecast.isa)-wind;
   return gs>30?sum+l.segmentNm/gs*3600:Infinity;
  },0);
  const error=travel(selected.targetKt)-seconds;
  const within=err=>Math.abs(err)<=tol||match[4]==='A'&&err>=-tol||match[4]==='B'&&err<=tol;
  let lo=b.min,hi=b.max;
  for(let i=0;i<22;i++){const mid=(lo+hi)/2;if(travel(mid)>seconds)lo=mid;else hi=mid;}
  const target=within(error)?selected.targetKt:Math.round((lo+hi)/2);
  const predicted=travel(target),after=predicted-seconds;
  const unable=!within(travel(b.min)-seconds)&&!within(travel(b.max)-seconds)&&(seconds>travel(b.min)+tol||seconds<travel(b.max)-tol);
  const status=within(after)?'ON TIME':unable?'UNABLE RTA':after>0?'LATE':'EARLY';
  return {wpt,targetMs:t,errorSec:after,toleranceSec:tol,status,targetKt:target,distanceNm:x.distanceNm,eta:finite(predicted)?new Date(conditions.utcMs+predicted*1000).toISOString().slice(11,16).replace(':','')+'Z':null,quality:'TRAINING_ESTIMATE'};

 }

 function vertical(plan,leg,frame,mcp,index,remaining,liveFuel,conditions={}){
  if(conditions.engines===1||conditions.engines===0)return {valid:false,engage:false,reason:conditions.engines===1?'ENGINE_OUT_ADVISORY_MANUAL_VERTICAL_MODE':'ALL_ENGINES_INOPERATIVE'};
  const a=plan.performance,crz=alt(a.CRZ_ALT),m=mcp?.values?.altitude,now=frame.altitudeFt;
  const numeric=x=>/^\d+(?:\.\d+)?$/.test(String(x??'').split('/')[0])?Number(String(x).split('/')[0]):null;
  const z=numeric(a.ZFW),gw=numeric(a.GW_CG),fuel=finite(liveFuel)&&liveFuel>=0?liveFuel/1000:numeric(a.FUEL);
  const ci=numeric(a.CI),res=numeric(a.RESERVES);
  const ready=crz&&crz.ft>0&&finite(m)&&finite(now)&&fuel!==null&&fuel>=0&&(z!==null&&z>0||gw!==null&&gw>fuel)&&res!==null&&res>=0&&res<=99.9&&ci!==null&&Number.isInteger(ci)&&ci>=0&&ci<=200&&finite(frame.radioAltitudeFt)&&frame.radioAltitudeFt>=400&&frame.airborne===true;
  if(!ready)return {valid:false,engage:false,reason:frame.airborne!==true||!finite(frame.radioAltitudeFt)||frame.radioAltitudeFt<400?'VNAV_RADIO_ALTITUDE_INHIBIT':'PERF_INIT_REQUIRED'};
  const forecast=conditions.forecast??routeForecast(plan,index,frame,{...conditions,fuelKg:liveFuel}),g=forecast?.guidance;
  const d=perfInputs(a,liveFuel),track=coord(leg)?bearing(vec(frame,leg)):frame.trueHeadingDeg;
  // A future-leg forecast conflict is advisory during a valid current climb.
  const activeClimbValid=g?.phase==='CLIMB'&&forecast?.reason==='ALTITUDE_CONSTRAINT_UNREACHABLE'&&
   Array.isArray(forecast.conflicts)&&forecast.conflicts.length>0&&forecast.conflicts.every(c=>c.index>=1)&&
   finite(g.nextMaximumFt)&&g.nextMaximumFt>now&&m>now&&finite(g.profileGradientFtNm)&&g.profileGradientFtNm>0;
  if(!g||!(forecast.quality==='TRAINING_ESTIMATE'||forecast.reason==='ABOVE_DESCENT_PATH'&&g.recoverable||activeClimbValid)){
   if(leg.hold){const selected=phaseSpeed(a,d,'CRUISE',now,track,leg);if(selected)return {valid:true,engage:true,phase:'LEVEL',targetKt:selected.targetKt,targetAltitudeFt:now,vsFpm:0,mode:'VNAV PTH',thrust:'FMC SPD',guidanceSource:'HOLD_LEVEL'};}
   return {valid:false,engage:false,reason:forecast?.reason??'PROFILE_UNAVAILABLE'};
  }
  let phase=g.phase,commanded=now,reason=null;const gs=Math.max(0,frame.gsKt||0);
  const selected=phaseSpeed(a,d,phase==='LEVEL'?'CRUISE':phase,now,track,leg);
  if(!selected||!finite(g.targetKt))return {valid:false,engage:false,reason:'PERFORMANCE_SPEED_UNAVAILABLE'};
  const rta=phase==='CRUISE'&&selected.source!=='MANUAL'?rtaCommand(plan,index,frame,conditions,forecast,selected):null;
  const cap=speedCap(a,phase==='LEVEL'?'CRUISE':phase,now,leg);
  const targetKt=Math.min(rta?rta.targetKt:g.targetKt,cap);let vs=0;
  if(phase==='DESCENT'){
   if(m>=now-50){phase='LEVEL';reason='RESET_MCP_ALT';}
   else{commanded=Math.min(now,Math.max(m,g.nextMinimumFt,g.nextAltitudeFt));const err=commanded-now;
    const pathVs=clamp(g.descentGradientFtNm*gs/60-g.verticalDeviationFt*1.2,-3000,0);
    vs=Math.abs(err)<=80?clamp(err*2,-160,0):Math.max(pathVs,err*2);if(g.verticalDeviationFt>300)reason='DRAG_REQUIRED';}
  }else if(phase==='CLIMB'){
   commanded=Math.max(now,Math.min(m,g.cruiseTargetFt,g.nextMaximumFt));const err=commanded-now;
   // Training VNAV SPD pitch law: feed-forward path plus IAS feedback.
   const speedError=finite(frame.iasKt)?frame.iasKt-targetKt:0;
   vs=Math.abs(err)<=80?clamp(err*2,0,160):Math.min(clamp(g.profileGradientFtNm*gs/60+speedError*35,0,3000),err*2);
   if(err<=50){phase='LEVEL';reason='MCP_OR_CONSTRAINT_LEVEL';}
  }else{commanded=phase==='CRUISE'?g.cruiseTargetFt:g.plannedAltitudeFt;
   if((commanded-now)*(m-now)<0||Math.abs(m-now)<50)commanded=now;
   else if(commanded>now)commanded=Math.min(commanded,m);else commanded=Math.max(commanded,m);
   vs=clamp((commanded-now)*2,-800,800);}
  return {valid:finite(vs),engage:finite(vs),phase,targetKt,speedSource:rta?'RTA_TRAINING':g.source,rta,targetAltitudeFt:commanded,vsFpm:vs,
   mode:phase==='CLIMB'&&Math.abs(commanded-now)>100?'VNAV SPD':'VNAV PTH',thrust:phase==='CRUISE'||phase==='LEVEL'||Math.abs(commanded-now)<=100?'FMC SPD':phase==='CLIMB'?(conditions.n1Ready===true?'N1':'ARM'):(conditions.idle===true?'ARM':'RETARD'),
   todNm:g.topOfDescentNm??forecast.topOfDescentNm??null,pathAltitudeFt:g.descentPathFt,verticalDeviationFt:g.verticalDeviationFt,guidanceSource:g.source,reason:reason??(activeClimbValid?'FUTURE_ALTITUDE_CONSTRAINT_UNREACHABLE':null)};
 }
 // Approximate simulator racetrack; no certified holding performance model.
 function holdGeometry(fix,course,gs,altitude,bank=20){
  const hold=fix.hold,sign=hold.dir==='L'?-1:1,rad=course*Math.PI/180;
  const radius=clamp((Math.max(100,gs)*.514444)**2/(9.80665*Math.tan(clamp(bank,10,30)*Math.PI/180))/1852,.2,8);
  const L=hold.dist??Math.max(.2,gs*(hold.time??(altitude>14000?1.5:1))/60);
  const p=(x,y)=>({lat:fix.lat+(x*Math.cos(rad)-y*Math.sin(rad))/60,lon:fix.lon+(x*Math.sin(rad)+y*Math.cos(rad))/(60*Math.cos(fix.lat*Math.PI/180))});
  const pts=[p(0,0)];for(let i=1;i<=12;i++){const t=Math.PI*i/12;pts.push(p(radius*Math.sin(t),sign*radius*(1-Math.cos(t))));}
  pts.push(p(-L,2*sign*radius));for(let i=1;i<=12;i++){const t=Math.PI*i/12;pts.push(p(-L-radius*Math.sin(t),sign*radius*(1+Math.cos(t))));}
  pts.push(p(0,0));return pts;
 }
 function holdEntry(fix,course,arrival,gs,altitude,bank){
  const race=holdGeometry(fix,course,gs,altitude,bank),dir=fix.hold.dir==='L'?-1:1,d=dir*delta(course,arrival);
  // Conventional sector approximation for training; not a protected-airspace calculation.
  const kind=d>110?'TEARDROP':d< -70?'PARALLEL':'DIRECT';
  if(kind==='DIRECT')return {kind,points:race,race};
  const L=fix.hold.dist??gs*(fix.hold.time??(altitude>14000?1.5:1))/60;
  const project=(brg,nm)=>({lat:fix.lat+Math.cos(brg*Math.PI/180)*nm/60,lon:fix.lon+Math.sin(brg*Math.PI/180)*nm/(60*Math.cos(fix.lat*Math.PI/180))});
  if(kind==='TEARDROP'){const p=project(norm(course+180-dir*30),L);return {kind,points:[race[0],p,race[13],...race.slice(14)],race};}
  const end=project(norm(course+180),L),intercept=project(norm(course+180),Math.max(.3,L*.45));
  return {kind,points:[race[0],end,project(norm(course+180-dir*45),L*.65),intercept,race[0]],race};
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
 const n=points.length-1;let j=Math.max(1,Math.min(step,n)),s=segment(points[j-1],points[j],frame,frame.trueHeadingDeg);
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
 if(j===n&&(length(vec(frame,points[n]))<=.22||s&&s.along>=s.len&&Math.abs(s.xtk)<.22))return {done:true,step:j};
 let look=Math.max(.35,Math.min(1.15,gs/3600*14)),target=points[n];
 for(let k=j;k<=n;k++){
  const a=points[k-1],b=points[k],l=length(vec(a,b)),offset=k===j?along:0;
  if(look<=l-offset&&l>0){const f=(offset+look)/l;target={lat:a.lat+(b.lat-a.lat)*f,lon:a.lon+(b.lon-a.lon)*f};break;}
  look-=Math.max(0,l-offset);
 }
 return {done:false,step:j,track:bearing(vec(frame,target)),xtk:s?.xtk??null};
}
 function create(){
  let holding=null,completed=new Map();
  let plan=null,signature='',index=0,from=null,previousAltitude=null,previousCondition=null,lastElapsed=null,wasDescending=false,priorAirborne=false,history=[];
  function sequenceState(){const l=plan?.legs[index];return plan?{origin:plan.origin,dest:plan.dest,routeRevision:plan.revision,activeIndex:index,activeIdent:l?.ident??null,activePoint:coord(l)?{lat:l.lat,lon:l.lon}:null,ended:!l,blocked:l?.type==='GAP',legStart:coord(from)?{lat:from.lat,lon:from.lon}:coord(l?.from)?{lat:l.from.lat,lon:l.from.lon}:null,remainingLegs:plan.legs.slice(index).map((p,i)=>({index:index+i,ident:p.ident??null,type:p.type,lat:coord(p)?p.lat:null,lon:coord(p)?p.lon:null,altitude:p.altitude??null,holdKey:p.hold?.key??null})),flownLegs:plan.legs.slice(0,index).map(p=>({ident:p.ident??null,lat:coord(p)?p.lat:null,lon:coord(p)?p.lon:null,holdKey:p.hold?.key??null})),lastPassed:history.at(-1)??null,history:history.slice()}:null;}
  function pass(l,frame,conditions){if(!l?.ident||frame.airborne!==true)return;const ms=finite(conditions.utcMs)?conditions.utcMs:null;history.push({ident:l.ident,index,altitudeFt:finite(frame.altitudeFt)?frame.altitudeFt:null,ataMs:ms,ata:ms===null?null:new Date(ms).toISOString().slice(11,16).replace(':','')+'Z',fuelKg:finite(conditions.fuelKg)&&conditions.fuelKg>=0?conditions.fuelKg:null,lat:frame.lat,lon:frame.lon,elapsedSec:frame.elapsedSec??null});if(history.length>501)history.shift();}
  function reset(){holding=null;completed.clear();plan=null;signature='';index=0;from=null;previousAltitude=null;previousCondition=null;lastElapsed=null;wasDescending=false;priorAirborne=false;history=[];}
  function evaluate(session,source,frame,mcp,conditions={}){
   const off={fmcTrackValid:false,fmcVerticalValid:false,lnavEngage:false,vnavEngage:false,reason:'NO_EXECUTED_ROUTE'};
   if(!session?.routeActivated){reset();return off;}
   const a=session.active||{},revision=session.routeRevision||0;
   // Pending changes to the reference context cannot replace the committed plan.
   if(source?.connected!==true){reset();return {...off,reason:'NAV_SOURCE_LOST'};}
   if((source.activeContext?.origin??source.origin)===a.ORIGIN&&(source.activeContext?.destination??source.destination)===a.DEST){
    const sig=JSON.stringify([revision,a,source.activeRevision??source.active]);
    if(sig!==signature){const next=compile(session,source);if(next){const sameFlight=plan?.origin===next.origin&&plan?.dest===next.dest&&plan?.originResetRevision===next.originResetRevision;const sameGeometry=sameFlight&&JSON.stringify(plan.legs)===JSON.stringify(next.legs);if(!sameFlight){history=[];priorAirborne=false;}const old=plan?.legs?.[index],match=old?.ident?next.legs.map((l,i)=>l.ident===old.ident&&l.type===old.type?i:-1).filter(i=>i>=0):[];const newPpos=next.legs.findIndex(l=>l.hold?.ppos&&!plan?.legs?.some(x=>x.hold?.key===l.hold.key));index=newPpos>=0?newPpos:sameGeometry?Math.min(index,next.legs.length):sameFlight&&match.length===1?match[0]:0;if(!next.legs[index]?.hold||next.legs[index].hold.key!==holding?.key)holding=null;if(!sameGeometry){from=null;previousAltitude=null;previousCondition=null;wasDescending=false;}plan=next;}else{plan=null;index=0;}signature=sig;}
   }else if(!plan||plan.origin!==a.ORIGIN||plan.dest!==a.DEST||plan.revision!==revision){reset();return off;}
   if(!plan)return off;
   if(!conditions.power||!conditions.positionValid||!coord(frame)||!finite(frame.trueHeadingDeg)||!finite(frame.altitudeFt))return {...off,reason:'FMC_OR_IRS_UNAVAILABLE',sequence:sequenceState()};
   if(finite(lastElapsed)&&finite(frame.elapsedSec)&&frame.elapsedSec<lastElapsed){index=0;from=null;previousAltitude=null;previousCondition=null;wasDescending=false;holding=null;completed.clear();history=[];priorAirborne=false;}
   lastElapsed=frame.elapsedSec;
   let leg=plan.legs[index];
   if(leg?.hold&&completed.get(leg.hold.key)===JSON.stringify(leg.hold)){index++;from={lat:leg.lat,lon:leg.lon};leg=plan.legs[index];}
   if(!leg||leg.type==='GAP')return {...off,reason:leg?.reason||'END_OF_ROUTE',activeIndex:index,sequence:sequenceState()};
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
   if(!leg||leg.type==='GAP')return {...off,reason:leg?.reason||'END_OF_ROUTE',activeIndex:index,sequence:sequenceState()};
   let track=null,engage=false,remaining=null,course=null,xtk=null,bearingTo=null;
   let holdStatus=null,holdExited=null;
   const hold=leg.hold,mag=hold?(conditions.variationAt?.(leg)??conditions.variation):null;
   if(hold&&finite(mag)&&frame.airborne===true){
    const inbound=norm(hold.inbound+mag),atFix=length(vec(frame,leg))<=.22;
    const arrival=coord(leg.from)?bearing(vec(leg.from,leg)):frame.trueHeadingDeg;
    const gs=Math.max(100,frame.gsKt||frame.iasKt||180),bank=20;
    const config=JSON.stringify([hold.inbound,hold.dir,hold.time,hold.dist,hold.speed]);
    const geometry=()=>holdGeometry(leg,inbound,gs,frame.altitudeFt,bank);
    const arrivalSeg=coord(leg.from)?segment(leg.from,leg,frame,frame.trueHeadingDeg):null;
    if(!holding&&(atFix||arrivalSeg&&arrivalSeg.along>=arrivalSeg.len&&Math.abs(arrivalSeg.xtk)<.25)){
     const entry=holdEntry(leg,inbound,arrival,gs,frame.altitudeFt,bank);
     holding={key:hold.key,points:entry.points,race:entry.race,entry:entry.kind,step:1,laps:0,config,exitInhibited:false,exitPath:false};
    }
    if(holding?.key===hold.key){
     if(holding.config!==config){holding.config=config;holding.exitInhibited=true;}
     if(hold.exit&&!holding.exitInhibited&&!holding.exitPath){
      holding.exitPath=true;holding.points=[{lat:frame.lat,lon:frame.lon},{lat:leg.lat,lon:leg.lon}];holding.step=1;
     }
     let p=followHold(holding.points,holding.step,frame,gs);holding.step=p.step;
     if(p.done){
       if(hold.exit&&holding.exitPath){holdExited={key:hold.key,ident:leg.ident,expected:plan.performance[hold.key]};completed.set(hold.key,JSON.stringify(hold));holding=null;pass(leg,frame,conditions);index++;from={lat:leg.lat,lon:leg.lon};leg=plan.legs[index];if(!leg||leg.type==='GAP')return {...off,holdExited,reason:leg?.reason||'END_OF_ROUTE',activeIndex:index,sequence:sequenceState()};}
       else{holding.race=geometry();holding.points=holding.race;holding.step=1;holding.laps++;holding.exitInhibited=false;p=followHold(holding.points,holding.step,frame,gs);holding.step=p.step;}
     }
     if(holding){
      track=p.track;course=inbound;engage=true;remaining=length(vec(frame,leg));bearingTo=bearing(vec(frame,leg));xtk=p.xtk;
      holdStatus={key:hold.key,active:true,exit:hold.exit===true,exitInhibited:holding.exitInhibited,lap:holding.laps,entry:holding.entry,points:holding.race,phase:holding.exitPath?'EXIT':holding.points!==holding.race?'ENTRY':holding.step<=12?'OUTBOUND TURN':holding.step===13?'OUTBOUND':holding.step<=25?'INBOUND TURN':'INBOUND'};
     }
    }
   }
   if(holdStatus){/* the holding controller owns lateral guidance until exit */}
   else if(['ALTITUDE','DME','RADIAL'].includes(leg.type)){if(finite(conditions.variation)){track=norm(leg.headingMag+conditions.variation);course=track;engage=coord(leg.from)&&length(vec(leg.from,frame))<=3||Math.abs(delta(frame.trueHeadingDeg,track))<=90;}}
   else{
    if(!from)from=coord(leg.from)?leg.from:{lat:frame.lat,lon:frame.lon};
    let s=segment(from,leg,frame,frame.trueHeadingDeg);remaining=length(vec(frame,leg));
    const next=plan.legs[index+1],turn=next?.type==='FIX'&&coord(next)?Math.abs(delta(s?.course??0,bearing(vec(leg,next)))):0;
    const bank=25*Math.PI/180,radius=finite(frame.gsKt)?((frame.gsKt*.514444)**2/(9.80665*Math.tan(bank)))/1852:0;
    const lead=!leg.flyOver&&s&&next?.type==='FIX'&&turn>2&&turn<150?Math.min(radius*Math.tan(turn*Math.PI/360),s.len*.45,length(vec(leg,next))*.45):0;
    if(frame.airborne===true&&!leg.hold&&(remaining<=.12||s&&(s.along>=s.len&&Math.abs(s.xtk)<.35||lead>0&&s.along>=s.len-lead&&Math.abs(s.xtk)<.2))){
     pass(leg,frame,conditions);index++;previousCondition=null;from={lat:leg.lat,lon:leg.lon};leg=plan.legs[index];
     if(!leg||leg.type==='GAP')return {...off,reason:leg?.reason||'END_OF_ROUTE',activeIndex:index,sequence:sequenceState()};
     if(['ALTITUDE','DME','RADIAL'].includes(leg.type)){if(finite(conditions.variation)){track=norm(leg.headingMag+conditions.variation);course=track;engage=true;}}else{s=segment(from,leg,frame,frame.trueHeadingDeg);remaining=length(vec(frame,leg));}
    }
    if(leg.type==='FIX'&&s){track=s.track;course=s.course;xtk=s.xtk;bearingTo=bearing(vec(frame,leg));engage=s.engage;
     const desiredTurn=leg.turnDir==='Left'?-1:leg.turnDir==='Right'?1:0;
     const turnError=delta(frame.trueHeadingDeg,track);if(desiredTurn&&Math.abs(turnError)>90&&Math.sign(turnError)!==desiredTurn)track=norm(frame.trueHeadingDeg+desiredTurn*60);
    }
   }
   const forecast=routeForecast(plan,index,frame,conditions);
   const v=vertical(plan,leg,frame,mcp,index,remaining??0,conditions.fuelKg,{...conditions,wasDescending,forecast});
   const metrics=holdStats(plan,index,frame,conditions,holding),nextHold=plan.legs.slice(index).find(l=>l.hold);
   if(v.valid&&nextHold?.hold){const h=nextHold.hold,best=metrics[h.key]?.bestKt,target=h.speed??best,eta=metrics[h.key]?.eta;const close=holdStatus||leg===nextHold&&finite(remaining)&&finite(frame.gsKt)&&remaining/frame.gsKt*60<=3;if(close&&finite(target)){v.targetKt=Math.min(target,speedCap(plan.performance,v.phase==='LEVEL'?'CRUISE':v.phase,frame.altitudeFt,leg));}}
   if(holdStatus&&v.valid){const holdAltitude=finite(mcp?.values?.altitude)?mcp.values.altitude:frame.altitudeFt;v.targetAltitudeFt=holdAltitude;v.vsFpm=clamp((holdAltitude-frame.altitudeFt)*2,-1200,1200);v.mode='VNAV PTH';v.thrust='FMC SPD';}
   // Chapter 11.31.44: evidence for the selected approach entry, not an altitude guess.
   const approachIndex=plan.legs.findIndex(l=>l.kind==='APP'&&l.type==='FIX'&&coord(l));
   const approachEntry=approachIndex>=0&&index<=approachIndex&&
    !plan.legs.slice(index,approachIndex+1).some(l=>l.type==='GAP')?
    {ident:plan.legs[approachIndex].ident,distanceNm:length(vec(frame,plan.legs[approachIndex]))}:null;
   const elevation=plan.destinationPoint?.elevationFt;
   wasDescending=v.phase==='DESCENT';
   return {approachEntry,destinationElevationFt:finite(elevation)?elevation:null,fmcTrackValid:finite(track),trackDeg:track,lnavEngage:engage&&finite(track),
    fmcVerticalValid:v.valid===true,vnavEngage:v.engage===true,
    vsFpm:v.vsFpm,vnavMode:v.mode,targetKt:v.targetKt,thrust:v.thrust,targetAltitudeFt:v.targetAltitudeFt,
    sequence:sequenceState(),hold:holdStatus,holdExited,holdMetrics:metrics,activeIndex:index,activeIdent:leg.ident,distanceNm:remaining,courseTrueDeg:course,crossTrackNm:xtk,bearingTrueDeg:bearingTo,reason:v.reason||'TRAINING_ROUTE_GUIDANCE',verticalReason:v.reason??null,lateralReason:finite(track)?null:'ACTIVE_LEG_TRACK_UNAVAILABLE',vertical:v,performance:forecast,rta:v.rta??null};
  }
  return {evaluate,reset};
 }
 return Object.freeze({compile,segment,vertical,perfInputs,phaseSpeed,speedCap,routeForecast,rtaCommand,casAtMach,tasAtCas,holdGeometry,holdEntry,holdStats,holdBestSpeed,create});
});

}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
;
/* ./fcc-flight-runtime-v1.js?v=FCC-FD-SPEED-20261123&amp;fd=EADI-DIRECT-0002&amp;ils=SHI-CH4-0004&amp;afds=CH4-UNIFIED-20261216 */
try{
/* Live scenario FCC coupler, EADI F/D source, and FCOM §4.20 A/P protections.
 * Reads only already-modeled flight/airdata and existing MCP AFDS owners.
 * Never asserts LOC, G/S, LNAV, or VNAV capture without signal evidence.
 */
(function(win){
 'use strict';
 const Guidance=win.B737FccFlightGuidanceV1,Protection=win.B737FcomCh4APProtectionV1;
 if(!Guidance||!Protection){win.console.error('FCC/AFDS guidance dependency missing');return;}
 const doc=win.document,by=id=>doc.getElementById(id);
 const VERSION='B737_UNIFIED_FCC_FLIGHT_RUNTIME_0001';
 let fcc=Guidance.createState(),protect=Protection.initial(),last=null;
 const fmcTrainer=win.B737FmcTrainingGuidanceV1?.create?.();let lastFmc=null,lastFmcSignature='',lastFmcAt=-Infinity;
 let sessionCache=null,sourceCache=null,sessionAttached=false,sourceAttached=false;
 function attachFmc(){if(!sessionAttached&&win.B737UnifiedFmc?.subscribe){sessionAttached=true;win.B737UnifiedFmc.subscribe(v=>{sessionCache=v;});}if(!sourceAttached&&win.B737CduSgRouteV1?.subscribe){sourceAttached=true;win.B737CduSgRouteV1.subscribe(v=>{sourceCache=v;});}}
 let directorServo={pitch:null,roll:null,lastMs:null};
 let owner=null,sourceError=null,lastAp=null,lastProtectionMs=0;
 let lastRetardAt=0,retardFeedback='NOT_REQUESTED',liftoffAt=null,wasAirborne=false;
 // Per-seat copy of this FCC's cues for any late avionics-gateway paint.
 let liveDirector={CAPT:null,FO:null},directorAtMs=0;
 const faults={hydA:false,hydB:false,irsL:false,irsR:false,criticalSensor:false,radioAlt:false};
 const clone=x=>JSON.parse(JSON.stringify(x));
 const isActive=()=>win.B737UnifiedFlightScenarioV1?.getDiagnostics?.()?.active===true;
 const mcp=()=>win.B737McpAFDSBridgeV1?.getOutput?.()||null;
 const flight=()=>isActive()?win.B737UnifiedFlightScenarioV1?.getState?.():null;
 const finiteNumber=Number.isFinite;
 function navInput(frame,output=mcp()){
  const field=win.B737WMM2025V1?.evaluate?.({lat:frame?.lat,lon:frame?.lon,
   altitudeFt:frame?.altitudeFt});
  const variation=field?.valid===true?field.declinationDeg:null;
  const net=win.B737UnifiedAvionicsNetworkV1,snap={};
  for(const topic of ['navigation.ils1','navigation.ils2','navigation.vor1','navigation.vor2'])
   snap[topic]=net?.getSignal?.(topic)||null;
  const radio=win.B737ClassicILSApproachCH4V1?.evaluate?.({
   output,flight:frame,snapshot:snap,declinationDeg:variation})||null;
  const t=win.B737UnifiedTOGACh4V1?.getState?.();
  const togaActive=output?.togaActive===true&&(t?.phase==='TO'||t?.phase==='GA');
  const computed=net?.getSignal?.('fmc.computed');const value=computed?.quality==='VALID'?computed.value:null;
  const engineValues=win.B737ISNCockpitV1?.getPropulsionSnapshot?.()?.engines;
  const running=Object.values(engineValues||{}).filter(x=>x?.running===true),idle=running.length>0&&running.every(x=>finiteNumber(x.throttle)&&x.throttle<=.06);
  const limit=win.B737ManualN1LiveV1?.getState?.(),n1Ready=[1,2].every(n=>limit?.[n]?.automaticSource==='FMC'&&finiteNumber(limit[n].automaticPct));
  attachFmc();
  const sample=fmcTrainer&&frame&&isActive()?fmcTrainer.evaluate(win.B737UnifiedFmc?.snapshot?.()??sessionCache,win.B737CduSgRouteV1?.snapshot?.()??sourceCache,frame,output,{power:value?.operational===true&&value.failed!==true,positionValid:value?.position?.quality==='VALID',variation,variationAt:p=>{const w=win.B737WMM2025V1?.evaluate?.({lat:p.lat,lon:p.lon,altitudeFt:0});return w?.valid===true?w.declinationDeg:null;},n1Ready,idle,engines:frame.airborne===true&&Object.keys(engineValues||{}).length===2?running.length:2,failedSide:win.B737QrhOeiV1?.failedSide({engines:engineValues},frame.airborne===true)??null,utcMs:net?.getSignal?.('clock.utc')?.quality==='VALID'?net.getSignal('clock.utc').value?.epochMs:null,fuelFlowKgHr:(()=>{const a=[1,2].map(n=>net?.getSignal?.('propulsion.engine'+n));return a.every(x=>x?.quality==='VALID'&&finiteNumber(x.value?.fuelFlowKgHr))?a.reduce((sum,x)=>sum+x.value.fuelFlowKgHr,0):null;})(),fuelKg:value?.fuel?.quality==='VALID'?value.fuel.totalKg:null}):{fmcTrackValid:false,fmcVerticalValid:false,lnavEngage:false,vnavEngage:false};
  lastFmc={...sample,position:frame&&sample.fmcTrackValid?{lat:frame.lat,lon:frame.lon}:null,observedAtMs:Date.now()};
  if(sample.holdExited?.expected)win.B737UnifiedFmc?.completeHold?.(sample.holdExited);
  return {...sample,
   courseTrackValid:radio?.courseTrackValid===true,courseDeg:radio?.courseDeg??null,
   glideValid:radio?.glideValid===true,gsVsFpm:radio?.gsVsFpm??null,
   togaActive,togaFdAutoPopUp:togaActive&&t.fdAutoPopUp===true,
   togaPitchDeg:togaActive?t.fdPitchDeg:null,
   togaTrackDeg:togaActive?t.fdRollTrackDeg:null,
   togaVsFpm:togaActive?(t.singleEngine?1000:1500):null,
   radio,magneticVariationDeg:variation,magneticVariationSource:field?.source??null};
 }
 function refreshFmcGuidance(frame=flight(),force=false){
  if(!fmcTrainer)return;
  const now=performance.now();if(!force&&now-lastFmcAt<150)return;lastFmcAt=now;
  const g=navInput(frame,mcp());
  const sample={confirmed:true,source:'SIMULATED_FCC',lateral:g.fmcTrackValid===true,vertical:g.fmcVerticalValid===true,lnavEngage:g.lnavEngage===true,vnavEngage:g.vnavEngage===true,mode:g.vnavMode||null,targetKt:g.targetKt??null,thrust:g.thrust||null,reason:g.verticalReason??g.reason??null};
  const sig=JSON.stringify(sample),current=mcp()?.fmcGuidance;
  if(sig===lastFmcSignature&&current)return;lastFmcSignature=sig;
  win.B737McpAFDSBridgeV1?.observeFmcGuidance?.(sample);
 }
 function guidance(frame,output){
  if(!frame||!output)return null;
  const nav=navInput(frame,output);
  const evidence={confirmed:true,source:'SIMULATED_FCC',lateral:nav.fmcTrackValid===true,vertical:nav.fmcVerticalValid===true,lnavEngage:nav.lnavEngage===true,vnavEngage:nav.vnavEngage===true,mode:nav.vnavMode||null,targetKt:nav.targetKt??null,thrust:nav.thrust||null,reason:nav.verticalReason??nav.reason??null};
  const sig=JSON.stringify(evidence);
  if(fmcTrainer&&(sig!==lastFmcSignature||!output.fmcGuidance)){lastFmcSignature=sig;win.B737McpAFDSBridgeV1?.observeFmcGuidance?.(evidence);output=mcp()??output;}
  const res=Guidance.evaluate(fcc,output,frame,nav);
  fcc=res.state;last=res;
  return res;
 }
 function directorPublisher(){
  if(owner)return owner;
  try{
   owner=win.B737UnifiedAvionicsNetworkV1?.connectExternal?.('FCC')||null;
   if(owner)sourceError=null;
  }catch(e){sourceError=String(e?.message||e);win.console.warn('FCC publisher',e);}
  // Retry on later frames if avionics initializes after the flight scenario.
  return owner;
 }
 function paintDirector(frame){
  const out=mcp(),view=guidance(frame,out);
  if(!view)return;
  const p=directorPublisher();
  // The same command demand drives FCC director bars and the flight plant.
  // Limit bar motion independently to avoid abrupt mode-change visual jumps.
  const now=performance.now();
  const dt=directorServo.lastMs===null?.1:
   Math.min(.5,Math.max(0,(now-directorServo.lastMs)/1000));
  directorServo.lastMs=now;
  const slew=(from,to,rate)=>Math.abs(to-from)<=dt*rate?to:
   from+Math.sign(to-from)*dt*rate;
  const showPitch=['captain','firstOfficer'].some(side=>view.fdAxes?.[side]?.pitch);
  const showRoll=['captain','firstOfficer'].some(side=>view.fdAxes?.[side]?.roll);
  const toga=win.B737UnifiedTOGACh4V1?.getState?.();
  const togaGuidance=out?.togaActive===true&&(toga?.phase==='TO'||toga?.phase==='GA');
  // TO/GA guidance remains subject to independent director-axis validity.
  // No blank mode may gain an invented cross-axis command.
  const pitchGoal=togaGuidance&&!view.altAcquireConfirmed?toga.fdPitchDeg:view.pitchCommandDeg;
  const rollGoal=togaGuidance&&!out?.modes?.lateral?0:view.rollCommandDeg;
  if(showPitch&&Number.isFinite(pitchGoal))
   // FCOM ground-roll detents must appear immediately at -10/+15.
   // Once airborne speed control starts, pitch command remains rate limited.
   directorServo.pitch=toga?.phase==='TO'&&toga.speedGuidanceActive!==true?
    pitchGoal:directorServo.pitch===null?frame.pitchDeg:
    slew(directorServo.pitch,pitchGoal,2.2);
  else directorServo.pitch=null;
  if(showRoll&&Number.isFinite(rollGoal))
   directorServo.roll=directorServo.roll===null?frame.bankDeg:
    slew(directorServo.roll,rollGoal,5.2);
  else directorServo.roll=null;
  for(const [n,side] of [[1,'captain'],[2,'firstOfficer']]){
   const pitchActive=view.fdAxes?.[side]?.pitch===true;
   const rollActive=view.fdAxes?.[side]?.roll===true;
   const enabled=pitchActive||rollActive;
   const value={enabled,
    pitchDeg:pitchActive?directorServo.pitch:null,
    rollDeg:rollActive?directorServo.roll:null,
    locCaptured:out?.nav?.loc===true,gsCaptured:out?.nav?.gs===true,
    source:'SIMULATED_FCC_FCOM_CH4_TRAINING',seat:side==='captain'?'CAPT':'FO'};
   liveDirector[n===1?'CAPT':'FO']=value;
   if(p)try{
    p.publish('afds.director'+n,value,{quality:'VALID',origin:'TRAINING_SCENARIO'});
   }catch(e){sourceError=String(e?.message||e);owner=null;}
  }
  directorAtMs=now;
  const label=by('flightFccStatus');if(label)label.textContent=
   out?.modes?.autopilot+' · '+view.status+
   (view.reasons.length?' · '+view.reasons.join('; '):'')+
   ' · FD CAPT '+(view.fd.captain?'SHOW':'HIDDEN')+
   ' · FD FO '+(view.fd.firstOfficer?'SHOW':'HIDDEN');
 }
 function releaseDirector(){
  liveDirector={CAPT:null,FO:null};directorAtMs=0;
  if(owner)for(const topic of ['afds.director1','afds.director2'])
   try{owner.publish(topic,{enabled:false,source:'SCENARIO_STOPPED'},
     {quality:'UNKNOWN',origin:'TRAINING_SCENARIO',reason:'SCENARIO_STOPPED'});}catch(_){}
 }
 function follow(frame){
  const out=mcp(),res=guidance(frame,out);
  if(!res)return {actions:[],status:'NO_FCC'};
  return {actions:res.actions,altAcquireConfirmed:res.altAcquireConfirmed,
   altitudeHoldConfirmed:res.altitudeHoldConfirmed,status:res.status,
   reasons:res.reasons,fd:res.fd};
 }
 function disconnect(reason,source='SIMULATED_FCC'){
  const current=mcp();
  if(!/^(CMD|CWS)_[AB]$/.test(current?.modes?.autopilot||''))return false;
  const result=win.B737McpAFDSBridgeV1?.disconnectConfirmed?.({
   reason,source,confirmed:true});
  if(result?.lastAutopilotDisengagement?.reason===reason){
   lastAp={reason,source,timeMs:Date.now()};
   win.dispatchEvent(new CustomEvent('b737:autopilot-disengaged',{
    detail:{schema:'B737_AP_DISENGAGEMENT_V1',...lastAp}}));
   const label=by('flightFccDisconnect');if(label)label.textContent=reason;
   return true;
  }
  return false;
 }
 function protectFlight(frame){
  const now=Date.now();if(now-lastProtectionMs<200)return;
  lastProtectionMs=now;
  const a=mcp();if(!/^(CMD|CWS)_[AB]$/.test(a?.modes?.autopilot||''))return;
   // System-specific hydraulic failure is provided only by source-observed
  // hydraulic data. A simulated <500 PSI threshold is not an AFM trip value.
  // Read full ATA29 *system* pressure, including electric backup pumps.
  // ISN18's generic hydraulics.state currently exposes engine-driven pump
  // pressure only, which must NOT falsely trip an operating electric-pump-fed
  // hydraulic system when an engine is stopped.
  const hydraulicLab=win.B737HydraulicLabV1?.getOutput?.();
  const systemA=hydraulicLab?.pressurePsi?.A;
  const systemB=hydraulicLab?.pressurePsi?.B;
  const hydVerified=Number.isFinite(systemA)&&Number.isFinite(systemB);
  const raSignal=win.B737UnifiedAvionicsNetworkV1?.getSignal?.('airdata.radioAltitude1');
  const irs=win.B737IRSTrainerUnified?.getState?.();
  const left=irs?.units?.L,right=irs?.units?.R;
  const actualLeftFault=left?.phase==='FAULT'||left?.faultLight==='ON'||left?.fault===true;
  const actualRightFault=right?.phase==='FAULT'||right?.faultLight==='ON'||right?.fault===true;
  const obs={radioAltitudeFt:frame?.radioAltitudeFt??raSignal?.value?.heightFt??null,
   hydraulicAAvailable:faults.hydA?false:hydVerified?systemA>=500:null,
   hydraulicBAvailable:faults.hydB?false:hydVerified?systemB>=500:null,
   hydraulicsVerified:faults.hydA||faults.hydB||hydVerified,
   leftIrsFault:faults.irsL||actualLeftFault,
   rightIrsFault:faults.irsR||actualRightFault,
   irsVerified:faults.irsL||faults.irsR||actualLeftFault||actualRightFault,
   criticalSensorFailureVerified:faults.criticalSensor,
   criticalSensorFailed:faults.criticalSensor,
   raFailureVerified:faults.radioAlt||
    raSignal?.quality==='INVALID'&&raSignal.reason==='RADIO_ALTIMETER_FAILED',
   radioAltimeterInoperative:faults.radioAlt||
    raSignal?.quality==='INVALID'&&raSignal.reason==='RADIO_ALTIMETER_FAILED'};
  const v=Protection.evaluate(protect,a,obs,now);protect=v.state;
  if(v.disengage)disconnect(v.reason);
 }
 function confirmedHardware(reason,extra={}){
  const frame=flight(),output=mcp();
  if(!output)return false;
  const ra=win.B737UnifiedAvionicsNetworkV1?.getSignal?.('airdata.radioAltitude1');
  const input={...extra,radioAltitudeFt:frame?.radioAltitudeFt??ra?.value?.heightFt??null,
    hardware:{source:'COCKPIT_HARDWARE',reason,confirmed:true}};
  const result=Protection.evaluate(protect,output,input,Date.now());
  protect=result.state;
  return result.disengage&&disconnect(result.reason,'COCKPIT_HARDWARE');
 }
 // After FLARE capture the FCC commands the existing A/T engine servos
 // to IDLE during the last 27 ft. 0.42 is an openly TRAINING-only initial
 // lever fraction, not an AFM thrust schedule.
 function applyRetard(frame){
  const m=mcp(),ra=frame?.radioAltitudeFt;
  if(m?.dualApproach?.retard!==true||m?.dualApproach?.flareEngaged!==true||
      m?.controls?.atArm!==true||!Number.isFinite(ra))return;
  const now=performance.now();if(now-lastRetardAt<150)return;
  lastRetardAt=now;
  const value=Math.max(0,Math.min(.42,(ra/27)*.42));
  const engineOwner=win.B737ISNCockpitV1;
  for(const engine of ['engine1','engine2']){
   try{
    const result=engineOwner?.ilsRetardThrottleCommand?.({
     engine,value,controller:'B737_ILS_FCC_CH4_TRAINING'});
    retardFeedback=result?.accepted===true?'ISN_ECU_RETARD_ACTIVE':
     result?.reason||'ILS_RETARD_OWNER_NOT_READY';
   }catch(error){retardFeedback='ILS_RETARD_ERROR_'+String(error?.message||error);}
  }
 }
 // Hydraulic, IRS and electrical protections apply during any powered A/P
 // session, not only when instructor flight dynamics is actively loaded.
 win.setInterval(()=>protectFlight(flight()),400);
 // Qualified scene telemetry shares the same MCP state as physical switches.
 // LVL CHG never derives climb/descent from the button alone; aircraft altitude
 // and observed engine idle establish A/T N1 versus RETARD -> ARM.
 function publishFlightObservation(frame){
  const out=mcp(),bridge=win.B737McpAFDSBridgeV1;
  if(!bridge?.observeFlight||out?.power!==true)return;
  const to=win.B737UnifiedTOGACh4V1?.getState?.();
  const radio=navInput(frame,out).radio;
  const insideTakeoff=to?.phase==='TO';
  if(frame.airborne===true&&wasAirborne===false&&insideTakeoff)liftoffAt=frame.elapsedSec;
  if(frame.airborne===false)liftoffAt=null;
  wasAirborne=frame.airborne===true;
  const sinceLiftoff=frame.airborne&&Number.isFinite(liftoffAt)?
   Math.max(0,frame.elapsedSec-liftoffAt):null;
  const all=win.B737ISNCockpitV1?.getPropulsionSnapshot?.()?.engines;
  const observed=Object.values(all||{}).filter(e=>e?.running===true);
  const idle=observed.length>0&&observed.every(e=>Number.isFinite(e.throttle)&&e.throttle<=.06);
  // Training-only proxy: this simulator has a trim position but no
  // validated elevator/dual FCC trim feedback. Require an operational trim
  // channel, an in-range trim indication and stabilized positive climb.
  const trim=win.B737StabilizerTrim,units=trim?.get?.(),limits=trim?.limits?.('AUTOPILOT');
  const gaSingleChannelTrimReady=Number.isFinite(units)&&Array.isArray(limits)&&units>=limits[0]&&units<=limits[1]&&
   trim?.getCutouts?.().AUTOPILOT==='NORMAL'&&frame.radioAltitudeFt>=400&&frame.vsFpm>500&&
   Number.isFinite(to?.fdPitchDeg)&&Math.abs(frame.pitchDeg-to.fdPitchDeg)<=3;
  bridge.observeFlight({schema:'B737_AFDS_FLIGHT_OBSERVATION_V1',
   confirmed:true,source:'SIMULATED_FCC',altitudeFt:frame.altitudeFt,
   radioAltitudeFt:frame.radioAltitudeFt,verticalSpeedFpm:frame.vsFpm,
   iasKt:frame.iasKt,pressureAltitudeFt:frame.altitudeFt,
   headingDeg:frame.trueHeadingDeg,bankDeg:frame.bankDeg,pitchDeg:frame.pitchDeg,
   secondsSinceLiftoff:sinceLiftoff,
   flightElapsedSec:frame.elapsedSec,onGround:frame.airborne===false,
   establishedEnroute:frame.phase==='AIRBORNE'&&!insideTakeoff,
   thrustIdleConfirmed:idle,gaSingleChannelTrimReady,
   stabTrimAutopilotNormal:win.B737StabilizerTrim?.getCutouts?.().AUTOPILOT!=='CUTOUT',
   navValid:radio?.valid===true,navKind:radio?.kind??'NONE',
   dualIlsValid:radio?.dualIlsValid===true,
   navCaptureConfirmed:radio?.navCaptureConfirmed===true,
   gsCaptureConfirmed:radio?.gsCaptureConfirmed===true,
   locDeviationDots:radio?.locDeviationDots??null,
   gsDeviationDots:radio?.gsDeviationDots??null,
   gsBelowDots:radio?.gsBelowDots??null});
 }
 win.addEventListener('b737:flight-scenario-state',e=>{
  const frame=e.detail;
  if(frame?.schema!=='B737_FLIGHT_SCENARIO_STATE_V1'||!isActive())return;
  refreshFmcGuidance(frame);publishFlightObservation(frame);
  applyRetard(frame);paintDirector(frame);protectFlight(frame);
 });
 win.addEventListener('b737:mcp-afds-state',()=>{
  const frame=flight();if(frame)paintDirector(frame);
 });
 win.addEventListener('b737:flight-scenario-loaded',()=>{liftoffAt=null;wasAirborne=false;win.B737McpAFDSBridgeV1?.resetFlightEvidence?.();});
 win.addEventListener('b737:flight-scenario-stopped',()=>{
  releaseDirector();win.B737McpAFDSBridgeV1?.resetFlightEvidence?.();fcc=Guidance.createState();protect=Protection.initial();last=null;liftoffAt=null;wasAirborne=false;fmcTrainer?.reset();lastFmcSignature='';refreshFmcGuidance(null,true);
  directorServo={pitch:null,roll:null,lastMs:null};
 });
 win.addEventListener('b737:afds-hardware-disconnect',e=>{
  if(e.detail?.source==='MCP_HARDWARE'&&e.detail?.reason==='AP_DISENGAGE_BAR_DOWN')
   confirmedHardware('AP_DISENGAGE_BAR_DOWN');
 });
 win.addEventListener('b737:pilot-ap-disconnect',e=>{
  if(e.detail?.confirmed===true&&e.detail?.source==='COCKPIT_HARDWARE')
   confirmedHardware('CONTROL_WHEEL_AP_DISCONNECT');
 });
 win.addEventListener('b737:pilot-trim-command',e=>{
  if(e.detail?.confirmed===true&&e.detail?.source==='COCKPIT_HARDWARE')
   confirmedHardware('CONTROL_WHEEL_TRIM');
 });
 win.addEventListener('b737:stab-trim-autopilot-cutout',e=>{
  if(e.detail?.confirmed!==true||!['NORMAL','CUTOUT'].includes(e.detail.position))return;
  const cutout=e.detail.position==='CUTOUT';
  if(cutout)confirmedHardware('STAB_TRIM_AUTOPILOT_CUTOUT');
  win.B737McpAFDSBridgeV1?.observeFlight?.({
   schema:'B737_AFDS_FLIGHT_OBSERVATION_V1',source:'SIMULATED_FCC',
   confirmed:true,stabTrimAutopilotNormal:!cutout
  });
 });
 win.addEventListener('b737:toga-pressed',e=>{
  if(e.detail?.confirmed===true&&e.detail?.source==='COCKPIT_HARDWARE')
   confirmedHardware('TOGA_BELOW_2000_RA',{touchdown:e.detail?.touchdown===true});
 });
 win.B737UnifiedFccFlightV1=Object.freeze({
  VERSION,follow,refreshFmcGuidance:()=>refreshFmcGuidance(flight(),true),getFmcGuidance:()=>lastFmc?clone(lastFmc):null,
  getDirector:seat=>{
   const key=String(seat).toUpperCase()==='FO'?'FO':'CAPT';
   if(!isActive()||!directorAtMs||performance.now()-directorAtMs>1500)return null;
   return liveDirector[key]?{...liveDirector[key]}:null;
  },
  getILS:()=>navInput(flight(),mcp()).radio,
  getRetardFeedback:()=>retardFeedback,
  getState:()=>({fcc:clone(fcc),protection:clone(protect),last:clone(last),
   lastDisengagement:lastAp?{...lastAp}:null,sourceError,faults:{...faults}}),
  disconnectConfirmed:confirmedHardware,protectionSample:sample=>{
   const result=Protection.evaluate(protect,mcp(),sample,Date.now());
   protect=result.state;
   return result.disengage?disconnect(result.reason):false;
  }});
})(window);


}catch(error){queueMicrotask(()=>{throw error});}
;await 0;
})();
