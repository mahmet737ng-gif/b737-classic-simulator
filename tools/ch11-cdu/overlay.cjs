'use strict';
// Preserve all pinned CDU owners and artwork; install only the new page contract
// into the existing route-page dispatch/render path.
const fs=require('node:fs'),path=require('node:path');
function once(s,a,b){if(s.split(a).length!==2)throw Error('CH11 marker '+a);return s.replace(a,b);}
function install({bytes,root}){
 const file='cdu-standalone-v6/engine/ch11-performance-pages-v1.js',owner='cdu-standalone-v6/engine/ch11-route-pages-v1.js',stage='panel-mosaic-lab/cockpit/cdu-stage.html';
 // Keep the pinned advanced HOLD/FIX/route features and install the canonical
 // shared session (which includes their owners plus stale-transaction guards).
 const sessionOwner='engine/fmc/desktop-bundle-5633b67f183051c5.js',appOwner='panel-mosaic-lab/cockpit/desktop-bundle-a7262b13b5fc72a5.js';
 let sessionBundle=bytes.get(sessionOwner).toString('utf8');
 const marker='/* One shared FMC dataset',start=sessionBundle.indexOf(marker),end=sessionBundle.indexOf('\n}catch(error)',start);
 if(start<0||end<0||sessionBundle.indexOf(marker,start+1)>=0)throw Error('CDU session owner drift');
 const session=fs.readFileSync(path.join(root,'panel-mosaic-lab/cockpit/cdu-session.js'),'utf8').trimEnd();new Function(session);
 sessionBundle=sessionBundle.slice(0,start)+session+'\n'+sessionBundle.slice(end);bytes.set(sessionOwner,Buffer.from(sessionBundle));
 let appBundle=bytes.get(appOwner).toString('utf8');
 appBundle=once(appBundle,'subscribe:fn=>fmcSession.subscribe(fn),completeHold:event=>fmcSession.completeHold(event),attach','subscribe:fn=>fmcSession.subscribe(fn),revision:()=>fmcSession.revision(),completeHold:event=>fmcSession.completeHold(event),attach');
 bytes.set(appOwner,Buffer.from(appBundle));
 const source=fs.readFileSync(path.join(root,file),'utf8');new Function(source);
 bytes.set(file,Buffer.from(source));
 const rteOrigin=require('./rte-origin-policy.cjs');
 const promptOwner='cdu-standalone-v6/engine/prompt-policy-v1.js',staticOwner='cdu-standalone-v6/data/page-definitions.js';
 bytes.set(promptOwner,Buffer.from(rteOrigin.prompt(String(bytes.get(promptOwner)))));
 bytes.set(staticOwner,Buffer.from(rteOrigin.metadata(String(bytes.get(staticOwner)))));
 const staticJson='cdu-standalone-v6/data/page-definitions.json';
 if(bytes.has(staticJson))bytes.set(staticJson,Buffer.from(rteOrigin.metadata(String(bytes.get(staticJson)))));
 const coreFile='cdu-standalone-v6/engine/cdu-engine.js';let coreSource=rteOrigin.core(String(bytes.get(coreFile)));
 coreSource=once(coreSource,"const from=st.page;st.page=page;st.message='';st.subpage=1;","const from=st.page;if(from==='APP_REF'&&page!==from)delete st.approachTrialWeight;if(from==='NAV_DATA'&&page!==from)delete st.refNavSelection;st.page=page;st.message='';st.subpage=1;");
 coreSource=once(coreSource,"if(st.page==='PERF_LIMITS'&&key==='R6'){choose(st,pages,'PROG2');st.subpage=2;return;}","if(st.page==='PERF_LIMITS'&&key==='R6'){choose(st,pages,'PROG2');st.subpage=3;return;}");
 new Function(coreSource);bytes.set(coreFile,Buffer.from(coreSource));
 let route=rteOrigin.route(bytes.get(owner).toString('utf8'));
 route=once(route,' function invoke(s,pages,key,core){',' function invoke(s,pages,key,core){\n  if(root?.CDU_CH11_PERFORMANCE_PAGES?.invoke(s,pages,key,core))return true;');
 route=once(route,' function view(s){',' function view(s){\n  const performance=root?.CDU_CH11_PERFORMANCE_PAGES?.view(s);if(performance)return performance;');
 // FCOM SP.11.20 / 11.41.35–36: ordinary progress detail precedes RTA page 3.
 route=once(route,"if(s.page==='PROG2'&&s.subpage!==3&&/^LSK_[LR][1-6]$/.test(key))","if(s.page==='PROG2'&&s.subpage===3&&/^LSK_[LR][1-6]$/.test(key))");
 route=once(route,"  if(number===2){\n   const wpt=entered(s,'RTA_WPT')","  if(number===3){\n   const wpt=entered(s,'RTA_WPT')");
 route=once(route,"  if(number===3){\n   rows[1]=pair('WIND'","  if(number===2){\n   rows[1]=pair('WIND'");
 route=once(route,"draft.RTA_WPT=input;const eta=s.fmcPageInputs?.trainingPerformance?.waypoints?.find(l=>l.ident===input)?.eta;\n    draft.RTA_TIME=eta?.replace('Z','')||'';","const forecast=s.fmcPageInputs?.trainingPerformance,records=forecast?.waypoints?.filter(l=>l.ident===input)||[];\n    if(forecast?.quality!=='TRAINING_ESTIMATE'||!forecast.complete||records.length!==1||!records[0].eta){core.addMessage(s,'PERF INIT REQUIRED');return true;}\n    draft.RTA_WPT=input;draft.RTA_TIME=records[0].eta.replace('Z','');");
 // Narrow patches to the already active HOLD and RTE DATA renderers.
 for(const [a,b]of [["const right=active?(h.exit?'EXIT ARMED':live?.exitInhibited?'':'EXIT HOLD>'):(!mod&&!modified(s)&&(list.length<5||list.length>1)?'NEXT HOLD>':'');","const right=active?(h.exit?'EXIT ARMED':live?.exitInhibited?'':'EXIT HOLD>'):'';const left=mod?'<ERASE':!modified(s)&&(list.length<5||list.length>1)?'<NEXT HOLD':'';"],["pair('------------',mod?'<ERASE':'','------------',right)","pair('------------',left,'------------',right)"],["if(key==='LSK_L6'){if(entry&&(Object.hasOwn(s.pending,holdKey(entry.i))||Object.hasOwn(s.stagedRoute,holdKey(entry.i)))){delete s.pending[holdKey(entry.i)];delete s.stagedRoute[holdKey(entry.i)];s.scratch='';s.message='';if(!readHold(s,entry.i))core.choose(s,pages,'LEGS');return true;}return true;}","if(key==='LSK_L6'){if(entry&&(Object.hasOwn(s.pending,holdKey(entry.i))||Object.hasOwn(s.stagedRoute,holdKey(entry.i)))){delete s.pending[holdKey(entry.i)];delete s.stagedRoute[holdKey(entry.i)];s.scratch='';s.message='';if(!readHold(s,entry.i))core.choose(s,pages,'LEGS');return true;}if(!modified(s)){const j=list.indexOf(entry);if(j<list.length-1)s.holdPage=list[j+1].i;else if(list.length<5)holdStart(s,pages,core);else if(list.length>1)s.holdPage=list[0].i;}return true;}"],["if(key==='LSK_R6'){const live=s.fmcPageInputs?.guidance?.hold;if(live?.key===holdKey(entry.i)&&live.active){if(!h.exit&&!live.exitInhibited){next.exit=true;holdWrite(s,entry.i,next);}else if(live.exitInhibited)core.addMessage(s,'WAIT FOR FIX');}else if(!modified(s)){const j=list.indexOf(entry);if(j<list.length-1)s.holdPage=list[j+1].i;else if(list.length<5)holdStart(s,pages,core);else if(list.length>1)s.holdPage=list[0].i;}return true;}","if(key==='LSK_R6'){const live=s.fmcPageInputs?.guidance?.hold;if(live?.key===holdKey(entry.i)&&live.active){if(!h.exit&&!live.exitInhibited){next.exit=true;holdWrite(s,entry.i,next);}else if(live.exitInhibited)core.addMessage(s,'WAIT FOR FIX');}else core.addMessage(s,'KEY INACTIVE');return true;}"],["if(s.page==='RTE_DATA'&&key==='LSK_L6'){const number=routeData(s).number;core.choose(s,pages,'LEGS');s.subpage=number;return true;}","if(s.page==='RTE_DATA'&&/^LSK_R[1-5]$/.test(key)){\n    const all=displayedLegs(s).all,leg=all[(routeData(s).number-1)*5+Number(key[5])-1],p=s.fmcPageInputs?.trainingPerformance;\n    const matches=leg?.ident?p?.waypoints?.filter(w=>w.ident===leg.ident)||[]:[];\n    if(modified(s)){core.addMessage(s,'KEY INACTIVE');return true;}\n    return root.CDU_CH11_PERFORMANCE_PAGES.routeWindEdit(s,all,leg,matches.length===1?matches[0]:null,core);\n   }\n   if(s.page==='RTE_DATA'&&key==='LSK_L6'){\n    if(root.CDU_CH11_PERFORMANCE_PAGES.windModification(s)){for(const k of Object.keys(s.pending))if(k.startsWith('CRZ_WIND_AT_'))delete s.pending[k];s.scratch='';s.message='';return true;}\n    const number=routeData(s).number;core.choose(s,pages,'LEGS');s.subpage=number;return true;\n   }"],["const forecast=unique?(wind(unique.forecastWindFromDeg,unique.forecastWindKt)||(cruise&&perf?.wind?.length===2?wind(perf.forecast.windFromDeg,perf.forecast.windKt):'')):'';","const windEntry=cruise?root.CDU_CH11_PERFORMANCE_PAGES.routeWind(s,all,leg,unique):null;const forecast=windEntry?.text||'';"],["rows.push(pair(DASH,'<LEGS',DASH,''));return {title:titleWithStatus(s,'RTE DATA'),number,count,rows};","const windMod=root.CDU_CH11_PERFORMANCE_PAGES.windModification(s);rows.push(pair(DASH,windMod?'<ERASE':'<LEGS',DASH,''));return {title:windMod?'MOD RTE DATA':titleWithStatus(s,'RTE DATA'),number,count,rows};"]])route=once(route,a,b);
 // Publish only the source-qualified OEI destination prediction on PROGRESS.
 route=once(route,"const f=s.fmcPageInputs??{},p=f.predictions?.quality==='VALID'?f.predictions:f.trainingPerformance?.quality==='TRAINING_ESTIMATE'?f.trainingPerformance:{};","const f=s.fmcPageInputs??{},oe=f.trainingPerformance?.quality==='QRH_OEI_ADVISORY'&&f.engineOut?.actualSide&&f.trainingPerformance.origin===s.active.ORIGIN&&f.trainingPerformance.dest===s.active.DEST&&f.trainingPerformance.routeRevision===(s.routeRevision??0)&&!Object.keys(s.pending||{}).length,p=oe?f.trainingPerformance:f.predictions?.quality==='VALID'?f.predictions:f.trainingPerformance?.quality==='TRAINING_ESTIMATE'?f.trainingPerformance:{};");
 route=require('./rnp-legs.cjs').installRoute(route);
 route=require('./retained-legs.cjs').installRoute(route);
 new Function(route);bytes.set(owner,Buffer.from(route));
 const app='cdu-standalone-v6/app.js';let renderer=bytes.get(app).toString('utf8');
 renderer=once(renderer,'activeWaypoint,fullLabel,footerRule},index)=>{','activeWaypoint,fullLabel,footerRule,reverseL,reverseR},index)=>{');
 renderer=once(renderer,"     if(activeWaypoint){","     for(const [side,reverse] of [['left',reverseL],['right',reverseR]])if(reverse){const field=valueRow.querySelector('.fmc-'+side);if(field){const token=document.createElement('span');token.textContent=field.textContent;token.style.cssText='background:#29ff31!important;color:#071208!important;display:inline!important;white-space:pre!important;padding:0!important;border-radius:0!important';field.replaceChildren(token);}}\n     if(activeWaypoint){");
 renderer=once(renderer,"  if(['TRAINING_TABLE','TRAINING_ESTIMATE'].includes(r.status)&&Number.isFinite(r.n1Pct)){result.limits[mode]=r.n1Pct;result.limitQuality[mode]=r.status;}","  const qr=(mode==='GA'||mode==='CLB'&&selected==='CLB')?state.fmcPageInputs?.normalLimits?.[mode]:null;\n  if(qr?.source==='QRH_REV06_CALCULATOR'&&Number.isFinite(qr.n1Pct)){result.limits[mode]=qr.n1Pct;result.limitQuality[mode]='TRAINING_TABLE';}\n  else if(['TRAINING_TABLE','TRAINING_ESTIMATE'].includes(r.status)&&Number.isFinite(r.n1Pct)){result.limits[mode]=r.n1Pct;result.limitQuality[mode]=r.status;}");
 renderer=once(renderer,"     if(perf){valueRow.classList.add('fmc-perf-value');","     if(state.page==='APP_REF'&&smallR)valueRow.querySelector('.fmc-right')?.classList.add('cdu-perf-default');\n     if(perf){valueRow.classList.add('fmc-perf-value');");
 new Function(renderer);bytes.set(app,Buffer.from(renderer));
 let html=bytes.get(stage).toString('utf8'),re=/<script src="engine\/ch11-route-pages-v1\.js[^"]*"[^>]*><\/script>/;
 if(!re.test(html))throw Error('Pinned CDU route script not found');
 html=html.replace(re,m=>'<script src="engine/ch11-performance-pages-v1.js?v=CH11-FORECAST-20261218-TARGETS-TURB"></script>'+m);
 bytes.set(stage,Buffer.from(html));
 const tele='panel-mosaic-lab/cockpit/cdu-fmc-telemetry-v1.js';
 const projection=fs.readFileSync(path.join(root,tele),'utf8');
 new Function(projection);bytes.set(tele,Buffer.from(projection));
 // The pinned PROGRESS 3 screen already reads the vertical forecast;
 // the existing FCC now supplies measured cross-track and VNAV deviation.
 route=once(route,"rows[2]=pair('XTK ERROR','','VERT DEV',","rows[2]=pair('XTK ERROR',Number.isFinite(f.guidance?.activeLeg?.crossTrackNm)?Math.abs(f.guidance.activeLeg.crossTrackNm).toFixed(2)+(f.guidance.activeLeg.crossTrackNm<0?'R':'L')+'NM':'','VERT DEV',");
 new Function(route);bytes.set(owner,Buffer.from(route));
}
module.exports={install};
