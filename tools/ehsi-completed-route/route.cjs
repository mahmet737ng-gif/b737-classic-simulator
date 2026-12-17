'use strict';
// A display-only projection of the executed route. LEGS and AFDS still use the
// existing active index and remaining-leg list, not this full map history.
function makeSequencedDisplayRoute(q,forecast,own,planCenter,mode,offset){
 const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon);
 const same=(a,b)=>valid(a)&&valid(b)&&Math.abs(a.lat-b.lat)<1e-6&&Math.abs(a.lon-b.lon)<1e-6;
 if(!q||!Array.isArray(q.remainingLegs)||!q.ended&&q.activeIndex===0)return null;
 const points=[],rows=q.remainingLegs,look=forecast?.waypoints??[];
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
 const projected=valid(anchor)?points.map(p=>({...p,...offset(anchor,p)})):[];
 return {source:'FMC_SEQUENCE',points:projected,activeIndex:projected.length?activeIndex:-1,
  centerIndex:0,centerAnchor:mode==='PLAN'?{x:0,y:0}:undefined,aircraftPosition:own,
  verified:false,activeSource:'FMC_SEQUENCE',anchor};
}
module.exports=makeSequencedDisplayRoute;
