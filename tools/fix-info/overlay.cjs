'use strict';
const fs=require('node:fs'),path=require('node:path');
function once(s,a,b){if(s.split(a).length!==2)throw Error('FIX INFO release marker '+a.slice(0,90));return s.replace(a,()=>b);}
function section(s,a,b,fn){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<i)throw Error('FIX INFO section '+a);return s.slice(0,i)+fn(s.slice(i,j))+s.slice(j);}
function selector(s){
 s=once(s,' let serial=0,unsubscribe=null,attached=false,airwayBusy=false,airwayTicket=0,revisionBeforeExec=null,fixTicket=0;',
 ` let serial=0,unsubscribe=null,attached=false,airwayBusy=false,airwayTicket=0,revisionBeforeExec=null,fixTicket=0;
 let desired=null;
 function desiredEnd(value){const old=desired;if(!old)return;desired=null;delete state.desiredWaypoint;old.resolve(value);update();}
 function desiredAsk(candidates){
  return new Promise(resolve=>{desired={resolve,page:state.page,subpage:state.subpage,revision:shared.snapshot().revision};
   state.desiredWaypoint={list:candidates,page:1};state.message='';update();});
 }
 async function resolveIdent(id,{airport=null}={}){
  const caller={page:state.page,subpage:state.subpage,input:state.scratch,revision:shared.snapshot().revision};
  const suffix=airport?'&airport='+encoded(airport):'';
  const reply=await bridge.request('/api/iran-navdata/fix?ident='+encoded(id)+suffix),body=await reply.json();
  if(state.page!==caller.page||state.subpage!==caller.subpage||state.scratch!==caller.input||shared.snapshot().revision!==caller.revision)return null;
  const candidates=(Array.isArray(body.matches)?body.matches:[]).filter(fixedPoint);
  if(!reply.ok||!candidates.length)throw Error('NOT IN DATA BASE');
  // Return the chosen coordinate, never just the common identifier.
  if(candidates.length>1)return await desiredAsk(candidates);
  return candidates[0];
 }
 function desiredKey(k){
  if(!desired)return false;
  const w=state.desiredWaypoint;
  if(state.page!==desired.page||state.subpage!==desired.subpage||shared.snapshot().revision!==desired.revision){desiredEnd(null);return false;}
  if(k==='NEXT_PAGE'||k==='PREV_PAGE'){
   const count=Math.ceil(w.list.length/6),delta=k==='NEXT_PAGE'?1:-1;w.page=(w.page-1+count+delta)%count+1;update();return true;
  }
  if(/^LSK_[LR][1-6]$/.test(k)){
   const selection=w.list[(w.page-1)*6+Number(k.at(-1))-1];if(selection)desiredEnd(selection);
   return true;
  }
  if(k==='KEY_CLR'){desiredEnd(null);return true;}
  if(k.startsWith('KEY_')||['INIT_REF','RTE','LEGS','DEP_ARR','HOLD','FIX','CLB','CRZ','DES','PROG','MENU','N1_LIMIT'].includes(k)){desiredEnd(null);return false;}
  return true;
 }`);
 const k="  const k=String(code).replace(/^CDU_(?:CAPT|FO)_/,'');";
 s=section(s,' function beforeKey(code){',' function afterKey(code){',part=>once(part,k,k+`
  if(desiredKey(k))return true;
  if(k.startsWith('KEY_'))delete state.fixCopiedReference;`));
 s=once(s,'  if(!base||!routePages.includes(state.page))return base;','  if(state.desiredWaypoint||!base||!routePages.includes(state.page))return base;');
 s=once(s," function resetForOrigin(){++serial;"," function resetForOrigin(){desiredEnd(null);++serial;");
 s=once(s," function detach(){\n  ++serial;"," function detach(){\n  desiredEnd(null);++serial;");
 s=section(s,' async function selectInfoFix(){',' function beforeKey(code){',()=>` async function selectInfoFix(){
  const input=String(state.scratch||'').trim().toUpperCase(),number=state.subpage===2?2:1,ticket=++fixTicket;
  if(input==='DELETE'){const info={...state.fixInfo};delete info[number];state.fixInfo=info;state.scratch='';state.message='';delete state.fixCopiedReference;delete state.fixLastCopy;update();return;}
  if(!/^[A-Z0-9]{2,16}$/.test(input)){issue('INVALID ENTRY');return;}
  const airport=core.readValue(state,'DEST','RTE')||core.readValue(state,'ORIGIN','RTE');
  try{
   const point=await resolveIdent(input,{airport});
   if(!point||!attached||ticket!==fixTicket||state.page!=='FIX'||(state.subpage===2?2:1)!==number||state.scratch!==input)return;
   state.fixInfo={...state.fixInfo,[number]:{ident:point.ident,lat:point.lat,lon:point.lon,entries:[]}};
   state.scratch='';state.message='';delete state.fixLastCopy;update();
  }catch(e){if(attached&&ticket===fixTicket&&state.page==='FIX'&&state.scratch===input)issue(e.message==='NOT IN DATA BASE'?e.message:'INVALID ENTRY');}
 }
`);
 s=section(s,'  async function lookup(id){','  const p=await api.resolve',()=>`  async function lookup(id){
   const copied=state.fixCopiedReference;
   if(copied?.input===input&&copied.point?.ident===id&&fixedPoint(copied.point))return copied.point;
   const list=points.filter(p=>p.ident===id&&fixedPoint(p));
   const unique=list.filter((p,i)=>!list.slice(0,i).some(q=>api.distance(p,q)<.05));
   const point=unique.length===1?unique[0]:unique.length>1?await desiredAsk(unique):await resolveIdent(id);
   if(!point)throw Error('WAYPOINT_SELECTION_CANCELLED');return point;
  }
`);
 // Work on both previously deployed and DIRECT TO patched selector bytes.
 const replacements=[
  [/const reply=await bridge\.request\('\/api\/iran-navdata\/fix\?ident='\+encoded\(input\)\),body=await reply\.json\(\);\n     if\(!reply\.ok\|\|body\.matches\?\.length!==1\)throw Error\(body\.matches\?\.length>1\?'INVALID ENTRY':'NOT IN DATA BASE'\);\n     p=body\.matches\[0\];/g,"p=await resolveIdent(input);if(!p)return;"],
  [/const response=await bridge\.request\('\/api\/iran-navdata\/fix\?ident='\+encoded\(input\)\),body=await response\.json\(\);\n     if\(!response\.ok\|\|body\.matches\?\.length!==1\)throw Error\(body\.matches\?\.length>1\?'DUPLICATE WAYPOINT':'NOT IN DATA ?BASE'\);\n     p=body\.matches\[0\];/g,"p=await resolveIdent(input);if(!p)return;"],
  [/const result=await bridge\.request\('\/api\/iran-navdata\/fix\?ident='\+encoded\(input\)\),body=await result\.json\(\);\n    if\(!result\.ok\|\|body\.matches\?\.length!==1\)throw Error\(body\.matches\?\.length>1\?'DUPLICATE WAYPOINT':'NOT IN DATA ?BASE'\);\n    p=body\.matches\[0\];/g,"p=await resolveIdent(input);if(!p)return;"]
 ];
 for(const [a,b] of replacements)s=s.replace(a,b);
 s=s.replaceAll('if(attached&&ticket===airwayTicket)issue(routeEntryMessage(e));',"if(e?.message!=='WAYPOINT_SELECTION_CANCELLED'&&attached&&ticket===airwayTicket)issue(routeEntryMessage(e));")
    .replaceAll("if(attached&&ticket===airwayTicket)issue(e.message);","if(e?.message!=='WAYPOINT_SELECTION_CANCELLED'&&attached&&ticket===airwayTicket)issue(e.message);");
 if(s.includes("'DUPLICATE WAYPOINT'"))throw Error('FIX INFO did not migrate every SG duplicate lookup');
 return s;
}
function route(s){
 s=section(s,"  if(s.page==='FIX'&&/^LSK_[LR][1-6]$/.test(key)){","  if(s.page==='RTE_DATA'&&",()=>`  if(s.page==='FIX'&&/^LSK_[LR][1-6]$/.test(key)){
   const api=root.B737FixInfoV2,model=api.page(s,fixVariation),fix=model.fix;
   if(key==='LSK_L1'&&!s.scratch){if(fix?.ident)s.scratch=fix.ident;return true;}
   if(/^LSK_L[2-4]$/.test(key)&&fix){
    const i=Number(key[5])-2,entries=[...(fix.entries||[])],input=s.scratch.trim();
    if(!input){api.copy(s,model,i);return true;}
    const v=input==='DELETE'?null:api.entry(input);
    if(input!=='DELETE'&&!v){core.addMessage(s,'INVALID ENTRY');return true;}
    entries[i]=v?input:'';
    s.fixInfo={...s.fixInfo,[model.page]:{...fix,entries}};s.scratch='';s.message='';delete s.fixLastCopy;return true;
   }
   if(s.scratch)core.addMessage(s,'INVALID ENTRY');return true;
  }
`);
 s=section(s,' function fixInfo(s){',' function view(s){',()=>` function fixVariation(p){try{return root?.parent?.B737CduSgBridgeV1?.magneticVariation?.(p);}catch(_){return null;}}
 const fixCol=(text,start,end,align='left')=>({text,start,end,align});
 function fixInfo(s){
  const api=root.B737FixInfoV2,m=api.page(s,fixVariation),rows=Array.from({length:6},empty);
  rows[0]=pair('FIX',m.fix?.ident||'□□□□□','RAD/DIS FR',api.radDis(m.relative));
  for(let i=0;i<3;i++){
   const {entry,hit}=m.items[i],heading=entry?.kind==='ABEAM'?'ABEAM':i===0?'RAD/DIS':'';
   const alt=hit?.altitude,ta=s.fmcPageInputs?.trainingPerformance?.transitionAltitudeFt;
   const altitude=Number.isFinite(alt)?Number.isFinite(ta)&&alt>=ta?'FL'+String(Math.round(alt/100)).padStart(3,'0'):String(Math.round(alt/100)*100):'';
   rows[i+1]={progressColumns:{
    labels:[fixCol(heading,0,9),fixCol(i===0?'ETA':'',9,15,'right'),fixCol(i===0?'DTG':'',15,19,'right'),fixCol(i===0?'ALT':'',19,24,'right')],
    values:[fixCol(api.radDis(hit)||entry?.display||'---',0,9),fixCol(api.eta(hit?.time),9,15,'right'),fixCol(Number.isFinite(hit?.dtg)?String(Math.round(hit.dtg)):'',15,19,'right'),fixCol(altitude,19,24,'right')]
   }};
  }
  rows[4]={...pair('',s.fixLastCopy?.page===m.page&&s.scratch===s.fixLastCopy.value?s.fixLastCopy.value:'','',''),separator:true};
  return {title:'FIX INFO',number:m.page,count:2,rows};
 }
 function desiredView(s){
  const api=root.B737FixInfoV2,w=s.desiredWaypoint,rows=Array.from({length:6},empty);
  w.list.slice((w.page-1)*6,w.page*6).forEach((p,i)=>{
   const freq=api.frequency(p);
   rows[i]={progressColumns:{labels:[fixCol(p.ident+(p.type?' '+({VORD:'VOR DME',VORT:'VORTAC'}[p.type]??p.type):''),0,24)],
    values:[fixCol(freq,0,6),fixCol(api.coordinate(p),6,24,freq?'right':'left')]}};
  });
  return {title:'SELECT DESIRED WPT',number:w.page,count:Math.ceil(w.list.length/6),rows};
 }
`);
 s=once(s,"if(matches.length!==1){core.addMessage(s,matches.length?'DUPLICATE WAYPOINT':'NOT IN ROUTE');return;}","if(matches.length!==1){core.addMessage(s,'INVALID ENTRY');return;}");
 return once(s,' function view(s){',' function view(s){\n  if(s.desiredWaypoint)return desiredView(s);');
}
function nav(s){
 return section(s,'function resolveFix(d,id){','function createEnrouteLookup(d){',()=>`function resolveFix(d,id,airport){
 const nav=d.enroute.navaids.filter(x=>!['ILS','ILSD'].includes(x.type)&&x.ident===id);
 const fixes=d.enroute.fixes.filter(x=>x.ident===id);
 const airports=(d.enroute.airports||[]).filter(x=>x.icao===id);
 const distinct=[];
 const record=(p,ident,type,frequencyMHz,frequencyKHz)=>{const a={ident,lat:p.lat,lon:p.lon,...(type?{type}:{}),...(Number.isFinite(frequencyMHz)?{frequencyMHz}:{}),...(Number.isFinite(frequencyKHz)?{frequencyKHz}:{})};
  if(coord(a)&&!distinct.some(x=>distanceNM(x,a)<.05&&x.type===a.type&&x.frequencyMHz===a.frequencyMHz&&x.frequencyKHz===a.frequencyKHz))distinct.push(a);};
 for(const p of nav)record(p,id,p.type,p.frequencyMHz,p.frequencyKHz);
 for(const p of fixes)if(!distinct.some(x=>distanceNM(x,p)<.05))record(p,id);
 if(!distinct.length&&airports.length){
  // Runway threshold coordinates are not an airport reference point.
  const a=d.procedures?.airports?.[id]?.airport_reference;if(a)record(a,id,'APT');
 }
 const rw=/^RWY?(\\d{2}[LRC]?)$/.exec(id);
 if(rw&&/^[A-Z]{4}$/.test(airport||'')){
  const threshold=d.procedures?.airports?.[airport]?.runways?.[rw[1]];
  if(threshold)record(threshold,id,'RWY');
 }
 return distinct;
}
`).replace('const matches=resolveFix(d,id);',"const matches=resolveFix(d,id,url.searchParams.get('airport'));");
}
function ehsi(s,model){
 const marker="    const markerAllowed=['MAP','CTR_MAP','PLAN'].includes(mode)&&src.displayPowered===true&&src.video===true&&!preview&&!failure.active;";
 s=once(s,marker,marker+`
    const fixInput=markerAllowed&&session?.fixInfo&&Object.keys(session.fixInfo).length?
     win.B737AvionicsFmcComputerV1?.pageInputs?.(snapshot?.['fmc.computed'],session):null;
    win.B737FixInfoV2?.draw(screen.svg,session?.fixInfo,{project,anchor,offset:sources.offsets,
     range:origin.ehsi.range,variation:p=>win.B737CduSgBridgeV1?.magneticVariation?.(p),enabled:markerAllowed,
     fmcState:fixInput?{...session,fmcPageInputs:fixInput,fmcOnGroundVerified:snapshot?.['aircraft.airground']?.quality==='VALID'?snapshot['aircraft.airground'].value?.onGround:null}:null});`);
 return model+'\n'+s;
}
function pbd(s){return once(s,String.raw` m=/^([A-Z0-9._-]{2,16})(\d{3})\/(\d+(?:\.\d)?)$/.exec(s);`,String.raw` m=/^([A-Z0-9._-]{2,16})(\d{3}(?:\.\d)?)\/(\d+(?:\.\d)?)$/.exec(s);`);}
function install(bytes,root){
 const model=fs.readFileSync(path.join(root,'engine/fmc/fix-info-v2.js'),'utf8');
 for(const [name,fn] of [
  ['cdu-standalone-v6/cdu-sg-selector-v1.js',selector],
  ['cdu-standalone-v6/engine/ch11-route-pages-v1.js',s=>model+'\n'+route(s)],
  ['engine/fmc/iran-navdata-client-v2.js',nav],
  ['engine/fmc/pilot-waypoints-v1.js',pbd],
  ['panel-mosaic-lab/cockpit/desktop-bundle-e95cafe23edf160f.js',s=>ehsi(s,model)]]){
  const raw=bytes.get(name);if(!raw)throw Error('Missing FIX INFO owner '+name);
  const next=fn(String(raw));new Function(next);bytes.set(name,Buffer.from(next));
 }
}
module.exports={install,selector,route,nav,ehsi,pbd};
