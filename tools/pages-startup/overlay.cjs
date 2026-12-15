'use strict';
// Preserve all readiness gates. Avoid preparing unselected scenarios and use
// content-addressed asset caching on Pages; show actual startup progress.
function install({bytes}){
 const base='panel-mosaic-lab/cockpit/';
 function edit(path,fn){const old=bytes.get(base+path);if(!old)throw Error('Missing boot resource '+path);bytes.set(base+path,Buffer.from(fn(old.toString('utf8'))));}
 function once(s,a,b){if(s.split(a).length!==2)throw Error('Boot marker changed: '+a.slice(0,90));return s.replace(a,b);}
 edit('unified-welcome-v1.js',s=>{
  s=once(s,"const forwardPhotos = forwardPieces.map(piece => imagesReady(piece, '.atlas-photo'));","const forwardPhotos = forwardPieces.map(piece => imagesReady(piece, '.atlas-photo'));\n    stage.unifiedForwardPending=forwardPieces.filter((_,index)=>!forwardPhotos[index]).map(piece=>piece.dataset.key||'?').join(',');\n    if(!installedOverhead)stage.unifiedForwardPending+=(stage.unifiedForwardPending?',':'')+'profile-specific overhead';\n    if(forwardPieces.length<18)stage.unifiedForwardPending+=(stage.unifiedForwardPending?',':'')+'atlas pieces '+forwardPieces.length+'/18';");
  s=once(s,"if (!forward) labels.push('Loading Forward Overhead…');","if (!forward) labels.push('Loading Forward Overhead'+(stage.unifiedForwardPending?': '+stage.unifiedForwardPending:'')+'…');");
  s=once(s,"const text = stalled?'Something went wrong.':'';","const text = labels.length?(labels[labelIndex] || labels[0])+(stalled?' · '+Math.round((now-lastProgressAt)/1000)+'s without progress':''):'';");
  s=once(s,"    prewarm();\n    const now = performance.now();","    const now = performance.now();");
  s=once(s,"    if (priorityReady) releaseSystems();","    if (priorityReady) releaseSystems();\n    if(gate?.canEnter===true&&setup&&!startRequested)prewarm();");
  s=once(s,"    if (priorityReady && gate?.mainReady && gate.percent >= 70 && !setup &&\n        !introTitle.getAnimations().some(animation =>\n          animation.animationName === 'unified-intro-title' &&\n          animation.playState !== 'finished')) showSetup();","    if (priorityReady && gate?.mainReady && gate.percent >= 70 && !setup) showSetup();");
  s=once(s,"    progress.parentElement.hidden = !stalled;\n    progress.parentElement.style.display=stalled?'':'none';","    progress.parentElement.hidden = labels.length===0;\n    progress.parentElement.style.display=labels.length?'':'none';");
  s=once(s,"error.textContent='Something went wrong.';error.hidden=false;","error.textContent=String(message||'Cockpit preparation failed').slice(0,400);error.hidden=false;");
  s=once(s,"console.warn(by('flightScenarioStatus')?.textContent);error.textContent='Something went wrong.';","console.warn(by('flightScenarioStatus')?.textContent);error.textContent=(by('flightScenarioStatus')?.textContent||'Flight scenario initialization failed').slice(0,400);");
  s=once(s,"    report(labels.map(label => prefix + label), now);","    report(labels.map(label => prefix + label), now);\n    if(labels.length&&now-lastProgressAt>=25000)stage.unifiedWelcomeBlocked=(gate?.missing||labels).join(',');else delete stage.unifiedWelcomeBlocked;");
  s=once(s,"  let prewarmKey='',prewarmIndex=0;\n  function prewarm(){\n    const api=win.B737UnifiedFlightScenarioV1,airport=by('flightAirport')?.value,runway=by('flightRunway')?.value;\n    if(!api?.prepareScenario||!airport||!runway)return;\n    const key=airport+'|'+runway;\n    if(key!==prewarmKey){prewarmKey=key;prewarmIndex=0;}\n    const presets=['RUNWAY_READY','COLD_DARK','READY_FOR_START','READY_FOR_TAKEOFF','FINAL_10','MANUAL'];\n    if(prewarmIndex>=presets.length)return;\n    const preset=presets[prewarmIndex];\n    try{\n      api.prepareScenario(preset==='MANUAL'?{airport,runway,preset,airborne:true,holdStart:true,altitudeFt:30000,headingDeg:90,speedKt:279,vsFpm:0}:{airport,runway,preset,airborne:preset==='FINAL_10'});\n      prewarmIndex++;\n    }catch(e){console.warn('Scenario preload',preset,e);}\n  }\n","  let prewarmKey='', prewarmPending=false;\n  function prewarm(){\n    const api=win.B737UnifiedFlightScenarioV1;\n    const airport=by('flightAirport')?.value,runway=by('flightRunway')?.value;\n    const location=by('flightPreset')?.value;\n    const preset=location==='RUNWAY_READY'?(by('welcomeGroundState')?.value||location):location;\n    if(!api?.prepareScenario||!airport||!runway||!['RUNWAY_READY','COLD_DARK','READY_FOR_START','READY_FOR_TAKEOFF','FINAL_10'].includes(preset)||prewarmPending)return;\n    const key=[airport,runway,preset].join('|');\n    if(key===prewarmKey)return;\n    prewarmPending=true;\n    const run=()=>{\n      prewarmPending=false;\n      if(startRequested||welcome.hidden||by('flightAirport')?.value!==airport||by('flightRunway')?.value!==runway)return;\n      const loc=by('flightPreset')?.value;\n      if((loc==='RUNWAY_READY'?(by('welcomeGroundState')?.value||loc):loc)!==preset)return;\n      prewarmKey=key;\n      try{api.prepareScenario({airport,runway,preset,airborne:preset==='FINAL_10'});}catch(e){console.warn('Selected scenario preload',preset,e);}\n    };\n    if(typeof win.requestIdleCallback==='function')win.requestIdleCallback(run);\n    else win.setTimeout(run,750);\n  }\n");
  return s;
 });
 // Recording remains active, but its diagnostic UI must never intercept
 // the real welcome START button in unattended Chromium verification.
 edit('index.html',s=>once(s,'boot-trace.js?v=TRACE-0005','boot-trace.js?v=TRACE-0006')); 
 edit('boot-trace.js',s=>{
  s=once(s," function mount(){"," function mount(){\n  if(new URLSearchParams(location.search).get('bootTraceUI')==='0')return;");
  s=once(s,"border-radius:8px;font:13px system-ui;text-align:left';","border-radius:8px;font:13px system-ui;text-align:left;pointer-events:none';");
  s=once(s,"  panel.append(state,copy,download);","  copy.style.pointerEvents='auto';download.style.pointerEvents='auto';\n  panel.append(state,copy,download);");
  s=once(s,"    field.style.cssText='display:block;width:100%;height:60px';","    field.style.cssText='display:block;width:100%;height:60px;pointer-events:auto';");
  return s;
 });
 // apply() may already disconnect and clear the shared observer. Do not
 // attempt to disconnect it a second time from its callback.
 edit('irs-background-hash-clean-v1.js',s=>once(s,"if(apply()){watch.disconnect();watch=null;}","if(apply()&&watch){watch.disconnect();watch=null;}"));
 edit('sw.js',s=>{
  s=once(s,"+'-5';","+'-7-pages-fast-cache';");
  s=once(s," if(!/\\.(?:js|css)$/.test(u.pathname)||u.searchParams.has('ts'))return false;\n const version=u.searchParams.get('v')||'';"," if(!/\\.(?:js|css)$/.test(u.pathname))return false;\n // A 16-digit ghRelease is the actual content digest produced by the Pages publisher.\n // Do not mistake its 12-digit fallback release identifier for a content hash.\n if(/^[a-f0-9]{16}$/.test(u.searchParams.get('ghRelease')||''))return true;\n if(u.searchParams.has('ts'))return false;\n const version=u.searchParams.get('v')||'';");
  return s;
 });
}
module.exports={install};
