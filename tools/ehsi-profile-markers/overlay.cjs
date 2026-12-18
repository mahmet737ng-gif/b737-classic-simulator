'use strict';
// EHSI profile points use the same qualified central forecast as both CDUs.
// No local vertical solver, CDU iframe publishing dependency, or actuator authority.
function profilePoints(record,session,expectedPlanKey){
 const fmc=record?.value,route=fmc?.route,p=fmc?.trainingPerformance;
 if(record?.quality!=='VALID'||fmc?.operational!==true||fmc.failed===true||
  session?.routeActivated!==true||!expectedPlanKey||route?.active!==true||
  route.planKey!==expectedPlanKey||route.routeRevision!==(session.routeRevision??0)||
  route.origin!==session.active?.ORIGIN||route.dest!==session.active?.DEST||
  p?.quality!=='TRAINING_ESTIMATE'||p.ready!==true||p.routeRevision!==route.routeRevision||
  p.origin!==route.origin||p.dest!==route.dest)return [];
 const available=[['T/C',p.topOfClimb]];
 if(p.complete===true&&!p.assumptions?.includes('DEST_ALT_ASSUMED'))available.push(['T/D',p.topOfDescent]);
 return available.flatMap(([label,point])=>point?.label===label&&
  Number.isFinite(point.distanceNm)&&point.distanceNm>.01&&Number.isFinite(point.altitudeFt)&&
  Number.isFinite(point.lat)&&Math.abs(point.lat)<=90&&Number.isFinite(point.lon)&&Math.abs(point.lon)<=180?
   [{label,lat:point.lat,lon:point.lon}]:[]);
}
function drawProfilePoints(doc,screen,points,project,anchor,offsets){
 const svg=screen.svg;
 svg.querySelector('[data-fmc-profile-points]')?.remove();
 screen.host.dataset.profilePointsRendered='0';
 if(!points.length||typeof project!=='function'||!anchor)return;
 const ns='http://www.w3.org/2000/svg',g=doc.createElementNS(ns,'g');
 g.setAttribute('data-fmc-profile-points','true');
 const rangeId=(svg.id||'ehsi')+'-route-range',plotId=(svg.id||'ehsi')+'-plot';
 const clipId=svg.querySelector('[id="'+rangeId+'"]')?rangeId:plotId;
 g.setAttribute('clip-path','url("'+doc.URL.split('#')[0]+'#'+clipId+'")');
 let n=0;
 for(const p of points){
  const o=offsets(anchor,p),xy=o&&project(o.x,o.y);
  if(!Array.isArray(xy)||xy.length!==2||!xy.every(Number.isFinite))continue;
  const [x,y]=xy;
  // Same plot aperture as the existing route; symbols outside the current
  // range are still clipped by the seat's projected route clip.
  if(x<1||x>511||y<49||y>511)continue;
  const circle=doc.createElementNS(ns,'circle'),label=doc.createElementNS(ns,'text');
  const left=x>480;
  for(const [k,v] of Object.entries({cx:x,cy:y,r:4.5,fill:'none',stroke:'#00ef00','stroke-width':1.5,'data-fmc-profile-point':p.label}))circle.setAttribute(k,String(v));
  for(const [k,v] of Object.entries({x:x+(left?-7:7),y:y<63?y+14:y-5,fill:'#00ef00','font-size':11,'font-family':'monospace','text-anchor':left?'end':'start'}))label.setAttribute(k,String(v));
  label.textContent=p.label;g.append(circle,label);n++;
 }
 if(n)svg.appendChild(g);
 screen.host.dataset.profilePointsRendered=String(n);
}
const cockpit='panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js';
function install(bytes){
 let c=String(bytes.get(cockpit)||'');
 const hook=' function mount(win){',startMarker="    screen.svg.querySelector('[data-fmc-profile-points]')",endMarker='    if(!holdSubscription&&';
 const start=c.indexOf(startMarker),end=c.indexOf(endMarker,start);
 if(c.split(hook).length!==2||c.split(startMarker).length!==2||start<0||end<=start||
  !c.slice(start,end).includes("win.B737TrajectoryPredictorV1?.getPreview(session)"))throw Error('EHSI profile point owner mismatch');
 const projection=`    const markerAllowed=['MAP','CTR_MAP','PLAN'].includes(mode)&&src.displayPowered===true&&src.video===true&&!preview&&!failure.active;
    const markers=markerAllowed?profilePoints(snapshot?.['fmc.computed'],session,win.B737AvionicsFmcComputerV1?.planKey?.(session)):[];
    drawProfilePoints(doc,screen,markers,project,anchor,sources.offsets);
`;
 c=(c.slice(0,start)+projection+c.slice(end)).replace(hook,' '+profilePoints.toString()+'\n '+drawProfilePoints.toString()+'\n'+hook);
 new Function(c);bytes.set(cockpit,Buffer.from(c));
}
module.exports={install,profilePoints,drawProfilePoints};
