/* Standalone supplies training data; original Unified modules own the display and panel. */
(function(w){
 'use strict';
 const d=w.document,host=d.getElementById('efis-control-panel');
 if(!host||w.parent!==w||!d.getElementById('standalone-unified-ehsi'))return;
 const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
 const rad=Math.PI/180,norm=x=>(x%360+360)%360;
 function offsets(a,b){
  if(!valid(a)||!valid(b))return {x:0,y:0};
  const u=a.lat*rad,v=b.lat*rad,L=(b.lon-a.lon)*rad;
  const h=Math.min(1,Math.max(0,Math.sin((v-u)/2)**2+Math.cos(u)*Math.cos(v)*Math.sin(L/2)**2));
  const dist=6880.13*Math.asin(Math.sqrt(h));
  const track=Math.atan2(Math.sin(L)*Math.cos(v),Math.cos(u)*Math.sin(v)-Math.sin(u)*Math.cos(v)*Math.cos(L));
  return {x:dist*Math.sin(track),y:dist*Math.cos(track),dist,course:norm(track/rad)};
 }
 let packet=null;
 const empty=()=>({points:[],activeIndex:-1,centerIndex:0});
 function project(){
  const q=packet?.position,course=Number.isFinite(q?.track)?q.track:null,position=valid(q?.point)?q.point:null;
  const bridge=w.B737CduSgBridgeV1,variation=position?bridge?.magneticVariation?.(position):null;
  const mag=Number.isFinite(variation)?variation:null;
  const headingTrue=Number.isFinite(q?.heading)?q.heading:course;
  const heading=headingTrue===null?null:mag===null?headingTrue:norm(headingTrue-mag);
  const track=course===null?null:mag===null?course:norm(course-mag);
  const known=!!position;
  return {heading,track,trueTrack:course,trueRef:mag===null,magneticVariationDeg:mag,
   mapPosition:position,selectedHeading:null,course:null,sg:1,irs:1,displayPowered:true,video:true,
   groundSpeed:known&&Number.isFinite(q.gs)?q.gs:null,bank:known&&Number.isFinite(q.bank)?q.bank:null,windDirection:null,windSpeed:null,bearings:[],adc:null,
   trackSource:known?'STANDALONE_TRAINING_FLIGHT':'UNAVAILABLE',fmc:{operational:true,position:{quality:known?'VALID':'UNAVAILABLE'},route:{displayRoute:{points:points()}}}};
 }
 function points(){
  if(!packet?.rows?.length)return [];
  const out=[];
  packet.rows.forEach((v,i)=>{
   if(!valid(v.from)||!valid(v.target))return;
   const last=out.at(-1),start=v.from;
   if(!last||last.lat!==start.lat||last.lon!==start.lon){
    out.push({...start,name:start.ident||'',hidden:!start.ident,leg:'DISCONTINUITY'});
   }
   out.push({...v.target,name:v.target.ident,leg:'ACTIVE',replayIndex:v.index??i});
  });
  return out;
 }
 function route(_fmc,mode,step){
  const pts=points(),centerIndex=Math.max(0,Math.min(pts.length-1,Number(step)||0));
  const center=mode==='PLAN'?pts[centerIndex]:packet?.position?.point;
  if(!valid(center))return empty();
  const activeIndex=pts.findIndex(p=>p.replayIndex===packet?.index);
  return {points:pts.map(p=>({...p,...offsets(center,p)})),activeIndex,centerIndex,...(mode==='PLAN'?{centerAnchor:{x:0,y:0}}:{})};
 }
 function fullNavFromRoute(src){
  const target=packet?.rows?.find(p=>p.index===packet.index)?.target,q=packet?.position;
  if(!valid(target)||!valid(q?.point)||!Number.isFinite(q.track))return null;
  const heading=Number.isFinite(src.track)?src.track:q.track;
  return {valid:true,source:'STANDALONE_TRAINING_FLIGHT',course:heading,waypointBearing:heading,cdi:0,activeWaypoint:target.ident,distanceNm:q.left,eta:null};
 }
 // Set before the canonical EHSI bundle loads. This intentionally cannot write
 // to flight systems, IRS, radio receivers, or the main simulator's state.
 w.B737UnifiedEfisSources=Object.freeze({project,route,offsets,fullNavFromRoute,getPreset:()=> 'LIVE'});
 w.B737StandaloneUnifiedDisplayV1=Object.freeze({
  update(next){packet=next;w.dispatchEvent(new CustomEvent('b737:efis-source-change'));},
  ready(){return Boolean(w.B737UnifiedEHSI&&w.B737UnifiedEFISPedestalV1?.getState('CAPT'));}
 });
})(window);
