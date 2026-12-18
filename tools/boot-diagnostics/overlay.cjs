'use strict';

const cockpit='panel-mosaic-lab/cockpit/';
function exact(s,a,b){
 if(s.split(a).length!==2)throw Error('Startup diagnostic hook changed: '+a.slice(0,100));
 return s.replace(a,b);
}
function span(s,from,to,replacement){
 const i=s.indexOf(from),j=s.indexOf(to,i+from.length);
 if(i<0||j<0)throw Error('Missing startup diagnostic boundary: '+from);
 return s.slice(0,i)+replacement+s.slice(j);
}
function describe(win,doc,by,visual,full,startup,gate,setup,startRequested,scenarioStarted,mainPaints,baseline,readySince,panelComplete,decoded,decodeFailures){
 const rows=[];
 const add=(name,detail)=>rows.push(name+': '+detail);
 const file=url=>{try{return new URL(url,win.location.href).pathname.split('/').pop();}catch{return '';}};
 const img=(name,selector,root=doc,minimum=1)=>{
  const nodes=[...root.querySelectorAll(selector)];
  for(const node of nodes){
   const src=node.currentSrc||node.getAttribute('src');
   const source=src?file(src):'';
   if(node.complete&&node.naturalWidth>0){
    if(source&&decodeFailures?.get(node)===node.currentSrc)add(name,'Browser could not decode '+source);
    else if(source&&decoded?.get(node)?.ready===false)add(name,'Decoding '+source);
    continue;
   }
   add(name,source?(node.complete?'Could not load '+source:'Waiting for '+source):'Image has no source');
  }
  if(nodes.length<minimum)add(name,nodes.length+' of '+minimum+' image elements mounted');
 };
 const frame=(id)=>{try{return by(id)?.contentDocument||null;}catch{return null;}};
 const failed=win.B737StartupObserverV1?.failures?.()||[];
 if(failed.includes('unified-welcome-v1.js'))add('Startup script','Could not load unified-welcome-v1.js');
 if(!startup){
  for(const name of ['B737AircraftProfileStore','CockpitStartupGate','B737WelcomeReadinessV2'])if(!win[name])add('Startup','Missing '+name+' registration');
 }
 if(!visual.main){
  if(!doc.documentElement.dataset.unifiedMainVisualMountMs)add('Main panel','Instrument overlay not mounted');
  img('Main panel','#region-main .region-native .texture-piece > img',doc,5);
  if(win.B737AircraftProfileStore?.get?.()?.engineInstruments==='CONVENTIONAL'){
   img('Conventional engine panel','img.conventional-engine-panel-v1');
   img('FO conventional panel','#fo-owner-panel-v1 > img');
  }
 }else if(startup&&!full.main){
  if(!startup.profile)add('Aircraft profile','Selected configuration not yet applied');
  if(!startup.main)add('Main panel','Visible instrument images not ready');
 }
 if(full.instruments!==true){
  const before=baseline||[],paints=mainPaints();
  for(const [i,seat] of ['CAPT','FO'].entries()){
   if(!(paints[i]>0))add(seat+' EADI','First instrument paint not received');
   else if(scenarioStarted&&!new URLSearchParams(win.location.search).has('crewRoom')&&paints[i]<=(before[i]||0))add(seat+' EADI','No paint after scenario initialization');
   if(!by('unifiedEhsi'+seat))add(seat+' EHSI','Display not mounted');
  }
  const conventional=win.B737AircraftProfileStore?.get?.()?.engineInstruments==='CONVENTIONAL';
  if(!doc.querySelector(conventional?'.conventional-engine-needle-layer-v1 [data-render-angle]':'[data-isn-engine-gauges] [data-pointer]'))add('Engine indications','Needle layer not mounted');
 }else if(scenarioStarted&&!new URLSearchParams(win.location.search).has('crewRoom')){
  for(const [i,count] of mainPaints().entries())if(count<=(baseline?.[i]||0))add(['CAPT','FO'][i]+' EADI','No paint after scenario initialization');
 }
 const roof=frame('overheadFrame');
 if(!visual.forward){
  if(!roof?.getElementById('atlasAbsolute'))add('Forward overhead',by('overheadFrame')?'Waiting for '+(file(by('overheadFrame').src)||'overhead-stage.html')+' to mount atlas':'overhead frame not mounted');
  else{
   const pieces=[...roof.querySelectorAll('#atlasAbsolute .atlas-piece')].filter(n=>n.dataset.key!=='UPPER');
   for(const node of pieces)img(node.dataset.key||'Overhead panel','.atlas-photo',node);
   if(pieces.length<18)add('Forward overhead',pieces.length+' of 18 atlas pieces mounted');
   const p=win.B737AircraftProfileStore?.get?.();
   if(p?.pressurization==='DCPCS')img('OH22 DCPCS','.dcpcs-owner-oh22-background > img',roof);
   if(p?.aircraftFamily==='B737-400')img('OH20 737-400','.b737-400-owner-oh20-background > img',roof);
  }
 }
 if(!visual.throttle){
  const model=doc.querySelector('#region-pedestal [data-piece="throttle-quadrant"]');
  if(!model)add('Throttle quadrant','Panel not mounted');
  else{
   img('Throttle quadrant',':scope > img',model);
   img('Throttle quadrant lever','.throttle-state-sprite',model,2);
  }
  if(!win.B737ThrottlePositions?.mounted?.())add('Throttle quadrant','Lever overlay not mounted');
 }
 if(startRequested||scenarioStarted){
  if(!visual.aft&&roof)img('Aft overhead','[data-key="UPPER"] .atlas-photo',roof);
  if(!visual.pedestal){
   img('Pedestal','#region-pedestal .texture-piece > img',doc,3);
   img('Pedestal fire handles','#region-pedestal .fire-handle-control > img',doc,3);
  }
 }
 if(!doc.querySelector('[data-mcp-hardware="AT_ARM"]'))add('MCP','A/T ARM control not mounted');
 const ecuError=by('isnIntegrationLoadError')?.textContent;
 if(ecuError)add('ECU error',ecuError.replace(/^UNIFIED ECU NOT CONNECTED\s*—\s*/,''));
 else if(!win.B737ISNCockpitV1){
  const modules=[...doc.querySelectorAll('script[data-unified-boot-dependency]')];
  for(const item of modules)add('ECU module','Waiting for '+file(item.src));
  if(!modules.length&&visual.main&&visual.throttle&&visual.forward)add('ECU','isn-cockpit.js has not registered the electrical owner');
 }else if(!full.electrical){
  const state=win.B737ISNCockpitV1.getStartupReadiness?.();
  if(state?.overheadSnapshotReceived===false)add('Electrical','Overhead switch-state reply not received (requests: '+state.snapshotRequests+')');
  if(state?.gatewayInitialized===false&&state?.overheadSnapshotReceived!==false)
   add('Electrical gateway',typeof state.lastGatewayFailure==='string'?state.lastGatewayFailure:'Initial snapshot not accepted');
  if(!state)add('Electrical','Startup synchronization not confirmed');
 }
 if(!win.B737UnifiedNoCduTest&&(!full.cdu||startRequested)){
  for(const seat of ['CAPT','FO']){
   const host=by('cduFrame'+seat),inner=frame('cduFrame'+seat);
   if(!host)add(seat+' CDU','Frame not mounted');
   else if(!inner?.getElementById('cdu-stage'))add(seat+' CDU','Waiting for '+(file(host.src)||'cdu-stage.html'));
   else{
    img(seat+' CDU face','#cdu-stage img.base',inner);
    if(!doc.querySelector('.cdu-station[data-seat="'+seat+'"].ready'))add(seat+' CDU','Ready reply not received');
    if(startRequested&&host.style.visibility==='hidden')add(seat+' CDU','Frame is still hidden');
   }
  }
 }
 if(scenarioStarted){
  const preset=win.B737UnifiedFlightScenarioV1?.getState?.()?.preset;
  if(preset==='COLD_DARK'){
   const p=win.B737ColdDarkGeneralPresetV1?.getStatus?.();
   if(!p?.settled)add('Cold & Dark',p?.missing?.join(', ')||'Preset has not confirmed completion');
  }
  if(win.B737PoweredGeneralPresetsV1?.applies(preset)){
   const p=win.B737PoweredGeneralPresetsV1.getStatus();
   if(!p?.settled)add(preset,[...(p?.missing||[]),...(p?.pending||[])].map(k=>k+(p?.reasons?.[k]?' ('+p.reasons[k]+')':'')).join(', ')||'Preset has not confirmed completion');
  }
  if(preset==='FINAL_10'){
   const p=win.B737Final10ApproachPresetV1?.getStatus?.();
   if(p?.complete!==true)add('10 NM Final',p?.missing?.join(', ')||'Preset has not confirmed completion');
  }
 }
 if(!setup){
  if(!win.B737UnifiedFlightScenarioV1)add('Flight setup','Flight Scenario module not registered');
  else if(!by('flightAirport')?.value)add('Flight setup','Airport selection has no value');
  else if(!by('flightRunway')?.value)add('Flight setup','Runway selection has no value');
 }
 if(!rows.length&&gate&&!gate.canEnter&&gate.missing?.length)add('Readiness checks not satisfied',gate.missing.join(', '));
 if(!rows.length&&startRequested&&readySince!==null&&gate?.canEnter===true)
  add('Flight entry',scenarioStarted?(panelComplete?'Scenario entry confirmation not received':'Final panel check incomplete'):'Waiting for required checks to remain stable');
 return [...new Set(rows)];
}
function early(win,doc){
 const failed=new Set(),loaded=new WeakSet();
 const url=node=>{try{return new URL(node.src,doc.baseURI).pathname.split('/').pop();}catch{return '';}};
 doc.addEventListener('load',e=>{if(e.target?.tagName==='SCRIPT')loaded.add(e.target);},true);
 doc.addEventListener('error',e=>{if(e.target?.tagName==='SCRIPT'&&url(e.target))failed.add(url(e.target));},true);
 win.B737StartupObserverV1={failures:()=>[...failed]};
 const timer=win.setInterval(()=>{
  if(win.B737UnifiedWelcomeGateV2?.snapshot?.()){win.clearInterval(timer);return;}
  const status=doc.getElementById('unifiedWelcomeStatus');
  if(!status)return;
  if(doc.documentElement.dataset.unifiedWelcome!=='active'){win.clearInterval(timer);return;}
  status.parentElement.hidden=false;
  status.parentElement.style.display='';
  const entry=[...doc.scripts].find(s=>s.src&&url(s)==='unified-welcome-v1.js');
  const pending=[...doc.scripts].filter(s=>s.src&&(s.defer||s===entry)&&!loaded.has(s)&&!failed.has(url(s))).map(url);
  const label=failed.has('unified-welcome-v1.js')?'Startup script failed: unified-welcome-v1.js':
   (pending.length?'Waiting for startup scripts: '+[...new Set(pending)].slice(0,4).join(', '):
   'Startup check not registered: B737UnifiedWelcomeGateV2');
  if(status.textContent!==label)status.textContent=label;
 },300);
}
function install(bytes){
 const main=cockpit+'index.html',welcome=cockpit+'unified-welcome-v1.js',ecu=cockpit+'isn-cockpit.js';
 let h=bytes.get(main).toString('utf8');
 h=exact(h,'<meta charset="utf-8">','<meta charset="utf-8"><script id="unified-boot-observers">('+early.toString()+')(window,document);</script>');
 bytes.set(main,Buffer.from(h));
 let s=bytes.get(welcome).toString('utf8');
 s=exact(s,'  const decoded = new WeakMap();','  const decoded = new WeakMap(), decodeFailures = new WeakMap();');
 s=exact(s,'image.decode().then(() => { state.ready = true; }, () => {','image.decode().then(() => { state.ready = true; decodeFailures.delete(image); }, () => {\n          decodeFailures.set(image, src);');
 s=exact(s,'  let labelIndex = 0;\n  let labelChangedAt = 0;\n','');
 s=span(s,'  function report(labels, now) {',"  let prewarmKey=",`  ${describe.toString()}
  function report(rows, now) {
    const key = rows.join('|');
    if (key !== currentStage) {
      currentStage = key;
      lastProgressAt = now;
    }
    const stalled = rows.length > 0 && now - lastProgressAt >= 10000;
    const version = win.B737StandaloneRelease?.peerBuild?.slice(0,7);
    const text = rows.length ? rows.join('\\n') +
      (stalled ? '\\nUnchanged for '+Math.floor((now-lastProgressAt)/1000)+'s' : '') +
      (version ? ' · Build '+version : '') : '';
    if (text !== currentLabel) {
      progress.textContent = text;
      currentLabel = text;
    }
    if (!progress.style.whiteSpace) Object.assign(progress.style,{whiteSpace:'pre-line',overflowWrap:'anywhere',userSelect:'text',maxHeight:'24vh',overflowY:'auto',textAlign:'left'});
    progress.parentElement.dataset.ready = String(!rows.length);
    progress.parentElement.hidden = !rows.length;
    progress.parentElement.style.display = rows.length ? '' : 'none';
    retry.hidden = error.hidden && !stalled;
  }

`);
 s=span(s,'    const labels = [];','\n  }\n\n  cockpit.forEach',`    const rows = describe(win,doc,by,visual,full,startup,gate,setup,startRequested,scenarioStarted,mainPaints,directorPaintBaseline,readySince,panelComplete,decoded,decodeFailures);
    report(rows,now);
    if(rows.length&&now-lastProgressAt>=10000)stage.unifiedWelcomeBlocked=rows.join(' | ');else delete stage.unifiedWelcomeBlocked;`);
 bytes.set(welcome,Buffer.from(s));
 let e=bytes.get(ecu).toString('utf8');
 e=exact(e,'    script.onload=resolve;\n    script.onerror=()=>reject(Error(\'Missing integration script \'+path));',
   "    script.dataset.unifiedBootDependency='fallback';\n    script.onload=()=>{delete script.dataset.unifiedBootDependency;resolve();};\n    script.onerror=()=>{delete script.dataset.unifiedBootDependency;reject(Error('Missing integration script '+path));};");
 e=exact(e,'  script.onload=resolve;\n  script.onerror=()=>reject(Error(\'Shared ECU bundle unavailable\'));',
   "  script.dataset.unifiedBootDependency='bundle';\n  script.onload=()=>{delete script.dataset.unifiedBootDependency;resolve();};\n  script.onerror=()=>{delete script.dataset.unifiedBootDependency;reject(Error('Shared ECU bundle unavailable'));};");
 bytes.set(ecu,Buffer.from(e));
}
module.exports={install,describe,early};
