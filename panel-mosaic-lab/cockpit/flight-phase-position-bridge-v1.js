/* FLT PHASE selects a simulator location; it is not a crew IRS entry.
 * Preserve the reference for diagnostics only. No queue, replay, or
 * write to either IRU on mode selection, power restore, or scenario load. */
(function(win){
 'use strict';
 let lastResult=null;
 function format(v,width){
  const tenths=Math.round(Math.abs(v)*600);
  return (v<0?(width===2?'S':'W'):(width===2?'N':'E'))+
   String(Math.floor(tenths/600)).padStart(width,'0')+String(tenths%600).padStart(3,'0');
 }
 function positionText(p){
  if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||
     Math.abs(p.lat)>90||Math.abs(p.lon)>180)throw Error('INVALID_FLIGHT_LOCATION');
  return format(p.lat,2)+' '+format(p.lon,3);
 }
 win.addEventListener('b737:flight-location-reference',e=>{
  const p=e.detail;
  if(!p){lastResult=null;return;}
  if(p.source==='FLIGHT_SCENARIO_LIVE_POSITION')return;
  try{
   lastResult=Object.freeze({status:'REFERENCE_ONLY',icao:p.icao||null,display:positionText(p)});
  }catch(_){lastResult=null;}
 });
 win.B737UnifiedFlightIRSBridgeV1=Object.freeze({
  positionText,getStatus:()=>lastResult?{...lastResult}:null
 });
})(window);
