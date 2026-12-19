'use strict';
// A display-only projection of the executed route. LEGS and AFDS still use the
// existing active index and remaining-leg list, not this full map history.
function makeSequencedDisplayRoute(q,forecast,own,planCenter,mode,offset,source=null){
 const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon);
 const same=(a,b)=>valid(a)&&valid(b)&&Math.abs(a.lat-b.lat)<1e-6&&Math.abs(a.lon-b.lon)<1e-6;
 if(!q||!Array.isArray(q.remainingLegs))return null;
 const points=[],rows=q.remainingLegs,look=forecast?.waypoints??[];
 const legSpeed=n=>Number.isFinite(n)&&n>=100&&n<=350;
 const live=new Map((q.liveAltitudePoints??[]).map(p=>[p.index,p]));
 const predictions=new Map(look.map(p=>[p.index,p]));
 // Route geometry can outlive a downstream-only EXEC when the FMC verified
 // the exact flown prefix. Do not copy ATA or any performance/RTA evidence.
 const pathHistory=Array.isArray(q.routePathHistory)?q.routePathHistory:
  (q.history||[]).filter(p=>p.routeRevision===q.routeRevision);
 const observed=new Map(pathHistory.map(p=>[p.index,p]));
 const isConditional=l=>['ALTITUDE','DME','RADIAL'].includes(l?.type);
 const keyOf=l=>l.kind+'|'+l.ident;
 const estimates=new Map();
 const sharedTurns=new Map((q.directedTurns||[]).filter(t=>t?.points?.length>2&&
  t.points.every(valid)&&Number.isFinite(t.radiusNm)).map(t=>[t.index,t]));
 // Altitude/intercept legs do not carry a fixed coordinate. Even after
 // sequencing, retain their source-qualified chart preview when PERF lacks
 // a forecast. Never grant that preview to the actual guidance engine.
 const missing=[...(q.flownLegs||[]),...rows].filter(l=>{
  if(!isConditional(l)||valid(l)||!l.kind||!l.ident)return false;
  const event=observed.get(l.index),pred=predictions.get(l.index);
  return !(l.index<q.activeIndex?event?.ident===l.ident&&event?.type===l.type&&valid(event):pred?.ident===l.ident&&valid(pred));
 });
 const ctx=source?.activeContext;
 if(missing.length&&source?.connected===true&&source.sourceOnly===true&&source.fmcExecutable===false&&
    ctx?.origin===q.origin&&ctx?.destination===q.dest){
  const wanted=new Set(missing.map(keyOf)),ambiguous=new Set();
  for(const geometry of Object.values(source.active?.geometries||{})){
   if(!missing.some(l=>l.kind===geometry.kind)||
      geometry.program?.version!=='IRAN-ROUTE-PREVIEW-V2')continue;
   const model=globalThis.B737IranRoutePreviewV2?.trajectory(geometry.program);
   for(const p of model?.fixes||[]){
    const key=geometry.kind+'|'+p.ident;
    if(p.estimated!==true||!valid(p)||!wanted.has(key)||ambiguous.has(key))continue;
    if(estimates.has(key)&&!same(estimates.get(key),p)){
     estimates.delete(key);ambiguous.add(key);continue;
    }
    estimates.set(key,p);
   }
  }
  // An identifier may recur within a route. Do not assign one synthetic
  // position to multiple different legs just because their label matches.
  const counted=new Set();
  for(const l of [...(q.flownLegs||[]),...rows].filter(isConditional)){
   const key=keyOf(l);if(counted.has(key))estimates.delete(key);else counted.add(key);
  }
 }
 const estimate=l=>isConditional(l)?estimates.get(keyOf(l)):undefined;

 let gap=true,activeIndex=-1,firstUpcoming=-1;
 const marker=(p,disconnected)=>{
  points.push({lat:p.lat,lon:p.lon,name:'',hidden:true,leg:disconnected?'DISCONTINUITY':'ACTIVE'});
  gap=false;
 };
 const append=(l,p,eta)=>{
  if(l.type==='GAP'||!valid(p)){gap=true;return -1;}
  points.push({lat:p.lat,lon:p.lon,name:l.ident??'',leg:gap?'DISCONTINUITY':'ACTIVE',
   estimated:p.estimated===true,turnDir:l.turnDir,sharedTurn:!gap?sharedTurns.get(l.index):null,
   index:l.index,turnSpeedKt:l.type==='FIX'&&!l.directTo&&legSpeed(l.turnSpeedKt)&&!l.turnFlyOver&&!l.holdKey?l.turnSpeedKt:null,
   altitude:l.altitude?.ft?String(l.altitude.ft)+(l.altitude.restriction??''):null,eta:eta??null});
  gap=false;return points.length-1;
 };
 if(valid(q.routeStart))marker(q.routeStart,false);
 for(const l of (q.flownLegs||[])){
  const event=observed.get(l.index);
  // A completed conditional prefers its observed termination; never
  // substitute a future forecast for a position already measured.
  const endpoint=valid(l)?l:event?.ident===l.ident&&event?.type===l.type&&valid(event)?event:estimate(l);
  append(l,endpoint,null);
 }
 if(!q.ended){
  const start=valid(q.legStart)?q.legStart:points.length?null:own;
  if(valid(start)&&rows[0]?.type!=='GAP'){
   if(!points.length||gap)marker(start,points.length>0);
  }
  for(const [i,l] of rows.entries()){
   const measured=l.type==='ALTITUDE'?live.get(l.index):null;
   const candidate=measured?.ident===l.ident&&valid(measured)?measured:predictions.get(l.index);
   const prediction=candidate?.ident===l.ident?candidate:null;
   const position=append(l,valid(l)?l:valid(prediction)?prediction:estimate(l),prediction?.eta);
   if(position<0)continue;
   if(firstUpcoming<0)firstUpcoming=position;
   if(i===0)activeIndex=position;
  }
 }
 // Respect manual STEP even when its fix has already been passed.
 const requested=valid(planCenter)&&points.some(p=>!p.hidden&&p.name===planCenter.ident&&
  Math.abs(p.lat-planCenter.lat)<.001&&Math.abs(p.lon-planCenter.lon)<.001)?planCenter:null;
 const selected=requested??points[firstUpcoming]??points.findLast(p=>!p.hidden)??own;
 const anchor=mode==='PLAN'?selected:own;
 // An active simulated turn uses the exact tangent taken from guidance.
 // Farther-away previews may use an entered LEGS speed; authored holds,
 // fly-over legs and unknown future speeds do not become synthetic fly-bys.
 // Cache the geographic turn geometry independently of either EHSI's position.
 let displayPaths=null;
 const engine=globalThis.B737RouteEngine;
 if(valid(anchor)&&typeof engine?.build==='function'&&points.slice(1).some(p=>p.sharedTurn||legSpeed(p.turnSpeedKt)||['Left','Right'].includes(p.turnDir))){
  const input=[];
  const flybyCorners=new Set([...sharedTurns.values()].filter(t=>t.flyBy).map(t=>t.index-1));
  for(const [i,p] of points.entries()){
   if(i>0&&p.leg==='DISCONTINUITY')input.push({Type:'Discontinuity'});
   input.push({Type:'Normal',Name:p.name||'(ROUTE START)',Latitude:p.lat,Longitude:p.lon,
    Speed:flybyCorners.has(p.index)?'':p.turnSpeedKt??'',Sp_Turn:p.sharedTurn?'Auto':p.turnDir,
    Flytype:!p.sharedTurn&&!flybyCorners.has(p.index)&&legSpeed(p.turnSpeedKt)?'Fly-by':'Fly-over'});
  }
  const key=JSON.stringify(input),cached=makeSequencedDisplayRoute.turnCache;
  const segments=cached?.key===key&&cached.engine===engine?cached.segments:engine.build({legs:input}).segments;
  makeSequencedDisplayRoute.turnCache={key,engine,segments};
  // Replace only the matching straight chord with the exact arc held by LNAV.
  // Match by coordinates and ident to avoid borrowing a leg's curve for a
  // repeated waypoint name. The direct continuation starts at the same tangent.
  if(sharedTurns.size||segments.some(s=>s.type==='FLY_BY'||s.type==='TURN'))displayPaths=segments.flatMap(s=>{
   const tail=s.points.at(-1),start=s.points[0];
   const p=s.type==='DIRECT'?points.find((p,i)=>p.sharedTurn&&p.name===s.ident&&same(p,tail)&&same(points[i-1],start)):null;
   const inbound=s.type==='DIRECT'&&points.find((p,i)=>flybyCorners.has(p.index)&&
    p.name===s.ident&&same(p,tail)&&same(points[i-1],start)&&points[i+1]?.sharedTurn?.flyBy);
   const inboundTurn=inbound&&sharedTurns.get(inbound.index+1);
   if(p)return [
    {turnRadiusNm:p.sharedTurn.radiusNm,points:p.sharedTurn.points.map(x=>offset(anchor,x))},
    {turnRadiusNm:null,points:[p.sharedTurn.exit,inboundTurn?.entry??tail].map(x=>offset(anchor,x))}
   ];
   return [{turnRadiusNm:['FLY_BY','TURN'].includes(s.type)?s.radiusNm:null,
    points:(inboundTurn?[...s.points.slice(0,-1),inboundTurn.entry]:s.points).map(p=>offset(anchor,p))}];
  });
 }
 // Preserve the established source preview before sequencing when there is
 // no executed LEGS turn to project.
 if(!q.ended&&q.activeIndex===0&&!displayPaths&&!live.size&&!valid(q.directToSerial!==null&&q.directToSerial!==undefined?q.routeStart:null))return null;
 const projected=valid(anchor)?points.map(p=>({...p,...offset(anchor,p)})):[];
 return {source:'FMC_SEQUENCE',points:projected,displayPaths,activeIndex:projected.length?activeIndex:-1,
  centerIndex:0,centerAnchor:mode==='PLAN'?{x:0,y:0}:undefined,aircraftPosition:own,
  verified:false,activeSource:'FMC_SEQUENCE',anchor};
}
module.exports=makeSequencedDisplayRoute;
