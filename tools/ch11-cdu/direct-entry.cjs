'use strict';
// Patch the pinned CDU/SG owners in place; keep the existing EXEC transaction.
const files={selector:'cdu-standalone-v6/cdu-sg-selector-v1.js',route:'cdu-standalone-v6/engine/ch11-route-pages-v1.js',shared:'engine/fmc/desktop-bundle-5633b67f183051c5.js'};
function once(s,a,b){if(s.split(a).length!==2)throw Error('DIRECT TO marker: '+a.slice(0,100));return s.replace(a,()=>b);}
function patchShared(s){
 s=once(s,"  function subscribe(fn){if(typeof fn!=='function')throw Error('SUBSCRIBER_REQUIRED');\n   listeners.add(fn);fn(snapshot());return ()=>listeners.delete(fn)}",`  function stageDirectTo(point,{existing=false,resume=null}={}){
   if(!connected||!destination||!fixedRoutePoint(point)||resume&&!fixedRoutePoint(resume))throw Error('INVALID ENTRY');
   const mark=p=>p&&({ident:p.ident,lat:p.lat,lon:p.lon,ordinal:Number.isInteger(p.ordinal)&&p.ordinal>=0?p.ordinal:0});
   startMod().directTo={target:mark(point),existing:existing===true,resume:mark(resume),origin,destination,serial:revision+1};
   return publish();
  }
  function linkDirectTo(){
   const value=working().directTo;
   if(!value||value.existing||!value.resume)throw Error('INVALID ENTRY');
   startMod().directTo={...value,joined:true};return publish();
  }
  function fixedRoutePoint(p){return isIdent(p?.ident)&&validPoint([p.lon,p.lat])&&(p.lat!==0||p.lon!==0);}
  function subscribe(fn){if(typeof fn!=='function')throw Error('SUBSCRIBER_REQUIRED');
   listeners.add(fn);fn(snapshot());return ()=>listeners.delete(fn)}`);
 s=once(s,'active=mod;mod=null;activeContext={origin,destination};activeRevision++;return publish();',`if(mod.directTo&&mod.directTo.serial!==active?.directTo?.serial){
    const flight=globalThis.B737UnifiedFlightScenarioV1;
    const frame=flight?.getDiagnostics?.()?.active===true?flight.getState?.():null;
    const track=frame?.trueTrackDeg??frame?.trueHeadingDeg;
    if(frame?.airborne===true&&Number.isFinite(frame.lat)&&Math.abs(frame.lat)<=90&&
       Number.isFinite(frame.lon)&&Math.abs(frame.lon)<=180&&Number.isFinite(track)&&Number.isFinite(frame.gsKt))
     mod.directTo={...mod.directTo,executedFrom:{lat:frame.lat,lon:frame.lon,trueTrackDeg:track,gsKt:frame.gsKt}};
   }active=mod;mod=null;activeContext={origin,destination};activeRevision++;return publish();`);
 s=once(s,'insertPilotBefore,linkDiscontinuity});','insertPilotBefore,linkDiscontinuity,stageDirectTo,linkDirectTo});');
 return once(s,'const oldOrigin=origin,oldDest=destination,draft=copy(working());','const oldOrigin=origin,oldDest=destination,draft=copy(working());delete draft.directTo;');
}
function patchSelector(s){
 const marker=' async function insertLegPilot(k){';
 s=once(s,marker,` async function enterDirectTo(){
  if(airwayBusy)return;
  const input=String(state.scratch||'').trim().toUpperCase();
  const api=globalThis.CDU_CH11_ROUTE_PAGES,all=api?.visibleLegs?.(state,false,true)??[];
  const shown=api?.displayedLegs?.(state),route=shown?.all??all;
  if(!state.routeActivated||!shared.stageDirectTo){issue('INVALID ENTRY');return;}
  const isPilot=/[\\/]/.test(input)||/^[NS]\\d{2}.*[EW]\\d{3}/.test(input);
  if(!isPilot&&!core.validate?.('WAYPOINT',input)){issue('INVALID ENTRY');return;}
  const revision=shared.snapshot().revision,ticket=++airwayTicket;
  const eligible=x=>fixedPoint(x)&&!x.gap&&!x.conditional&&!x.missedPreview;
  const same=(a,b)=>a?.ident===b?.ident&&samePoint(a,b);
  const markRow=x=>{
   if(!x)return null;
   const occurrences=all.filter(p=>eligible(p)&&same(p,x));
   const ordinal=occurrences.findIndex(q=>q.geoKey===x.geoKey&&q.rawIndex===x.rawIndex);
   return {ident:x.ident,lat:x.lat,lon:x.lon,ordinal:Math.max(0,ordinal)};
  };
  airwayBusy=true;state.message='';update();
  try{
   let row,p;
   if(isPilot){
    const spec=globalThis.B737PilotWaypointsV1.parse(input);
    if(spec.kind==='ATW')throw Error('INVALID ENTRY');
    p=await pilotPoint(input,route);
   }else{
    row=route.find(x=>eligible(x)&&x.ident===input);
    if(row)p=markRow(row);
    else{
     const reply=await bridge.request('/api/iran-navdata/fix?ident='+encoded(input)),body=await reply.json();
     if(!reply.ok||body.matches?.length!==1)throw Error(body.matches?.length>1?'INVALID ENTRY':'NOT IN DATA BASE');
     p=body.matches[0];
    }
   }
   if(!attached||ticket!==airwayTicket||state.page!=='LEGS'||state.subpage!==1||
      String(state.scratch||'').trim().toUpperCase()!==input||shared.snapshot().revision!==revision)return;
   if(!eligible(p)||!isPilot&&p.ident!==input)throw Error('INVALID ENTRY');
   const local=isPilot&&globalThis.B737FmcUserNavV1?globalThis.B737FmcUserNavV1.trackPilot(state,p):undefined;
   if(local===null){issue('DATA BASE FULL');return;}
   shared.stageDirectTo(p,{existing:!!row,resume:row?null:markRow(route.find(x=>eligible(x)&&!x.directTo))});
   if(local)state.userNav=local;
   state.scratch='';state.message='';update();
  }catch(e){if(attached&&ticket===airwayTicket)issue(/NOT IN DATA ?BASE/.test(e?.message)?'NOT IN DATA BASE':'INVALID ENTRY');}
  finally{if(ticket===airwayTicket)airwayBusy=false;}
 }
`+marker);
 const k="   const gap=route[index],next=route[index+1],prev=route[index-1]??(shown?.offset>0?api.visibleLegs(state)[shown.offset-1]:null);";
 s=once(s,k,k+`
   if(k==='LSK_L1'&&(api?.view(state)?.number||1)===1&&(!gap?.gap||state.scratch.trim().toUpperCase()!==next?.ident)&&!gap?.missedPreview&&!state.holdAt&&state.scratch!=='DELETE'){
    void enterDirectTo();return true;
   }`);
 s=once(s,"     if(gap.arrivalBoundary){","     if(gap.directToGap){shared.linkDirectTo();}\n     else if(gap.arrivalBoundary){");
 s=once(s,'   shared.insertPilotBefore(next.geoKey,next.rawIndex,p,prev.ident,next.ident,{downpathIndex:downpath?.rawIndex??null,previous:prev});',`   const local=isPilot&&globalThis.B737FmcUserNavV1?globalThis.B737FmcUserNavV1.trackPilot(state,p):undefined;
   if(local===null){issue('DATA BASE FULL');return;}
   shared.insertPilotBefore(next.geoKey,next.rawIndex,p,prev.ident,next.ident,{downpathIndex:downpath?.rawIndex??null,previous:prev});
   if(local)state.userNav=local;`);
 s=once(s,"   state.message='';state.scratch=p.ident;",`   const local=isPilot&&globalThis.B737FmcUserNavV1?globalThis.B737FmcUserNavV1.trackPilot(state,p):undefined;
   if(local===null){issue('DATA BASE FULL');return;}
   state.message='';state.scratch=p.ident;`);
 s=once(s,'   if(core.readValue(state,cell.field,\'FLIGHT_PLAN\')===p.ident){',`   if(core.readValue(state,cell.field,'FLIGHT_PLAN')===p.ident){
    if(local)state.userNav=local;`);
 const start=s.indexOf(' async function insertLegPilot(k){'),stop=s.indexOf(' async function selectInfoFix(){',start);
 if(start<0||stop<0)throw Error('DIRECT TO entry message scope mismatch');
 const normalized=s.slice(start,stop).replaceAll("'INVALID LEG'","'INVALID ENTRY'")
  .replaceAll("'NOT IN DATABASE'","'NOT IN DATA BASE'").replaceAll("'USE DIRECT TO / RESEQUENCE'","'INVALID ENTRY'")
  .replaceAll("if(airwayBusy){issue('NAV DATA LOOKUP BUSY');return;}","if(airwayBusy)return;")
  .replace("issue(e.message);","issue(routeEntryMessage(e));").replace("issue(e.message||'NAV DATA UNAVAILABLE');","issue(routeEntryMessage(e));")
  .replace("issue(e.message);","issue(routeEntryMessage(e));")
  .replace("issue('USE LEGS PAGE');","issue('INVALID ENTRY');")
  .replace("issue(routeEnd()>=250?'ROUTE FULL':'NAV DATA UNAVAILABLE');","issue('INVALID ENTRY');");
 const mapper=" function routeEntryMessage(error){return /NOT IN DATA ?BASE/.test(error?.message)?'NOT IN DATA BASE':'INVALID ENTRY';}\n";
 s=s.slice(0,start)+mapper+normalized+s.slice(stop);
 return s.replace("throw Error('INVALID LEG');","throw Error('INVALID ENTRY');")
  .replace("}catch(e){issue(e.message);}return true;\n   }\n  }\n  if(bridge.cycle", "}catch(e){issue(routeEntryMessage(e));}return true;\n   }\n  }\n  if(bridge.cycle");
}
function patchRoute(s){
 const anchor="   return all;\n  }\n";
 // Anchor to the exact tail of visibleLegs (not the other collectors).
 s=once(s,'  function visibleLegs(s,includeMissed=false){','  function visibleLegs(s,includeMissed=false,ignoreDirect=false){');
 const start=s.indexOf('  function visibleLegs(s,includeMissed=false,ignoreDirect=false){'),stop=s.indexOf(anchor,start);
 if(start<0||stop<0)throw Error('DIRECT TO LEGS view owner mismatch');
 const next=`   const direct=bank?.directTo;
   if(ignoreDirect||!direct?.target||direct.origin!==origin||direct.destination!==dest)return all;
   const same=(p,ref)=>!p.gap&&!p.conditional&&!p.missedPreview&&p.ident===ref?.ident&&validPosition(p)&&legDistance(p,ref)<.05;
   const find=ref=>ref?all.map((p,i)=>same(p,ref)?i:-1).filter(i=>i>=0)[ref.ordinal??0]:undefined;
   const target=direct.target,existing=find(target);
   if(direct.existing&&Number.isInteger(existing))return [{...all[existing],course:null,courseMag:null,distance:null,directTo:true},...all.slice(existing+1)];
   const resume=find(direct.resume);
   return [{...target,sourceOnly:true,directTo:true},...(!direct.joined?[{gap:true,sourceOnly:true,directToGap:true}]:[]),...(Number.isInteger(resume)?all.slice(resume):[])];
  }
`;
 return s.slice(0,stop)+next+s.slice(stop+anchor.length);
}
function install(bytes){for(const [key,patch] of Object.entries({selector:patchSelector,route:patchRoute,shared:patchShared})){
 const p=files[key],s=bytes.get(p);if(!s)throw Error('Missing DIRECT TO owner '+p);
 const result=patch(String(s));new Function(result);bytes.set(p,Buffer.from(result));
}}
module.exports={install,patchSelector,patchShared,patchRoute};
