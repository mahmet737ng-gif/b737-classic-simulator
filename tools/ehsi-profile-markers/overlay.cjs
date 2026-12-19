'use strict';
// EHSI profile points use the same qualified central forecast as both CDUs.
// No local vertical solver, CDU iframe publishing dependency, or actuator authority.
function profileEvidence(record,session,expectedPlanKey){
 const unavailable=reason=>({reason,points:[]});
 const fmc=record?.value,route=fmc?.route,p=fmc?.trainingPerformance;
 if(record?.quality!=='VALID'||fmc?.operational!==true||fmc.failed===true)return unavailable('FMC_UNAVAILABLE');
 if(session?.routeActivated!==true||!expectedPlanKey||route?.active!==true||
  route.planKey!==expectedPlanKey||route.routeRevision!==(session.routeRevision??0)||
  route.origin!==(session.active?.ORIGIN??'')||route.dest!==session.active?.DEST)return unavailable('EXECUTED_ROUTE_UNAVAILABLE');
 if(p?.quality!=='TRAINING_ESTIMATE'||p.ready!==true||p.routeRevision!==route.routeRevision||
  (p.origin??'')!==route.origin||p.dest!==route.dest)return unavailable(p?.reason??'PROFILE_UNAVAILABLE');
 const observed=fmc.flightPhase;
 const phase=observed?.onGround===true?observed.phase:(p.guidance?.phase??observed?.verticalPhase??observed?.phase);
 if(['APPROACH','GO_AROUND','LANDING_ROLL','FLIGHT_COMPLETE'].includes(observed?.phase)||
    ['DESCENT','APPROACH','GO_AROUND','FLIGHT_COMPLETE'].includes(phase))return unavailable('PROFILE_POINTS_PASSED');
 const available=phase==='CRUISE'?[]:[['T/C',p.topOfClimb]];
 if(p.complete===true&&!p.assumptions?.includes('DEST_ALT_ASSUMED'))available.push(['T/D',p.topOfDescent]);
 const points=available.flatMap(([label,point])=>point?.label===label&&
  Number.isFinite(point.distanceNm)&&point.distanceNm>.01&&Number.isFinite(point.altitudeFt)&&
  Number.isFinite(point.lat)&&Math.abs(point.lat)<=90&&Number.isFinite(point.lon)&&Math.abs(point.lon)<=180?
   [{label,lat:point.lat,lon:point.lon,distanceNm:point.distanceNm}]:[]);
 return points.length?{reason:'PROFILE_AVAILABLE',points}:unavailable(p.complete===true?'NO_FORWARD_PROFILE_POINTS':p.routeStopReason??'INCOMPLETE_ROUTE');
}
function profilePoints(record,session,expectedPlanKey){return profileEvidence(record,session,expectedPlanKey).points;}
function projectProfilePoints(points,project,anchor,offsets,view={}){
 if(typeof project!=='function'||!Number.isFinite(anchor?.lat)||!Number.isFinite(anchor?.lon))return [];
 const l=view?.layout;
 return points.flatMap(p=>{
  const o=offsets(anchor,p),xy=o&&project(o.x,o.y);
  if(!Array.isArray(xy)||xy.length!==2||!xy.every(Number.isFinite))return [];
  const [x,y]=xy;
  // Match the native route aperture (PLAN has no track-up sector clip).
  if(x<1||x>511||y<49||y>511)return [];
  if(view.clipped&&view.mode!=='PLAN'&&l?.roseCenter&&l.radius>0){
   const [cx,cy]=l.roseCenter,full=l.degrees===360,r=l.radius,rx=l.radiusX??r;
   const east=(x-cx)/(full?rx-3:rx),north=(cy-y)/(full?r-3:r);
   if(Math.hypot(east,north)>(full?1:.99)||
    !full&&Math.abs(Math.atan2(east,north)*180/Math.PI)>l.degrees/2)return [];
  }
  return [{...p,x,y}];
 });
}
function drawProfilePoints(doc,screen,evidence,project,anchor,offsets,view={}){
 const svg=screen.svg,points=evidence.points;
 const visible=projectProfilePoints(points,project,anchor,offsets,view);
 const set=(key,v)=>{if(screen.host.dataset[key]!==v)screen.host.dataset[key]=v;};
 set('profilePointsPredicted',String(points.length));
 set('profilePointsRendered',String(visible.length));
 set('profilePointsStatus',visible.length?'VISIBLE':points.length?
  typeof project!=='function'||!anchor?'MAP_REFERENCE_UNAVAILABLE':'OUTSIDE_MAP_VIEW':evidence.reason);
 const prev=screen.profileLayer,signature=JSON.stringify([view.mode,view.clipped,...visible.map(p=>[p.label,p.x.toFixed(2),p.y.toFixed(2)])]);
 // The stock renderer replaces the complete SVG on its own model changes.
 // Skip identical marker writes only while the previous layer is still present.
 if(prev?.signature===signature&&(!visible.length||prev.element?.parentNode===svg))return;
 prev?.element?.remove();
 if(!visible.length){screen.profileLayer={signature,element:null};return;}
 const ns='http://www.w3.org/2000/svg',g=doc.createElementNS(ns,'g');
 g.setAttribute('data-fmc-profile-points','true');g.setAttribute('aria-label','FMC altitude profile');
 const rangeId=(svg.id||'ehsi')+'-route-range',plotId=(svg.id||'ehsi')+'-plot';
 const clipId=svg.querySelector('[id="'+rangeId+'"]')?rangeId:plotId;
 g.setAttribute('clip-path','url("'+doc.URL.split('#')[0]+'#'+clipId+'")');
 for(const p of visible){
  const {x,y}=p,circle=doc.createElementNS(ns,'circle'),label=doc.createElementNS(ns,'text');
  const left=x>470,above=y>481;
  for(const [k,v] of Object.entries({cx:x,cy:y,r:6.5,fill:'none',stroke:'#26ed36','stroke-width':2,'data-fmc-profile-point':p.label}))circle.setAttribute(k,String(v));
  // Match the FCOM hollow green symbol and identifier below/right while
  // retaining usable text size on the physically small CAPT and FO EHSIs.
  for(const [k,v] of Object.entries({x:x+(left?-10:10),y:y+(above?-10:18),fill:'#26ed36','font-size':20,'font-family':'monospace','text-anchor':left?'end':'start'}))label.setAttribute(k,String(v));
  label.textContent=p.label;g.append(circle,label);
 }
 svg.appendChild(g);screen.profileLayer={signature,element:g};
}
const cockpit='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
function install(bytes){
 let c=String(bytes.get(cockpit)||'');
 const hook=' function mount(win){',startMarker="    screen.svg.querySelector('[data-fmc-profile-points]')",endMarker='    if(!holdSubscription&&';
 const start=c.indexOf(startMarker),end=c.indexOf(endMarker,start);
 if(c.split(hook).length!==2||c.split(startMarker).length!==2||start<0||end<=start||
  !c.slice(start,end).includes("win.B737TrajectoryPredictorV1?.getPreview(session)"))throw Error('EHSI profile point owner mismatch');
 const projection=`    const markerAllowed=['MAP','CTR_MAP','PLAN'].includes(mode)&&src.displayPowered===true&&src.video===true&&!preview&&!failure.active;
    const profile=markerAllowed?profileEvidence(snapshot?.['fmc.computed'],session,win.B737AvionicsFmcComputerV1?.planKey?.(session)):{reason:'DISPLAY_MODE_OR_POWER',points:[]};
    drawProfilePoints(doc,screen,profile,project,anchor,sources.offsets,
     {mode,clipped:model.routeClipToScale===true,layout:profile.points.length&&project?renderer.computeDisplay(model).layout:null});
`;
 c=(c.slice(0,start)+projection+c.slice(end)).replace(hook,' '+profileEvidence.toString()+'\n '+projectProfilePoints.toString()+'\n '+drawProfilePoints.toString()+'\n'+hook);
 const expiry='    .map(topic=>snapshot[topic].receivedAtMs+catalog?.[topic]?.ttl)';
 const status='     routeReference:screens[seat].svg.querySelector';
 if(c.split(expiry).length!==2||c.split(status).length!==2)throw Error('EHSI profile diagnostics seam changed');
 c=c.replace(expiry,"    .concat(snapshot?.['fmc.computed']?.quality==='VALID'?['fmc.computed']:[])\n"+expiry)
  .replace(status,`     profilePoints:{status:screens[seat].host.dataset.profilePointsStatus??null,
      predicted:Number(screens[seat].host.dataset.profilePointsPredicted??0),
      rendered:Number(screens[seat].host.dataset.profilePointsRendered??0)},
`+status);
 new Function(c);bytes.set(cockpit,Buffer.from(c));
}
module.exports={install,profilePoints,profileEvidence,projectProfilePoints,drawProfilePoints};
