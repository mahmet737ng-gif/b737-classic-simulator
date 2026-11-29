/* Read-only Master State reference capture. No control writes. */
(function(root){const api=(function captureFactory(){
 const states=['COLD & DARK','TURNAROUND','READY FOR START','ENGINE START IN PROGRESS','TAXI OUT','READY FOR TAKEOFF','TAKEOFF ROLL','INITIAL CLIMB','CLEAN CLIMB','CRUISE','DESCENT','HOLDING','20 NM APPROACH','10 NM FINAL','5 NM FINAL','LANDING & ROLLOUT','SINGLE ENGINE CLIMB','SINGLE ENGINE APPROACH','SINGLE ENGINE CRUISE','EMERGENCY GROUND STOP'];
 function capture(win,meta){
  const sections={},errors={},doc=win.document;let oh=null;try{oh=doc.getElementById('overheadFrame')?.contentWindow;}catch{}
  const read=(key,fn)=>{try{const v=fn();if(v===undefined||v===null)throw Error('Owner unavailable / no state');sections[key]=JSON.parse(JSON.stringify(v));}catch(e){sections[key]=null;errors[key]=String(e.message||e);}};
  read('overhead.switches',()=>oh?.B737OverheadToggles?.getState?.());
  read('overhead.rotaries',()=>oh?.B737RotaryGuards?.getState?.());
  read('overhead.guards',()=>oh?.B737GuardOwner18?.inspect?.());
  read('overhead.crewControlMap',()=>oh?.B737CrewOverheadV1?.snapshot?.());
  read('overhead.leadingEdgeDevices',()=>oh?.B737LEDevicesTrainer?.snapshot?.());
  read('systems.enginesAndStartLevers',()=>win.B737ISNCockpitV1?.getStartState?.());
  read('systems.electrical',()=>win.B737ISNCockpitV1?.getElectricalState?.());
  read('systems.fuel',()=>win.B737ISNCockpitV1?.getFuelSystem?.());
  read('systems.fuelQuantity',()=>win.B737ISNCockpitV1?.getFuelQuantityIndications?.());
  read('systems.irs',()=>win.B737IRSTrainerUnified?.getState?.());
  read('main.mcpHardware',()=>win.B737McpHardwareV1?.getState?.());
  read('main.mcpVisual',()=>win.B737McpVisualV3?.getState?.());
  read('main.afds',()=>win.B737McpAFDSBridgeV1?.getOutput?.());
  read('main.fireProtection',()=>win.B737UnifiedFireLights?.getState?.());
  read('main.gear',()=>win.B737LandingGearUnifiedV1?.getState?.());
  read('main.autobrake',()=>win.B737AutobrakeUnified?.getState?.());
  read('main.flapIndication',()=>win.B737FlapNeedles?.getState?.());
  read('pedestal.flapLever',()=>win.B737FlapVisualTest?.position);
  read('pedestal.flapActuator',()=>oh?.B737LEDevicesTrainer?.flapActuator?.());
  read('pedestal.speedbrake',()=>win.B737SpeedbrakeLever?.get?.());
  read('pedestal.throttles',()=>{const a=win.B737ThrottlePositions;if(!a?.mounted?.())return null;return {left:a.get(1),right:a.get(2)};});
  read('pedestal.stabilizerTrim',()=>win.B737StabilizerTrim?.get?.());
  read('pedestal.parkingBrake',()=>win.B737UnifiedParkingBrakeV1?.getState?.());
  read('circuitBreakers',()=>win.B737UnifiedCB?.snapshot?.());
  read('flight.state',()=>win.B737UnifiedFlightScenarioV1?.getState?.());
  read('flight.diagnostics',()=>win.B737UnifiedFlightScenarioV1?.getDiagnostics?.());
  const mismatches=[];const compare=(control,physical,owner)=>{if(physical==null||owner==null)mismatches.push({control,physical:physical??null,owner:owner??null,status:'UNAVAILABLE'});else if(physical!==owner)mismatches.push({control,physical,owner,status:'STATE MISMATCH'});};
  const physical=sections['overhead.switches'],rotary=sections['overhead.rotaries']?.rotaries,engine=sections['systems.enginesAndStartLevers'],irs=sections['systems.irs'];
  compare('APU selector',physical?.['apu-start'],engine?.observations?.apu?.rules?.switchPosition);
  for(const side of ['L','R'])compare('IRS '+side+' selector',rotary?.['irs-mode-'+side.toLowerCase()],irs?.units?.[side]?.mode);
  if(meta.masterState==='COLD & DARK'){for(const [control,value] of [['APU',physical?.['apu-start']],['IRS L',irs?.units?.L?.mode],['IRS R',irs?.units?.R?.mode]])if(value!=='OFF')mismatches.push({control,expected:'OFF',actual:value??null,status:'COLD DARK MISMATCH'});}
  // Raw owner values are observations, not approved defaults or proof of FCOM compliance.
  return {schema:'B737_MASTER_STATE_CAPTURE_V1',captureTime:new Date().toISOString(),source:'Unified QRH Build 08 / capture 02',consistency:{status:mismatches.length?'STATE MISMATCH':'CHECKED SELECTORS MATCH',checks:3,mismatches},masterState:meta.masterState,aircraft:meta.aircraft,notes:meta.notes,sections,missingOwners:errors,coverage:{available:Object.keys(sections).length-Object.keys(errors).length,total:Object.keys(sections).length},approval:'PENDING USER / REFERENCE REVIEW'};
 }
 function install(win){
  const doc=win.document,open=doc.getElementById('masterStateCaptureOpen'),dialog=doc.getElementById('masterStateCaptureDialog');if(!open||!dialog)return false;
  const by=id=>doc.getElementById(id);const choice=by('mscState'),aircraft=by('mscAircraft'),notes=by('mscNotes'),result=by('mscResult'),save=by('mscSave'),readBtn=by('mscRead');let report=null;
  for(const name of states){const opt=doc.createElement('option');opt.value=name;opt.textContent=name;choice.append(opt);}
  function invalidate(){report=null;save.disabled=true;result.replaceChildren();result.textContent='Capture the current cockpit after setting all switches. Unavailable owners will be listed explicitly.';}
  choice.onchange=aircraft.oninput=notes.oninput=invalidate;
  open.onclick=()=>{if(doc.documentElement.dataset.unifiedWelcome==='active'){return;}const q=doc.getElementById('procedureTrainerDialog');if(q?.open)q.close();invalidate();dialog.showModal();};
  by('mscClose').onclick=()=>dialog.close();
  readBtn.onclick=()=>{if(doc.documentElement.dataset.unifiedWelcome==='active'){result.textContent='Enter the cockpit first.';return;}report=capture(win,{masterState:choice.value,aircraft:aircraft.value.trim(),notes:notes.value.trim()});result.replaceChildren();
   const title=doc.createElement('p');title.textContent=report.coverage.available+' / '+report.coverage.total+' owner groups captured. This is a raw observation, not an approved configuration.';result.append(title);const warning=doc.createElement('p');warning.textContent=report.consistency.status+' · '+report.consistency.mismatches.length+' exceptions (APU / IRS checks only)';warning.style.color=report.consistency.mismatches.length?'#ffc080':'#a6e5b5';result.append(warning);for(const x of report.consistency.mismatches){const p=doc.createElement('p');p.textContent=JSON.stringify(x);result.append(p);}
   for(const [key,value] of Object.entries(report.sections)){const details=doc.createElement('details'),summary=doc.createElement('summary'),pre=doc.createElement('pre');summary.textContent=(value===null?'UNAVAILABLE · ':'CAPTURED · ')+key;pre.textContent=value===null?report.missingOwners[key]:JSON.stringify(value,null,2);details.append(summary,pre);result.append(details);}save.disabled=false;};
  save.onclick=()=>{if(!report)return;const url=win.URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=doc.createElement('a');a.href=url;a.download='737-master-state-'+choice.value.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.json';a.click();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);};
  invalidate();return true;
 }
 return {capture,install,states};
})();if(typeof module==='object'&&module.exports)module.exports=api;if(root?.document){const boot=()=>api.install(root);if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();}})(typeof window!=='undefined'?window:globalThis);
