/* Read-only projection of an already-installed navigation bank.
 * No database writes, no inferred ILS frequency, no AFDS command authority.
 * FCOM 11.42.59–64, 11.43.27–28. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.B737NavReferenceViewV1=api;})(typeof globalThis==='object'?globalThis:null,function(){
 'use strict';
 const f=Number.isFinite,valid=p=>f(p?.lat)&&f(p?.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
 const upper=v=>String(v??'').trim().toUpperCase();
 function runwayId(v){const m=/^(?:RW)?(0?[1-9]|[12]\d|3[0-6])([LRC]?)$/.exec(upper(v));return m?String(+m[1]).padStart(2,'0')+m[2]:null;}
 function unique(rows){const out=[];for(const p of rows)if(valid(p)&&!out.some(q=>Math.abs(p.lat-q.lat)<1e-5&&Math.abs(p.lon-q.lon)<1e-5&&p.type===q.type))out.push(p);return out;}
 function lookup(bank,kind,id,airport){
  id=upper(id);airport=upper(airport);const rows=bank?.enroute;if(!rows)return {status:'UNAVAILABLE'};
  if(kind==='RUNWAY'){
   const rwy=runwayId(id);if(!rwy||!airport)return {status:'ENTER_AIRPORT'};
   const rs=(rows.airports||[]).filter(r=>r.icao===airport&&r.runway===rwy&&valid(r));
   if(rs.length!==1)return {status:rs.length?'AMBIGUOUS':'NOT_FOUND'};
   const r=rs[0];return {status:'FOUND',kind,ident:'RW'+rwy,airport,runway:rwy,lat:r.lat,lon:r.lon,elevationFt:f(r.alt)?r.alt:null,lengthFt:f(r.length_ft)&&r.length_ft>0?r.length_ft:null,magneticHeadingDeg:f(r.heading_mag)?r.heading_mag:null};
  }
  if(kind==='AIRPORT'){
   if(!/^[A-Z]{4}$/.test(id))return {status:'NOT_FOUND'};
   const rs=(rows.airports||[]).filter(r=>r.icao===id&&valid(r));
   if(!rs.length)return {status:'NOT_FOUND'};
   // Threshold coordinates are not an ARP. Display elevation only if an actual airport reference exists.
   const a=bank.procedures?.airports?.[id]?.airport_reference;
   return {status:'FOUND',kind,ident:id,airport:id,lat:valid(a)?a.lat:null,lon:valid(a)?a.lon:null,elevationFt:f(a?.elevationFt)?a.elevationFt:null,runways:[...new Set(rs.map(r=>r.runway))].sort()};
  }
  if(!/^[A-Z0-9._-]{1,5}$/.test(id))return {status:'NOT_FOUND'};
  const candidates=kind==='NAVAID'?rows.navaids||[]:[...(rows.fixes||[]),...(rows.navaids||[]).filter(x=>!['ILS','ILSD'].includes(x.type))];
  const found=unique(candidates.filter(r=>r.ident===id));
  if(found.length!==1)return {status:found.length?'AMBIGUOUS':'NOT_FOUND'};
  const r=found[0];return {status:'FOUND',kind,ident:id,lat:r.lat,lon:r.lon,class:r.type??null,frequencyMHz:f(r.frequencyMHz)?r.frequencyMHz:null,elevationFt:f(r.elevationFt)?r.elevationFt:null};
 }
 function approach(bank,activeRoute,session){
  const dest=session?.active?.DEST;
  if(session?.routeActivated!==true||activeRoute?.connected!==true||(activeRoute.activeContext?.destination??activeRoute.destination)!==dest||!dest)return null;
  const active=activeRoute.active,selection=active?.selections?.['APP@'+dest],runway=active?.runways?.['ARR@'+dest]??selection?.runway;
  if(!runway||selection?.runway&&selection.runway!==runway)return null;
  const r=lookup(bank,'RUNWAY',runway,dest);if(r.status!=='FOUND')return null;
  // A runway magnetic heading is not a localizer front course.
  const approachMeta=active?.geometries?.['APP@'+dest]?.approachReference;
  const loc=selection&&approachMeta?.ident===selection.ident&&approachMeta?.runway===r.runway&&['ILS','LOC','BC'].includes(approachMeta.type)?approachMeta:null;
  return {runway:r.runway,airport:dest,runwayLabel:dest+r.runway,lengthText:f(r.lengthFt)?Math.round(r.lengthFt)+'FT '+Math.round(r.lengthFt*.3048)+'M':'',threshold:{lat:r.lat,lon:r.lon,elevationFt:r.elevationFt},thresholdCrossingHeightFt:f(loc?.thresholdCrossingHeightFt)?loc.thresholdCrossingHeightFt:null,ilsLabel:loc?loc.type+' '+r.runway:'',ilsText:loc&&f(loc.frequencyMHz)?loc.frequencyMHz.toFixed(2)+(loc.navaidIdent?' '+loc.navaidIdent:''):'',frontCourse:loc&&f(loc.frontCourseDeg)?String(Math.round(loc.frontCourseDeg)%360).padStart(3,'0')+'°':''};
 }
 return Object.freeze({lookup,approach,runwayId});
});
