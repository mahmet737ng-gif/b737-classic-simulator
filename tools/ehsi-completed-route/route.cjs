'use strict';
// A display-only projection of the executed route. LEGS and AFDS still use the
// existing active index and remaining-leg list, not this full map history.
function makeSequencedDisplayRoute(q,forecast,own,planCenter,mode,offset){
 const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon);
 const same=(a,b)=>valid(a)&&valid(b)&&Math.abs(a.lat-b.lat)<1e-6&&Math.abs(a.lon-b.lon)<1e-6;
 if(!q||!Array.isArray(q.remainingLegs))return null;
 const points=[],rows=q.remainingLegs,look=forecast?.waypoints??[];
 const legSpeed=n=>Number.isFinite(n)&&n>=100&&n<=350;
 const predictions=new Map(look.map(p=>[p.index,p]));
 const observed=new Map((q.history||[]).filter(p=>p.routeRevision===q.routeRevision).map(p=>[p.index,p]));
 let gap=true,activeIndex=-1,firstUpcoming=-1;
 const marker=(p,disconnected)=>{
  points.push({lat:p.lat,lon:p.lon,name:'',hidden:true,leg:disconnected?'DISCONTINUITY':'ACTIVE'});
  gap=false;
 };
 const append=(l,p,eta)=>{
  if(l.type==='GAP'||!valid(p)){gap=true;return -1;}
  points.push({lat:p.lat,lon:p.lon,name:l.ident??'',leg:gap?'DISCONTINUITY':'ACTIVE',
   turnSpeedKt:l.type==='FIX'&&legSpeed(l.turnSpeedKt)&&!l.turnFlyOver&&!l.holdKey?l.turnSpeedKt:null,
   altitude:l.altitude?.ft?String(l.altitude.ft)+(l.altitude.restriction??''):null,eta:eta??null});
  gap=false;return points.length-1;
 };
 if(valid(q.routeStart))marker(q.routeStart,false);
 for(const l of (q.flownLegs||[])){
  const event=observed.get(l.index);
  // A conditional endpoint may be shown only when the simulator observed
  // this very leg terminate on this revision. Do not join across a gap.
  const endpoint=valid(l)?l:l.type!=='GAP'&&event?.ident===l.ident&&event?.type===l.type?event:null;
  append(l,endpoint,null);
 }
 if(!q.ended){
  const start=valid(q.legStart)?q.legStart:points.length?null:own;
  if(valid(start)&&rows[0]?.type!=='GAP'){
   if(gap||!same(points.at(-1),start))marker(start,points.length>0);
  }
  for(const [i,l] of rows.entries()){
   const candidate=predictions.get(l.index);
   const prediction=candidate?.ident===l.ident?candidate:null;
   const position=append(l,valid(l)?l:prediction,prediction?.eta);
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
 // Render a fly-by only for a waypoint with a speed recorded in the
 // executed LEGS plan. Missing data, holds and fly-over fixes stay angular.
 // Cache the geographic turn geometry independently of either EHSI's position.
 let displayPaths=null;
 const engine=globalThis.B737RouteEngine;
 if(valid(anchor)&&typeof engine?.build==='function'&&points.slice(1,-1).some(p=>legSpeed(p.turnSpeedKt))){
  const input=[];
  for(const [i,p] of points.entries()){
   if(i>0&&p.leg==='DISCONTINUITY')input.push({Type:'Discontinuity'});
   input.push({Type:'Normal',Name:p.name||'(ROUTE START)',Latitude:p.lat,Longitude:p.lon,
    Speed:p.turnSpeedKt??'',Flytype:legSpeed(p.turnSpeedKt)?'Fly-by':'Fly-over'});
  }
  const key=JSON.stringify(input),cached=makeSequencedDisplayRoute.turnCache;
  const segments=cached?.key===key&&cached.engine===engine?cached.segments:engine.build({legs:input}).segments;
  makeSequencedDisplayRoute.turnCache={key,engine,segments};
  if(segments.some(s=>s.type==='FLY_BY'))displayPaths=segments.map(s=>({
   turnRadiusNm:s.type==='FLY_BY'?s.radiusNm:null,points:s.points.map(p=>offset(anchor,p))
  }));
 }
 // Preserve the established source preview before sequencing when there is
 // no executed LEGS turn to project.
 if(!q.ended&&q.activeIndex===0&&!displayPaths)return null;
 const projected=valid(anchor)?points.map(p=>({...p,...offset(anchor,p)})):[];
 return {source:'FMC_SEQUENCE',points:projected,displayPaths,activeIndex:projected.length?activeIndex:-1,
  centerIndex:0,centerAnchor:mode==='PLAN'?{x:0,y:0}:undefined,aircraftPosition:own,
  verified:false,activeSource:'FMC_SEQUENCE',anchor};
}
module.exports=makeSequencedDisplayRoute;
