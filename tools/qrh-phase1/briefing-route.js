/* Local QRH exercise route handoff. Only AIRAC-verified data enters the owner. */
(function(w,f){const a=f();if(typeof module==='object'&&module.exports)module.exports=a;else w.B737QRHBriefingRouteV1=a;})(globalThis,function(){
'use strict';
const ident=(s,n=16)=>typeof s==='string'&&new RegExp('^[A-Z0-9._-]{2,'+n+'}$').test(s);
const coordinate=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180&&(p.lat!==0||p.lon!==0);
const fix=p=>ident(p?.ident,24)&&coordinate(p);
const rad=Math.PI/180,vec=(a,b)=>({x:(b.lon-a.lon)*60*Math.cos(a.lat*rad),y:(b.lat-a.lat)*60});
const near=(a,b)=>{if(!fix(a)||!fix(b)||a.ident!==b.ident)return false;const v=vec(a,b);return Math.hypot(v.x,v.y)<.06;};
const url=(endpoint,q)=>endpoint+'?'+new URLSearchParams(Object.entries(q).filter(([,v])=>v!=null));
function room(w){return new URLSearchParams(w.location?.search||'').has('crewRoom')||/^#room=/.test(w.location?.hash||'');}
async function get(bridge,endpoint,q){const r=await bridge.request(url(endpoint,q));if(!r?.ok)throw Error('NAV DATA: '+endpoint);return r.json();}
function rawEnd(x){return {ident:x?.Name??x?.ident,lat:Number(x?.Latitude??x?.lat),lon:Number(x?.Longitude??x?.lon)};}
function finiteLeg(x){return ['Normal','Runway'].includes(x?.Type??x?.type)&&fix(rawEnd(x));}
async function terminal(w,b,airport,kind,prefer,runway,anchor,airportRecord){
 const cat=await get(b,'/api/cdu/catalog',{airport,kind});
 const candidates=cat.items.filter(x=>ident(x.ident)&&(!prefer||x.ident===prefer)&&(!runway||x.runways.includes(runway)))
  .slice().sort((x,y)=>Number(y.ident.startsWith(anchor?.ident||'~'))-Number(x.ident.startsWith(anchor?.ident||'~'))||x.ident.localeCompare(y.ident));
 let best=null,tries=0;
 for(const c of candidates.slice(0,20))for(const r of (runway?[runway]:c.runways.length?c.runways:[null])){
  const trans=[...(c.transitions||[])].sort((a,d)=>Number(d===anchor?.ident)-Number(a===anchor?.ident));
  for(const z of [...trans.slice(0,5),null]){
   if(++tries>36)return best;
   try{
    const procedure=await get(b,'/api/cdu/procedure',{airport,kind,ident:c.ident,runway:r,transition:z});
    const geometry=w.B737UnifiedSGSourceGeometryV1.compile(procedure,{airport,kind,ident:c.ident,runway:r,transition:z,airportRecord});
    const raw=geometry?.metadata?.pathProgram?.input?.legs;
    if(!Array.isArray(raw)||!raw.length||!geometry.features?.length)continue;
    const edge=kind==='SID'?raw.at(-1):raw[0],end=finiteLeg(edge)?rawEnd(edge):null;
    const item={airport,kind,ident:c.ident,runway:r,transition:z,procedure,geometry,airportRecord,end};
    if(near(anchor,end))return item;if(!best)best=item;
   }catch(_){}
  }
 }
 return best;
}
function exactStart(st,groups){
 if(!st?.airborne||!coordinate(st)||!ident(st.fromFix)||!ident(st.toFix))return null;
 const matches=[];
 for(const {points} of groups)for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];if(a.ident!==st.fromFix||b.ident!==st.toFix)continue;
  const u=vec(a,b),v=vec(a,st),d=Math.hypot(u.x,u.y);if(d<.1)continue;
  const fraction=(u.x*v.x+u.y*v.y)/(d*d),xtk=Math.abs(u.x*v.y-u.y*v.x)/d;
  if(fraction>=.05&&fraction<=.95&&xtk<=1.5&&!matches.some(x=>near(x.from,a)&&near(x.to,b)))
   matches.push({from:a,to:b,lat:st.lat,lon:st.lon});
 }
 return matches.length===1?matches[0]:null;
}
async function prepare(w,item){
 if(room(w))throw Error('QRH routing is available in a local cockpit only.');
 const st=item?.state,rpl=item?.rpl?.row,b=w.B737CduSgBridgeV1;
 if(!st||!b?.isConnected?.()||!b.preloadEnroute||!w.B737UnifiedSGSourceGeometryV1?.compile)throw Error('AIRAC 2611 is not ready.');
 if(await b.preloadEnroute()!==true)throw Error('AIRAC 2611 enroute data is unavailable.');
 const origin=st.origin,destination=st.destination,flight=String(st.callsign||'').replace(/\s/g,'').toUpperCase(),runway=st.runway;
 if(!/^[A-Z]{4}$/.test(origin)||!/^[A-Z]{4}$/.test(destination)||origin===destination||!ident(flight,8))throw Error('Briefing flight / airport identifiers are invalid.');
 const source=st.routePlan;
 if(!Array.isArray(source)||!source.length||source.length>35)throw Error('No filed enroute segments for this scenario.');
 const groups=[];let prev;
 for(const row of source){
  const {entry,exit,airway}=row;if(!ident(entry)||!ident(exit)||!ident(airway))throw Error('Filed segment is invalid.');
  if(prev&&prev.ident!==entry)throw Error('Filed airways do not join.');
  const local=rpl?.legs?.find(p=>p.from===entry&&p.airway===airway);
  const hint=local&&Array.isArray(local.a)?{ident:entry,lat:local.a[0],lon:local.a[1]}:null;
  const choices=prev?[prev]:fix(hint)?[hint]:(await get(b,'/api/iran-navdata/fix',{ident:entry})).matches?.filter(fix)||[];
  if(!choices.length||choices.length>8)throw Error('Ambiguous or missing airway entry: '+entry);
  const proofs=[];
  for(const p of await Promise.all(choices.map(async first=>get(b,'/api/cdu/airway-check',{from:entry,to:exit,airway,lat:first.lat,lon:first.lon})
    .then(p=>p.available===true&&p.valid===true&&p.source==='OWNER_WPNAVRTE_VERIFIED'&&p.from===entry&&p.to===exit&&p.airway===airway&&
     Array.isArray(p.points)&&p.points.length>=2&&p.points.length<=250&&p.points.every(fix)&&near(first,p.points[0])&&p.points.at(-1).ident===exit?p:null).catch(()=>null)))){
   if(p&&!proofs.some(x=>JSON.stringify(x.points)===JSON.stringify(p.points)))proofs.push(p);
  }
  if(proofs.length!==1)throw Error('Airway not uniquely verified: '+entry+' '+airway+' '+exit+'.');
  const p=proofs[0];groups.push({via:airway,points:p.points});prev=p.points.at(-1);
 }
 const warnings=[];
 const airport=async icao=>{try{const a=await get(b,'/api/cdu/airport',{icao});return a.icao===icao&&Array.isArray(a.runways)?a:null;}catch(_){return null;}};
 const [dep,arr]=await Promise.all([airport(origin),airport(destination)]);
 const first=groups[0].points[0],last=groups.at(-1).points.at(-1);
 const [sidCandidate,starCandidate]=await Promise.all([
  dep?terminal(w,b,origin,'SID',rpl?.sid,runway,first,dep).catch(()=>null):null,
  arr?terminal(w,b,destination,'STAR',rpl?.star,null,last,arr).catch(()=>null):null]);
 const sid=sidCandidate;
 // With no filed STAR, prefer a joinable arrival rather than an arbitrary
 // procedure that constrains the approach to a random runway.
 let star=starCandidate;
 if(!rpl?.star&&!near(star?.end,last))star=null;
 const raw=star?.geometry?.metadata?.pathProgram?.input?.legs?.at(-1),starEnd=finiteLeg(raw)?rawEnd(raw):null;
 const app=arr?await terminal(w,b,destination,'APP',null,star?.runway||null,starEnd||last,arr).catch(()=>null):null;
 if(sid&&!near(sid.end,first))warnings.push('SID exit does not join the filed airway; the discontinuity stays visible.');
 if((star||app)&&!near(last,(star||app).end)||star&&app&&!near(starEnd,app.end))warnings.push('An arrival or approach join is discontinuous; no direct leg was invented.');
 for(const [name,proc] of [['SID',sid],['STAR',star],['Approach',app]])if(!proc)warnings.push(name+' unavailable in this AIRAC/route configuration.');
 const seed=exactStart(st,groups);
 if(st.airborne&&!seed)warnings.push('Airborne starting leg not verified from the brief; no FMC leg is forced.');
 const evidence={},airways={},tos={},fields={ORIGIN:origin,DEST:destination,FLIGHT:flight};
 if(dep?.runways.some(r=>r.runway===runway))fields.RUNWAY=runway;
 if(seed)fields.QRH_START_LEG=JSON.stringify(seed);
 if(sid&&!near(sid.end,first))fields.QRH_SID_GAP='1';
 for(const [i,g] of groups.entries()){
  const n=i+1,points=g.points,first=points[0],last=points.at(-1);
  fields['VIA'+n]=g.via;fields['TO'+n]=last.ident;evidence['TO'+n]=last;
  const proof={airway:g.via,from:first.ident,origin,destination,source:'OWNER_WPNAVRTE_VERIFIED'};
  airways['VIA'+n]=proof;tos['TO'+n]={...proof,to:last.ident,fixes:points.slice(1).map(p=>p.ident)};
 }
 return {origin,destination,flight,sid:sid?.ident||null,star:star?.ident||null,approach:app?.ident||null,
  departureRunway:fields.RUNWAY||null,arrivalRunway:star?.runway||app?.runway||null,
  activeLeg:seed?.to.ident||null,warnings,groupCount:groups.length,groups,procedures:[sid,star,app].filter(Boolean),dep,draft:{fields,evidence,airways,tos}};
}
function confirm(w,item,route){
 const f=w.B737UnifiedFmc?.snapshot?.(),s=w.B737CduSgRouteV1?.snapshot?.();
 return !!(f?.routeActivated===true&&f.routeRevision===route.revision&&f.active?.ORIGIN===item?.state?.origin&&
  f.active?.DEST===item?.state?.destination&&f.active?.FLIGHT===route.flight&&s?.connected===true&&!s?.modified&&
  s.activeContext?.origin===route.origin&&s.activeContext?.destination===route.destination);
}
function assertEmpty(w){
 const f=w.B737UnifiedFmc?.snapshot?.(),s=w.B737CduSgRouteV1?.snapshot?.();
 if(f?.routeActivated||f?.routeActivationArmed||Object.keys(f?.pending||{}).length||Object.keys(f?.stagedRoute||{}).length||
    f?.active?.DEST||f?.navdbActive||s?.modified||Object.keys(s?.active?.geometries||{}).length)
   throw Error('A CDU route or modification already exists. Open a fresh local cockpit.');
}
function load(w,item,p){
 if(room(w)||!p||p.origin!==item?.state?.origin||p.destination!==item?.state?.destination||
   p.flight!==String(item?.state?.callsign||'').replace(/\s/g,'').toUpperCase())throw Error('CDU preflight differs from the selected QRH briefing.');
 const cap=w.document.getElementById('cduFrameCAPT')?.contentWindow?.B737QrhCduRoutePortV1;
 const fm=w.B737UnifiedFmc,sg=w.B737CduSgRouteV1;
 if(!cap?.execute||!fm?.snapshot||!sg?.stageEnroute)throw Error('The active Captain CDU route owner is not ready.');
 assertEmpty(w);
 cap.execute(p.draft,()=>{
  sg.setContext({origin:p.origin,destination:p.destination});
  if(p.departureRunway)sg.chooseRunway({airport:p.origin,runway:p.departureRunway,airportRecord:p.dep,role:'DEP'});
  for(const s of p.procedures)sg.select(s);
  for(const [i,g] of p.groups.entries())sg.stageEnroute(i+1,g.points,g.via);
 });
 const f=fm.snapshot(),s=sg.snapshot(),loaded={origin:p.origin,destination:p.destination,flight:p.flight,sid:p.sid,star:p.star,
  approach:p.approach,groupCount:p.groupCount,revision:f.routeRevision,warnings:p.warnings,startingLegCandidate:p.activeLeg};
 if(!confirm(w,item,loaded)||p.procedures.some(q=>s.active?.selections?.[q.kind+'@'+q.airport]?.ident!==q.ident)||
  p.groups.some((g,i)=>{const a=s.active?.geometries?.['RTE@'+(i+1)]?.fixes;return !a||a.length!==g.points.length||a.some((x,j)=>!near(x,g.points[j]));}))
  throw Error('Active CDU and navigation route readback differs from the briefing.');
 w.B737UnifiedFccFlightV1?.refreshFmcGuidance?.();
 return loaded;
}
return Object.freeze({prepare,load,confirm,assertEmpty,exactStart});
});
